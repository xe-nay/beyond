// The export: everything logged, laid out on A4 pages. One page model feeds the in-app preview, the
// PDF (as HTML for expo-print) and a plain-text copy, so the preview shows exactly what is exported.
import { byId, exercise } from './catalog';
import { DAY } from './domain/dates';
import { repsText } from './domain/sides';
import { regionSets } from './domain/taxonomy';
import { straight, effortSummary, fatigueReport, groupByExercise, personalRecords, REGION_NAMES, restBefore, sessionMinutes, setKg, liftTrend, totalReps, volumeLoad, weekStart } from './domain/calc';
import { fitness, guidelineMinutes } from './domain/cardioStats';
import { formatClock, pace } from './domain/intervals';
import { MICROS } from './domain/micros';
import { sum } from './domain/nutrition';
import { formatWeight, toDisplay } from './domain/plates';
import { MEALS } from './meals';
import { intakeNutrients, type State } from './store';
import { waistOf } from './domain/body';

export type Line =
  | { t: 'title'; text: string; sub?: string }
  | { t: 'h'; text: string; right?: string }
  | { t: 'meta'; text: string }
  | { t: 'cells'; cells: string[]; head?: boolean; dim?: boolean }
  | { t: 'gap' };
export interface Page { lines: Line[]; widths: Record<number, number[]> }

const HEIGHT: Record<Line['t'], number> = { title: 4, h: 2, meta: 1, cells: 1, gap: 0.6 };
const CAPACITY = 46; // lines per page at 10 pt, small enough for A4 or US Letter
export const A4 = { w: 595, h: 842 };

const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const n0 = (v: number) => Math.round(v).toLocaleString();

export function buildReport(s: State, from: string, to: string): Page[] {
  const unit = s.profile.unit;
  const w = (kg: number) => `${formatWeight(kg, unit)} ${unit}`;
  const inRange = (d: string) => d >= from && d <= to;
  const sessions = s.sessions.filter((x) => x.finishedAt && inRange(x.date)).sort((a, b) => a.finishedAt!.localeCompare(b.finishedAt!));
  const cardio = s.cardio.filter((c) => c.completed && inRange(c.date)).sort((a, b) => a.date.localeCompare(b.date));
  const foodDays = [...new Set([...s.entries.filter((e) => inRange(e.date)).map((e) => e.date), ...s.intakes.filter((i) => inRange(i.date)).map((i) => i.date)])].sort();
  const body = s.body.filter((b) => inRange(b.date) && (b.weightKg || waistOf(b) !== null)).sort((a, b) => a.date.localeCompare(b.date));

  // Blocks are kept together on a page when they fit; long ones continue on the next.
  const blocks: { lines: Line[]; widths: number[] }[] = [];
  // A section title waits for the section's first block, so it never ends a page alone.
  let heading: Line[] = [];
  const add = (lines: Line[], widths: number[] = []) => {
    blocks.push({ lines: [...heading, ...lines], widths });
    heading = [];
  };

  const volume = sessions.reduce((n, x) => n + volumeLoad(x.sets), 0);
  const minutes = sessions.reduce((n, x) => n + (sessionMinutes(x) ?? 0), 0);
  const kcalDays = foodDays.map((d) => sum([...s.entries.filter((e) => e.date === d).map((e) => e.nutrients), ...s.intakes.filter((i) => i.date === d).map((i) => intakeNutrients(s, i)).filter((n): n is NonNullable<typeof n> => !!n)]));
  add([
    { t: 'title', text: 'Beyond · training and nutrition', sub: `${fmtDate(from)} to ${fmtDate(to)} · exported ${fmtDate(new Date().toISOString().slice(0, 10))}` },
    { t: 'h', text: 'Summary' },
    { t: 'cells', cells: ['Workouts', String(sessions.length), 'Working sets', String(sessions.reduce((n, x) => n + straight(x.sets).length, 0))] },
    { t: 'cells', cells: ['Volume lifted', `${n0(toDisplay(volume, unit))} ${unit}`, 'Training time', `${Math.round(minutes / 60 * 10) / 10} h`] },
    { t: 'cells', cells: ['Cardio sessions', String(cardio.length), 'Cardio', `${cardio.reduce((n, c) => n + c.minutes, 0)} min · ${(cardio.reduce((n, c) => n + (c.distanceKm ?? 0), 0)).toFixed(1)} km`] },
    { t: 'cells', cells: ['Food days', String(foodDays.length), 'Average intake', kcalDays.length ? `${n0(kcalDays.reduce((n, k) => n + k.kcal, 0) / kcalDays.length)} kcal · ${n0(kcalDays.reduce((n, k) => n + k.protein, 0) / kcalDays.length)} g protein` : '—'] },
    { t: 'cells', cells: ['Targets', `${s.targets.kcal} kcal`, 'Protein · carbs · fat', `${s.targets.protein} · ${s.targets.carbs} · ${s.targets.fat} g`] },
  ], [22, 18, 24, 36]);

  // Progress over the period, as on the Progress tab: strength, sets per muscle, weekly volume, effort,
  // cardio fitness and body weight.
  const start = sessions.length || cardio.length ? Math.min(...[...sessions.map((x) => Date.parse(`${x.date}T12:00:00`)), ...cardio.map((c) => Date.parse(`${c.date}T12:00:00`))]) : Date.parse(`${from}T12:00:00`);
  const end = Math.min(Date.parse(`${to}T12:00:00`), Date.now());
  const weeks = Math.max(1, Math.ceil((end - Math.max(start, Date.parse(`${from}T12:00:00`) || start) + DAY) / (7 * DAY)));
  const signed = (v: number, text: string) => `${v >= 0 ? '+' : ''}${text}`;
  const kg1 = (kg: number) => `${Math.round(toDisplay(kg, unit) * 10) / 10} ${unit}`;
  const pct = (a: number, b: number) => (a > 0 ? `${signed(b - a, String(Math.round(((b - a) / a) * 100)))}%` : '—');
  if (sessions.length || cardio.length || body.length) heading = [{ t: 'gap' }, { t: 'title', text: 'Progress' }];

  const lifts = groupByExercise(sessions.flatMap((x) => straight(x.sets))).sort((a, b) => b.sets.length - a.sets.length).slice(0, 10);
  // The same series as the app's Progress chart (calc.liftTrend): the estimate, or the top set, said so.
  const trends = lifts.map((g) => { const l = liftTrend(sessions, g.exerciseId); return { id: g.exerciseId, sets: g.sets.length, t: l.points, top: l.kind === 'top' }; }).filter((x) => x.t.length);
  if (trends.length) {
    add([
      { t: 'h', text: 'Strength', right: 'estimated 1RM (Epley), or * the top set lifted; first and latest session' },
      { t: 'cells', head: true, cells: ['Exercise', 'Sets', 'First', 'Latest', 'Change'] },
      ...trends.map(({ id, sets, t, top }): Line => {
        const a = t[0].value;
        const b = t[t.length - 1].value;
        return { t: 'cells', cells: [`${exercise(id)?.name ?? id}${top ? ' *' : ''}`, String(sets), w(a), w(b), t.length > 1 ? `${signed(b - a, w(b - a))} (${pct(a, b)})` : '—'] };
      }),
    ], [40, 8, 16, 16, 20]);
  }

  if (sessions.length) {
    const perMuscle = Object.entries(regionSets(sessions, byId)).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    add([
      { t: 'h', text: 'Sets per muscle', right: 'supporting muscles count half · about 10 hard sets a week each is a common target' },
      { t: 'cells', head: true, cells: ['Muscle', 'Sets', 'Per week', 'Muscle', 'Sets', 'Per week'] },
      ...Array.from({ length: Math.ceil(perMuscle.length / 2) }, (_, i): Line => {
        const cell = (e?: [string, number]) => (e ? [REGION_NAMES[e[0] as keyof typeof REGION_NAMES], String(Math.round(e[1] * 10) / 10), String(Math.round((e[1] / weeks) * 10) / 10)] : ['', '', '']);
        return { t: 'cells', cells: [...cell(perMuscle[i * 2]), ...cell(perMuscle[i * 2 + 1])] };
      }),
    ], [20, 10, 20, 20, 10, 20]);

    const weekRows: Line[] = [];
    for (let at = weekStart(new Date(start)).getTime(); at <= end; at += 7 * DAY) {
      const ws = sessions.filter((x) => { const d = Date.parse(`${x.date}T12:00:00`); return d >= at && d < at + 7 * DAY; });
      weekRows.push({ t: 'cells', cells: [fmtDate(new Date(at + DAY / 2).toISOString().slice(0, 10)), String(ws.length), String(ws.reduce((n, x) => n + straight(x.sets).length, 0)), `${n0(toDisplay(ws.reduce((n, x) => n + volumeLoad(x.sets), 0), unit))} ${unit}`] });
    }
    add([
      { t: 'h', text: 'Weekly volume', right: 'weight × reps of working sets' },
      { t: 'cells', head: true, cells: ['Week of', 'Workouts', 'Sets', 'Volume'] },
      ...weekRows.slice(-26),
    ], [34, 18, 18, 30]);

    const all = sessions.flatMap((x) => x.sets);
    const effort = effortSummary(all);
    const rests = straight(all).filter((x) => x.restSeconds !== null);
    const fatigue = fatigueReport(s.sessions.filter((x) => x.finishedAt), s.checks);
    add([
      { t: 'h', text: 'Effort and recovery' },
      { t: 'cells', cells: ['Average RIR', effort.averageRir === null ? '—' : effort.averageRir.toFixed(1), 'Sets at 0–1 RIR', String(effort.nearFailure)] },
      { t: 'cells', cells: ['Sets rated', `${effort.rated} of ${effort.sets}`, 'Average rest', rests.length ? formatClock(rests.reduce((n, x) => n + x.restSeconds!, 0) / rests.length) : '—'] },
      { t: 'cells', cells: ['Fatigue now', fatigue.status, 'Total reps', n0(totalReps(all))] },
    ], [22, 24, 26, 28]);
  }

  if (cardio.length) {
    const g = guidelineMinutes(cardio, start, end + DAY);
    const fit = fitness(cardio);
    const lines: Line[] = [
      { t: 'h', text: 'Cardio fitness', right: 'WHO: 150–300 moderate minutes a week, vigorous count double' },
      { t: 'cells', cells: ['Per week (moderate equivalent)', `${n0(g.equivalent / weeks)} min`, 'Moderate · vigorous', `${g.moderate} · ${g.vigorous} min`] },
    ];
    if (fit) lines.push({ t: 'cells', cells: ['VDOT (Daniels)', String(fit.vdot), 'Predicted 5 km · 10 km', `${formatClock(fit.fiveK * 60)} · ${formatClock(fit.tenK * 60)}`] });
    add(lines, [30, 18, 26, 26]);
  }

  const weighed = body.filter((b) => b.weightKg);
  if (weighed.length > 1) {
    const a = weighed[0].weightKg!;
    const b = weighed[weighed.length - 1].weightKg!;
    add([
      { t: 'h', text: 'Body weight' },
      // Body weight to 0.1, not to a plate step.
      { t: 'cells', cells: [`${fmtDate(weighed[0].date)} → ${fmtDate(weighed[weighed.length - 1].date)}`, `${kg1(a)} → ${kg1(b)}`, signed(b - a, kg1(b - a)), `${signed(b - a, String(Math.round(((b - a) / a) * 1000) / 10))}%`] },
    ], [46, 24, 15, 15]);
  }

  if (sessions.length) heading = [{ t: 'gap' }, { t: 'title', text: 'Workouts' }];
  for (const x of sessions) {
    const prs = personalRecords(s.sessions, x);
    const lines: Line[] = [
      { t: 'h', text: `${fmtDate(x.date)} · ${x.name}`, right: [sessionMinutes(x) ? `${Math.round(sessionMinutes(x)!)} min` : null, x.sessionRpe ? `RPE ${x.sessionRpe}` : null, `${n0(toDisplay(volumeLoad(x.sets), unit))} ${unit}`].filter(Boolean).join(' · ') },
      { t: 'cells', head: true, cells: ['Exercise', 'Set', 'Weight', 'Reps', 'RIR', 'Rest'] },
    ];
    const count: Record<string, number> = {};
    x.sets.forEach((set, idx) => {
      count[set.exerciseId] = (count[set.exerciseId] ?? 0) + (set.warmup ? 0 : 1);
      lines.push({
        t: 'cells', dim: set.warmup,
        cells: [exercise(set.exerciseId)?.name ?? set.exerciseId, set.warmup ? 'W' : String(count[set.exerciseId]), `${set.implements === 2 ? '2 × ' : ''}${w(setKg(set))}`, repsText(set), set.rir === null ? '—' : String(set.rir), restBefore(x.sets, idx) ? `${restBefore(x.sets, idx)} s` : '—'],
      });
    });
    if (prs.length) lines.push({ t: 'meta', text: `Records: ${prs.map((p) => exercise(p.exerciseId)?.name).join(', ')}` });
    if (x.notes) lines.push({ t: 'meta', text: x.notes });
    lines.push({ t: 'gap' });
    add(lines, [40, 8, 18, 10, 10, 14]);
  }

  if (cardio.length) {
    add([
      { t: 'gap' }, { t: 'title', text: 'Cardio' },
      { t: 'cells', head: true, cells: ['Date', 'Activity', 'Time', 'Distance', 'Pace', 'Effort', 'Heart rate'] },
      ...cardio.map((c): Line => ({ t: 'cells', cells: [fmtDate(c.date), c.activity, `${c.minutes} min`, c.distanceKm ? `${c.distanceKm.toFixed(2)} km` : '—', pace(c.minutes, c.distanceKm) ?? '—', c.rpe ? `${c.rpe}/10` : '—', c.avgHr ? `${c.avgHr} bpm` : '—'] })),
    ], [22, 14, 10, 13, 15, 10, 16]);
  }

  if (foodDays.length) heading = [{ t: 'gap' }, { t: 'title', text: 'Nutrition' }];
  for (const d of foodDays) {
    const entries = s.entries.filter((e) => e.date === d).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
    const intakes = s.intakes.filter((i) => i.date === d);
    const total = sum([...entries.map((e) => e.nutrients), ...intakes.map((i) => intakeNutrients(s, i)).filter((n): n is NonNullable<typeof n> => !!n)]);
    const lines: Line[] = [
      { t: 'h', text: fmtDate(d), right: `${n0(total.kcal)} kcal · P ${n0(total.protein)} · C ${n0(total.carbs)} · F ${n0(total.fat)} g` },
      { t: 'cells', head: true, cells: ['Time', 'Meal', 'Food', 'Amount', 'kcal', 'P / C / F'] },
      ...entries.map((e): Line => ({ t: 'cells', cells: [e.time ?? '—', MEALS.find((m) => m.value === e.meal)?.label ?? e.meal, e.name, `${Math.round(e.amount)} ${e.basis}`, String(e.nutrients.kcal), `${n0(e.nutrients.protein)} / ${n0(e.nutrients.carbs)} / ${n0(e.nutrients.fat)}`] })),
    ];
    if (intakes.length) lines.push({ t: 'meta', text: `Daily intake: ${intakes.map((i) => `${i.name} ${i.dose}`).join(' · ')}` });
    const micros = MICROS.filter((m) => (total.micro?.[m.key] ?? 0) > 0).map((m) => `${m.label} ${Math.round(total.micro![m.key] * 10) / 10} ${m.unit}${m.dv ? ` (${Math.round((total.micro![m.key] / m.dv) * 100)}%)` : ''}`);
    for (let i = 0; i < micros.length; i += 4) lines.push({ t: 'meta', text: micros.slice(i, i + 4).join(' · ') });
    if (total.fiber || total.sugar) lines.push({ t: 'meta', text: `Fibre ${Math.round((total.fiber ?? 0) * 10) / 10} g · sugars ${Math.round((total.sugar ?? 0) * 10) / 10} g · saturated fat ${Math.round((total.satFat ?? 0) * 10) / 10} g` });
    lines.push({ t: 'gap' });
    add(lines, [9, 13, 38, 12, 9, 19]);
  }

  if (body.length) {
    add([
      { t: 'gap' }, { t: 'title', text: 'Body' },
      { t: 'cells', head: true, cells: ['Date', 'Weight', 'Waist', 'Chest', 'Arm', 'Thigh'] },
      ...body.map((b): Line => ({ t: 'cells', cells: [fmtDate(b.date), b.weightKg ? w(b.weightKg) : '—', waistOf(b) !== null ? `${waistOf(b)} cm` : '—', b.chestCm ? `${b.chestCm} cm` : '—', b.armCm ? `${b.armCm} cm` : '—', b.thighCm ? `${b.thighCm} cm` : '—'] })),
    ], [26, 16, 14, 14, 14, 16]);
  }

  // Pack blocks into pages. A table that spans pages repeats nothing fancy; it simply continues.
  const pages: Page[] = [];
  let page: Page = { lines: [], widths: {} };
  let used = 0;
  const flush = () => { if (page.lines.length) pages.push(page); page = { lines: [], widths: {} }; used = 0; };
  for (const b of blocks) {
    const h = b.lines.reduce((n, l) => n + HEIGHT[l.t], 0);
    if (used && used + h > CAPACITY && h <= CAPACITY) flush();
    for (const l of b.lines) {
      if (used + HEIGHT[l.t] > CAPACITY) flush();
      if (l.t === 'gap' && !page.lines.length) continue;
      if (l.t === 'cells') page.widths[page.lines.length] = b.widths;
      page.lines.push(l);
      used += HEIGHT[l.t];
    }
  }
  flush();
  return pages;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** HTML for expo-print: one A4 sheet per page, with its number at the bottom. */
export function reportHtml(pages: Page[]) {
  const body = pages.map((p, i) => {
    const rows = p.lines.map((l, j) => {
      if (l.t === 'title') return `<div class="title">${esc(l.text)}</div>${l.sub ? `<div class="sub">${esc(l.sub)}</div>` : ''}`;
      if (l.t === 'h') return `<div class="h"><span>${esc(l.text)}</span><span class="r">${esc(l.right ?? '')}</span></div>`;
      if (l.t === 'meta') return `<div class="meta">${esc(l.text)}</div>`;
      if (l.t === 'gap') return '<div class="gap"></div>';
      const widths = p.widths[j] ?? [];
      return `<div class="row${l.head ? ' head' : ''}${l.dim ? ' dim' : ''}">${l.cells.map((c, k) => `<span style="width:${widths[k] ?? 100 / l.cells.length}%">${esc(c)}</span>`).join('')}</div>`;
    }).join('');
    return `<section class="page">${rows}<footer>Beyond · page ${i + 1} of ${pages.length}</footer></section>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${A4.w}pt ${A4.h}pt; margin: 0; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #111827; font-size: 9.5pt; }
    /* No fixed height: iOS may print on Letter (792 pt) instead of A4, and a page taller than the
       sheet spills onto an almost blank one. Each page breaks after its content instead. */
    .page { width: 100%; padding: 32pt 40pt 24pt; page-break-after: always; break-after: page; }
    .page:last-child { page-break-after: auto; break-after: auto; }
    .title { font-size: 17pt; font-weight: 700; margin: 2pt 0 2pt; color: #0B1220; }
    .sub { font-size: 9pt; color: #6B7280; margin-bottom: 8pt; }
    .h { display: flex; justify-content: space-between; font-size: 11pt; font-weight: 650; margin: 8pt 0 4pt; padding-bottom: 3pt; border-bottom: 1.2pt solid #12B5C8; }
    .h .r { font-weight: 500; color: #4B5563; font-size: 9pt; }
    .row { display: flex; padding: 2.4pt 0; border-bottom: 0.5pt solid #E5E7EB; }
    .row span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; padding-right: 4pt; }
    .row.head { font-weight: 650; color: #6B7280; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.4pt; }
    .row.dim { color: #9CA3AF; }
    .meta { color: #4B5563; font-size: 8.5pt; padding: 2pt 0; }
    .gap { height: 6pt; }
    footer { margin-top: 14pt; text-align: center; font-size: 8pt; color: #9CA3AF; }
  </style></head><body>${body}</body></html>`;
}

/** The same pages as plain text, for copying. */
export function reportText(pages: Page[]) {
  return pages.map((p) => p.lines.map((l) => {
    if (l.t === 'title') return `\n${l.text.toUpperCase()}${l.sub ? `\n${l.sub}` : ''}`;
    if (l.t === 'h') return `\n${l.text}${l.right ? `  (${l.right})` : ''}`;
    if (l.t === 'meta') return `  ${l.text}`;
    if (l.t === 'gap') return '';
    return (l.head ? '  ' : '  ') + l.cells.join(' | ');
  }).join('\n')).join('\n').trim();
}
