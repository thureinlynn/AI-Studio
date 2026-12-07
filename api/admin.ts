import { ensureBootstrapAdmin } from '../server/storage.ts';
import { applyCorsHeaders, applySecurityHeaders } from '../server/security.ts';
import {
  handleAdminGetCargoCredentials,
  handleAdminGetUsers,
  handleAdminLogin,
  handleAdminPatchUser,
  handleAdminPostUser,
  handleAdminPutPartnerCredentials,
  handleAdminSession,
} from '../server/adminHandlers.ts';

function parseBody(body: any) {
  if (!body) return {};
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > 4 * 1024 * 1024) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    return JSON.parse(body);
  }
  return body;
}

export default async function handler(req: any, res: any) {
  applySecurityHeaders(req, res);
  applyCorsHeaders(req, res, 'GET, POST, PUT, PATCH, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  try {
    await ensureBootstrapAdmin();
    const body =
      req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH'
        ? parseBody(req.body)
        : {};
    const action = String(req.query?.action || body?.action || '')
      .trim()
      .toLowerCase();

    if (action === 'session' && req.method === 'GET') {
      return handleAdminSession(req, res);
    }

    if (action === 'login' && req.method === 'POST') {
      return handleAdminLogin(req, res, body);
    }

    if (action === 'users') {
      if (req.method === 'GET') {
        return handleAdminGetUsers(req, res);
      }
      if (req.method === 'POST') {
        return handleAdminPostUser(req, res, body);
      }
      if (req.method === 'PATCH' || req.method === 'PUT') {
        return handleAdminPatchUser(req, res, body, req.query?.id);
      }
    }

    if (action === 'cargo-credentials' && req.method === 'GET') {
      return handleAdminGetCargoCredentials(req, res);
    }

    if (action === 'partner-credentials' && (req.method === 'PUT' || req.method === 'PATCH' || req.method === 'POST')) {
      return handleAdminPutPartnerCredentials(req, res, body, req.query?.id);
    }

    return res.status(404).json({ error: 'Admin endpoint not found' });
  } catch (err: any) {
    if (err?.message === 'PAYLOAD_TOO_LARGE') {
      return res.status(413).json({ error: 'Payload too large' });
    }
    if (err instanceof SyntaxError) {
      return res.status(400).json({ error: 'Invalid JSON request body' });
    }
    console.error('Admin API error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
