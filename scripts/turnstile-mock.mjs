// Local stand-in for Cloudflare's Turnstile Siteverify API, used only by scripts/test-integration.sh.
// Mirrors Cloudflare's published testing behaviour: the "always passes" test secret accepts the dummy
// token XXXX.DUMMY.TOKEN.XXXX; any other token or secret is rejected. Never contacts Cloudflare.
import http from 'node:http';

const PASS_SECRET = '1x0000000000000000000000000000000AA';
const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const port = Number(process.env.TURNSTILE_MOCK_PORT ?? 3196);

http.createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/siteverify') { res.writeHead(404).end(); return; }
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const f = new URLSearchParams(raw);
    const codes = [];
    if (f.get('secret') !== PASS_SECRET) codes.push('invalid-input-secret');
    if (!f.get('response')) codes.push('missing-input-response');
    else if (f.get('response') !== DUMMY_TOKEN) codes.push('invalid-input-response');
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ success: codes.length === 0, 'error-codes': codes, hostname: 'localhost' }));
  });
}).listen(port, '127.0.0.1');
