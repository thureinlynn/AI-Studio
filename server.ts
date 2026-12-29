import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import {
  getAllTrips,
  getTripById,
  saveTrip,
  updateTripById,
  updateTripStatus,
  deleteTripById,
  getAllUsers,
  findUserById,
  findUserByEmail,
  saveUser,
  updateUserById,
  deleteTripsByUserId,
  deleteUserById,
  syncUserInfoToTrips,
  ensureBootstrapAdmin,
  getAllPartners,
  getPartnerById,
  savePartner,
  updatePartnerById,
  deletePartnerById,
} from './server/storage.ts';
import {
  EXCLUSIVE_ADMIN_EMAIL,
  verifyRequestAuth,
  isServerAdmin,
  sanitizeTripInput,
  sanitizeTripUpdate,
  sanitizeUserInput,
  sanitizeUserForClient,
  sanitizeHttpUrl,
  sanitizeText,
  isValidTripStatus,
  isValidTripId,
  isTripOwner,
  applyCorsHeaders,
  applySecurityHeaders,
  checkRateLimit,
  findServerDuplicateActiveTrip,
} from './server/security.ts';
import {
  hashAdminPassword,
  verifyAdminPassword,
  issueAdminSessionToken,
  issueUserSessionToken,
} from './server/adminAuth.ts';
import {
  handleAdminGetCargoCredentials,
  handleAdminGetUsers,
  handleAdminLogin,
  handleAdminPatchUser,
  handleAdminPostUser,
  handleAdminPutPartnerCredentials,
  handleAdminSession,
} from './server/adminHandlers.ts';
import {
  handleCargoChangePassword,
  handleCargoLogin,
  handleCargoMe,
  handleCargoRegister,
  handleCreatePartner,
  handleDeletePartner,
  handleGetPartners,
  handlePatchCargoMe,
  handleUpdatePartner,
} from './server/cargoHandlers.ts';
import { handleChatRequest } from './server/chatHandler.ts';
import { generateSitemapXml, SITE_URL } from './src/utils/seoUtils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  try {
    await ensureBootstrapAdmin();
  } catch (err) {
    console.warn('Non-fatal error during bootstrap admin initialization:', err);
  }

  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;
  const distPath = path.resolve(__dirname, 'dist');
  const distIndexPath = path.resolve(distPath, 'index.html');
  const hasBuiltDist = fs.existsSync(distIndexPath);
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && hasBuiltDist);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global security headers
  app.use((req, res, next) => {
    applySecurityHeaders(req, res);
    next();
  });

  // Zero-dependency gzip compression for JSON APIs and text assets
  app.use((req, res, next) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!/\bgzip\b/i.test(acceptEncoding)) {
      return next();
    }

    const origSend = res.send.bind(res);
    res.send = ((body?: any) => {
      if (
        res.headersSent ||
        res.getHeader('Content-Encoding') ||
        res.statusCode < 200 ||
        res.statusCode >= 300 ||
        res.statusCode === 204
      ) {
        return origSend(body);
      }

      const contentType = String(res.getHeader('Content-Type') || '');
      const isCompressible =
        !contentType ||
        /^(text\/|application\/(json|javascript|xml)|image\/svg\+xml)/i.test(contentType);

      if (!isCompressible || body === undefined || body === null) {
        return origSend(body);
      }

      const buffer = Buffer.isBuffer(body)
        ? body
        : typeof body === 'string'
        ? Buffer.from(body)
        : Buffer.from(JSON.stringify(body));

      if (buffer.length < 1024) {
        return origSend(body);
      }

      if (!contentType && typeof body === 'object' && !Buffer.isBuffer(body)) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
      }
      res.removeHeader('Content-Length');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      const compressed = zlib.gzipSync(buffer, { level: 6 });
      return res.end(compressed);
    }) as typeof res.send;

    next();
  });

  // JSON body size limit increased to 10mb for base64 image uploads (< 5MB)
  app.use(express.json({ limit: '10mb' }));

  // Clean JSON syntax error handler (no stack trace exposure)
  app.use((err: any, _req: any, res: any, next: any) => {
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON request body' });
    }
    next(err);
  });

  // Allowlisted CORS for /api/*
  app.use('/api', (req, res, next) => {
    applyCorsHeaders(req, res, 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // Health check endpoints for Cloud Run / deployment probes
  app.get(['/health', '/healthz', '/_ah/health'], (_req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Image proxy endpoint to bypass CORS/hotlinking for external logo URLs
  app.get('/api/proxy-image', async (req, res) => {
    try {
      const imageUrl = String(req.query.url || '').trim();
      const sanitized = sanitizeHttpUrl(imageUrl, 2048);
      if (!sanitized) {
        return res.status(400).json({ error: 'Invalid image URL' });
      }

      try {
        const parsedHost = new URL(sanitized).hostname.toLowerCase();
        if (parsedHost === '169.254.169.254' || parsedHost === 'metadata.google.internal') {
          return res.status(400).json({ error: 'Blocked metadata host' });
        }
      } catch {
        return res.status(400).json({ error: 'Invalid image URL' });
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const response = await fetch(sanitized, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        return res.status(response.status).json({ error: 'Failed to fetch remote image' });
      }

      const rawContentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength > 5 * 1024 * 1024) {
        return res.status(413).json({ error: 'Remote image exceeds 5 MB limit' });
      }
      const buffer = Buffer.from(arrayBuffer);

      let resolvedContentType = rawContentType;
      const isExplicitImage =
        rawContentType.startsWith('image/') && rawContentType !== 'image/svg+xml';
      if (!isExplicitImage) {
        // Sniff common raster image signatures (PNG, JPEG, GIF, WEBP) when CDNs return octet-stream
        if (buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
          resolvedContentType = 'image/png';
        } else if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
          resolvedContentType = 'image/jpeg';
        } else if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'GIF8') {
          resolvedContentType = 'image/gif';
        } else if (
          buffer.length >= 12 &&
          buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buffer.subarray(8, 12).toString('ascii') === 'WEBP'
        ) {
          resolvedContentType = 'image/webp';
        } else {
          return res.status(400).json({ error: 'URL does not point to a valid raster image' });
        }
      }

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Content-Type', resolvedContentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buffer);
    } catch (err: any) {
      return res.status(500).json({ error: 'Image proxy error: ' + (err?.message || 'unknown') });
    }
  });

  // SEO Routes: Google Search Console verification, Robots.txt & Dynamic Sitemap.xml
  app.get('/googlec247b0f225e80c29.html', (_req, res) => {
    const verificationPath = path.resolve(__dirname, 'public/googlec247b0f225e80c29.html');
    if (fs.existsSync(verificationPath)) {
      res.type('text/html').sendFile(verificationPath);
    } else {
      res.type('text/html').send('google-site-verification: googlec247b0f225e80c29.html');
    }
  });

  app.get('/favicon.ico', (_req, res) => {
    const publicFavicon = path.resolve(__dirname, 'public/assets/aistudio/Gemini_Generated_Image_en5reben5reben5r_ce50cdb2.png');
    const distFavicon = path.resolve(distPath, 'assets/aistudio/Gemini_Generated_Image_en5reben5reben5r_ce50cdb2.png');
    const targetPath = fs.existsSync(publicFavicon) ? publicFavicon : distFavicon;
    if (fs.existsSync(targetPath)) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.type('image/png').sendFile(targetPath);
    }
    return res.status(404).end();
  });

  app.get('/robots.txt', (req, res) => {
    const robotsPath = path.resolve(__dirname, 'public/robots.txt');
    if (fs.existsSync(robotsPath)) {
      res.type('text/plain').sendFile(robotsPath);
    } else {
      res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\nHost: ${SITE_URL}\nSitemap: ${SITE_URL}/sitemap.xml\n`);
    }
  });

  app.get('/sitemap.xml', async (_req, res) => {
    try {
      const [trips, partners] = await Promise.all([getAllTrips(), getAllPartners()]);
      const xml = generateSitemapXml(trips, SITE_URL, partners);
      res.type('application/xml').send(xml);
    } catch (err) {
      console.error('Error generating live sitemap:', err);
      const fallbackPath = path.resolve(__dirname, 'public/sitemap.xml');
      if (fs.existsSync(fallbackPath)) {
        res.type('application/xml').sendFile(fallbackPath);
      } else {
        res.status(500).send('Error generating sitemap');
      }
    }
  });

  async function resolveCallerAdmin(authUser: NonNullable<Awaited<ReturnType<typeof verifyRequestAuth>>>) {
    const storedCaller =
      (await findUserById(authUser.uid)) ||
      (authUser.email ? await findUserByEmail(authUser.email) : null);
    return {
      storedCaller,
      isAdmin: isServerAdmin(authUser, storedCaller),
    };
  }

  // API Routes: Trips
  app.get('/api/trips', async (req, res) => {
    if (!checkRateLimit(req, 'trips-read', 120)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const trips = await getAllTrips();
      res.json(trips);
    } catch (err) {
      console.error('Error fetching trips:', err);
      res.status(500).json({ error: 'Failed to fetch trips' });
    }
  });

  app.post('/api/trips', async (req, res) => {
    if (!checkRateLimit(req, 'trips-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      if (authUser.isCargoSession) {
        return res.status(403).json({ error: 'Cargo service accounts manage Cargo Service profiles, not personal traveler trips' });
      }

      const { isAdmin } = await resolveCallerAdmin(authUser);
      const { trip, error } = sanitizeTripInput(req.body, authUser);
      if (error || !trip) {
        return res.status(400).json({ error: error || 'Invalid trip payload' });
      }

      const existing = await getTripById(trip.id);
      if (existing && !isTripOwner(existing, authUser.uid) && !isAdmin) {
        return res.status(403).json({ error: 'Forbidden: you do not own this trip' });
      }

      if (!existing && trip.status === 'active') {
        const allTrips = await getAllTrips();
        const duplicate = findServerDuplicateActiveTrip(allTrips, trip);
        if (duplicate) {
          return res.status(200).json(duplicate);
        }
      }

      if (existing && isAdmin) {
        trip.userId = existing.userId;
        trip.createdAt = existing.createdAt;
      }

      const saved = await saveTrip(trip);
      res.status(201).json(saved);
    } catch (err) {
      console.error('Error saving trip:', err);
      res.status(500).json({ error: 'Failed to save trip' });
    }
  });

  const handlePatchTrip = async (req: any, res: any) => {
    if (!checkRateLimit(req, 'trips-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { isAdmin } = await resolveCallerAdmin(authUser);
      const id = req.params.id || req.query.id || req.body?.id;
      if (!isValidTripId(id)) {
        return res.status(400).json({ error: 'Valid trip ID is required' });
      }

      const body = req.body || {};
      const existing = await getTripById(id);

      // Determine whether this is a status-only toggle or a full trip edit
      const bodyKeys = Object.keys(body).filter((k) => k !== 'id');
      const isStatusOnly = bodyKeys.length === 1 && bodyKeys[0] === 'status';

      if (isStatusOnly) {
        if (!isValidTripStatus(body.status)) {
          return res.status(400).json({ error: 'Valid trip status is required' });
        }
        if (!existing) {
          return res.status(404).json({ error: 'Trip not found' });
        }
        if (!isTripOwner(existing, authUser.uid) && !isAdmin) {
          return res.status(403).json({ error: 'Forbidden: you can only modify your own trip listings' });
        }
        const updated = await updateTripStatus(id, body.status);
        return res.json(updated);
      }

      if (!existing) {
        // If an admin edits a Firestore-originated trip not yet cached in server storage, allow verified upsert
        if (isAdmin && typeof body.userId === 'string' && body.userId.trim()) {
          const baseTripRes = sanitizeTripInput(body, {
            ...authUser,
            uid: sanitizeText(body.userId, 128),
          });
          if (baseTripRes.error || !baseTripRes.trip) {
            return res.status(400).json({ error: baseTripRes.error || 'Trip not found' });
          }
          const created = await saveTrip({ ...baseTripRes.trip, id, updatedAt: new Date().toISOString() });
          return res.json(created);
        }
        return res.status(404).json({ error: 'Trip not found' });
      }

      if (!isTripOwner(existing, authUser.uid) && !isAdmin) {
        return res.status(403).json({ error: 'Forbidden: you can only modify your own trip listings' });
      }

      const { trip: updatedTrip, error } = sanitizeTripUpdate(existing, body, authUser, isAdmin);
      if (error || !updatedTrip) {
        return res.status(400).json({ error: error || 'Invalid trip update payload' });
      }

      const saved = await updateTripById(id, updatedTrip);
      return res.json(saved);
    } catch (err) {
      console.error('Error updating trip:', err);
      res.status(500).json({ error: 'Failed to update trip' });
    }
  };

  app.patch('/api/trips/:id', handlePatchTrip);
  app.patch('/api/trips', handlePatchTrip);
  app.put('/api/trips/:id', handlePatchTrip);
  app.put('/api/trips', handlePatchTrip);

  const handleDeleteTrip = async (req: any, res: any) => {
    if (!checkRateLimit(req, 'trips-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { isAdmin } = await resolveCallerAdmin(authUser);
      const id = req.params.id || req.query.id || req.body?.id;
      if (!isValidTripId(id)) {
        return res.status(400).json({ error: 'Valid trip id is required' });
      }

      const existing = await getTripById(id);
      if (!existing) {
        return res.status(404).json({ error: 'Trip not found' });
      }

      if (!isTripOwner(existing, authUser.uid) && !isAdmin) {
        return res.status(403).json({ error: 'Forbidden: you can only delete your own trip listings' });
      }

      await deleteTripById(id);
      res.json({ success: true, message: 'Trip deleted' });
    } catch (err) {
      console.error('Error deleting trip:', err);
      res.status(500).json({ error: 'Failed to delete trip' });
    }
  };

  app.delete('/api/trips/:id', handleDeleteTrip);
  app.delete('/api/trips', handleDeleteTrip);

  // API Routes: Users (Self-only for regular users; full list for verified Admins)
  app.get('/api/users', async (req, res) => {
    if (!checkRateLimit(req, 'users-read', 60)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { storedCaller, isAdmin } = await resolveCallerAdmin(authUser);
      if (req.query.all === 'true') {
        if (!isAdmin) {
          return res.status(403).json({ error: 'Forbidden: admin privileges required' });
        }
        const all = await getAllUsers();
        return res.json(all.map(sanitizeUserForClient));
      }

      const profile =
        storedCaller ||
        (await findUserById(authUser.uid)) ||
        (authUser.email ? await findUserByEmail(authUser.email) : null);

      if (!profile || profile.id !== authUser.uid) {
        return res.status(404).json({ error: 'User profile not found' });
      }
      return res.json(sanitizeUserForClient(profile));
    } catch (err) {
      console.error('Error fetching user profile:', err);
      res.status(500).json({ error: 'Failed to fetch user profile' });
    }
  });

  app.post('/api/users', async (req, res) => {
    if (!checkRateLimit(req, 'users-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      if (authUser.isCargoSession) {
        return res.status(403).json({ error: 'Cargo service accounts manage Cargo Service profiles via /api/cargo/me' });
      }

      const existing = await findUserById(authUser.uid);
      const { user, error } = sanitizeUserInput(req.body, authUser, { existingUser: existing });
      if (error || !user) {
        return res.status(400).json({ error: error || 'Invalid user data' });
      }

      const saved = await saveUser(user);
      res.status(201).json(sanitizeUserForClient(saved));
    } catch (err) {
      console.error('Error saving user:', err);
      res.status(500).json({ error: 'Failed to save user' });
    }
  });

  app.post('/api/users/login', async (req, res) => {
    if (!checkRateLimit(req, 'users-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      let user = await findUserById(authUser.uid);
      const { isAdmin } = await resolveCallerAdmin(authUser);
      if (!user) {
        const sanitized = sanitizeUserInput(req.body || {}, authUser, { isAdmin });
        if (sanitized.error || !sanitized.user) {
          return res.status(400).json({ error: sanitized.error || 'Invalid user profile' });
        }
        user = await saveUser(sanitized.user);
      } else if (isAdmin && user.role !== 'admin') {
        user = (await updateUserById(user.id, { ...user, role: 'admin' })) || user;
      } else if (!isAdmin && user.role === 'admin') {
        user = (await updateUserById(user.id, { ...user, role: 'user' })) || user;
      }

      res.json(sanitizeUserForClient(user));
    } catch (err) {
      console.error('Error logging in user:', err);
      res.status(500).json({ error: 'Failed to login' });
    }
  });

  const handleDeleteUser = async (req: any, res: any) => {
    if (!checkRateLimit(req, 'users-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { isAdmin } = await resolveCallerAdmin(authUser);
      const requestedId = sanitizeText(req.params.id || req.query.id || req.body?.id, 128);
      const targetId = requestedId || authUser.uid;

      if (targetId !== authUser.uid && !isAdmin) {
        return res.status(403).json({ error: 'Forbidden: you can only delete your own account' });
      }

      const deletedTripsCount = await deleteTripsByUserId(targetId);
      const deletedProfile = await deleteUserById(targetId);

      return res.json({
        success: true,
        deletedUserId: targetId,
        deletedTripsCount,
        deletedProfile,
      });
    } catch (err) {
      console.error('Error deleting user account:', err);
      return res.status(500).json({ error: 'Failed to delete user account' });
    }
  };

  app.delete('/api/users/me', handleDeleteUser);
  app.delete('/api/users/:id', handleDeleteUser);
  app.delete('/api/users', handleDeleteUser);

  app.post('/api/users/password-login', async (req, res) => {
    if (!checkRateLimit(req, 'users-login', 20)) {
      return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
    }
    try {
      const email = sanitizeText(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const account = await findUserByEmail(email);
      if (!account || !account.passwordHash || !verifyAdminPassword(password, account.passwordHash)) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const isAdminAccount = email === EXCLUSIVE_ADMIN_EMAIL && account.role === 'admin';
      const token = isAdminAccount
        ? issueAdminSessionToken({
            uid: account.id,
            email: account.email,
            name: account.name,
          })
        : issueUserSessionToken({
            uid: account.id,
            email: account.email,
            name: account.name,
          });

      return res.json({
        token,
        sessionType: isAdminAccount ? 'admin' : 'user',
        user: sanitizeUserForClient(account),
      });
    } catch (err) {
      console.error('Error in user password login:', err);
      return res.status(500).json({ error: 'Failed to sign in' });
    }
  });

  app.post('/api/users/change-password', async (req, res) => {
    if (!checkRateLimit(req, 'users-write', 15)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser || authUser.isCargoSession) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ error: 'Current password and new password are required' });
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        return res.status(400).json({ error: 'New password must be between 8 and 128 characters' });
      }

      const account =
        (await findUserById(authUser.uid)) ||
        (authUser.email ? await findUserByEmail(authUser.email) : null);
      if (!account || !account.passwordHash || !verifyAdminPassword(currentPassword, account.passwordHash)) {
        return res.status(401).json({ error: 'Incorrect current password' });
      }

      await updateUserById(account.id, {
        ...account,
        passwordHash: hashAdminPassword(newPassword),
      });
      return res.json({ success: true });
    } catch (err) {
      console.error('Error changing user password:', err);
      return res.status(500).json({ error: 'Failed to update password' });
    }
  });

  // API Routes: Admin Authentication & User Management
  app.get('/api/admin/session', (req, res) => handleAdminSession(req, res));
  app.post('/api/admin/login', (req, res) => handleAdminLogin(req, res, req.body));
  app.get('/api/admin/users', (req, res) => handleAdminGetUsers(req, res));
  app.post('/api/admin/users', (req, res) => handleAdminPostUser(req, res, req.body));
  app.patch('/api/admin/users/:id', (req, res) => handleAdminPatchUser(req, res, req.body, req.params.id));
  app.patch('/api/admin/users', (req, res) => handleAdminPatchUser(req, res, req.body));

  // API Routes: Cargo Services (Public read, Admin OR Owner write with Cargo Partner subscription gating)
  app.get('/api/partners', (req, res) => handleGetPartners(req, res));
  app.post('/api/cargo/register', (req, res) => handleCargoRegister(req, res, req.body));
  app.post('/api/cargo/login', (req, res) => handleCargoLogin(req, res, req.body));
  app.get('/api/cargo/me', (req, res) => handleCargoMe(req, res));
  app.patch('/api/cargo/me', (req, res) => handlePatchCargoMe(req, res, req.body));
  app.put('/api/cargo/me', (req, res) => handlePatchCargoMe(req, res, req.body));
  app.post('/api/cargo/change-password', (req, res) => handleCargoChangePassword(req, res, req.body));

  app.get('/api/admin/cargo-credentials', (req, res) => handleAdminGetCargoCredentials(req, res));
  app.put('/api/admin/partners/:id/credentials', (req, res) =>
    handleAdminPutPartnerCredentials(req, res, req.body, req.params.id)
  );

  app.post('/api/partners', (req, res) => handleCreatePartner(req, res, req.body));
  app.patch('/api/partners/:id', (req, res) => handleUpdatePartner(req, res, req.body, req.params.id));
  app.patch('/api/partners', (req, res) => handleUpdatePartner(req, res, req.body));
  app.put('/api/partners/:id', (req, res) => handleUpdatePartner(req, res, req.body, req.params.id));
  app.put('/api/partners', (req, res) => handleUpdatePartner(req, res, req.body));
  app.delete('/api/partners/:id', (req, res) => handleDeletePartner(req, res, req.body, req.params.id));
  app.delete('/api/partners', (req, res) => handleDeletePartner(req, res, req.body));

  // API Route: LuuKyone AI Assistant Chat (Authenticated, server-side GEMINI_API_KEY)
  app.post('/api/chat', (req, res) => handleChatRequest(req, res, req.body));

  // Explicit JSON 404 for unknown API endpoints before SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Serve RFC 9116 security.txt explicitly (Express/Vite dotfile defaults otherwise skip .well-known)
  app.get('/.well-known/security.txt', (_req, res) => {
    const candidates = [
      path.resolve(distPath, '.well-known', 'security.txt'),
      path.resolve(__dirname, 'public', '.well-known', 'security.txt'),
    ];
    const target = candidates.find((file) => fs.existsSync(file));
    if (!target) {
      return res.status(404).type('text/plain').send('Not found');
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.sendFile(target);
  });

  // Mount Vite dev server in development or static built assets in production
  if (!isProduction || !hasBuiltDist) {
    if (isProduction && !hasBuiltDist) {
      console.warn('Production dist/index.html missing; falling back to Vite middleware.');
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const assetsPrefix = `${path.resolve(distPath, 'assets')}${path.sep}`;
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest'
          ) {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          } else if (filePath.startsWith(assetsPrefix)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      if (!fs.existsSync(distIndexPath)) {
        return res.status(503).send('Application build missing. Run npm run build.');
      }
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      res.sendFile(distIndexPath);
    });
  }

  httpServer.on('error', (err) => {
    console.error('HTTP server failed to bind:', err);
    process.exit(1);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
