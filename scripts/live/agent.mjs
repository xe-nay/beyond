// Runs on the Mac runner (live.yml): the door to its iOS simulator for one session. A tunnel leads here; every request
// needs the session's random key, which is only written encrypted for the owner's public key (key.pub.pem).
// It runs two tools only (simctl, baguette) and Maestro flows, never a shell, and swaps the app's JavaScript.
import { execFileSync, spawn } from 'node:child_process';
import { constants, createHash, publicEncrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { basename, join } from 'node:path';

const { DEVICE, APP } = process.env, OUT = 'live-output', BAGUETTE = 8421, PORT = 8787;
mkdirSync(OUT, { recursive: true });
const key = randomBytes(32).toString('hex');
const hash = (x) => createHash('sha256').update(x).digest();
const right = (x) => typeof x === 'string' && timingSafeEqual(hash(x), hash(key));
const TOOLS = { simctl: ['xcrun', 'simctl'], baguette: ['baguette'], maestro: ['maestro', '--device', DEVICE, 'test'] };
let last = Date.now();
const jobs = new Map();

const start = (tool, args, stdin) => {
  const [cmd, ...first] = TOOLS[tool], job = { out: '', code: null }, id = randomBytes(6).toString('hex');
  const p = spawn(cmd, [...first, ...args.map((a) => String(a).replaceAll('@DEVICE', DEVICE).replaceAll('@APP', APP).replaceAll('@OUT', OUT))], { env: { ...process.env, MAESTRO_DRIVER_STARTUP_TIMEOUT: '300000' } });
  const add = (d) => { job.out = (job.out + d).slice(-400_000); };
  p.stdout.on('data', add); p.stderr.on('data', add);
  p.on('error', (e) => { add(e.message); job.code = 127; job.done?.(); });
  p.on('close', (code) => { job.code = code ?? 1; job.done?.(); });
  p.stdin.end(stdin ?? '');
  job.stop = () => p.kill('SIGINT');
  jobs.set(id, job);
  return id;
};
// Answers when it is done, or after 50 s with its id: the tunnel drops anything longer.
const wait = (id) => new Promise((ok) => {
  const j = jobs.get(id), say = () => ok({ id, code: j.code, out: j.out });
  if (!j) return ok({ code: 1, out: 'no such job' });
  if (j.code !== null) return say();
  const t = setTimeout(say, 50_000);
  j.done = () => { clearTimeout(t); say(); };
});
const body = async (req) => { const parts = []; for await (const c of req) parts.push(c); return Buffer.concat(parts); };

const own = {
  run: async (req) => { const { tool, args = [], stdin, flow, stop, brief } = JSON.parse(await body(req)); if (stop) { jobs.get(stop)?.stop(); return wait(stop); } if (!TOOLS[tool]) return { code: 1, out: 'unknown tool' }; if (flow) writeFileSync(join(OUT, 'flow.yaml'), flow); const id = start(tool, args, stdin); return brief ? { id, code: 0 } : wait(id); },
  job: async (_req, url) => wait(url.searchParams.get('id')),
  // The app's JavaScript and pictures, built on the owner's computer: put in the app, which starts again with its data kept.
  bundle: async (req) => {
    const dir = join(OUT, 'bundle');
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
    writeFileSync(join(OUT, 'bundle.tgz'), await body(req));
    execFileSync('tar', ['-xzf', join(OUT, 'bundle.tgz'), '-C', dir]);
    if (!existsSync(join(dir, 'main.jsbundle'))) return { code: 1, out: 'no main.jsbundle' };
    cpSync(dir, APP, { recursive: true, force: true });
    execFileSync('xcrun', ['simctl', 'install', DEVICE, APP]);
    return wait(start('simctl', ['launch', '--terminate-running-process', DEVICE, 'app.beyond.fitness']));
  },
  // A file for the app's own folder (a made-up state to look at); its name only, never a path.
  state: async (req, url) => {
    const data = execFileSync('xcrun', ['simctl', 'get_app_container', DEVICE, 'app.beyond.fitness', 'data']).toString().trim(), to = join(data, 'Documents', 'beyond');
    execFileSync('xcrun', ['simctl', 'terminate', DEVICE, 'app.beyond.fitness'], { stdio: 'ignore' });
    mkdirSync(to, { recursive: true });
    writeFileSync(join(to, basename(url.searchParams.get('name') ?? 'state.json')), await body(req));
    return { code: 0, out: to };
  },
  stop: async () => { writeFileSync(join(OUT, 'stop'), ''); return { code: 0, out: 'stopping' }; },
};

const keyOf = (req) => req.headers['x-key'] ?? /(?:^|; )k=([0-9a-f]+)/.exec(req.headers.cookie ?? '')?.[1];
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (right(url.searchParams.get('k'))) { res.writeHead(302, { 'set-cookie': `k=${key}; HttpOnly; Secure; SameSite=Strict; Path=/`, location: url.pathname }); return res.end(); }
  if (!right(keyOf(req))) { res.writeHead(403); return res.end(); }
  last = Date.now();
  const name = /^\/_live\/(\w+)$/.exec(url.pathname)?.[1];
  try {
    if (name === 'file') { const f = join(OUT, basename(url.searchParams.get('name') ?? '')); if (!existsSync(f)) { res.writeHead(404); return res.end(); } return res.end(readFileSync(f)); }
    if (name && own[name]) { const x = await own[name](req, url); res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(x)); }
  } catch (e) { res.writeHead(500); return res.end(JSON.stringify({ code: 1, out: String(e.stderr ?? e.message) })); }
  // Everything else is baguette's own page: the simulator in a browser.
  const to = http.request({ port: BAGUETTE, host: '127.0.0.1', path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${BAGUETTE}`, origin: `http://127.0.0.1:${BAGUETTE}` } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  to.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(to);
});
server.on('upgrade', (req, socket, head) => {
  if (!right(keyOf(req))) return socket.destroy();
  const to = net.connect(BAGUETTE, '127.0.0.1', () => {
    const headers = { ...req.headers, host: `127.0.0.1:${BAGUETTE}`, origin: `http://127.0.0.1:${BAGUETTE}` };
    to.write(`GET ${req.url} HTTP/1.1\r\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    to.write(head); to.pipe(socket); socket.pipe(to);
  });
  to.on('error', () => socket.destroy()); socket.on('error', () => to.destroy());
});
server.listen(PORT, '127.0.0.1');

const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`]);
tunnel.stderr.on('data', (d) => {
  const at = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(d))?.[0];
  if (!at || existsSync(join(OUT, 'session.txt'))) return;
  const sealed = publicEncrypt({ key: readFileSync('scripts/live/key.pub.pem'), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(JSON.stringify({ at, key, device: DEVICE })));
  writeFileSync(join(OUT, 'session.txt'), sealed.toString('base64'));
});
// Nobody there for 40 minutes: the session ends by itself.
setInterval(() => { if (Date.now() - last > 40 * 60_000) writeFileSync(join(OUT, 'stop'), ''); }, 30_000);
