// A synthetic version 2 plan that uses every supported technique and the edge cases around them:
// per-set targets (top set and back-offs relative to it), tempo, the same exercise twice in one
// workout, drop sets, rest-pause, myo-reps with a stop rule, a cluster set, a mechanical drop,
// lengthened partials (as steps and as a whole set), a superset with transition and round rest, a
// timed hold, a one-sided exercise with its side rest, an optional exercise, coach rules, cardio and a
// rest day. Made up for testing; no real person's training.
//
// Used by the tests (src/domain/v2b.test.ts and __tests__/workout-engine.test.tsx: imports, runs, exports and round-trips), the published
// example (docs/beyond-v2/ai/synthetic-plan.json) and the simulator walkthrough (dated from today).
// Printed by scripts/synthetic-plan.mjs [YYYY-MM-DD].

export function syntheticPlan(start: string = new Date().toISOString().slice(0, 10)): any {
  const day = (n: number) => {
    const d = new Date(`${start}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const auto = { mode: 'auto' };
  return {
    format: 'beyond-training',
    version: 2,
    id: 'synthetic-all-techniques',
    revision: 1,
    name: 'Synthetic test plan: every technique',
    metadata: { timezone: 'UTC', goal: 'hypertrophy', priorityMuscles: ['chest', 'side delts'] },
    rules: [
      { id: 'harder-than-planned', when: { metric: 'rirBelowTarget', op: '>=', value: 2 }, then: { action: 'addRestSeconds', amount: 30 } },
      { id: 'reps-short', when: { metric: 'repsBelowMin', op: '>=', value: 2 }, then: { action: 'changeLoadPercent', amount: -5 } },
    ],
    entries: [
      {
        id: 'upper', date: day(0), type: 'strength', name: 'Upper · every technique', objective: 'Chest and back with intensity steps', durationTargetMinutes: 75,
        exercises: [
          {
            id: 'press-heavy', name: 'Incline Dumbbell Press', priority: 'essential', setup: { benchAngleDeg: 30 },
            notes: 'Shoulder blades back.',
            warmups: [{ percent: 40, reps: 8, restSeconds: 60 }, { percent: 70, reps: 4, restSeconds: 90 }],
            workingSets: [
              { id: 'press-top', type: 'topSet', load: auto, minReps: 6, maxReps: 8, rir: 1, restSeconds: 180 },
              { id: 'press-b1', type: 'backOff', load: { mode: 'relative', referenceSetId: 'press-top', percent: 85 }, minReps: 8, maxReps: 10, rir: 2, restSeconds: 150, tempo: '3-1-1-0' },
              { id: 'press-b2', type: 'backOff', load: { mode: 'relative', referenceSetId: 'press-top', percent: 85 }, minReps: 8, maxReps: 10, rir: 2, restSeconds: 150, tempo: '3-1-1-0' },
            ],
            alternatives: [{ name: 'Smith Machine Incline Bench Press', reason: 'equipmentUnavailable', loadMode: 'independent' }],
          },
          {
            id: 'row', name: 'Seated Cable Row', priority: 'essential', setup: { attachment: 'v-handle' },
            workingSets: [
              { id: 'row-1', type: 'working', load: auto, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120 },
              { id: 'row-2', type: 'working', load: auto, minReps: 8, maxReps: 12, rir: 1, restSeconds: 120,
                extensions: [{ id: 'row-rp', type: 'restPause', restBeforeSeconds: 20, rir: 0, maxReps: 6, optional: true }] },
            ],
          },
          {
            id: 'pullup', name: 'Pull-Up', priority: 'high',
            workingSets: [
              { id: 'pullup-c', type: 'working', load: auto, minReps: 3, maxReps: 3, rir: 2, restSeconds: 180,
                extensions: [{ id: 'pullup-bouts', type: 'cluster', clusters: 3, restBeforeSeconds: 20, rir: 2, maxReps: 3, optional: false }] },
            ],
          },
          {
            id: 'press-pump', name: 'Incline Dumbbell Press', priority: 'high',
            notes: 'Same exercise again, lighter: its own sets and history.',
            workingSets: [
              { id: 'pump-1', type: 'working', load: auto, minReps: 12, maxReps: 15, rir: 2, restSeconds: 90 },
              { id: 'pump-2', type: 'working', load: auto, minReps: 12, maxReps: 15, rir: 1, restSeconds: 90,
                extensions: [{ id: 'pump-myo', type: 'myoReps', miniSets: 4, restBeforeSeconds: 5, maxReps: 5, stopBelowReps: 3, rir: 1, optional: true }] },
            ],
          },
          {
            id: 'chest-machine', name: 'Machine Chest Press', priority: 'high',
            workingSets: [
              { id: 'cm-1', type: 'working', load: auto, minReps: 8, maxReps: 12, rir: 1, restSeconds: 120,
                extensions: [{ id: 'cm-mech', type: 'mechanicalDrop', variant: 'close grip', restBeforeSeconds: 0, rir: 0, maxReps: 10, optional: true }] },
            ],
          },
          {
            id: 'raise', name: 'Dumbbell Lateral Raise', priority: 'high',
            workingSets: [
              { id: 'raise-1', type: 'working', load: auto, minReps: 12, maxReps: 15, rir: 1, restSeconds: 90 },
              { id: 'raise-2', type: 'working', load: auto, minReps: 12, maxReps: 15, rir: 0, restSeconds: 90,
                extensions: [
                  { id: 'raise-d1', type: 'dropSet', loadPercent: 75, restBeforeSeconds: 0, rir: 0, maxReps: 12, optional: false },
                  { id: 'raise-d2', type: 'dropSet', loadPercent: 75, restBeforeSeconds: 0, rir: 0, maxReps: 12, optional: true },
                  { id: 'raise-part', type: 'partials', restBeforeSeconds: 0, rir: 0, maxReps: 8, optional: true },
                ] },
            ],
          },
          {
            id: 'curl', name: 'Incline Dumbbell Curl', priority: 'optional',
            workingSets: [
              { id: 'curl-1', type: 'working', load: auto, minReps: 10, maxReps: 12, rir: 1, restSeconds: 90 },
              { id: 'curl-2', type: 'working', load: auto, minReps: 10, maxReps: 12, rir: 1, restSeconds: 90 },
            ],
          },
          {
            id: 'pushdown', name: 'Cable Tricep Pushdown', priority: 'optional',
            workingSets: [
              { id: 'push-1', type: 'working', load: auto, minReps: 10, maxReps: 12, rir: 1, restSeconds: 90 },
              { id: 'push-2', type: 'working', load: auto, minReps: 10, maxReps: 12, rir: 1, restSeconds: 90 },
            ],
          },
        ],
        groups: [{ id: 'arms', type: 'superset', members: ['curl', 'pushdown'], rounds: 2, transitionSeconds: 15, restBetweenRoundsSeconds: 90 }],
      },
      {
        id: 'lower', date: day(1), type: 'strength', name: 'Lower · holds and one side',
        exercises: [
          {
            id: 'split-squat', name: 'Bulgarian Split Squat', priority: 'essential', unilateral: { startSide: 'weaker', sideRestSeconds: 30 },
            workingSets: [
              { id: 'ss-1', type: 'working', load: auto, minReps: 8, maxReps: 10, rir: 2, restSeconds: 120, tempo: '2-1-X-0' },
              { id: 'ss-2', type: 'working', load: auto, minReps: 8, maxReps: 10, rir: 2, restSeconds: 120, tempo: '2-1-X-0' },
            ],
          },
          {
            id: 'leg-ext', name: 'Leg Extension', priority: 'high', progression: 'double',
            workingSets: [
              { id: 'le-1', type: 'working', load: auto, minReps: 10, maxReps: 15, rir: 1, restSeconds: 90 },
              { id: 'le-2', type: 'working', load: auto, minReps: 10, maxReps: 15, rir: 1, restSeconds: 90, rangeOfMotion: 'lengthenedPartial' },
            ],
          },
          {
            id: 'calves', name: 'Standing Calf Raise', priority: 'high', progression: 'reps',
            workingSets: [
              { id: 'calf-1', type: 'working', load: auto, minReps: 12, maxReps: 20, rir: 1, restSeconds: 60,
                extensions: [{ id: 'calf-myo', type: 'myoReps', miniSets: 3, restBeforeSeconds: 10, maxReps: 6, rir: 1, optional: false }] },
            ],
          },
          {
            id: 'plank', name: 'Plank', priority: 'optional',
            workingSets: [
              { id: 'plank-1', type: 'working', load: auto, hold: { minSeconds: 30, maxSeconds: 45 }, rir: 2, restSeconds: 60 },
              { id: 'plank-2', type: 'working', load: auto, hold: { minSeconds: 30, maxSeconds: 45 }, rir: 2, restSeconds: 60 },
            ],
          },
        ],
      },
      {
        id: 'easy-run', date: day(2), type: 'cardio', name: 'Easy run',
        intervals: { activityType: 'Running', warmupSeconds: 300, workSeconds: 1200, recoverySeconds: 0, rounds: 1, cooldownSeconds: 300, workCue: 'Easy, can talk' },
      },
      { id: 'rest', date: day(3), type: 'rest', name: 'Rest' },
    ],
  };
}
