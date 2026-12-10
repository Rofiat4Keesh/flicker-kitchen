import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { after, before, describe, test } from 'node:test';
import { buildMessage, sendSmtp, smtpPublicSummary, smtpStatus, type SmtpConfig } from '@flicker/db/smtp';
import { adminRecipients, esc, layout, safeError } from '@flicker/db/email';

const base = { SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_FROM_EMAIL: 'orders@qch.fyi' };

describe('SMTP configuration', () => {
  test('off until host, port and sender are set; validates every value', () => {
    assert.equal(smtpStatus({}).enabled, false);
    assert.equal(smtpStatus({ ...base, SMTP_HOST: '' }).enabled, false);
    assert.equal(smtpStatus({ ...base, SMTP_PORT: '99999' }).enabled, false);
    assert.equal(smtpStatus({ ...base, SMTP_FROM_EMAIL: 'not-an-email' }).enabled, false);
    assert.equal(smtpStatus({ ...base, SMTP_REPLY_TO: 'bad' }).enabled, false);
    assert.equal(smtpStatus({ ...base, SMTP_HOST: 'evil.test\r\nX: y' }).enabled, false);
    assert.equal(smtpStatus({ ...base, SMTP_USER: 'u' }).enabled, false, 'user without password');
    assert.equal(smtpStatus({ ...base, SMTP_PASSWORD: 'p' }).enabled, false, 'password without user');
    assert.equal(smtpStatus({ ...base, SMTP_SECURE: 'yes' }).enabled, false);
  });

  test('defaults: display name Flicker Kitchen; port 465 implies TLS, 587 STARTTLS; SMTP_SECURE overrides', () => {
    const s = smtpStatus({ ...base });
    assert.ok(s.enabled);
    assert.equal(s.config.fromName, 'Flicker Kitchen');
    assert.equal(s.config.secure, false);
    const t = smtpStatus({ ...base, SMTP_PORT: '465' });
    assert.ok(t.enabled && t.config.secure);
    const r = smtpStatus({ ...base, SMTP_PORT: '2465' });
    assert.ok(r.enabled && r.config.secure, 'Resend alternative TLS port 2465 implies TLS');
    const q = smtpStatus({ ...base, SMTP_PORT: '2587' });
    assert.ok(q.enabled && !q.config.secure, 'Resend alternative STARTTLS port 2587');
    const u = smtpStatus({ ...base, SMTP_PORT: '2525', SMTP_SECURE: 'TRUE' });
    assert.ok(u.enabled && u.config.secure);
    const v = smtpStatus({ ...base, SMTP_FROM_NAME: 'Flicker "Kitchen"\r\nBcc: x' });
    assert.ok(v.enabled && !/[\r\n"]/.test(v.config.fromName), 'no header injection through the display name');
  });

  test('stored errors hide the password and a real login, but not a generic login that is part of the host', () => {
    const saved = { ...process.env };
    try {
      Object.assign(process.env, { SMTP_HOST: 'smtp.resend.com', SMTP_USER: 'resend', SMTP_PASSWORD: 're_secret_key_123' });
      const m = safeError(new Error('Timed out connecting to the SMTP server smtp.resend.com:465. key re_secret_key_123'));
      assert.match(m, /smtp\.resend\.com:465/);
      assert.ok(!m.includes('re_secret_key_123'));
      Object.assign(process.env, { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'login@qch.fyi' });
      assert.ok(!safeError(new Error('535 bad login login@qch.fyi')).includes('login@qch.fyi'));
    } finally {
      for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD']) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
    }
  });

  test('public summary never contains the user name or password', () => {
    const s = smtpStatus({ ...base, SMTP_USER: 'login@qch.fyi', SMTP_PASSWORD: 'very-secret-pass', SMTP_REPLY_TO: 'support@qch.fyi' });
    const json = JSON.stringify(smtpPublicSummary(s));
    assert.ok(!json.includes('very-secret-pass'));
    assert.ok(!json.includes('login@qch.fyi'));
    assert.match(json, /Flicker Kitchen <orders@qch\.fyi>/);
  });

  test('admin recipients: comma-separated, valid addresses only, max 5', () => {
    assert.deepEqual(adminRecipients({ ADMIN_NOTIFICATION_EMAIL: ' A@qch.fyi, bad, b@qch.fyi ' }), ['a@qch.fyi', 'b@qch.fyi']);
    assert.deepEqual(adminRecipients({}), []);
  });
});

describe('message building', () => {
  const cfg = { fromName: 'Flicker Kitchen', fromEmail: 'orders@qch.fyi', replyTo: 'support@qch.fyi' };
  test('brand sender, reply-to, message id on our domain, multipart text + html', () => {
    const raw = buildMessage(cfg, { to: 'ada@example.test', subject: 'Order FK-1 received – Flicker Kitchen', text: 'Hello', html: '<p>Hello</p>' });
    assert.match(raw, /^From: "Flicker Kitchen" <orders@qch\.fyi>\r\n/);
    assert.match(raw, /\r\nReply-To: "Flicker Kitchen" <support@qch\.fyi>\r\n/);
    assert.match(raw, /\r\nMessage-ID: <[0-9a-f]{32}@qch\.fyi>\r\n/);
    assert.match(raw, /\r\nSubject: =\?UTF-8\?B\?/);
    for (const line of raw.split('\r\n')) assert.ok(line.length <= 998, 'RFC 5322 line limit');
    for (const w of raw.match(/=\?UTF-8\?B\?[^?]+\?=/g) ?? []) assert.ok(w.length <= 75, 'encoded words ≤ 75 chars');
    assert.match(raw, /Content-Type: text\/plain; charset=utf-8/);
    assert.match(raw, /Content-Type: text\/html; charset=utf-8/);
  });

  test('refuses header injection in recipient or subject', () => {
    assert.throws(() => buildMessage(cfg, { to: 'a@example.test\r\nBcc: x@evil.test', subject: 's', text: '', html: '' }));
    assert.throws(() => buildMessage(cfg, { to: 'a@example.test', subject: 'Hi\r\nBcc: x@evil.test', text: '', html: '' }));
    assert.throws(() => buildMessage(cfg, { to: 'not an email', subject: 's', text: '', html: '' }));
  });

  test('templates escape customer-provided text', () => {
    const m = layout({ preheader: 'p', heading: '<script>x</script>', blocks: [{ html: esc('<img src=x onerror=alert(1)>'), text: 't' }] });
    assert.ok(!m.html.includes('<script>x'));
    assert.ok(!m.html.includes('<img src=x'));
    assert.match(m.html, /Flicker Kitchen Synergy Ltd/);
  });
});

// ---------------------------------------------------------------------------
// Real SMTP conversations against a local test server with a self-signed certificate (openssl).
// ---------------------------------------------------------------------------

let dir: string;
let key: Buffer;
let cert: Buffer;
before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fk-smtp-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem'), '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });
  key = fs.readFileSync(path.join(dir, 'key.pem'));
  cert = fs.readFileSync(path.join(dir, 'cert.pem'));
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

type Session = { commands: string[]; data: string; tlsBeforeAuth: boolean };

/** Minimal SMTP server. mode: 'starttls' (plain, offers STARTTLS), 'implicit' (TLS from the start), 'plain' (no TLS). */
function server(mode: 'starttls' | 'implicit' | 'plain', authMech = 'PLAIN LOGIN') {
  const sessions: Session[] = [];
  const handle = (initial: net.Socket) => {
    const sess: Session = { commands: [], data: '', tlsBeforeAuth: false };
    sessions.push(sess);
    let sock: net.Socket = initial;
    let secure = mode === 'implicit';
    let buf = '';
    let inData = false;
    let loginStep = 0;
    const say = (s: string) => sock.write(s + '\r\n');
    const onData = (chunk: Buffer) => {
      buf += chunk.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (inData) {
          if (line === '.') { inData = false; say('250 queued'); } else sess.data += line + '\r\n';
          continue;
        }
        sess.commands.push(line);
        if (loginStep === 1) { loginStep = 2; say('334 UGFzc3dvcmQ6'); continue; }
        if (loginStep === 2) { loginStep = 0; say('235 ok'); continue; }
        const verb = line.split(' ')[0].toUpperCase();
        if (verb === 'EHLO') sock.write(`250-test\r\n${mode === 'starttls' && !secure ? '250-STARTTLS\r\n' : ''}250 AUTH ${authMech}\r\n`);
        else if (verb === 'STARTTLS') {
          say('220 go');
          sock.removeListener('data', onData);
          const t = new tls.TLSSocket(sock, { isServer: true, key, cert });
          sock = t;
          secure = true;
          t.on('data', onData);
          t.on('error', () => {});
        } else if (verb === 'AUTH') {
          sess.tlsBeforeAuth = secure;
          if (authMech === 'PLAIN-REJECT') say('535 5.7.8 Authentication credentials invalid');
          else if (line.toUpperCase().startsWith('AUTH LOGIN')) { loginStep = 1; say('334 VXNlcm5hbWU6'); } else say('235 ok');
        } else if (verb === 'MAIL' || verb === 'RCPT') say('250 ok');
        else if (verb === 'DATA') { inData = true; say('354 go'); }
        else if (verb === 'QUIT') { say('221 bye'); sock.end(); }
        else say('502 no');
      }
    };
    sock.on('data', onData);
    sock.on('error', () => {});
    say('220 test ESMTP');
  };
  const srv = mode === 'implicit' ? tls.createServer({ key, cert }, handle) : net.createServer(handle);
  return new Promise<{ port: number; sessions: Session[]; close: () => void }>((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ port: (srv.address() as net.AddressInfo).port, sessions, close: () => srv.close() }));
  });
}

const cfgFor = (port: number, secure: boolean, host = '127.0.0.1'): SmtpConfig => ({ host, port, secure, user: 'login@qch.fyi', password: 'pa55-word', fromName: 'Flicker Kitchen', fromEmail: 'orders@qch.fyi', replyTo: 'support@qch.fyi' });
const msg = { to: 'ada@example.test', subject: 'Hello', text: 'Line one\n.starts with a dot', html: '<p>Hi</p>' };

describe('SMTP delivery', () => {
  test('STARTTLS (port 587 style): upgrades before AUTH, then sends; dot-stuffing applied', async () => {
    const s = await server('starttls');
    try {
      const r = await sendSmtp(cfgFor(s.port, false), msg, { tlsOptions: { ca: cert } });
      assert.match(r.response, /^250/);
      const sess = s.sessions[0];
      assert.ok(sess.commands.includes('STARTTLS'));
      assert.ok(sess.tlsBeforeAuth, 'credentials only sent over TLS');
      assert.ok(sess.commands.includes('MAIL FROM:<orders@qch.fyi>'));
      assert.ok(sess.commands.includes('RCPT TO:<ada@example.test>'));
      assert.match(sess.data, /From: "Flicker Kitchen" <orders@qch\.fyi>/);
      const auth = sess.commands.find((c) => c.startsWith('AUTH PLAIN '))!;
      assert.equal(Buffer.from(auth.slice(11), 'base64').toString(), '\0login@qch.fyi\0pa55-word');
    } finally { s.close(); }
  });

  test('implicit TLS (port 465 style) and AUTH LOGIN fallback', async () => {
    const s = await server('implicit', 'LOGIN');
    try {
      await sendSmtp(cfgFor(s.port, true, 'localhost'), msg, { tlsOptions: { ca: cert } });
      const sess = s.sessions[0];
      assert.ok(sess.tlsBeforeAuth);
      assert.ok(sess.commands.includes('AUTH LOGIN'));
      assert.ok(sess.commands.includes(Buffer.from('login@qch.fyi').toString('base64')));
    } finally { s.close(); }
  });

  test('untrusted certificate is refused (no silent downgrade)', async () => {
    const s = await server('implicit');
    try {
      await assert.rejects(sendSmtp(cfgFor(s.port, true, 'localhost'), msg, { timeoutMs: 3000 }), /certificate|self.signed/i);
      assert.equal(s.sessions[0]?.commands.length ?? 0, 0, 'nothing sent');
    } finally { s.close(); }
  });

  test('errors never contain the password', async () => {
    const s = await server('plain', 'PLAIN-REJECT');
    try {
      // A plain server is accepted only on this machine (tests); it rejects the login.
      const err = await sendSmtp(cfgFor(s.port, false), msg).catch((e: Error) => e);
      assert.ok(err instanceof Error);
      assert.match(err.message, /login refused: 535/);
      assert.ok(!err.message.includes('pa55-word') && !err.message.includes(Buffer.from('\0login@qch.fyi\0pa55-word').toString('base64')));
    } finally { s.close(); }
  });
});
