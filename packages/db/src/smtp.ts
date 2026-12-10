/**
 * Minimal SMTP client (RFC 5321) built on Node's own net/tls modules, so no mail library is needed.
 *
 * Security rules:
 *  - SMTP_SECURE=true: TLS from the first byte (normally port 465, or 2465 where hosts such as
 *    cloud servers block 25/465/587; it defaults to true for both).
 *  - SMTP_SECURE=false: plain connection that MUST be upgraded with STARTTLS (normally port 587) before
 *    any login or message is sent. If the server does not offer STARTTLS the send is refused.
 *    The only exception is a server on this machine (127.0.0.1 / localhost), used by automated tests.
 *  - Certificates are always verified. Credentials and message bodies are never logged or returned:
 *    error messages carry only the SMTP reply code and text from the server.
 */
import net from 'node:net';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';
import { runtimeEnv } from './credential-runtime';

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string | null;
  password: string | null;
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
};

export type SmtpStatus =
  | { enabled: true; config: SmtpConfig }
  | { enabled: false; reason: string };

type Env = Record<string, string | undefined>;

const EMAIL = /^[^\s@<>()",;:\\[\]]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
export const isEmailAddress = (v: string) => EMAIL.test(v) && v.length <= 254;
export const DEFAULT_FROM_NAME = 'Flicker Kitchen';

const isLocalHost = (host: string) => host === '127.0.0.1' || host === 'localhost' || host === '::1';

/** Many cloud servers block outbound 25/465/587, so a silent timeout there is usually that. */
const BLOCKED_PORT_HINT = ' Many cloud servers block outbound ports 25, 465 and 587; use your provider\'s alternative port instead (Resend: 2465 with SMTP_SECURE=true, or 2587 with SMTP_SECURE=false).';
const portHint = (port: number) => ([25, 465, 587].includes(port) ? BLOCKED_PORT_HINT : '');

/** Reads SMTP_* settings. Email is on only when host, port and a valid sender address are set. */
export function smtpStatus(env: Env = runtimeEnv()): SmtpStatus {
  const host = env.SMTP_HOST?.trim();
  const portRaw = env.SMTP_PORT?.trim();
  const fromEmail = env.SMTP_FROM_EMAIL?.trim().toLowerCase();
  if (!host || !portRaw || !fromEmail) return { enabled: false, reason: 'SMTP_HOST, SMTP_PORT and SMTP_FROM_EMAIL are not all set.' };
  if (!/^[A-Za-z0-9.-]+$/.test(host)) return { enabled: false, reason: 'SMTP_HOST is not a valid host name.' };
  const port = Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { enabled: false, reason: 'SMTP_PORT is not a valid port number.' };
  if (!isEmailAddress(fromEmail)) return { enabled: false, reason: 'SMTP_FROM_EMAIL is not a valid email address.' };
  const replyTo = env.SMTP_REPLY_TO?.trim().toLowerCase() || null;
  if (replyTo && !isEmailAddress(replyTo)) return { enabled: false, reason: 'SMTP_REPLY_TO is not a valid email address.' };
  const user = env.SMTP_USER?.trim() || null;
  const password = env.SMTP_PASSWORD ?? null;
  if (!!user !== !!password) return { enabled: false, reason: 'Set both SMTP_USER and SMTP_PASSWORD, or neither.' };
  const secureRaw = env.SMTP_SECURE?.trim().toLowerCase();
  if (secureRaw && secureRaw !== 'true' && secureRaw !== 'false') return { enabled: false, reason: 'SMTP_SECURE must be true or false.' };
  const secure = secureRaw ? secureRaw === 'true' : port === 465 || port === 2465;
  const fromName = (env.SMTP_FROM_NAME?.trim() || DEFAULT_FROM_NAME).replace(/[\r\n"]/g, '').slice(0, 80);
  return { enabled: true, config: { host, port, secure, user, password, fromName, fromEmail, replyTo } };
}

/** What may be shown to staff: never the password or the user name. */
export function smtpPublicSummary(s: SmtpStatus) {
  if (!s.enabled) return { enabled: false as const, reason: s.reason };
  const c = s.config;
  return { enabled: true as const, host: c.host, port: c.port, security: c.secure ? 'TLS (SMTPS)' : 'STARTTLS', authenticated: Boolean(c.user), from: `${c.fromName} <${c.fromEmail}>`, replyTo: c.replyTo };
}

// ---------------------------------------------------------------------------
// Message building
// ---------------------------------------------------------------------------

export type OutgoingMessage = { to: string; subject: string; text: string; html: string };

function noNewlines(v: string, what: string) {
  if (/[\r\n]/.test(v)) throw new Error(`${what} must not contain line breaks.`);
  return v;
}

/** RFC 2047 encoded word for non-ASCII header text. */
function encodeHeader(v: string) {
  if (/^[\x20-\x7e]*$/.test(v)) return v;
  // Encoded words are limited to 75 characters: split on whole characters (max 45 bytes each), fold lines.
  const words: string[] = [];
  let chunk = '';
  for (const ch of v) {
    if (Buffer.byteLength(chunk + ch, 'utf8') > 45) { words.push(chunk); chunk = ''; }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, 'utf8').toString('base64')}?=`).join('\r\n ');
}

function quotedName(name: string) {
  return /^[\x20-\x7e]*$/.test(name) ? `"${name.replace(/["\\]/g, '')}"` : encodeHeader(name);
}

const b64Lines = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n');

export function buildMessage(cfg: Pick<SmtpConfig, 'fromName' | 'fromEmail' | 'replyTo'>, msg: OutgoingMessage, now = new Date()): string {
  const to = noNewlines(msg.to.trim(), 'Recipient');
  if (!isEmailAddress(to)) throw new Error('Recipient is not a valid email address.');
  const subject = noNewlines(msg.subject, 'Subject');
  const domain = cfg.fromEmail.split('@')[1];
  const boundary = `fk_${randomBytes(12).toString('hex')}`;
  const headers = [
    `From: ${quotedName(cfg.fromName)} <${cfg.fromEmail}>`,
    `To: <${to}>`,
    ...(cfg.replyTo ? [`Reply-To: ${quotedName(cfg.fromName)} <${cfg.replyTo}>`] : []),
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomBytes(16).toString('hex')}@${domain}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const part = (type: string, body: string) => [`--${boundary}`, `Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', b64Lines(body)].join('\r\n');
  return `${headers.join('\r\n')}\r\n\r\n${part('text/plain', msg.text)}\r\n${part('text/html', msg.html)}\r\n--${boundary}--\r\n`;
}

// ---------------------------------------------------------------------------
// SMTP conversation
// ---------------------------------------------------------------------------

export class SmtpError extends Error {
  constructor(message: string, public code?: number) {
    super(message);
  }
}

type Reply = { code: number; lines: string[] };

class Connection {
  private buf = '';
  private waiting: { resolve: (r: Reply) => void; reject: (e: Error) => void } | null = null;
  private pending: Reply[] = [];
  private failure: Error | null = null;
  constructor(public socket: net.Socket | tls.TLSSocket, private timeoutMs: number) {
    this.attach(socket);
  }

  attach(socket: net.Socket | tls.TLSSocket) {
    this.socket = socket;
    socket.setTimeout(this.timeoutMs, () => this.fail(new SmtpError('The SMTP server did not answer in time.')));
    socket.on('data', (d: Buffer) => this.onData(d.toString('utf8')));
    socket.on('error', (e: Error) => this.fail(new SmtpError(`Could not talk to the SMTP server: ${e.message}`)));
    socket.on('close', () => this.fail(new SmtpError('The SMTP server closed the connection.')));
  }

  private fail(e: Error) {
    if (!this.failure) this.failure = e;
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = null;
      w.reject(this.failure);
    }
  }

  private onData(chunk: string) {
    this.buf += chunk;
    let lines: string[] = [];
    let idx: number;
    while ((idx = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, idx).replace(/\r$/, '');
      this.buf = this.buf.slice(idx + 1);
      lines.push(line);
      if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
        const reply = { code: Number(line.slice(0, 3)), lines: lines.map((l) => l.slice(4)) };
        lines = [];
        if (this.waiting) {
          const w = this.waiting;
          this.waiting = null;
          w.resolve(reply);
        } else this.pending.push(reply);
      }
    }
    if (lines.length) this.buf = lines.join('\n') + '\n' + this.buf;
  }

  /** Stops reading from the plain socket before the TLS upgrade takes it over. */
  detach() {
    this.socket.removeAllListeners('data');
    this.socket.removeAllListeners('error');
    this.socket.removeAllListeners('close');
    this.socket.setTimeout(0);
  }

  read(): Promise<Reply> {
    if (this.pending.length) return Promise.resolve(this.pending.shift()!);
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => (this.waiting = { resolve, reject }));
  }

  async cmd(line: string | null, expect: number[], label: string): Promise<Reply> {
    if (line !== null) this.socket.write(line + '\r\n');
    const r = await this.read();
    if (!expect.includes(r.code)) throw new SmtpError(`SMTP ${label} refused: ${r.code} ${r.lines.join(' ').slice(0, 200)}`, r.code);
    return r;
  }
}

function connect(cfg: SmtpConfig, tlsOptions: tls.ConnectionOptions, timeoutMs: number): Promise<net.Socket | tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const onErr = (e: Error) => reject(new SmtpError(`Could not connect to the SMTP server ${cfg.host}:${cfg.port}: ${e.message}`));
    const s = cfg.secure
      ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host, ...tlsOptions }, () => resolve(s))
      : net.connect({ host: cfg.host, port: cfg.port }, () => resolve(s));
    s.once('error', onErr);
    s.setTimeout(timeoutMs, () => { s.destroy(); reject(new SmtpError(`Timed out connecting to the SMTP server ${cfg.host}:${cfg.port}.${portHint(cfg.port)}`)); });
  });
}

function upgrade(socket: net.Socket, cfg: SmtpConfig, tlsOptions: tls.ConnectionOptions): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const s = tls.connect({ socket, servername: cfg.host, ...tlsOptions }, () => resolve(s));
    s.once('error', (e) => reject(new SmtpError(`STARTTLS failed: ${e.message}`)));
  });
}

const dotStuff = (data: string) => data.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');

type SessionOpts = { tlsOptions?: tls.ConnectionOptions; timeoutMs?: number; ehloName?: string };

/** Connects, upgrades to TLS where required and logs in. The caller sends commands, then destroys the socket. */
async function openSession(cfg: SmtpConfig, opts: SessionOpts): Promise<Connection> {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const tlsOptions = opts.tlsOptions ?? {};
  const ehloName = opts.ehloName ?? cfg.fromEmail.split('@')[1];
  const socket = await connect(cfg, tlsOptions, timeoutMs);
  const c = new Connection(socket, timeoutMs);
  try {
    await c.cmd(null, [220], 'greeting');
    let ehlo = await c.cmd(`EHLO ${ehloName}`, [250], 'EHLO');
    if (!cfg.secure) {
      const offersStartTls = ehlo.lines.some((l) => /^STARTTLS\b/i.test(l));
      if (offersStartTls) {
        await c.cmd('STARTTLS', [220], 'STARTTLS');
        c.detach();
        c.attach(await upgrade(socket as net.Socket, cfg, tlsOptions));
        ehlo = await c.cmd(`EHLO ${ehloName}`, [250], 'EHLO');
      } else if (!isLocalHost(cfg.host)) {
        throw new SmtpError('The SMTP server does not offer STARTTLS, so the connection would not be encrypted. Use port 465 with SMTP_SECURE=true, or a server that supports STARTTLS.');
      }
    }
    if (cfg.user && cfg.password !== null) {
      const auth = ehlo.lines.find((l) => /^AUTH\b/i.test(l))?.toUpperCase() ?? '';
      if (/\bPLAIN\b/.test(auth) || !/\bLOGIN\b/.test(auth)) {
        await c.cmd(`AUTH PLAIN ${Buffer.from(`\0${cfg.user}\0${cfg.password}`, 'utf8').toString('base64')}`, [235], 'login');
      } else {
        await c.cmd('AUTH LOGIN', [334], 'login');
        await c.cmd(Buffer.from(cfg.user, 'utf8').toString('base64'), [334], 'login');
        await c.cmd(Buffer.from(cfg.password, 'utf8').toString('base64'), [235], 'login');
      }
    }
    return c;
  } catch (e) {
    c.socket.destroy();
    throw e;
  }
}

/** "Test connection": connects, starts TLS and logs in, then disconnects. No message is sent. */
export async function verifySmtp(cfg: SmtpConfig, opts: SessionOpts = {}): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  try {
    const c = await openSession(cfg, opts);
    try {
      await c.cmd('QUIT', [221], 'QUIT').catch(() => undefined);
    } finally {
      c.socket.destroy();
    }
    return { ok: true, message: `Connected to ${cfg.host}:${cfg.port} over ${cfg.secure ? 'TLS' : isLocalHost(cfg.host) ? 'a local connection' : 'STARTTLS'}${cfg.user ? ' and logged in' : ''}. No email was sent.` };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'SMTP connection failed.';
    return { ok: false, message: cfg.password ? message.split(cfg.password).join('[hidden]') : message };
  }
}

/**
 * Sends one message. `tlsOptions` exists only so tests can trust a local test certificate; production
 * always uses the system's trusted certificate authorities.
 */
export async function sendSmtp(cfg: SmtpConfig, msg: OutgoingMessage, opts: SessionOpts = {}): Promise<{ response: string }> {
  const data = buildMessage(cfg, msg);
  const c = await openSession(cfg, opts);
  try {
    await c.cmd(`MAIL FROM:<${cfg.fromEmail}>`, [250], 'sender');
    await c.cmd(`RCPT TO:<${msg.to.trim()}>`, [250, 251], 'recipient');
    await c.cmd('DATA', [354], 'DATA');
    const done = await c.cmd(`${dotStuff(data)}\r\n.`, [250], 'message');
    await c.cmd('QUIT', [221], 'QUIT').catch(() => undefined);
    return { response: `${done.code} ${done.lines.join(' ')}`.slice(0, 200) };
  } finally {
    c.socket.destroy();
  }
}
