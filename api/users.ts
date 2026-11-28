import {
  getAllUsers,
  findUserById,
  findUserByEmail,
  saveUser,
  updateUserById,
  syncUserInfoToTrips,
  ensureBootstrapAdmin,
} from '../server/storage.ts';
import {
  EXCLUSIVE_ADMIN_EMAIL,
  verifyRequestAuth,
  isServerAdmin,
  sanitizeUserInput,
  sanitizeAdminUserUpdate,
  sanitizeUserForClient,
  sanitizeText,
  sanitizeHttpUrl,
  applyCorsHeaders,
  applySecurityHeaders,
  checkRateLimit,
} from '../server/security.ts';
import { hashAdminPassword, verifyAdminPassword, issueAdminSessionToken } from '../server/adminAuth.ts';

function parseBody(body: any) {
  if (!body) return {};
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > 32768) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    return JSON.parse(body);
  }
  return body;
}

export default async function handler(req: any, res: any) {
  applySecurityHeaders(req, res);
  applyCorsHeaders(req, res, 'GET, POST, PATCH, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  try {
    await ensureBootstrapAdmin();
    const body = req.method === 'POST' || req.method === 'PATCH' ? parseBody(req.body) : {};
    const action = req.query?.action || body?.action;

    // Dedicated server-verified admin credential login
    if (req.method === 'POST' && action === 'admin-login') {
      if (!checkRateLimit(req, 'admin-login', 10)) {
        return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
      }
      const email = sanitizeText(body?.email, 160).toLowerCase();
      const password = typeof body?.password === 'string' ? body.password : '';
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
      return res.status(200).json({ token, user: sanitizeUserForClient(account) });
    }

    if (!checkRateLimit(req, 'users-api', 45)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }

    const authUser = await verifyRequestAuth(req.headers?.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const storedCaller =
      (await findUserById(authUser.uid)) ||
      (authUser.email ? await findUserByEmail(authUser.email) : null);
    const isAdmin = isServerAdmin(authUser, storedCaller);

    if (req.method === 'GET') {
      if (req.query?.all === 'true') {
        if (!isAdmin) {
          return res.status(403).json({ error: 'Forbidden: admin privileges required' });
        }
        const all = await getAllUsers();
        return res.status(200).json(all.map(sanitizeUserForClient));
      }

      const profile = storedCaller;
      if (!profile || profile.id !== authUser.uid) {
        return res.status(404).json({ error: 'User profile not found' });
      }
      return res.status(200).json(sanitizeUserForClient(profile));
    }

    if (req.method === 'POST') {
      if (action === 'admin-create') {
        if (!isAdmin) {
          return res.status(403).json({ error: 'Forbidden: admin privileges required' });
        }
        const email = sanitizeText(body?.email, 160).toLowerCase();
        const name = sanitizeText(body?.name, 80);
        const password = typeof body?.password === 'string' ? body.password : '';
        const role: 'user' | 'admin' = email === EXCLUSIVE_ADMIN_EMAIL ? 'admin' : 'user';

        if (!email || !email.includes('@') || !name) {
          return res.status(400).json({ error: 'Valid name and email are required' });
        }
        if (password && password.length < 8) {
          return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }

        const existing = await findUserByEmail(email);
        const saved = await saveUser({
          id: existing?.id || sanitizeText(body?.id, 128) || `${role}-${Date.now()}`,
          email,
          name,
          role,
          bio: sanitizeText(body?.bio, 400) || existing?.bio || (role === 'admin' ? 'Platform Administrator' : 'Community traveler'),
          isVerified: true,
          avatarUrl: sanitizeHttpUrl(body?.avatarUrl, 512) || existing?.avatarUrl || '',
          authProvider: password ? 'admin_token' : existing?.authProvider || 'password',
          ...(password ? { passwordHash: hashAdminPassword(password) } : {}),
          contacts: existing?.contacts || {},
          languages: existing?.languages || ['English', 'Myanmar'],
          createdAt: existing?.createdAt || new Date().toISOString(),
        });
        return res.status(existing ? 200 : 201).json(sanitizeUserForClient(saved));
      }

      if (action === 'login') {
        let user = await findUserById(authUser.uid);
        if (!user) {
          const sanitized = sanitizeUserInput(body, authUser, { isAdmin });
          if (sanitized.error || !sanitized.user) {
            return res.status(400).json({ error: sanitized.error || 'Invalid user data' });
          }
          user = await saveUser(sanitized.user);
        } else if (isAdmin && user.role !== 'admin') {
          user = (await updateUserById(user.id, { ...user, role: 'admin' })) || user;
        } else if (!isAdmin && user.role === 'admin') {
          user = (await updateUserById(user.id, { ...user, role: 'user' })) || user;
        }
        return res.status(200).json(sanitizeUserForClient(user));
      }

      const { user, error } = sanitizeUserInput(body, authUser, { existingUser: storedCaller, isAdmin });
      if (error || !user) {
        return res.status(400).json({ error: error || 'Invalid user data' });
      }

      const saved = await saveUser(user);
      return res.status(201).json(sanitizeUserForClient(saved));
    }

    if (req.method === 'PATCH') {
      if (!isAdmin) {
        return res.status(403).json({ error: 'Forbidden: admin privileges required' });
      }
      const targetId = sanitizeText(req.query?.id || body?.id, 128);
      if (!targetId) {
        return res.status(400).json({ error: 'Target user ID is required' });
      }
      const existing = await findUserById(targetId);
      if (!existing) {
        return res.status(404).json({ error: 'User not found' });
      }
      const { user: sanitized, error } = sanitizeAdminUserUpdate(existing, body);
      if (error || !sanitized) {
        return res.status(400).json({ error: error || 'Invalid user update' });
      }
      const saved = await updateUserById(targetId, sanitized);
      let syncedTrips = 0;
      if (saved && body?.syncTrips === true) {
        syncedTrips = await syncUserInfoToTrips(saved);
      }
      return res.status(200).json({ user: saved ? sanitizeUserForClient(saved) : null, syncedTrips });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err: any) {
    if (err instanceof SyntaxError) {
      return res.status(400).json({ error: 'Invalid JSON request body' });
    }
    if (err?.message === 'PAYLOAD_TOO_LARGE') {
      return res.status(413).json({ error: 'Payload too large' });
    }
    console.error('API Error in /api/users:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
