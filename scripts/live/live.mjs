// The iPhone simulator from this computer, no Mac needed (.github/workflows/live.yml, agent.mjs):
//   up            start a session from the last commit (the native app is built only when something native changed)
//   js            send this folder's JavaScript and start the app again (about a minute)
//   shot <png>    a picture of the screen, island included      ui         what is on the screen, as text
//   tap <label>   press something by its name                   tapat <x> <y>    swipe <x1> <y1> <x2> <y2>
//   open <link>   beyond://…                                    home       leave the app
//   state <json>  a made-up saved state for the app             flow <yaml>   a Maestro flow
//   film <mp4> <seconds>      sim|bag <arguments>   simctl or baguette directly      view   the address for a browser
//   down          end the session
// The private key stays outside the repository: BEYOND_LIVE_KEY, a file.
import { execFileSync } from 'node:child_process';
import { constants, privateDecrypt } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const keyFile = process.env.BEYOND_LIVE_KEY;
if (!keyFile) throw new Error('Set BEYOND_LIVE_KEY to the private key file.');
const saved = `${keyFile}.session.json`;
const [cmd, ...args] = process.argv.slice(2);
const sh = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', maxBuffer: 1e8, ...o });
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));

if (cmd === 'up') {
  rmSync(saved, { force: true });
  sh('git', ['push', '-f', 'origin', 'HEAD:refs/heads/live'], { stdio: 'inherit' });
  const sha = sh('git', ['rev-parse', 'HEAD']).trim();
  let run;
  for (let i = 0; i < 480; i++) {
    await nap(15_000);
    // GitHub not answering once is no reason to stop waiting.
    let r;
    try {
      run ??= JSON.parse(sh('gh', ['run', 'list', '--workflow', 'live.yml', '--commit', sha, '-L', '1', '--json', 'databaseId']))[0]?.databaseId;
      if (!run) continue;
      r = JSON.parse(sh('gh', ['run', 'view', `${run}`, '--json', 'status,conclusion']));
    } catch { continue; }
    if (r.status === 'completed') { console.log(sh('gh', ['run', 'view', `${run}`, '--log-failed']).slice(-6000)); process.exit(1); }
    const dir = mkdtempSync(join(tmpdir(), 'live-'));
    try { sh('gh', ['run', 'download', `${run}`, '-n', 'session', '-D', dir], { stdio: 'pipe' }); } catch { continue; }
    const sealed = Buffer.from(readFileSync(join(dir, readdirSync(dir)[0]), 'utf8'), 'base64');
    writeFileSync(saved, privateDecrypt({ key: readFileSync(keyFile), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, sealed));
    console.log('ready'); process.exit(0);
  }
  process.exit(1);
}

const s = JSON.parse(readFileSync(saved, 'utf8'));
// Asked again when the line breaks, except an order: it may have been carried out already, and would run twice.
const ask = async (path, body) => {
  const tries = path === '/_live/run' ? 0 : 4;
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(s.at + path, { method: body === undefined ? 'GET' : 'POST', body, headers: { 'x-key': s.key } });
      if (r.status >= 502 && i < tries) { await nap(2000); continue; }
      return r;
    } catch (e) { if (i >= tries) throw e; await nap(2000); }
  }
};
// The line may also answer with a page of its own.
const json = async (path, body) => {
  for (let i = 0; ; i++) {
    const text = await (await ask(path, body)).text();
    try { return JSON.parse(text); } catch (e) { if (body !== undefined || i >= 30) throw new Error('The line to the simulator is down', { cause: e }); await nap(3000); }
  }
};
const run = async (x) => { let r = await json('/_live/run', JSON.stringify(x)); while (r.code === null) r = await json(`/_live/job?id=${r.id}`); return r; };
const say = (r) => { if (r.out) console.log(r.out.trimEnd()); process.exitCode = r.code ? 1 : 0; };
const sim = (...a) => run({ tool: 'simctl', args: a });
const take = async (name, to) => writeFileSync(to, Buffer.from(await (await ask(`/_live/file?name=${name}`)).arrayBuffer()));
const screen = { width: 430, height: 932 };
const touch = (x) => run({ tool: 'baguette', args: ['input', '--udid', '@DEVICE'], stdin: `${JSON.stringify(x)}\n` });

const does = {
  js: async () => {
    const dir = mkdtempSync(join(tmpdir(), 'live-js-')), out = join(dir, 'out');
    sh(process.execPath, ['node_modules/expo/bin/cli', 'export:embed', '--platform', 'ios', '--dev', 'false', '--entry-file', 'node_modules/expo-router/entry.js', '--bundle-output', join(out, 'main.jsbundle'), '--assets-dest', out], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, CI: '1' } });
    sh('tar', ['-czf', '../b.tgz', '.'], { cwd: out });
    say(await json('/_live/bundle', readFileSync(join(dir, 'b.tgz'))));
    rmSync(dir, { recursive: true, force: true });
  },
  shot: async ([to]) => { const r = await sim('io', '@DEVICE', 'screenshot', '@OUT/shot.png'); if (r.code) return say(r); await take('shot.png', resolve(to)); },
  ui: async () => say(await run({ tool: 'baguette', args: ['describe-ui', '--udid', '@DEVICE'] })),
  tap: async ([label]) => say(await touch({ type: 'tap', label })),
  tapat: async ([x, y]) => say(await touch({ type: 'tap', x: +x, y: +y, ...screen })),
  hold: async ([x, y, duration = 1]) => say(await touch({ type: 'tap', x: +x, y: +y, duration: +duration, ...screen })),
  swipe: async ([x1, y1, x2, y2, duration = 0.3]) => say(await touch({ type: 'swipe', startX: +x1, startY: +y1, endX: +x2, endY: +y2, duration: +duration, ...screen })),
  open: async ([link]) => say(await sim('openurl', '@DEVICE', link)),
  home: async () => say(await run({ tool: 'baguette', args: ['press', '--udid', '@DEVICE', '--button', 'home'] })),
  start: async () => say(await sim('launch', '--terminate-running-process', '@DEVICE', 'app.beyond.fitness')),
  state: async ([file, name = 'state.json']) => say(await json(`/_live/state?name=${name}`, readFileSync(file))),
  flow: async ([file]) => say(await run({ tool: 'maestro', args: ['@OUT/flow.yaml', '--test-output-dir', '@OUT/maestro'], flow: readFileSync(file, 'utf8') })),
  film: async ([to, seconds = 10]) => {
    const p = json('/_live/run', JSON.stringify({ tool: 'simctl', args: ['io', '@DEVICE', 'recordVideo', '--codec=h264', '--force', '@OUT/film.mp4'], brief: true }));
    const { id } = await p; await nap(+seconds * 1000); await json('/_live/run', JSON.stringify({ stop: id })); await take('film.mp4', resolve(to));
  },
  sim: async (a) => say(await run({ tool: 'simctl', args: a })),
  bag: async (a) => say(await run({ tool: 'baguette', args: a })),
  view: async () => console.log(`${s.at}/?k=${s.key}`),
  down: async () => { say(await json('/_live/stop', '')); if (existsSync(saved)) rmSync(saved); },
};
if (!does[cmd]) throw new Error(`Unknown: ${cmd}`);
await does[cmd](args);
