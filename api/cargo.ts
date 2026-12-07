import { applyCorsHeaders, applySecurityHeaders } from '../server/security.ts';
import {
  handleCargoChangePassword,
  handleCargoLogin,
  handleCargoMe,
  handleCargoRegister,
  handlePatchCargoMe,
} from '../server/cargoHandlers.ts';

function parseBody(body: any) {
  if (!body) return {};
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > 10 * 1024 * 1024) {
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
    const body =
      req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH'
        ? parseBody(req.body)
        : {};
    const action = String(req.query?.action || body?.action || '')
      .trim()
      .toLowerCase();

    if (action === 'register' && req.method === 'POST') {
      return handleCargoRegister(req, res, body);
    }

    if (action === 'login' && req.method === 'POST') {
      return handleCargoLogin(req, res, body);
    }

    if (action === 'me') {
      if (req.method === 'GET') {
        return handleCargoMe(req, res);
      }
      if (req.method === 'PATCH' || req.method === 'PUT') {
        return handlePatchCargoMe(req, res, body);
      }
    }

    if (action === 'change-password' && req.method === 'POST') {
      return handleCargoChangePassword(req, res, body);
    }

    return res.status(404).json({ error: 'Cargo endpoint not found' });
  } catch (err: any) {
    if (err?.message === 'PAYLOAD_TOO_LARGE') {
      return res.status(413).json({ error: 'Payload too large' });
    }
    if (err instanceof SyntaxError) {
      return res.status(400).json({ error: 'Invalid JSON request body' });
    }
    console.error('Cargo API error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
