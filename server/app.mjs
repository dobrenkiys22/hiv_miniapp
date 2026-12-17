import { resolveAccess } from './access.mjs';
import { createServer } from 'node:http';
import { telegramIdentity } from './telegram.mjs';

export function createApp(getVerifiedToken, grants) {
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    const reply = (status, ok = false) => {
      res.writeHead(status);
      res.end(JSON.stringify({ok}));
    };
    if (req.url === '/health' && req.method === 'GET') return reply(200,true);
    const token = getVerifiedToken();
    if (req.url === '/ready' && req.method === 'GET') return reply(token ? 200 : 503, !!token);
    if (!['/telegram/verify','/telegram/access'].includes(req.url)) return reply(404);
    if (req.headers.origin !== 'https://dobrenkiys22.github.io') return reply(403);
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    if (req.method !== 'POST') return reply(405);
    if (!token) return reply(503);
    if (req.headers['content-type']?.split(';')[0] !== 'text/plain') return reply(415);
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16384) return reply(413);
        chunks.push(chunk);
      }
      const id = telegramIdentity(Buffer.concat(chunks).toString('utf8'), token);
      if (!id) return reply(401);
      if (req.url === '/telegram/verify') return reply(200,true);
      const access = resolveAccess(id, token, grants);
      res.writeHead(200);
      return res.end(JSON.stringify(access));
    } catch { return reply(400); }
  });
}
