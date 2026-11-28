import {
  getAllPartners,
  getPartnerById,
  savePartner,
  updatePartnerById,
  deletePartnerById,
} from '../server/storage.ts';
import {
  verifyRequestAuth,
  isServerAdmin,
  sanitizeCargoPartnerInput,
  isValidPartnerId,
  applyCorsHeaders,
  applySecurityHeaders,
  checkRateLimit,
} from '../server/security.ts';

function parseBody(body: any) {
  if (!body) return {};
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > 65536) {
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
      if (!checkRateLimit(req, 'partners-read', 120)) {
        return res.status(429).json({ error: 'Too many requests. Please try again later.' });
      }
      const partners = await getAllPartners();
      return res.status(200).json(partners);
    }

    if (!checkRateLimit(req, 'partners-write', 30)) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }

    const authUser = await verifyRequestAuth(req.headers?.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!isServerAdmin(authUser)) {
      return res.status(403).json({ error: 'Forbidden: admin privileges required' });
    }

    const body = parseBody(req.body);

    if (req.method === 'POST') {
      const { partner, error } = sanitizeCargoPartnerInput(body);
      if (error || !partner) {
        return res.status(400).json({ error: error || 'Invalid cargo partner payload' });
      }
      const existing = await getPartnerById(partner.id);
      if (existing) {
        return res.status(409).json({ error: `A cargo partner with ID "${partner.id}" already exists` });
      }
      const saved = await savePartner(partner);
      return res.status(201).json(saved);
    }

    if (req.method === 'PUT' || req.method === 'PATCH') {
      const id = String(req.query?.id || body?.id || '').trim().toLowerCase();
      if (!isValidPartnerId(id)) {
        return res.status(400).json({ error: 'Valid partner ID is required' });
      }
      const existing = await getPartnerById(id);
      const { partner, error } = sanitizeCargoPartnerInput({ ...body, id }, existing);
      if (error || !partner) {
        return res.status(400).json({ error: error || 'Invalid cargo partner payload' });
      }
      const saved = await updatePartnerById(id, partner);
      return res.status(200).json(saved);
    }

    if (req.method === 'DELETE') {
      const id = String(req.query?.id || body?.id || '').trim().toLowerCase();
      if (!isValidPartnerId(id)) {
        return res.status(400).json({ error: 'Valid partner ID is required' });
      }
      const deleted = await deletePartnerById(id);
      if (!deleted) {
        return res.status(404).json({ error: 'Cargo partner not found' });
      }
      return res.status(200).json({ success: true, id });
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
