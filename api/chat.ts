import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleChatRequest } from '../server/chatHandler.ts';
import { applyCorsHeaders, applySecurityHeaders } from '../server/security.ts';

function parseBody(body: unknown): unknown {
  if (!body) return {};
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > 65536) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    return JSON.parse(body) as unknown;
  }
  return body;
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<VercelResponse | void> {
  applySecurityHeaders(req, res);
  applyCorsHeaders(req, res, 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = parseBody(req.body);
    await handleChatRequest(req, res, body);
  } catch (err: unknown) {
    if (err instanceof SyntaxError) {
      return res.status(400).json({ error: 'Invalid JSON request body' });
    }
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      return res.status(413).json({ error: 'Payload too large' });
    }
    console.error('API Error in /api/chat:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
