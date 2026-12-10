// Local stand-in for an SMTP server, used only by scripts/test-integration.sh. Listens on 127.0.0.1,
// requires AUTH with the test credentials below, and writes each accepted message to SMTP_MOCK_DIR as
// <n>.json ({ from, to, data }). Never relays anything: messages stay on this machine.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const port = Number(process.env.SMTP_MOCK_PORT ?? 3195);
const dir = process.env.SMTP_MOCK_DIR;
const USER = process.env.SMTP_USER;
const PASS = process.env.SMTP_PASSWORD;
if (!dir || !USER || !PASS) throw new Error('SMTP_MOCK_DIR, SMTP_USER and SMTP_PASSWORD are required');
fs.mkdirSync(dir, { recursive: true });
let n = 0;

net.createServer((sock) => {
  let buf = '';
  let state = 'cmd';
  let authed = false;
  let from = null;
  let to = [];
  let data = [];
  const say = (s) => sock.write(s + '\r\n');
  say('220 smtp-mock.local ESMTP test');
  sock.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (state === 'data') {
        if (line === '.') {
          state = 'cmd';
          const file = path.join(dir, `${String(++n).padStart(4, '0')}-${Date.now()}.json`);
          fs.writeFileSync(file, JSON.stringify({ from, to, data: data.join('\r\n') }));
          data = []; to = []; from = null;
          say('250 2.0.0 Ok: queued');
        } else data.push(line.startsWith('..') ? line.slice(1) : line);
        continue;
      }
      const [verb, ...rest] = line.split(' ');
      const arg = rest.join(' ');
      switch (verb.toUpperCase()) {
        case 'EHLO': sock.write('250-smtp-mock.local\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n'); break;
        case 'AUTH': {
          const [mech, b64] = arg.split(' ');
          const parts = mech?.toUpperCase() === 'PLAIN' && b64 ? Buffer.from(b64, 'base64').toString('utf8').split('\0') : [];
          if (parts[1] === USER && parts[2] === PASS) { authed = true; say('235 2.7.0 Authentication successful'); }
          else say('535 5.7.8 Authentication credentials invalid');
          break;
        }
        case 'MAIL': if (!authed) { say('530 5.7.0 Authentication required'); break; } from = arg.replace(/^FROM:<|>.*$/gi, ''); say('250 Ok'); break;
        case 'RCPT': if (!from) { say('503 Need MAIL'); break; } to.push(arg.replace(/^TO:<|>.*$/gi, '')); say('250 Ok'); break;
        case 'DATA': if (!to.length) { say('503 Need RCPT'); break; } state = 'data'; say('354 End data with <CR><LF>.<CR><LF>'); break;
        case 'RSET': from = null; to = []; say('250 Ok'); break;
        case 'NOOP': say('250 Ok'); break;
        case 'QUIT': say('221 Bye'); sock.end(); break;
        default: say('502 Command not implemented');
      }
    }
  });
  sock.on('error', () => {});
}).listen(port, '127.0.0.1');
