// The architecture check (ARCHITECTURE.md, section 6): one owner per business rule, no cycles, no new
// dead code or duplicated blocks beyond the recorded baseline. Each failure names the file, line and rule.
//   node scripts/arch-check.mjs              check
//   node scripts/arch-check.mjs --baseline   record today's knip and jscpd findings as the accepted baseline
// dependency-cruiser needs Node 22, 24 or 26+: when this Node is not one, set ARCH_NODE to such a node.exe
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASELINE = 'scripts/arch-baseline.json';
const record = process.argv.includes('--baseline');
const failures = [];
const fail = (rule, where, what) => failures.push(`${rule}: ${where}${what ? ` — ${what}` : ''}`);
const bin = (name) => join('node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name);
const major = Number(process.versions.node.split('.')[0]);
const node = [22, 24].includes(major) || major >= 26 ? process.execPath : process.env.ARCH_NODE ?? null;
const run = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', shell: process.platform === 'win32' && !cmd.endsWith('.exe'), maxBuffer: 128 * 1024 * 1024 });

// 1. Dependency rules: no cycles, a pure domain, screens only imported by the router.
if (!node) fail('dependency-cruiser', 'node', `needs Node 22, 24 or 26+ (this is ${process.version}); set ARCH_NODE`);
else {
  const r = run(node, ['node_modules/dependency-cruiser/bin/dependency-cruiser.mjs', 'app', 'src', 'modules', '--config', '.dependency-cruiser.cjs', '--output-type', 'json']);
  if (r.status && !r.stdout) fail('dependency-cruiser', 'run', (r.stderr || '').split('\n').slice(0, 5).join(' '));
  else {
    const out = JSON.parse(r.stdout);
    for (const v of out.summary.violations) fail(v.rule.name, v.from, v.cycle ? `cycle ${v.cycle.map((c) => c.name ?? c).join(' → ')}` : `imports ${v.to}`);
    console.log(`dependency-cruiser: ${out.summary.totalCruised} modules, ${out.summary.violations.length} violations`);
  }
}

// 2 and 3. knip (unused files, exports, dependencies) and jscpd (duplicated blocks) against the baseline.
const knip = (() => {
  const r = run(bin('knip'), ['--reporter', 'json', '--no-progress']);
  let j;
  try { j = JSON.parse(r.stdout); } catch { fail('knip', 'run', (r.stderr || r.stdout || '').split('\n').slice(0, 5).join(' ')); return []; }
  const list = [];
  // Every issue type knip reports, unused files included (knip 6 lists them per file under issues[].files;
  // reading a fixed list of types once left unused files unchecked: fourth review C1).
  for (const i of j.issues ?? []) for (const [t, xs] of Object.entries(i)) {
    if (t === 'file' || !Array.isArray(xs)) continue;
    for (const x of xs) list.push(t === 'files' ? `file ${i.file}` : `${t} ${i.file}:${Array.isArray(x) ? x.map((y) => y.name).join('|') : x.name}`);
  }
  if (j.files?.length) for (const f of j.files) list.push(`file ${f}`); // older knip versions
  return list.sort();
})();
const jscpd = (() => {
  const dir = mkdtempSync(join(tmpdir(), 'beyond-jscpd-'));
  run(bin('jscpd'), ['app', 'src', 'modules', '--min-tokens', '60', '--ignore', '**/*.test.ts,**/data/**,**/*.json', '--reporters', 'json', '--output', dir, '--silent']);
  const file = join(dir, 'jscpd-report.json');
  if (!existsSync(file)) { fail('jscpd', 'run', 'no report'); return []; }
  const r = JSON.parse(readFileSync(file, 'utf8'));
  // Keyed by the two files and how many duplicated blocks they share (lines move as code changes): a new
  // pair, or a new block inside a known pair, is a new duplicate.
  const n = {};
  // jscpd names a file relative to the folder it was found under (src/store.ts → store.ts); the prefix is
  // dropped too if a version or platform keeps it, so the keys match the baseline either way.
  const norm = (x) => x.replace(/\\/g, '/').replace(/^(\.\/)?(src|app|modules)\//, '');
  for (const d of r.duplicates) { const k = [d.firstFile.name, d.secondFile.name].map(norm).sort().join(' == '); n[k] = (n[k] ?? 0) + 1; }
  return Object.entries(n).map(([k, v]) => `${k} ×${v}`).sort();
})();
if (record) {
  writeFileSync(BASELINE, `${JSON.stringify({ note: 'Accepted findings at the baseline (ARCHITECTURE.md, section 3). Remove entries as they are fixed; never add one without a reason in ARCHITECTURE.md.', knip, jscpd }, null, 2)}\n`);
  console.log(`Baseline written: ${knip.length} knip findings, ${jscpd.length} duplicated file pairs.`);
  process.exit(0);
}
const base = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : { knip: [], jscpd: [] };
for (const k of knip) if (!base.knip.includes(k)) fail('knip (new unused code)', k, 'use it, delete it, or justify it in ARCHITECTURE.md');
const pairOf = (d) => d.replace(/ ×\d+$/, '');
const countOf = (d) => Number(d.match(/ ×(\d+)$/)?.[1] ?? 1);
for (const d of jscpd) {
  const was = base.jscpd.find((b) => pairOf(b) === pairOf(d));
  if (!was || countOf(d) > countOf(was)) fail('jscpd (new duplicated block)', d, `${was ? `was ${was}; ` : ''}move the shared code to its owner`);
}
const fixedK = base.knip.filter((k) => !knip.includes(k));
const fixedD = base.jscpd.filter((b) => !jscpd.some((d) => pairOf(d) === pairOf(b) && countOf(d) >= countOf(b)));
if (fixedK.length || fixedD.length) console.log(`Fixed since the baseline (remove from ${BASELINE}): ${[...fixedK, ...fixedD].join('; ')}`);
console.log(`knip: ${knip.length} findings (${base.knip.length} accepted) · jscpd: ${jscpd.length} duplicated file pairs (${base.jscpd.length} accepted)`);

// 4. One owner per business rule, checked on the syntax tree (ast-grep), so line breaks, spacing,
// optional chaining and JSX text make no difference. Each rule may match only in its owners' files.
// A step name used as a label: a text that starts with one (after an optional verb such as "Log"), in any
// case and spelling, or a bare "Drop " before a number. A sentence that only mentions a technique further in
// is not caught; one that starts with its name is, by design (write the name from STEP_LABEL there too),
// so a sentence such as "Clusters of muscles…" fails as well. Likewise any 1/30 (or 0.033…) counts as Epley.
// Names of more than one word need their space or hyphen, so the kinds in code ('restPause', 'myoRep') are not
// labels; one-word names count only capitalised, as a label is written ('cluster', 'partials' are kinds).
const STEP_NAMES = '(?i)^\\s*((log|skip|start|next|add) )?(drop[- ]sets?|drops\\s*(·|/|,|and)\\s*\\w+|rest[- ]pause|myo[- ]reps?|mini[- ]sets?|easier variation|lengthened partials|mechanical drops?)\\b';
const STEP_WORDS = '^\\s*((Log|Skip|Start|Next|Add) )?(Dropsets?|Clusters?|Partials|Myoreps?|Restpause)\\b';
const BARE_DROP = '^\\s*Drop\\s*$'; // a template's "Drop " before a number (case-sensitive: the code word 'drop' is a kind)
const OWNED = [
  { id: 'epley', msg: 'Epley written outside calc.ts (one strength estimate: calc.estimateOf / e1rm)', owners: ['src/domain/calc.ts'],
    rule: { any: [{ pattern: '1 + $R / 30' }, { pattern: '$R / 30 + 1' }, { pattern: '(30 + $R) / 30' }, { pattern: '($R + 30) / 30' }, { pattern: '$W * (30 + $R) / 30' }, { pattern: '$W * ($R + 30) / 30' },
      { pattern: '$W + $W * $R / 30' }, { pattern: '$W + ($W * $R) / 30' }, { pattern: '$W * $R / 30 + $W' }, { pattern: '($W * $R) / 30 + $W' },
      { pattern: '$W + $R * $W / 30' }, { pattern: '$W / 30 * $R + $W' }, { pattern: '$W + $W / 30 * $R' }, { pattern: '$W + $W * ($R / 30)' },
      { pattern: '$R / 30.0' }, { pattern: '1 / 30' }, // any 1/30 is the Epley factor
      { kind: 'number', regex: '^0?\\.033' }] } }, // 1/30 written as a decimal
  { id: 'estimate', msg: 'strength estimate computed outside the domain (screens use calc.estimateOf, the one 1RM)', ownerDirs: ['src/domain/'],
    // $CALC: the module object (import * as calc); a result's own e1rm field (bestSet(...).e1rm) is data.
    rule: { any: [{ pattern: 'e1rm($$$)' }, { pattern: '$X.e1rm($$$)' }, { pattern: '$CALC.e1rm' }, { kind: 'import_specifier', has: { field: 'name', regex: '^e1rm$' } }] },
    constraints: { CALC: { regex: '(?i)calc|domain' } } },
  { id: 'catalog-lists', msg: 'catalog primary/secondary lists read outside taxonomy (one mapping: taxonomy.regionRoles / regionsOf)',
    owners: ['src/domain/taxonomy.ts', 'src/domain/anatomy.ts', 'src/catalog.ts', 'src/domain/program.ts'], // program.ts: overlap ranks substitutes (ARCHITECTURE.md, exceptions)
    // Counts also have a `secondary` field (coverage), so a bare `x.secondary` is only caught on a catalog lookup.
    rule: { any: [{ pattern: '$E.primary' }, { pattern: '$E?.primary' }, { pattern: "$E['primary']" }, { pattern: "$E['secondary']" }, { pattern: '$E.secondary.$P' }, { pattern: '$E?.secondary' }, { pattern: '$E.secondary ?? $D' }, { pattern: '[...$E.secondary]' }, { pattern: 'for (const $V of $E.secondary) $B' },
      { pattern: 'byId[$K].secondary' }, { pattern: 'exercise($$$).secondary' },
      // Destructured from an exercise: const { primary } = byId[id] / = e / = exercise(id).
      { kind: 'variable_declarator',
        has: { field: 'name', kind: 'object_pattern', has: { any: [{ kind: 'shorthand_property_identifier_pattern', regex: '^(primary|secondary)$' }, { kind: 'pair_pattern', has: { field: 'key', regex: '^(primary|secondary)$' } }] } },
        any: [{ has: { field: 'value', kind: 'identifier' } }, { has: { field: 'value', kind: 'subscript_expression' } }, { has: { field: 'value', kind: 'member_expression' } },
          { has: { field: 'value', kind: 'non_null_expression' } }, { has: { field: 'value', kind: 'as_expression' } }, { has: { field: 'value', pattern: 'exercise($$$)' } }] }] },
    // The one mapping's own result (regionsOf(...).primary) is what screens should read.
    constraints: { E: { not: { pattern: 'regionsOf($$$)' } } } },
  { id: 'equipment-step', msg: 'equipment step outside equipment.ts (one rounding rule: equipment.loadRounding)', owners: ['src/domain/equipment.ts', 'src/domain/plates.ts'],
    rule: { any: [{ pattern: 'dumbbellStep($$$)' }, { pattern: "$U === 'kg' ? 2.5 : 5" }, { pattern: "$U === 'lb' ? 5 : 2.5" }, { pattern: "$U !== 'kg' ? 5 : 2.5" },
      { pattern: "'kg' === $U ? 2.5 : 5" }, { pattern: "$U == 'kg' ? 2.5 : 5" }, { pattern: "'lb' === $U ? 5 : 2.5" }, { pattern: '{ kg: 2.5, lb: 5 }' },
      { pattern: "$U === 'kg' ? 2.5 : 5.0" }, { pattern: "$U === 'kg' ? 2.5 : $REST" }, { pattern: '{ lb: 5, kg: 2.5 }' }] } },
  { id: 'start-weight', msg: 'start weight worked out outside the domain (one path: calc.startFor)', ownerDirs: ['src/domain/'],
    // Also any import of them, so a renamed import is caught too.
    rule: { any: [{ pattern: 'progression($$$)' }, { pattern: 'planSets($$$)' }, { pattern: 'startWeight($$$)' },
      { pattern: '$X.progression($$$)' }, { pattern: '$X.planSets($$$)' }, { pattern: '$X.startWeight($$$)' }, // import * as calc
      // Passed on without a call (const f = calc.planSets) or by name; $CALC is the module object, since a
      // plan's or block's own `progression` field is data.
      { pattern: '$CALC.progression' }, { pattern: '$CALC.planSets' }, { pattern: '$CALC.startWeight' },
      { pattern: '$CALC?.progression' }, { pattern: '$CALC?.planSets' }, { pattern: '$CALC?.startWeight' },
      { pattern: "$X['progression']" }, { pattern: "$X['planSets']" }, { pattern: "$X['startWeight']" },
      { kind: 'import_specifier', has: { field: 'name', regex: '^(progression|planSets|startWeight)$' } }] },
    constraints: { CALC: { regex: '(?i)calc|domain' } } },
  { id: 'photo-save', msg: 'photos put in place outside savePhotos.ts (one way in: savePhotos, which hides the face and undoes a failed save)', owners: ['src/savePhotos.ts', 'src/storage.ts', 'src/storage.web.ts', 'modules/body-camera/index.ts'],
    rule: { any: [{ pattern: 'commitPhoto($$$)' }, { pattern: '$X.hideFace($$$)' }, { kind: 'import_specifier', has: { field: 'name', regex: '^commitPhoto$' } }] } },
  { id: 'day-length', msg: 'days counted by hand outside dates.ts (daysBetween for dates, DAY for moments)', owners: ['src/domain/dates.ts'],
    rule: { kind: 'number', regex: '^(86400000|86_400_000|864e5)$' } },
  { id: 'step-names', msg: 'step name written outside steps.ts (steps.STEP_LABEL)', owners: ['src/domain/steps.ts'],
    rule: { any: [{ kind: 'string_fragment', regex: STEP_NAMES }, { kind: 'jsx_text', regex: STEP_NAMES }, { kind: 'string_fragment', regex: STEP_WORDS }, { kind: 'jsx_text', regex: STEP_WORDS }, { kind: 'string_fragment', regex: BARE_DROP }] } },
  { id: 'removed', msg: 'a removed implementation came back', owners: [],
    // Exported only: a local variable may well be called `strength`.
    rule: { any: [{ kind: 'function_declaration', has: { field: 'name', regex: '^(strength|dropWeight|previousSets|chainText|stepTitle)$' }, inside: { kind: 'export_statement' } },
      { kind: 'variable_declarator', has: { field: 'name', regex: '^(strength|dropWeight|previousSets|chainText|stepTitle|STEP_NAMES)$' }, inside: { kind: 'lexical_declaration', inside: { kind: 'export_statement' } } }] } },
  { id: 'photo-delete', msg: 'photo file deleted outside the store (store.deletePhotoView / deleteBody save the state first, then delete)', owners: ['src/store.ts', 'src/storage.ts', 'src/storage.web.ts'],
    rule: { any: [{ pattern: 'deletePhoto($$$)' }, { pattern: '$X.deletePhoto($$$)' }, { kind: 'import_specifier', has: { field: 'name', regex: '^deletePhoto$' } }] } },
  { id: 'legacy-photo', msg: 'the single photo field of a body entry written again (photos are photo sessions: store.savePhotoSession)', owners: ['src/domain/migrate.ts'],
    rule: { kind: 'pair', has: { field: 'key', regex: '^photo$' }, inside: { any: [{ pattern: '$X.saveBody($$$)' }, { pattern: 'saveBody($$$)' }], stopBy: 'end' } } },
  { id: 'region-counts', msg: 'region or group set counting outside taxonomy (taxonomy.regionSets / groupSets)', owners: ['src/domain/taxonomy.ts'],
    rule: { kind: 'function_declaration', has: { field: 'name', regex: '^(regionSets|groupSets)$' }, inside: { kind: 'export_statement' } } },
];
{
  const yml = OWNED.flatMap((o) => ['TypeScript', 'Tsx'].map((language) => JSON.stringify({ id: o.id, language, message: o.msg, severity: 'error', rule: o.rule, ...(o.constraints ? { constraints: o.constraints } : {}) }))).join('\n---\n');
  const dir = mkdtempSync(join(tmpdir(), 'beyond-ast-'));
  const rules = join(dir, 'rules.yml');
  writeFileSync(rules, yml); // JSON is valid YAML
  const r = run(bin('ast-grep'), ['scan', '--rule', rules, '--json=stream', 'app', 'src', 'modules']);
  if (r.status && !r.stdout) fail('ast-grep', 'run', (r.stderr || '').split('\n').slice(0, 5).join(' '));
  let n = 0;
  for (const line of r.stdout.split('\n').filter(Boolean)) {
    const m = JSON.parse(line);
    const f = m.file.replace(/\\/g, '/');
    if (/\.test\.|__tests__/.test(f)) continue;
    const o = OWNED.find((x) => x.id === m.ruleId);
    if (o.owners?.includes(f) || o.ownerDirs?.some((d) => f.startsWith(d))) continue;
    n++;
    fail(o.msg, `${f}:${m.range.start.line + 1}`, m.lines.trim().slice(0, 100));
  }
  console.log(`ast-grep: ${OWNED.length} owner rules, ${n} findings`);
}

// 5. Contracts: the published schemas and AI pack are what their scripts write.
for (const args of [['scripts/make-schemas.mjs', '--check'], ['scripts/make-ai-pack.mjs', '--check']]) {
  const r = run(process.execPath, args);
  if (r.status) fail('contract', args[0], (r.stderr || r.stdout).trim().split('\n').slice(-2).join(' '));
}

if (failures.length) {
  console.error(`\n✗ ${failures.length} architecture finding${failures.length === 1 ? '' : 's'}:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('✓ Architecture check passed.');
