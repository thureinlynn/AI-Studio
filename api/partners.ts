import { applyCorsHeaders, applySecurityHeaders } from '../server/security.ts';
import {
  handleCreatePartner,
  handleDeletePartner,
  handleGetPartners,
  handleUpdatePartner,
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
  applyCorsHeaders(req, res, 'GET, POST, PUT, PATCH, DELETE, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  try {
    if (req.method === 'GET') {
      return handleGetPartners(req, res);
    }

    const body =
      req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE'
        ? parseBody(req.body)
        : {};

    if (req.method === 'POST') {
      return handleCreatePartner(req, res, body);
    }

    if (req.method === 'PUT' || req.method === 'PATCH') {
      return handleUpdatePartner(req, res, body, req.query?.id);
    }

    if (req.method === 'DELETE') {
      return handleDeletePartner(req, res, body, req.query?.id);
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err: any) {
    if (err?.message === 'PAYLOAD_TOO_LARGE') {
      return res.status(413).json({ error: 'Payload too large' });
    }
    if (err instanceof SyntaxError) {
      return res.status(400).json({ error: 'Invalid JSON request body' });
    }
    console.error('Cargo partners API error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
