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
  getAllCargoCredentials,
  findCargoCredentialByEmail,
  findCargoCredentialByPartnerId,
  upsertCargoCredential,
} from './server/storage.ts';
import {
  EXCLUSIVE_ADMIN_EMAIL,
  verifyRequestAuth,
  isServerAdmin,
  sanitizeTripInput,
  sanitizeTripUpdate,
  sanitizeUserInput,
  sanitizeAdminUserUpdate,
  sanitizeUserForClient,
  sanitizeCargoPartnerInput,
  sanitizeCargoPartnerForPublic,
  sanitizeCargoPartnerOwnerUpdate,
  sanitizeCargoRegistrationInput,
  isValidPartnerId,
  sanitizeText,
  sanitizeHttpUrl,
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
  issueCargoSessionToken,
  issueUserSessionToken,
} from './server/adminAuth.ts';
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
  app.get('/api/admin/session', async (req, res) => {
    if (!checkRateLimit(req, 'admin-read', 60)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const { storedCaller, isAdmin } = await resolveCallerAdmin(authUser);
      if (!isAdmin) {
        return res.status(401).json({ error: 'Invalid or expired admin session' });
      }
      return res.json({
        authenticated: true,
        user: storedCaller ? sanitizeUserForClient(storedCaller) : null,
      });
    } catch (err) {
      console.error('Error checking admin session:', err);
      return res.status(500).json({ error: 'Failed to verify admin session' });
    }
  });

  app.post('/api/admin/login', async (req, res) => {
    if (!checkRateLimit(req, 'admin-login', 10)) {
      return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
    }
    try {
      const email = sanitizeText(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const account = await findUserByEmail(email);
      if (
        email !== EXCLUSIVE_ADMIN_EMAIL ||
        !account ||
        account.role !== 'admin' ||
        !account.passwordHash ||
        !verifyAdminPassword(password, account.passwordHash)
      ) {
        return res.status(401).json({ error: 'Invalid admin credentials' });
      }

      const token = issueAdminSessionToken({
        uid: account.id,
        email: account.email,
        name: account.name,
      });

      return res.json({
        token,
        user: sanitizeUserForClient(account),
      });
    } catch (err) {
      console.error('Error in admin login:', err);
      return res.status(500).json({ error: 'Failed to sign in' });
    }
  });

  app.get('/api/admin/users', async (req, res) => {
    if (!checkRateLimit(req, 'admin-read', 60)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const { isAdmin } = await resolveCallerAdmin(authUser);
      if (!isAdmin) {
        return res.status(403).json({ error: 'Forbidden: admin privileges required' });
      }

      const users = await getAllUsers();
      return res.json(users.map(sanitizeUserForClient));
    } catch (err) {
      console.error('Error listing users for admin:', err);
      return res.status(500).json({ error: 'Failed to list users' });
    }
  });

  app.post('/api/admin/users', async (req, res) => {
    if (!checkRateLimit(req, 'admin-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const { isAdmin } = await resolveCallerAdmin(authUser);
      if (!isAdmin) {
        return res.status(403).json({ error: 'Forbidden: admin privileges required' });
      }

      const email = sanitizeText(req.body?.email, 160).toLowerCase();
      const name = sanitizeText(req.body?.name, 80);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const role: 'admin' | 'user' = email === EXCLUSIVE_ADMIN_EMAIL ? 'admin' : 'user';

      if (!email || !email.includes('@')) {
        return res.status(400).json({ error: 'Valid email address is required' });
      }
      if (!name) {
        return res.status(400).json({ error: 'Account name is required' });
      }
      if (password && password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters' });
      }

      const existing = await findUserByEmail(email);
      if (!existing && !password && !req.body?.id) {
        return res.status(400).json({ error: 'Password (min 8 characters) is required for a new credentialed account' });
      }

      const rawContacts = req.body?.contacts && typeof req.body.contacts === 'object' ? req.body.contacts : {};
      const nowIso = new Date().toISOString();
      const newOrUpdated = await saveUser({
        id: existing?.id || sanitizeText(req.body?.id, 128) || `${role}-${Date.now()}`,
        email,
        name,
        role,
        bio: sanitizeText(req.body?.bio, 400) || existing?.bio || (role === 'admin' ? 'Platform Administrator' : 'Community traveler'),
        isVerified: true,
        avatarUrl: sanitizeHttpUrl(req.body?.avatarUrl, 512) || existing?.avatarUrl || '',
        authProvider: password ? 'admin_token' : existing?.authProvider || 'password',
        ...(password ? { passwordHash: hashAdminPassword(password) } : {}),
        contacts: {
          whatsapp: sanitizeText(rawContacts.whatsapp, 40) || existing?.contacts?.whatsapp || '',
          viber: sanitizeText(rawContacts.viber, 40) || existing?.contacts?.viber || '',
          telegram: sanitizeText(rawContacts.telegram, 64) || existing?.contacts?.telegram || '',
          facebook: sanitizeText(rawContacts.facebook, 200) || existing?.contacts?.facebook || '',
          phone: sanitizeText(rawContacts.phone, 40) || existing?.contacts?.phone || '',
          preferred: existing?.contacts?.preferred || 'whatsapp',
        },
        languages: Array.isArray(req.body?.languages)
          ? req.body.languages.slice(0, 10).map((l: unknown) => sanitizeText(l, 40)).filter(Boolean)
          : existing?.languages || ['English', 'Myanmar'],
        createdAt: existing?.createdAt || nowIso,
        memberSince: existing?.memberSince || new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      });

      return res.status(existing ? 200 : 201).json(sanitizeUserForClient(newOrUpdated));
    } catch (err) {
      console.error('Error creating/updating admin account:', err);
      return res.status(500).json({ error: 'Failed to save account' });
    }
  });

  const handleAdminPatchUser = async (req: any, res: any) => {
    if (!checkRateLimit(req, 'admin-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const { isAdmin } = await resolveCallerAdmin(authUser);
      if (!isAdmin) {
        return res.status(403).json({ error: 'Forbidden: admin privileges required' });
      }

      const targetId = sanitizeText(req.params.id || req.query.id || req.body?.id, 128);
      if (!targetId) {
        return res.status(400).json({ error: 'Target user ID is required' });
      }

      let existing = await findUserById(targetId);
      if (!existing && typeof req.body?.email === 'string' && req.body.email.trim()) {
        // Seed user record in server storage if user originated in Firestore
        const seeded = await saveUser({
          id: targetId,
          email: sanitizeText(req.body.email, 160).toLowerCase(),
          name: sanitizeText(req.body.name, 80) || 'Traveler',
          role: 'user',
          bio: sanitizeText(req.body.bio, 400),
          contacts: {},
          languages: ['English', 'Myanmar'],
          createdAt: new Date().toISOString(),
        });
        existing = seeded;
      }

      if (!existing) {
        return res.status(404).json({ error: 'User not found' });
      }

      const { user: sanitized, error } = sanitizeAdminUserUpdate(existing, req.body);
      if (error || !sanitized) {
        return res.status(400).json({ error: error || 'Invalid user update' });
      }

      if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
        if (req.body.password.length < 8) {
          return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }
        sanitized.passwordHash = hashAdminPassword(req.body.password);
      }

      const saved = await updateUserById(targetId, sanitized);
      if (!saved) {
        return res.status(404).json({ error: 'User not found' });
      }

      let syncedTrips = 0;
      if (req.body?.syncTrips === true) {
        syncedTrips = await syncUserInfoToTrips(saved);
      }

      return res.json({
        user: sanitizeUserForClient(saved),
        syncedTrips,
      });
    } catch (err) {
      console.error('Error updating user as admin:', err);
      return res.status(500).json({ error: 'Failed to update user' });
    }
  };

  app.patch('/api/admin/users/:id', handleAdminPatchUser);
  app.patch('/api/admin/users', handleAdminPatchUser);

  // API Routes: Cargo Services (Public read, Admin OR Owner write with Cargo Partner subscription gating)
  const buildCargoUserPayload = (partner: NonNullable<Awaited<ReturnType<typeof getPartnerById>>>, email: string) => ({
    id: `cargo-${partner.id}`,
    name: partner.shortName || partner.name,
    email,
    avatarUrl: partner.logoUrl || '/ads/khint-power-logo.jpg',
    bio: partner.tagline || partner.description,
    isVerified: partner.subscriptionTier === 'cargo_partner',
    authProvider: 'cargo_token' as const,
    role: 'cargo' as const,
    cargoPartnerId: partner.id,
    contacts: {
      whatsapp: partner.contacts?.whatsapp?.[0]?.value || '',
      viber: partner.contacts?.viber?.[0]?.value || '',
      facebook: partner.contacts?.facebook?.[0]?.url || '',
      phone: partner.contacts?.phones?.[0]?.number || '',
      preferred: 'whatsapp' as const,
    },
    createdAt: partner.createdAt || new Date().toISOString(),
    memberSince: (partner.createdAt || new Date().toISOString()).slice(0, 10),
  });

  app.get('/api/partners', async (req, res) => {
    if (!checkRateLimit(req, 'partners-read', 120)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const [partners, creds] = await Promise.all([getAllPartners(), getAllCargoCredentials()]);
      const credPartnerIds = new Set(creds.map((c) => c.partnerId.toLowerCase()));
      return res.json(
        partners.map((p) => ({
          ...sanitizeCargoPartnerForPublic(p),
          hasAccount: credPartnerIds.has(p.id.toLowerCase()),
        }))
      );
    } catch (err) {
      console.error('Error fetching cargo services:', err);
      return res.status(500).json({ error: 'Failed to fetch cargo services' });
    }
  });

  // Cargo Service Email/Password Registration (no social login)
  app.post('/api/cargo/register', async (req, res) => {
    if (!checkRateLimit(req, 'cargo-register', 15)) {
      return res.status(429).json({ error: 'Too many registration attempts. Please try again later.' });
    }
    try {
      const { email, password, partner, error } = sanitizeCargoRegistrationInput(req.body);
      if (error || !email || !password || !partner) {
        return res.status(400).json({ error: error || 'Invalid registration payload' });
      }

      const existingCred = await findCargoCredentialByEmail(email);
      if (existingCred) {
        return res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
      }

      const allPartners = await getAllPartners();
      const existingIds = new Set(allPartners.filter((p) => !p.isDeleted).map((p) => p.id.toLowerCase()));
      if (existingIds.has(partner.id.toLowerCase())) {
        let suffix = 2;
        const base = partner.id.slice(0, 54);
        while (existingIds.has(`${base}-${suffix}`)) {
          suffix += 1;
        }
        partner.id = `${base}-${suffix}`;
      }

      const savedPartner = await savePartner({
        ...partner,
        subscriptionTier: 'free',
        freightModes: [],
        isDeleted: false,
      });

      const credResult = await upsertCargoCredential({
        partnerId: savedPartner.id,
        email,
        passwordHash: hashAdminPassword(password),
      });
      if (credResult.error || !credResult.credential) {
        return res.status(credResult.status || 400).json({ error: credResult.error || 'Failed to save credentials' });
      }

      const user = buildCargoUserPayload(savedPartner, email);
      const token = issueCargoSessionToken({
        uid: user.id,
        email,
        name: user.name,
        cargoPartnerId: savedPartner.id,
      });

      return res.status(201).json({
        token,
        user,
        partner: { ...sanitizeCargoPartnerForPublic(savedPartner), accountEmail: email, hasAccount: true },
      });
    } catch (err) {
      console.error('Error registering cargo service:', err);
      return res.status(500).json({ error: 'Failed to create cargo service account' });
    }
  });

  // Cargo Service Email/Password Login (no social login)
  app.post('/api/cargo/login', async (req, res) => {
    if (!checkRateLimit(req, 'cargo-login', 20)) {
      return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
    }
    try {
      const email = sanitizeText(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const cred = await findCargoCredentialByEmail(email);
      if (!cred || !verifyAdminPassword(password, cred.passwordHash)) {
        return res.status(401).json({ error: 'Invalid cargo service email or password' });
      }

      const partner = await getPartnerById(cred.partnerId);
      if (!partner || partner.isDeleted) {
        return res.status(404).json({ error: 'Cargo service profile not found or inactive' });
      }

      const user = buildCargoUserPayload(partner, cred.email);
      const token = issueCargoSessionToken({
        uid: user.id,
        email: cred.email,
        name: user.name,
        cargoPartnerId: partner.id,
      });

      return res.json({
        token,
        user,
        partner: { ...sanitizeCargoPartnerForPublic(partner), accountEmail: cred.email, hasAccount: true },
      });
    } catch (err) {
      console.error('Error signing into cargo service:', err);
      return res.status(500).json({ error: 'Failed to sign in' });
    }
  });

  // Authenticated Cargo Service self-profile fetch & update
  app.get('/api/cargo/me', async (req, res) => {
    if (!checkRateLimit(req, 'cargo-read', 60)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser || !authUser.isCargoSession || !authUser.cargoPartnerId) {
        return res.status(401).json({ error: 'Cargo service authentication required' });
      }
      const partner = await getPartnerById(authUser.cargoPartnerId);
      if (!partner || partner.isDeleted) {
        return res.status(404).json({ error: 'Cargo service profile not found' });
      }
      const cred = await findCargoCredentialByPartnerId(partner.id);
      const accountEmail = cred?.email || authUser.email || '';
      return res.json({
        user: buildCargoUserPayload(partner, accountEmail),
        partner: { ...sanitizeCargoPartnerForPublic(partner), accountEmail, hasAccount: true },
      });
    } catch (err) {
      console.error('Error loading cargo profile:', err);
      return res.status(500).json({ error: 'Failed to load cargo service profile' });
    }
  });

  const handlePatchCargoMe = async (req: any, res: any) => {
    if (!checkRateLimit(req, 'cargo-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser || !authUser.isCargoSession || !authUser.cargoPartnerId) {
        return res.status(401).json({ error: 'Cargo service authentication required' });
      }
      const existing = await getPartnerById(authUser.cargoPartnerId);
      if (!existing || existing.isDeleted) {
        return res.status(404).json({ error: 'Cargo service profile not found' });
      }

      const { partner, error, statusCode } = sanitizeCargoPartnerOwnerUpdate(existing, req.body);
      if (error || !partner) {
        return res.status(statusCode || 400).json({ error: error || 'Invalid cargo service update payload' });
      }

      const saved = await updatePartnerById(existing.id, partner);
      if (!saved) {
        return res.status(404).json({ error: 'Cargo service profile not found' });
      }

      const cred = await findCargoCredentialByPartnerId(saved.id);
      const accountEmail = cred?.email || authUser.email || '';
      return res.json({
        user: buildCargoUserPayload(saved, accountEmail),
        partner: { ...sanitizeCargoPartnerForPublic(saved), accountEmail, hasAccount: true },
      });
    } catch (err) {
      console.error('Error updating own cargo service:', err);
      return res.status(500).json({ error: 'Failed to update cargo service profile' });
    }
  };

  app.patch('/api/cargo/me', handlePatchCargoMe);
  app.put('/api/cargo/me', handlePatchCargoMe);

  app.post('/api/cargo/change-password', async (req, res) => {
    if (!checkRateLimit(req, 'cargo-write', 15)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser || !authUser.isCargoSession || !authUser.cargoPartnerId) {
        return res.status(401).json({ error: 'Cargo service authentication required' });
      }

      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ error: 'Current password and new password are required' });
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        return res.status(400).json({ error: 'New password must be between 8 and 128 characters' });
      }

      const cred = await findCargoCredentialByPartnerId(authUser.cargoPartnerId);
      if (!cred || !verifyAdminPassword(currentPassword, cred.passwordHash)) {
        return res.status(401).json({ error: 'Incorrect current password' });
      }

      const result = await upsertCargoCredential({
        partnerId: cred.partnerId,
        email: cred.email,
        passwordHash: hashAdminPassword(newPassword),
      });
      if (result.error) {
        return res.status(result.status || 400).json({ error: result.error });
      }
      return res.json({ success: true });
    } catch (err) {
      console.error('Error updating cargo password:', err);
      return res.status(500).json({ error: 'Failed to update password' });
    }
  });

  // Admin: View Cargo Credential Summaries & Manage Each Cargo Service Login / Subscription
  app.get('/api/admin/cargo-credentials', async (req, res) => {
    if (!checkRateLimit(req, 'admin-read', 60)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const { isAdmin } = await resolveCallerAdmin(authUser);
      if (!isAdmin) {
        return res.status(403).json({ error: 'Forbidden: admin privileges required' });
      }

      const creds = await getAllCargoCredentials();
      return res.json(
        creds.map((c) => ({
          partnerId: c.partnerId,
          email: c.email,
          hasPassword: Boolean(c.passwordHash),
          updatedAt: c.updatedAt,
        }))
      );
    } catch (err) {
      console.error('Error listing cargo credentials:', err);
      return res.status(500).json({ error: 'Failed to fetch cargo credentials' });
    }
  });

  app.put('/api/admin/partners/:id/credentials', async (req, res) => {
    if (!checkRateLimit(req, 'admin-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const { isAdmin } = await resolveCallerAdmin(authUser);
      if (!isAdmin) {
        return res.status(403).json({ error: 'Forbidden: admin privileges required' });
      }

      const id = String(req.params.id || '').trim().toLowerCase();
      if (!isValidPartnerId(id)) {
        return res.status(400).json({ error: 'Valid cargo service ID is required' });
      }

      let partner = await getPartnerById(id);
      if (!partner && req.body?.partnerSnapshot && typeof req.body.partnerSnapshot === 'object') {
        const snapshotRes = sanitizeCargoPartnerInput({
          ...(req.body.partnerSnapshot as Record<string, unknown>),
          id,
        });
        if (snapshotRes.partner && !snapshotRes.error) {
          partner = await savePartner(snapshotRes.partner);
        }
      }
      if (!partner || partner.isDeleted) {
        return res.status(404).json({ error: 'Cargo service not found' });
      }

      const rawEmail = req.body?.email !== undefined ? sanitizeText(req.body.email, 160).toLowerCase() : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      const existingCred = await findCargoCredentialByPartnerId(id);

      const requestedTier =
        req.body?.subscriptionTier === 'cargo_partner' || req.body?.subscriptionTier === 'free'
          ? req.body.subscriptionTier
          : partner.subscriptionTier === 'cargo_partner'
          ? 'cargo_partner'
          : 'free';

      // Validate credentials BEFORE mutating partner tier so failed email/password validation never leaves partial state
      let validatedTargetEmail = '';
      if (rawEmail || rawPassword || existingCred) {
        validatedTargetEmail = rawEmail || existingCred?.email || '';
        if (!validatedTargetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(validatedTargetEmail)) {
          return res.status(400).json({ error: 'Valid login email address is required' });
        }
        if (validatedTargetEmail === EXCLUSIVE_ADMIN_EMAIL) {
          return res.status(400).json({ error: 'Admin email cannot be assigned to a Cargo Service login' });
        }
        if (rawPassword && (rawPassword.length < 8 || rawPassword.length > 128)) {
          return res.status(400).json({ error: 'Password must be between 8 and 128 characters' });
        }
        if (!rawPassword && !existingCred?.passwordHash) {
          return res.status(400).json({ error: 'Password (min 8 characters) is required when creating new login credentials' });
        }
      }

      let credentialSummary = existingCred
        ? {
            partnerId: existingCred.partnerId,
            email: existingCred.email,
            hasPassword: Boolean(existingCred.passwordHash),
            updatedAt: existingCred.updatedAt,
          }
        : null;

      if (validatedTargetEmail) {
        const credRes = await upsertCargoCredential({
          partnerId: id,
          email: validatedTargetEmail,
          ...(rawPassword ? { passwordHash: hashAdminPassword(rawPassword) } : {}),
        });
        if (credRes.error || !credRes.credential) {
          return res.status(credRes.status || 400).json({ error: credRes.error || 'Failed to save cargo credentials' });
        }
        credentialSummary = {
          partnerId: credRes.credential.partnerId,
          email: credRes.credential.email,
          hasPassword: Boolean(credRes.credential.passwordHash),
          updatedAt: credRes.credential.updatedAt,
        };
      }

      const nowIso = new Date().toISOString();
      const updatedPartner =
        (await updatePartnerById(id, {
          ...partner,
          subscriptionTier: requestedTier,
          updatedAt: nowIso,
        })) || {
          ...partner,
          subscriptionTier: requestedTier,
          updatedAt: nowIso,
        };

      return res.json({
        credentialSummary,
        partner: {
          ...sanitizeCargoPartnerForPublic(updatedPartner),
          ...(credentialSummary?.email
            ? { accountEmail: credentialSummary.email, hasAccount: Boolean(credentialSummary.hasPassword) }
            : {}),
        },
      });
    } catch (err) {
      console.error('Error saving admin cargo credentials:', err);
      return res.status(500).json({ error: 'Failed to save cargo login credentials' });
    }
  });

  app.post('/api/partners', async (req, res) => {
    if (!checkRateLimit(req, 'partners-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const { isAdmin } = await resolveCallerAdmin(authUser);
      if (!isAdmin) {
        return res.status(403).json({ error: 'Forbidden: admin privileges required' });
      }

      const { partner, error } = sanitizeCargoPartnerInput(req.body);
      if (error || !partner) {
        return res.status(400).json({ error: error || 'Invalid cargo service payload' });
      }

      const explicitIdProvided = typeof req.body?.id === 'string' && req.body.id.trim().length > 0;
      const allPartners = await getAllPartners();
      const existing = allPartners.find((p) => p.id.toLowerCase() === partner.id.toLowerCase()) || null;
      if (existing && !existing.isDeleted) {
        if (explicitIdProvided) {
          return res.status(409).json({ error: `A cargo service with ID "${partner.id}" already exists` });
        }
        const existingIds = new Set(allPartners.filter((p) => !p.isDeleted).map((p) => p.id.toLowerCase()));
        let suffix = 2;
        const base = partner.id.slice(0, 54);
        while (existingIds.has(`${base}-${suffix}`)) {
          suffix += 1;
        }
        partner.id = `${base}-${suffix}`;
      }

      const accountEmail = req.body?.accountEmail ? sanitizeText(req.body.accountEmail, 160).toLowerCase() : '';
      const accountPassword = typeof req.body?.accountPassword === 'string' ? req.body.accountPassword : '';
      if (accountEmail || accountPassword) {
        if (!accountEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(accountEmail) || accountEmail === EXCLUSIVE_ADMIN_EMAIL) {
          return res.status(400).json({ error: 'Valid non-admin cargo login email is required' });
        }
        if (!accountPassword || accountPassword.length < 8 || accountPassword.length > 128) {
          return res.status(400).json({ error: 'Cargo login password must be between 8 and 128 characters' });
        }
        const dup = await findCargoCredentialByEmail(accountEmail);
        if (dup) {
          return res.status(409).json({ error: 'That login email is already assigned to another Cargo Service' });
        }
      }

      const saved = await savePartner(partner);
      let credentialSummary: {
        partnerId: string;
        email: string;
        hasPassword: boolean;
        updatedAt?: string;
      } | null = null;
      if (accountEmail && accountPassword) {
        const credRes = await upsertCargoCredential({
          partnerId: saved.id,
          email: accountEmail,
          passwordHash: hashAdminPassword(accountPassword),
        });
        if (credRes.credential) {
          credentialSummary = {
            partnerId: credRes.credential.partnerId,
            email: credRes.credential.email,
            hasPassword: Boolean(credRes.credential.passwordHash),
            updatedAt: credRes.credential.updatedAt,
          };
        }
      }
      return res.status(201).json({
        partner: {
          ...sanitizeCargoPartnerForPublic(saved),
          ...(credentialSummary
            ? { accountEmail: credentialSummary.email, hasAccount: Boolean(credentialSummary.hasPassword) }
            : {}),
        },
        credentialSummary,
      });
    } catch (err) {
      console.error('Error creating cargo service:', err);
      return res.status(500).json({ error: 'Failed to create cargo service' });
    }
  });

  const handlePatchPartner = async (req: any, res: any) => {
    if (!checkRateLimit(req, 'partners-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const { isAdmin } = await resolveCallerAdmin(authUser);
      const id = String(req.params.id || req.query.id || req.body?.id || '').trim().toLowerCase();
      if (!isValidPartnerId(id)) {
        return res.status(400).json({ error: 'Valid cargo service ID is required' });
      }

      const isCargoOwner = Boolean(authUser.isCargoSession && authUser.cargoPartnerId === id);
      if (!isAdmin && !isCargoOwner) {
        return res.status(403).json({ error: 'Forbidden: you do not have permission to edit this cargo service' });
      }

      const existing = await getPartnerById(id);

      if (!isAdmin && isCargoOwner) {
        if (!existing || existing.isDeleted) {
          return res.status(404).json({ error: 'Cargo service not found' });
        }
        const ownerRes = sanitizeCargoPartnerOwnerUpdate(existing, req.body);
        if (ownerRes.error || !ownerRes.partner) {
          return res.status(ownerRes.statusCode || 400).json({ error: ownerRes.error || 'Invalid cargo service payload' });
        }
        const saved = await updatePartnerById(id, ownerRes.partner);
        const cred = await findCargoCredentialByPartnerId(id);
        return res.json({
          ...sanitizeCargoPartnerForPublic(saved!),
          ...(cred ? { accountEmail: cred.email, hasAccount: Boolean(cred.passwordHash) } : {}),
        });
      }

      const { partner, error } = sanitizeCargoPartnerInput(
        { ...(req.body || {}), id },
        existing
      );
      if (error || !partner) {
        return res.status(400).json({ error: error || 'Invalid cargo service payload' });
      }

      const saved = await updatePartnerById(id, partner);
      const cred = await findCargoCredentialByPartnerId(id);
      return res.json({
        ...sanitizeCargoPartnerForPublic(saved!),
        ...(cred ? { accountEmail: cred.email, hasAccount: Boolean(cred.passwordHash) } : {}),
      });
    } catch (err) {
      console.error('Error updating cargo service:', err);
      return res.status(500).json({ error: 'Failed to update cargo service' });
    }
  };

  app.patch('/api/partners/:id', handlePatchPartner);
  app.patch('/api/partners', handlePatchPartner);
  app.put('/api/partners/:id', handlePatchPartner);
  app.put('/api/partners', handlePatchPartner);

  const handleDeletePartner = async (req: any, res: any) => {
    if (!checkRateLimit(req, 'partners-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    try {
      const authUser = await verifyRequestAuth(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const { isAdmin } = await resolveCallerAdmin(authUser);
      if (!isAdmin) {
        return res.status(403).json({ error: 'Forbidden: admin privileges required' });
      }

      const id = String(req.params.id || req.query.id || req.body?.id || '').trim().toLowerCase();
      if (!isValidPartnerId(id)) {
        return res.status(400).json({ error: 'Valid cargo service ID is required' });
      }

      const deleted = await deletePartnerById(id);
      if (!deleted) {
        return res.status(404).json({ error: 'Cargo service not found' });
      }
      return res.json({ success: true, id });
    } catch (err) {
      console.error('Error deleting cargo service:', err);
      return res.status(500).json({ error: 'Failed to delete cargo service' });
    }
  };

  app.delete('/api/partners/:id', handleDeletePartner);
  app.delete('/api/partners', handleDeletePartner);

  // Explicit JSON 404 for unknown API endpoints before SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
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
