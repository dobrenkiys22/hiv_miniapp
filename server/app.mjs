import { createServer } from 'node:http';
import { telegramIdentity } from './telegram.mjs';

export function createApp(getVerifiedToken, service, calendar) {
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    const reply = (status, ok = false) => {
      res.writeHead(status);
      res.end(JSON.stringify({ok}));
    };
    if (req.url === '/health' && req.method === 'GET') {
      const commit = process.env.RENDER_GIT_COMMIT;
      if (/^[a-f0-9]{40}$/i.test(commit)) res.setHeader('X-Release', commit.slice(0,12));
      return reply(200,true);
    }
    const token = getVerifiedToken();
    if (req.url === '/ready' && req.method === 'GET') return reply(token ? 200 : 503, !!token);
    const hook = req.url === '/telegram/update';
    if (hook) {
      if (!calendar?.accepts(req.headers['x-telegram-bot-api-secret-token'])) return reply(403);
      if (req.method !== 'POST') return reply(405);
      try {
        const chunks=[];
        let size=0;
        for await(const chunk of req){
          if ((size+=chunk.length)>131072) return reply(413);
          chunks.push(chunk);
        }
        const outcome=await calendar.receive(JSON.parse(Buffer.concat(chunks).toString()));
        if(outcome)console.info('Calendar import',outcome);
        return reply(200,true);
      } catch {console.warn('Calendar import unavailable');return reply(503);}
    }
    if (!['/calendar','/telegram/verify','/telegram/access','/telegram/bind','/pilot/action'].includes(req.url)) return reply(404);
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
      const raw = Buffer.concat(chunks).toString('utf8');
      if (req.url === '/calendar') {
        const result=await calendar?.admin(JSON.parse(raw));
        if(!result)return reply(403);
        res.writeHead(200);
        return res.end(JSON.stringify(result));
      }
      let body;
      if (req.url === '/telegram/bind' || req.url === '/pilot/action') {
        try { body = JSON.parse(raw); } catch { return reply(400); }
        if (!body || typeof body !== 'object') return reply(400);
      }
      let result;
      if (req.url === '/pilot/action') {
        result = await service.action(body.session, body.command);
      } else {
        const id = telegramIdentity(body ? body.initData : raw, token);
        if (!id) return reply(401);
        if (req.url === '/telegram/verify') return reply(200,true);
        if (body && typeof body.pin !== 'string') return reply(400);
        result = await service.access(id, body?.pin);
      }
      if (result.error === 'retry') return reply(503);
      res.writeHead(200);
      return res.end(JSON.stringify(result));
    } catch { return reply(503); }
  });
}
