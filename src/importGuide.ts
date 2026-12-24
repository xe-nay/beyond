// The complete import format. "Copy the guide" on the Import screen copies this text into an AI chat,
// and scripts/make-import-doc.mjs writes the same text to docs/IMPORT-FORMAT.md. It contains no
// backticks so it can live in a template string; code blocks are indented by four spaces.
export const IMPORT_GUIDE = `# Beyond training import: the complete format

This guide explains every part of the file Beyond imports. It is written so you can paste it into an AI chat (ChatGPT, Gemini or any other) and then describe your training in your own words: the chat writes the file, you copy its reply and tap Paste in Beyond (Train > Import).

There are two versions of the file:
- Version 2 (the default for plans): every working set written out, so a plan can have top sets and back-off sets, weights relative to an earlier set, drop sets and rest-pause steps chained to the exact set they follow, supersets and giant sets with their own transition and round rest, setups, alternatives, priorities and coach rules. Version 2 is strict: an unknown field, a range out of bounds or a name that is not an exact catalog name stops the import with a message saying where and what to change.
- Version 1: past workouts with their results ("performed", section 5) and older plan files. Still read exactly as before.
A file is one version or the other. For a plan, write version 2 (section 4). For history, write version 1 (sections 4b and 5).

## Instructions for the AI writing the file

- Reply with ONE JSON object and nothing else. No comments, no trailing commas, no text before or after (a code block around it is fine).
- Follow the field names, types and ranges below exactly. Leave out a field you do not know rather than inventing a value.
- Weights in kilograms. Convert pounds: kg = lb x 0.4536, rounded to 0.5.
- RIR means "reps in reserve" (how many more reps were possible). If I give RPE instead: RIR = 10 - RPE.
- Give every entry a date in YYYY-MM-DD. If I say "last Monday" or "three weeks ago", work out the real date; if you do not know today's date, ask me before writing the file.
- Use exercise names as I say them, with the equipment when it matters ("Dumbbell Bench Press", "Cable Lateral Raise"). If I gave you Beyond's exercise list, copy names exactly from it. In a version 2 file names must be exact catalog names (or catalog ids in "exerciseId"): if you do not have the list, ask me for it (Import > Copy exercise names) before writing the file.
- For a plan, write version 2 (section 4) with a "revision" number; for results, version 1 with "performed" (section 5). Never mix them in one file.
- When the plan needs top and back-off sets, relative loads, drops, rest-pause, myo-reps, cluster sets, mechanical drops, partials, tempo, timed holds, one side at a time, the same exercise twice, or supersets with timed transitions, write them with the version 2 fields in section 4, not in notes.
- Use only the fields and values this guide lists. If something I ask for has no field here (uneven superset rounds, distance or AMRAP sets, sets timed by the app), say so in one sentence before the JSON and leave it out of the file, instead of inventing a field.
- Make a new file "id" for every file, unless I ask you to correct a file you already gave me: then keep the same file id and entry ids.
- Exercises counted in time (planks and other holds, stretches, carries, ropes, sprints, cardio machines; section 7b) get seconds, never reps: "hold" in version 2, minSeconds and maxSeconds in version 1, "seconds" for a result.
- For a plan, give every date of its period an entry: a workout, a cardio session or a rest day ("type": "rest").
- For cardio, put every pace in the pace fields (workPace, recoveryPace, warmupPace, cooldownPace) as minutes:seconds per km, a window "7:15-8:15" or one value "7:30". Follow the checklist at the end of section 8.
- For strength, use the set types in section 4 when the plan calls for them (groups, and steps chained to a set: drops, rest-pause, myo-reps, clusters, mechanical drops, partials). Put them where they make sense (usually the last set of an isolation exercise), not everywhere. Version 1 files use "superset" letters and "technique" instead (section 4b).
- When a cardio session changes as it goes (a treadmill at one incline then another, an incline or level pyramid, a ride with different climbs, a run that speeds up), write it with "segments" (section 8), one segment per change, on any machine or none. Do not split it into several entries or flatten it to one setting.


## 1. How importing works

- The app reads the file's period: its first and last date. Before importing you choose:
  - Replace this period: everything planned in the app between those dates is removed and the file's plan takes its place. Every date in the period with no workout or cardio in the file becomes a rest day (no program workout is shown there). Workouts already logged are never removed.
  - Keep what is there: nothing is deleted; days that already have something ask what to keep (below).
- One file holds any number of entries. Each entry is ONE workout, ONE cardio session or ONE rest day on ONE date.
- An entry with a "performed" block is history: a workout already done, with its sets, reps, weights and RIR. Its date must be today or earlier.
- An entry without "performed" is a plan for that date. A planned workout shows on Today as "Planned today" with a Start button, and as a ring on that day in the calendar. Planned cardio shows in the Cardio screen under "Planned", ready to start.
- The import does not create a repeating weekly program. Programs are made in the app (templates or Build my program). To plan several weeks, write one entry per workout per date.
- Before importing, the app lists every entry with its date and whether it is History or Planned. If any entry has an error, nothing is imported and the errors are listed (see section 10).
- Conflicts: when an entry falls on a date that already has a workout of the same type in the app (strength with strength, cardio with cardio), the app asks for that entry:
  - Mine: keep what is in the app, skip this entry (the default).
  - Import: use this entry and remove what the app had on that date (same type only).
  - Both: keep both.
  "For every day" sets one choice for all of them at once. A workout in progress in the app is never touched.
- Importing a file with the same file "id" again: entries that did not change show "Already in" and are skipped; entries that changed ask "Keep mine" or "Use import". This is how you correct a file without duplicating it.
- Everything is stored only on the phone.


## 2. The file

A version 2 plan:

    {
      "format": "beyond-training",
      "version": 2,
      "id": "plan-2026-12",
      "revision": 1,
      "name": "December block",
      "metadata": { "goal": "hypertrophy", "priorityMuscles": ["side delts", "upper chest"] },
      "entries": [ ... ],
      "rules": [ ... ]
    }

- revision (version 2, required): 1 for a new plan; when you change a plan already imported, keep its id and raise the revision by one. The app refuses an older revision, and the same revision with different content.
- metadata (optional): timezone, goal, priorityMuscles (text), for you and the coach export.
- rules (optional): coach suggestions, section 4 "Coach rules".

A version 1 file (history, older plans):

    {
      "format": "beyond-training",
      "version": 1,
      "id": "history-2026-09",
      "name": "September training log",
      "entries": [ ... ]
    }

- format (required): "beyond-training". Files from the old Kinetic app ("kinetic-training") also work.
- version (required): 1.
- id (strongly recommended): any short text, unique per file, such as "plan-2026-11" or "history-2026-09". Inside the app every entry is stored as file id + entry id, so two different files never collide, and re-importing the same file updates instead of duplicating. Without an id, the file id is "import".
- name (optional): a description for you; not stored.
- entries (required): a list with at least one entry.


## 3. Every entry

    {
      "id": "push-2026-09-14",
      "date": "2026-09-14",
      "type": "strength",
      "name": "Push",
      "notes": "Felt strong",
      ...
    }

- id (required): unique inside this file. Letters, digits and dashes, such as "push-2026-09-14". Keep it the same when you correct the file later.
- date (required): YYYY-MM-DD, a real calendar date.
- type: "strength" (the default when left out), "cardio" or "rest". Anything else is an error.
- name (optional): shown in the app, such as "Upper A" or "Easy run". Strength defaults to "Imported session"; cardio to its activity.
- notes (optional): free text kept with the workout.
- performed (optional): the results; makes the entry history. Only for today or earlier.

A strength entry needs "exercises" (the plan), "performed" with "sets" (the results), or both. A cardio entry needs "intervals". A rest entry needs nothing else:

    { "id": "rest-2026-11-01", "date": "2026-11-01", "type": "rest", "name": "Rest", "notes": "Walk if you like" }

Write a rest entry for every rest day of a plan, so the plan covers each date of its period (a strength, cardio or rest entry on every day). In "Replace this period" days without an entry become rest days anyway; in "Keep what is there" only rest entries mark them.


## 4. Strength plan, version 2: "exercises" with "workingSets"

Each exercise lists its working sets one by one, in order. Every object must have exactly the fields shown (optional ones may be left out); ids are letters, digits, "_", ".", ":" or "-", unique inside the entry.

    {
      "id": "upper-2026-12-07", "date": "2026-12-07", "type": "strength", "name": "Upper A",
      "objective": "Upper chest and side delts", "durationTargetMinutes": 70,
      "exercises": [
        {
          "id": "press", "name": "Incline Dumbbell Press", "priority": "essential",
          "setup": { "benchAngleDeg": 30 },
          "warmups": [ { "percent": 40, "reps": 8, "restSeconds": 60 }, { "percent": 80, "reps": 3, "restSeconds": 90 } ],
          "workingSets": [
            { "id": "press-top", "type": "topSet", "load": { "mode": "auto" }, "minReps": 6, "maxReps": 8, "rir": 1, "restSeconds": 180 },
            { "id": "press-b1", "type": "backOff", "load": { "mode": "relative", "referenceSetId": "press-top", "percent": 90 }, "minReps": 8, "maxReps": 12, "rir": 2, "restSeconds": 150 }
          ],
          "alternatives": [ { "name": "Smith Machine Incline Bench Press", "reason": "equipmentUnavailable", "loadMode": "independent" } ]
        },
        {
          "id": "lateral", "name": "Cable Lateral Raise", "priority": "high",
          "workingSets": [
            { "id": "lat1", "type": "working", "load": { "mode": "auto" }, "minReps": 12, "maxReps": 20, "rir": 2, "restSeconds": 90 },
            { "id": "lat2", "type": "working", "load": { "mode": "auto" }, "minReps": 12, "maxReps": 20, "rir": 1, "restSeconds": 90,
              "extensions": [ { "id": "lat2-drop", "type": "dropSet", "loadPercent": 75, "restBeforeSeconds": 0, "rir": 1, "maxReps": 15, "optional": true } ] }
          ]
        }
      ],
      "groups": [ ]
    }

Exercise fields:
- id (required): the exercise's id inside this entry. Groups and patches point to it.
- name (required) and exerciseId (optional): the exact catalog name, and optionally its catalog id; they must agree. No close matches: a name that is not exact is an error that names the closest catalog exercise.
- The same catalog exercise may appear more than once in an entry (a heavy bench press first, a lighter one later): give each its own id. Each one keeps its own sets, targets and history; the second never borrows the first one's weights.
- priority (optional): "essential", "high" or "optional". "Optional" exercises can be left out in one tap when short on time; nothing is skipped by default.
- setup (optional): benchAngleDeg (0 to 90), grip (text), equipmentProfileId (an id you choose for a machine or gym), attachment (lat pulldowns and seated cable rows, the values in section 4b).
- notes (optional): shown under the exercise.
- warmups (optional, up to 6): percent of the first working set's weight (1 to 100), reps (1 to 50), restSeconds (0 to 600) after it. Leave out for no warm-up.
- workingSets (required, 1 to 10): the sets below.
- alternatives (optional, up to 10): exact names to switch to, each with a reason ("equipmentUnavailable", "preference", "discomfort" or your own words) and "loadMode": "independent" (weights never carry over between exercises). They are offered first on the workout's Swap screen.
- unilateral (optional): one side at a time, { "startSide": "left" | "right" | "weaker", "sideRestSeconds": 0 to 180 }. "weaker" starts with the side that did fewer reps last time. Left and right are logged on the same set.
- countIn (optional): "reps" keeps a timed exercise (section 7b) counted in reps.
- progression (optional): how the start weight moves next time: "rir" (the app's rule, the default: reps and RIR set the weight), "double" (same weight until every set reaches the top of the range), "reps" (the weight stays, reps go up) or "fixed" (the plan's weights, nothing suggested).

Working set fields (all required except extensions, tempo, hold and rangeOfMotion):
- id: unique in the entry.
- type: "working", "topSet" (the heaviest, usually first) or "backOff" (lighter sets after it).
- load: how the weight is chosen:
  - { "mode": "auto" }: from this exercise's history (the start-weight rule below); with no history, chosen on the warm-up.
  - { "mode": "fixedKg", "kg": 40 }: a set weight (0 to 2000; per dumbbell for dumbbells, see section 6).
  - { "mode": "relative", "referenceSetId": "press-top", "percent": 90 }: a share (1 to 200%) of the weight actually lifted on an EARLIER set of the SAME exercise. Until that set is done it shows the planned weight, marked provisional. It cannot point to itself, a later set, a step or another exercise.
- minReps, maxReps: 1 to 50, minReps not above maxReps. Leave both out for a timed hold.
- hold: time instead of reps, { "minSeconds": 30, "maxSeconds": 45 } (1 to 600). Give it to every exercise counted in time (section 7b), and to any other you want held. A timed set has no minReps, maxReps, tempo or extensions; the lifter times it on the workout screen.
- tempo (optional): seconds per phase as "eccentric-bottom-concentric-top", such as "3-1-1-0"; X for "as fast as you can control" ("2-1-X-0"). Shown with the set and kept in the record; the app does not time reps.
- rangeOfMotion (optional): "lengthenedPartial" for a set done entirely in the stretched half of the movement ("full" is the default).
- rir: target reps in reserve, 0 to 5.
- restSeconds: rest after the set, 15 to 600. With steps chained to the set, the rest starts after the last step.
- extensions (optional, 1 to 5): steps right after this set, in order:
  - Drop: { "id": "lat2-drop", "type": "dropSet", "loadPercent": 75, "restBeforeSeconds": 0, "rir": 1, "maxReps": 15, "optional": true }. loadPercent (5 to 95) of the previous step's actual weight, rounded to the equipment; restBeforeSeconds must be 0. When rounding leaves nothing lighter, the app says so and lets you pick a weight or skip.
  - Rest-pause: { "id": "curl-rp", "type": "restPause", "restBeforeSeconds": 20, "rir": 1, "maxReps": 8, "optional": true }. Same weight after restBeforeSeconds (5 to 60); no loadPercent.
  - Myo-reps: { "id": "raise-myo", "type": "myoReps", "miniSets": 4, "restBeforeSeconds": 5, "maxReps": 5, "stopBelowReps": 3, "rir": 1, "optional": true }. After the activation set (the working set itself), up to miniSets (1 to 8) mini-sets at the same weight, each after restBeforeSeconds (3 to 30, a few breaths); the series ends early when a mini-set gets fewer reps than stopBelowReps (optional, 1 to maxReps). Written once, it runs as miniSets steps.
  - Cluster: { "id": "pull-bouts", "type": "cluster", "clusters": 3, "restBeforeSeconds": 20, "maxReps": 3, "rir": 2, "optional": false }. The set split into bouts: the working set is the first bout, then clusters (1 to 9) more bouts of maxReps (1 to 10) at the same weight, each after restBeforeSeconds (5 to 60). Together they are ONE set; optional must be false, and a cluster is the only step on its set (no drops or other steps with it).
  - Mechanical drop: { "id": "press-mech", "type": "mechanicalDrop", "variant": "close grip", "restBeforeSeconds": 0, "rir": 0, "maxReps": 10, "optional": true }. Straight on with an easier variation (variant, in words, 1 to 100 characters) at the same weight, or at loadPercent (5 to 100) of it; restBeforeSeconds 0 to 30. variantExerciseName (optional) names the variation's exact catalog exercise when there is one.
  - Partials: { "id": "raise-part", "type": "partials", "restBeforeSeconds": 0, "rir": 0, "maxReps": 8, "optional": true }. Lengthened partial reps added straight after the full reps, same weight; restBeforeSeconds must be 0.
  - rir (0 to 5) and maxReps (1 to 50) are the stopping cue and the safety cap. optional (true or false): an optional step can be skipped in one tap, and is the first thing a coach rule may skip (and a deload week leaves out).
  - At most 5 steps written on a set and 10 once myo-rep mini-sets and cluster bouts are counted one by one.
  - Steps are logged apart from working sets: they count as steps, never as extra sets and never in the weight progression.

Groups (supersets, giant sets, circuits), in "groups" of the entry:

    "groups": [
      { "id": "arms", "type": "superset", "members": ["curl", "pushdown"], "rounds": 3, "transitionSeconds": 15, "restBetweenRoundsSeconds": 120 }
    ]

- type: "superset", "giantSet" or "circuit"; members: 2 to 10 exercise ids of this entry, listed next to each other and in the same order in "exercises"; an exercise is in one group at most.
- rounds (1 to 10): every member must have exactly that many working sets (uneven rounds are refused, not cut).
- transitionSeconds (0 to 600): the timer from one member to the next; restBetweenRoundsSeconds (0 to 600): the rest after the last member of a round. Warm-ups come before the first round.

Coach rules ("rules" at the file's top level, up to 20): suggestions the workout screen shows after a set; nothing changes unless the lifter taps "Do it", and every answer is kept.

    "rules": [
      { "id": "harder-than-planned", "when": { "metric": "rirBelowTarget", "op": ">=", "value": 2 }, "then": { "action": "addRestSeconds", "amount": 30 } },
      { "id": "short-on-reps", "when": { "metric": "repsBelowMin", "op": ">=", "value": 2 }, "then": { "action": "changeLoadPercent", "amount": -5 }, "exercises": ["press"] }
    ]

- metric: "actualRir" (the RIR logged), "rirBelowTarget" (planned RIR minus logged RIR), "repsBelowMin" (lowest target minus reps done), "repsAboveMax" (reps done minus highest target). A set with no RIR logged never triggers an RIR rule.
- op: "<", "<=", ">", ">=", "=="; value: -50 to 50.
- action: "addRestSeconds" (amount 5 to 180), "changeLoadPercent" (amount -20 to 10, not 0), "skipOptionalExtensions" (no amount).
- exercises (optional): exercise ids or catalog ids it applies to; all when left out. Each rule fires once per exercise per workout. Nothing else is allowed: no scripts, links or other fields.

What version 2 does not have (say so instead of inventing a field): uneven superset rounds, distance or AMRAP sets, the app timing reps to a tempo, results ("performed": use a version 1 file).

The published JSON Schemas (docs/beyond-v2/schemas in the app's repository) describe exactly these fields and limits. A few things only the app can check: exact catalog names, a relative load pointing to an earlier set, ids used once, minReps not above maxReps, groups listed in order with matching rounds, a cluster alone on its set, real calendar dates and revisions.


## 4b. Strength plan, version 1: "exercises"

The planned exercises, in the order they are done (version 1 files):

    "exercises": [
      { "name": "Bench Press", "sets": 4, "minReps": 6, "maxReps": 8, "rir": 2, "restSeconds": 180, "loadKg": 80, "warmupSets": 2 },
      { "name": "Incline Dumbbell Press", "sets": 3, "minReps": 8, "maxReps": 12, "rir": 1, "restSeconds": 120, "superset": "A" },
      { "name": "Cable Fly", "sets": 3, "minReps": 12, "maxReps": 15, "rir": 1, "restSeconds": 60, "superset": "A" },
      { "name": "Cable Lateral Raise", "sets": 3, "minReps": 12, "maxReps": 15, "rir": 1, "restSeconds": 60, "technique": { "type": "dropSet", "count": 2, "dropPercent": 25, "on": "last" } },
      { "name": "Leg Extension", "sets": 2, "minReps": 12, "maxReps": 15, "rir": 0, "restSeconds": 90, "technique": { "type": "restPause", "count": 3, "restSeconds": 15 } }
    ]

- name or exerciseId (one required): the exercise. See section 7 for how names are matched.
- sets: working sets, 1 to 10. Default 3.
- minReps: bottom of the rep range, 1 to 50. Default 8.
- maxReps: top of the rep range, from minReps to 50. Default 12, or equal to minReps when only minReps is given. For a fixed number of reps, give the same value to both.
- minSeconds, maxSeconds: instead of minReps and maxReps for an exercise counted in time (section 7b), 1 to 600: { "name": "Plank", "sets": 3, "minSeconds": 30, "maxSeconds": 60, "restSeconds": 60 }.
- rir: target reps in reserve, 0 (to failure) to 5. Default 2.
- restSeconds: rest after each set, 15 to 600. Default 120. The rest timer starts with this value after every set.
- loadKg (optional): target weight (see section 6 for what the number means per equipment).
- warmupSets: warm-up sets before the working sets, 0 to 5. Default 0.
- warmups (optional): the warm-up sets written out, each a percentage of the working weight and its reps, lightest first, up to 6, such as [{ "percent": 40, "reps": 6 }, { "percent": 80, "reps": 4 }]. They replace the app's default ramp and set warmupSets. Without them the app ramps up to the working weight by itself: 1 set at 70% x 5; 2 sets at 40% x 6 and 80% x 4; 3 sets at 40% x 8, 60% x 5 and 80% x 3. Compound lifts usually take 1 to 3 warm-ups; isolation exercises later in a session often need none.
- superset (optional): a letter, "A", "B" or "C". Exercises with the same letter are done back to back: one set of each, then the rest. Two exercises make a superset, three or more a giant set.
- technique (optional): an intensity technique right after the working set, logged as its own mini-sets (they count for volume, not for the weight progression):
  - Drop set: { "type": "dropSet", "count": 2, "dropPercent": 20, "on": "last" }. After the set, lower the weight by dropPercent (5 to 50, default 20) and go again close to failure with no rest, count times (1 to 5, default 2). "dropSets": 2 is short for this.
  - Rest-pause: { "type": "restPause", "count": 3, "restSeconds": 15, "on": "last" }. After the set, rest restSeconds (5 to 60, default 15) and do mini-sets with the same weight, count times (1 to 5, default 3).
  - on: "last" (default) after the last working set only, or "all" after every working set.
  - The app sets the next drop's weight, skips the rest timer between drops, times the rest-pause pauses, shows the chain under its set and on the Lock Screen.
- attachment (optional, lat pulldowns and seated cable rows only): the bar or handle on the cable, one of "neutral-wide", "neutral-medium", "neutral-shoulder", "neutral-close", "v-handle" (handles with palms facing each other, from wide to hands almost together), "straight-bar", "lat-bar" (the classic wide bar with angled ends). Give one when the plan asks for a particular grip, such as { "name": "Lat Pulldown", "attachment": "neutral-medium" }; the lifter can change it during the workout.

Values outside a range are brought to the nearest allowed value.

How the app picks each exercise's starting weight from the rep range and RIR: from last session's working sets, reps + RIR gives the reps possible, and the weight for the reps trained at with the planned RIR follows (Epley), using the median of the sets. Sets done with more in reserve than planned move the weight up, harder ones down. Every set at the top of the range with the planned RIR means at least one step up; most sets under the bottom, at least one step down; never more than 10% at once. So set rep ranges and RIR you mean, and ask for RIR on every set.


## 5. Strength results: "performed"

    "performed": {
      "startedAt": "2026-09-14T18:00:00+02:00",
      "finishedAt": "2026-09-14T19:05:00+02:00",
      "sessionRpe": 8,
      "sets": [
        { "name": "Bench Press", "reps": 10, "loadKg": 40, "warmup": true },
        { "name": "Bench Press", "reps": 8, "loadKg": 80, "rir": 2 },
        { "name": "Bench Press", "reps": 7, "loadKg": 80, "rir": 1, "actualRestSeconds": 180 },
        { "name": "Incline Dumbbell Press", "reps": 10, "loadKg": 30, "implements": 2, "rir": 2 },
        { "name": "Pull-ups", "reps": 8, "loadKg": 0, "rir": 1 },
        { "name": "Pull-ups", "reps": 6, "loadKg": 10, "rir": 1 }
      ]
    }

- startedAt, finishedAt (optional): date and time in ISO 8601 with the time zone, as above. Defaults: 12:00 and 13:00 UTC on the entry's date (a one-hour session).
- sessionRpe (optional): how hard the whole session felt, 1 to 10.
- sets (required for results): one object per set, in the order they were done.
  - name or exerciseId (required).
  - reps (required): repetitions done.
  - seconds: instead of reps for a timed set (a plank, a carry, a stretch): the seconds held or worked, such as { "name": "Plank", "seconds": 62 }.
  - loadKg: the weight (see section 6). 0 for bodyweight.
  - rir (optional): reps in reserve, 0 to 10. Leave it out if unknown.
  - warmup (optional): true for warm-up sets. Default false. Warm-ups do not count toward volume, records or fatigue.
  - implements (optional): for dumbbells and kettlebells, 1 or 2 held at once. When left out, the app decides from the exercise: 2 for two-handed dumbbell work (presses, curls, raises), 1 for one-arm, single-leg, goblet, concentration and most kettlebell moves.
  - completedAt (optional): when the set was finished, ISO 8601. Default noon on the entry's date.
  - actualRestSeconds (optional): rest taken before this set.
  - type (optional): "drop" for a drop-set mini-set, "restPause" for a rest-pause mini-set, right after the working set it extends. Leave it out for normal sets.

A history entry may have only "performed" (the usual case for past workouts) or also "exercises" (what was planned that day).

What the app does with history: personal records and estimated 1RM (Epley formula, sets of 10 reps or fewer), volume (weight x number of dumbbells x reps), strength and volume charts, the muscle map, fatigue signals (many sets near failure, falling reps at the same weight), progression advice, and the "last time" values that prefill your sets the next time you do the exercise.


## 6. What "loadKg" means per equipment

- Barbell, EZ bar, trap bar, Smith machine: the total on the bar, bar included (an Olympic bar is 20 kg).
- Dumbbells: the weight of ONE dumbbell. Say how many were used with "implements".
- Kettlebells: the weight of one kettlebell, with "implements" for two.
- Cable and machines: the number on the stack or pin. Plate-loaded machines: the plates loaded.
- Bodyweight and bands: 0, or the added weight (vest, belt). Assisted machines (assisted pull-ups and dips): what the machine takes off, as a number under 0 (-20 for 20 kg of help).


## 7. Exercise names

Beyond has 1,388 exercises (RepDB and free-exercise-db). A name is matched in this order:

1. An exact exercise id (from an exported template, or old Kinetic ids like "Dumbbell_Bench_Press").
2. Common short names: Squat (Barbell Back Squat), Deadlift, Bench / Bench Press, Overhead / Military / Shoulder Press, Row / Barbell Row / Bent-over Row, Hip Thrust, Curl / Bicep Curl, Dips, Chin-ups, Pull-ups, Push-ups, Calf Raise, Lateral Raise.
3. The exact catalog name, ignoring case, spaces and punctuation.
4. Otherwise the exercise whose name holds all your words with the fewest extra words; plurals are fine, and a plain "Barbell" or "Dumbbell" is preferred when the equipment is not given.

Examples of what names become:

    Bench Press             -> Barbell Bench Press
    Incline Dumbbell Press  -> Incline Dumbbell Press
    Romanian Deadlift       -> Romanian Deadlift
    Lat Pulldown            -> Lat Pulldown
    Seated Cable Row        -> Seated Cable Row
    Lateral Raises          -> Dumbbell Lateral Raise
    Hammer Curl             -> Dumbbell Hammer Curl
    Tricep Pushdown         -> Cable Tricep Pushdown
    Face Pull               -> Cable Face Pull
    Leg Curl                -> Lying Leg Curl
    Skull Crushers          -> Skull Crusher
    Calf Raise              -> Machine Calf Raise

Be specific when the variant matters: "Dumbbell Shoulder Press", "Smith Machine Squat", "Seated Leg Curl". A name that matches nothing stops the import with an error naming it. For exact names, tap "Copy exercise names" on the Import screen and give the list to the AI.



## 7b. Exercises counted in time

Some exercises are timed, not counted: the lifter starts the timer on the set and stops it. Always give them seconds, never reps:

- Holds: planks and side planks, wall sit, dead hang, hollow hold, L-sit, levers, handstand hold, and every name that says hold: usually 20 to 60 seconds, the hardest ones 5 to 20.
- Stretches, yoga poses and foam rolling (SMR): usually 30 to 60 seconds.
- Carries, sled pushes and drags, battle ropes, jump rope, crawls: usually 20 to 60 seconds; sprints 10 to 30.
- Cardio machines, running and walking inside a strength workout: 300 to 600 seconds. (A cardio session of its own is a "cardio" entry, section 8.)

The list copied from the app (Import > Copy exercise names) ends with these exercises under their own heading. Weight can still be added (a plank with a plate): it goes in loadKg or load as usual. Effort is the time itself: rir is not shown for them unless a version 2 plan writes it.

Mountain climbers, jumping jacks, high knees, butt kicks and circles are counted in reps; give them seconds the same way when you want them timed.

If a plan still asks a timed exercise for reps, 15 or more are read as seconds; fewer say nothing about time, and the exercise starts from its usual seconds. To keep reps on purpose, add "countIn": "reps" to that exercise (both versions). Results ("performed") are kept exactly as written.


## 8. Cardio

A cardio entry is one guided session the phone times and talks you through. Every session has the same shape:

    warm-up  ->  work, recovery, work, recovery ... work  ->  cool-down
                 (rounds x work, rounds - 1 recoveries: no recovery after the last work)

Planned length = warmupSeconds + rounds x workSeconds + (rounds - 1) x recoverySeconds + cooldownSeconds.

Or, for a session that changes as it goes, with segments (see "segments" below):

    warm-up  ->  segment 1, segment 2 ... segment N  ->  cool-down
                 (each segment with its own time, settings, cue and pace; "rounds" repeats the whole list)

- A steady session (an easy 40-minute run) is ONE round: "rounds": 1, "workSeconds": 2400, no recovery.
- Run/walk intervals: work = the running part, recovery = the walking part.
- Phases are timed, not measured by distance. For "6 x 400 m", estimate each repeat's time from its pace (400 m at 5:00 /km = 120 seconds).
- Without segments, every work phase in one session is the same length with the same targets, and so is every recovery. A session that changes inside (10 minutes at one incline then 10 at another, a pyramid, 3 x 1 min then 3 x 2 min) is written with segments.

Example: run/walk intervals with a pace for every phase.

    {
      "id": "run-walk-2026-10-26",
      "date": "2026-10-26",
      "type": "cardio",
      "name": "Run/walk A, week 1",
      "notes": "Jog stays conversational, RPE 4-5. Repeat the week if sore.",
      "intervals": {
        "activityType": "Running",
        "warmupSeconds": 300,
        "workSeconds": 90,
        "recoverySeconds": 120,
        "rounds": 6,
        "cooldownSeconds": 300,
        "warmupCue": "Brisk walk",
        "workCue": "Easy jog",
        "recoveryCue": "Walk",
        "cooldownCue": "Walk",
        "warmupPace": "10:30-12:30",
        "workPace": "7:15-8:15",
        "recoveryPace": "10:00-12:00",
        "cooldownPace": "10:30-12:30",
        "paceUnit": "km",
        "countdownSeconds": 5
      }
    }

### intervals: every field

Lengths (whole seconds). Each one can instead be given in minutes with the same name ending in Minutes ("warmupMinutes": 5 is 300 seconds).

- warmupSeconds: 0 to 3600. Default 0 (no warm-up).
- workSeconds (required unless there are segments): length of ONE work phase, 5 to 14400.
- recoverySeconds: length of ONE recovery between work phases, 0 to 3600. Default 0.
- rounds: how many work phases, a whole number 1 to 50. Default 1.
- cooldownSeconds: 0 to 3600. Default 0.

The activity:

- activityType: exactly one of Running, Walking, Cycling, Rowing, Swimming, Elliptical, Stairs, HIIT. Default Running. Run, jog and treadmill are read as Running; walk and hike as Walking; bike and spin as Cycling. Anything else stops the import with an error.
- Running, Walking and Cycling are measured by GPS outdoors: distance, live pace and pace coaching. The others are timed only, so their paces are ignored; use cues for effort.

The machine (optional): when the session is on a machine, name it and say what to set it to in each phase.

- machine: one of treadmill, stepmill, stepper, elliptical, bike-indoor, bike-outdoor, air-bike, rower, ski-erg. Everyday names work too (StairMaster, spin bike, stationary bike, Assault bike, Concept2, cross-trainer). Without activityType, the machine sets it.
- Indoor machines (all but bike-outdoor) are timed, not measured by GPS: the phone is not moving. Put the targets in the settings below, not in the pace fields. On a treadmill a pace written in a pace field is turned into the belt speed (7:30 per km = 8 km/h).
- warmupSettings, workSettings, recoverySettings, cooldownSettings: what to set the machine to in that phase, shown on screen and spoken as the phase starts ("Speed 10 kilometres an hour. Incline 2 percent."). Each value is one number or a range "80-90" (lowest-highest).

What each machine takes, and the values allowed:

    machine        activityType         settings
    treadmill      Running or Walking   speedKmh (0.5-30; or speedMph), inclinePct (-6 to 40)
    stepmill       Stairs               level (1-40), stepsPerMin (10-200)
    stepper        Stairs               level (1-40), stepsPerMin (10-200)
    elliptical     Elliptical           level (1-40), inclinePct (-6 to 40), strideRate (20-300 strides per minute)
    bike-indoor    Cycling              level (1-40), cadenceRpm (20-200), powerW (10-2500)
    bike-outdoor   Cycling              cadenceRpm (20-200), powerW (10-2500); measured by GPS
    air-bike       Cycling or HIIT      cadenceRpm (20-200), powerW (10-2500)
    rower          Rowing               damper (1-10), strokeRate (10-60), split500 ("1:00" to "5:00" per 500 m), powerW
    ski-erg        Rowing               damper (1-10), strokeRate (10-60), split500, powerW

What the numbers mean on real machines, to choose sensible targets:

- Treadmill: commercial ones go about 0.8-25 km/h and 0-15% incline (some -3% decline, incline trainers to 40%). Incline walking: 4.5-6 km/h at 8-15%.
- StepMill (a revolving staircase, StairMaster type): level 1 is about 24 steps a minute and level 20 about 162, roughly 7 more per level (level 7 = 66, level 9 = 80). Give both level and stepsPerMin when you can.
- Stair stepper (two pedals): its level is its own resistance scale; give stepsPerMin as the target.
- Elliptical: resistance levels run 1-10 up to 1-40 depending on the model; 100-150 strides a minute is a typical working pace.
- Indoor bike: resistance has no common scale (a knob or 1-20/1-100 levels): give level only as a rough guide and lead with cadence. Seated flat 80-110 rpm, seated climb 60-80 rpm with more resistance, sprints 90-120 rpm. powerW only when the bike shows watts.
- Air bike: air resistance rises with effort, there are no levels: set cadenceRpm or powerW.
- Rower: Concept2 suggests damper 3-5. Steady work 18-24 strokes a minute, hard intervals 26-32. split500 is the pace per 500 m ("2:05").
- SkiErg: start at damper 3 or lower.

Example: incline walk on a treadmill.

    {
      "id": "incline-walk-2026-11-12", "date": "2026-11-12", "type": "cardio", "name": "Incline walk",
      "intervals": {
        "machine": "treadmill", "activityType": "Walking",
        "warmupSeconds": 300, "warmupSettings": { "speedKmh": 4.5, "inclinePct": 2 },
        "workSeconds": 1500, "workSettings": { "speedKmh": 5.2, "inclinePct": 10 },
        "cooldownSeconds": 300, "cooldownSettings": { "speedKmh": 4, "inclinePct": 0 }
      }
    }

Example: StepMill intervals.

    {
      "id": "stairs-2026-11-13", "date": "2026-11-13", "type": "cardio", "name": "StepMill 6 x 1 min",
      "intervals": {
        "machine": "stepmill",
        "warmupSeconds": 180, "warmupSettings": { "level": 5, "stepsPerMin": 52 },
        "workSeconds": 60, "workSettings": { "level": 12, "stepsPerMin": 101 }, "workCue": "Hard",
        "recoverySeconds": 90, "recoverySettings": { "level": 6, "stepsPerMin": 59 }, "rounds": 6,
        "cooldownSeconds": 120, "cooldownSettings": { "level": 4 }
      }
    }

Targets for each phase (all optional):

- warmupPace, workPace, recoveryPace, cooldownPace: the pace window for that phase, as minutes:seconds per km (or per mile with "paceUnit": "mi"). Write a window "7:15-8:15" (fastest-slowest) or one target "7:30". Also accepted: "7:30 /km", "8:00 min/mi", a number of seconds per km (450), or { "fast": "7:15", "slow": "8:15" }. A pace with any other unit ("/500m", "km/h") stops the import with an error.
- paceUnit: "km" (default) or "mi". How paces are read when they have no unit, shown and spoken.
- warmupCue, workCue, recoveryCue, cooldownCue: a few words shown on screen and spoken at the start of the phase: an effort or what to do ("Easy jog", "Walk", "Tempo", "Hard", "All out", "Light paddle"). Keep each under 30 characters. Defaults: warm-up "Easy", cool-down "Ease down", work and recovery none.
- A pace written inside a cue ("Easy walk 10:00-12:00 min/km") is read as that phase's pace when its pace field is missing, but prefer the pace fields.
- countdownSeconds: beeps before each phase change, 0 to 30. Default 5. The app plays 3, 5, 10 or 15 seconds of beeps (the nearest length below); 0 plays only the change tone.

### segments: a session that changes as it goes

Use segments whenever the targets change during the session: a treadmill walk at 6% for 10 minutes then 10% for 10 minutes, an incline pyramid, a StepMill that goes up a level every few minutes, an indoor ride with climbs at different cadences, a rower pyramid, a run that gets faster. They work the same on every machine, and without a machine (outdoors, with a pace per segment).

- segments: a list of 1 to 40 steps, done in order. It takes the place of workSeconds, workCue, workPace and workSettings: leave those out.
- Each segment is an object:
  - seconds (or minutes): its length, 5 to 14400 seconds. Required.
  - settings: what to set the machine to in this segment, with the same names and ranges as the phase settings above. Needs "machine".
  - cue: a few words shown and spoken ("Hill", "Steeper", "Push", "Easy").
  - pace: a pace window, written like workPace. Coached by GPS outdoors; on a treadmill it becomes the belt speed.
  - kind: "work" (default) or "recovery" for an easy segment between harder ones. It changes only the colour and how it is named.
- Give each segment its full settings (speed AND incline, not only the one that changes): the app works out what changed, and the voice says only that.
- rounds: how many times the whole list is done, default 1. recoverySeconds (with recoverySettings, recoveryCue) is a rest between rounds; leave it out for none.
- warmupSeconds and cooldownSeconds, with their settings, cues and paces, work as above.
- Planned length = warmupSeconds + rounds x (all segments) + (rounds - 1) x recoverySeconds + cooldownSeconds.

How requests become segments:

- "Treadmill 10 min at 6% then 10 min at 10%, 5.5 km/h": two segments of 600 seconds, both with speedKmh 5.5, inclinePct 6 then 10.
- "Incline pyramid 2-4-6-8-6-4-2, 2 minutes each": seven segments of 120 seconds.
- "StepMill 5 min at level 6, 8, then 10": three segments with level (and stepsPerMin).
- "3 times: 3 min at 8% incline, 2 min flat": "rounds": 3 and two segments, the flat one "kind": "recovery".
- "Run 10 min easy, 10 min steady, 5 min fast": three segments, each with its own pace.
- One setting for the whole session, or the same work and recovery repeated: no segments, use workSeconds and rounds.

Example: two hills on a treadmill (the incline changes after 10 minutes).

    {
      "id": "treadmill-hills-2026-11-14", "date": "2026-11-14", "type": "cardio", "name": "Treadmill two hills",
      "intervals": {
        "machine": "treadmill", "activityType": "Walking", "countdownSeconds": 10,
        "warmupSeconds": 300, "warmupSettings": { "speedKmh": 5, "inclinePct": 1 }, "warmupCue": "Easy walk",
        "segments": [
          { "minutes": 10, "settings": { "speedKmh": 5.5, "inclinePct": 6 }, "cue": "Hill" },
          { "minutes": 10, "settings": { "speedKmh": 5.5, "inclinePct": 10 }, "cue": "Steeper" }
        ],
        "cooldownSeconds": 300, "cooldownSettings": { "speedKmh": 4.5, "inclinePct": 0 }
      }
    }

Example: an incline pyramid, the speed easing as it gets steeper.

    {
      "id": "incline-pyramid-2026-11-15", "date": "2026-11-15", "type": "cardio", "name": "Incline pyramid",
      "intervals": {
        "machine": "treadmill", "activityType": "Walking",
        "warmupMinutes": 5, "warmupSettings": { "speedKmh": 5, "inclinePct": 1 },
        "segments": [
          { "minutes": 3, "settings": { "speedKmh": 6, "inclinePct": 4 } },
          { "minutes": 3, "settings": { "speedKmh": 5.8, "inclinePct": 8 } },
          { "minutes": 3, "settings": { "speedKmh": 5.4, "inclinePct": 12 }, "cue": "Top" },
          { "minutes": 3, "settings": { "speedKmh": 5.8, "inclinePct": 8 } },
          { "minutes": 3, "settings": { "speedKmh": 6, "inclinePct": 4 } }
        ],
        "cooldownMinutes": 5, "cooldownSettings": { "speedKmh": 4.5, "inclinePct": 0 }
      }
    }

Example: a StepMill climbing a level every 4 minutes, twice through with 2 easy minutes between.

    {
      "id": "stepmill-ladder-2026-11-16", "date": "2026-11-16", "type": "cardio", "name": "StepMill ladder",
      "intervals": {
        "machine": "stepmill", "warmupMinutes": 3, "warmupSettings": { "level": 4 },
        "segments": [
          { "minutes": 4, "settings": { "level": 6, "stepsPerMin": 59 } },
          { "minutes": 4, "settings": { "level": 8, "stepsPerMin": 73 } },
          { "minutes": 4, "settings": { "level": 10, "stepsPerMin": 87 }, "cue": "Hard" }
        ],
        "rounds": 2, "recoveryMinutes": 2, "recoverySettings": { "level": 4 }, "recoveryCue": "Easy",
        "cooldownMinutes": 3, "cooldownSettings": { "level": 3 }
      }
    }

Example: indoor bike climbs, seated then standing.

    {
      "id": "bike-climbs-2026-11-17", "date": "2026-11-17", "type": "cardio", "name": "Bike climbs",
      "intervals": {
        "machine": "bike-indoor", "warmupMinutes": 5, "warmupSettings": { "cadenceRpm": "85-95" },
        "segments": [
          { "minutes": 4, "settings": { "level": 8, "cadenceRpm": "70-75" }, "cue": "Seated climb" },
          { "minutes": 2, "settings": { "level": 4, "cadenceRpm": "90-95" }, "kind": "recovery", "cue": "Spin easy" },
          { "minutes": 3, "settings": { "level": 11, "cadenceRpm": "60-65" }, "cue": "Standing climb" },
          { "minutes": 2, "settings": { "level": 4, "cadenceRpm": "90-95" }, "kind": "recovery", "cue": "Spin easy" }
        ],
        "rounds": 2, "cooldownMinutes": 5
      }
    }

Example: a progression run outdoors (GPS coaches the pace of each segment).

    {
      "id": "progression-2026-11-18", "date": "2026-11-18", "type": "cardio", "name": "Progression run",
      "intervals": {
        "activityType": "Running",
        "segments": [
          { "minutes": 10, "pace": "6:00-6:20", "cue": "Easy" },
          { "minutes": 10, "pace": "5:30-5:45", "cue": "Steady" },
          { "minutes": 5, "pace": "5:00-5:10", "cue": "Fast" }
        ],
        "cooldownMinutes": 5, "cooldownPace": "6:30-7:30"
      }
    }

Put explanations, RPE and the talk test in the entry's "notes": they are shown in full on the day and on Today, not spoken.

### What happens during the session

- Before each change: the countdown beeps, then a tone.
- As each phase starts, a voice says it, for example: "Round 2 of 6. Work, 90 seconds. Easy jog. Pace 7 15 to 8 15 per kilometre." On recoveries it says how many rounds are left; on the last work phase, "Last round". At the end: "Workout complete".
- With segments it names each one and says only what changes on the machine: "Segment 2 of 2, 10 minutes. Steeper. Incline up to 10 percent." The last one is "Last segment". With rounds, the first segment of each round also says the round.
- On a machine, shortly before a change (just before the countdown beeps, in phases of a minute or more), a heads-up gives time to reach the console: "Coming up: incline up to 10 percent."
- The screen shows the current segment or phase with its settings, the next one with what to set, and dots for the segments (or rounds). The Lock Screen and Dynamic Island show the segment and its settings.
- Halfway through any phase of 4 minutes or more, it says the time left.
- With a pace window on a GPS activity, after the first 30 seconds of the phase: "Pick it up" when slower than the window for 8 seconds, "Ease off" when faster, then "Back on pace" when you return, with your live pace and the target. At most once every 40 seconds. A little slack each way (4% slower, 6% faster) keeps GPS wobble from nagging.
- This also works with the screen locked, as long as the phone's sound is on. The voice can be turned off in the cardio screen or the timer settings.

### performed for cardio (history)

    "performed": { "minutes": 42, "distanceKm": 8.2, "rpe": 7, "avgHr": 152 }

- minutes: duration. Default: the planned length.
- distanceKm (optional): distance in kilometres (miles x 1.609).
- rpe (optional): effort 1 to 10.
- avgHr (optional): average heart rate in beats per minute.

Calories for cardio are estimated from the activity (MET values) and your body weight when one is logged.

### Checklist before you reply

- "type": "cardio" and an "intervals" object on every cardio entry.
- activityType is one of the eight names above.
- On a machine: "machine" is one of the nine names above, and each phase's settings use only that machine's settings, within their ranges. Indoor machines get their targets in the settings, not in pace fields.
- Lengths are whole seconds (or ...Minutes), workSeconds is ONE work phase, and rounds counts the work phases.
- A session whose targets change (incline, speed, level, cadence, pace) uses "segments": one segment per change, each with its seconds or minutes and its full settings; no workSeconds then. rounds repeats the whole list.
- Paces are minutes:seconds per km, as "fastest-slowest" or one value, in the ...Pace fields, not only in the cues.
- Cues are short words; long explanations go in "notes".


## 9. Correcting and re-importing

Version 2 plans:
- To change a plan: keep the file "id" and entry ids, raise "revision" by one, import. Replace this period then puts the new revision in place of what was only planned; workouts already logged are never replaced without asking (each one is named, with "Keep my logs" or "Replace anyway").
- To change a few things only, send a patch: a small file that names the plan, its current revision and typed changes. The app shows each change before applying it, applies all or nothing, and only to workouts not started.

    {
      "format": "beyond-training-patch", "version": 1, "programId": "plan-2026-12", "baseRevision": 1,
      "operations": [
        { "operation": "replaceExercise", "entryId": "upper-2026-12-07", "exerciseId": "lateral", "replacement": { "name": "Dumbbell Lateral Raise" }, "preservePrescription": true },
        { "operation": "replaceSet", "entryId": "upper-2026-12-07", "exerciseId": "press", "setId": "press-b1", "replacement": { "id": "press-b1", "type": "backOff", "load": { "mode": "relative", "referenceSetId": "press-top", "percent": 85 }, "minReps": 10, "maxReps": 12, "rir": 2, "restSeconds": 150 } },
        { "operation": "addExtension", "entryId": "upper-2026-12-07", "exerciseId": "press", "setId": "press-b1", "extension": { "id": "press-b1-rp", "type": "restPause", "restBeforeSeconds": 20, "rir": 1, "maxReps": 6, "optional": true } },
        { "operation": "removeExtension", "entryId": "upper-2026-12-07", "exerciseId": "lateral", "setId": "lat2", "extensionId": "lat2-drop" }
      ]
    }

- baseRevision must be the plan's current revision (a stale patch is refused whole); after it applies, the plan is at baseRevision + 1.
- replaceExercise keeps the sets and targets (preservePrescription must be true); fixed weights become "from this exercise's history", as weights never carry over between exercises.
- replaceSet: the new set keeps the same id. addExtension: one step (a myo-rep series or a cluster counts as one, by its id). removeExtension: one step by its id; a myo-rep series or a cluster's bouts by the id they were written with.
- A patch works on workouts not started. To change many weeks at once (more sets, more effort, a deload week), the app's Training blocks do it on the phone, from the plan as imported.

Decisions after a coach export: answer with one "beyond-decision" file. Each part is optional and the person ticks the parts they accept; nothing applies without that.

    {
      "format": "beyond-decision", "version": 1, "id": "review-2026-12-14", "createdAt": "2026-12-14T09:00:00Z",
      "basedOn": "<exportedAt of the coach export you were given, exactly>",
      "rationale": "Why, in plain words, from the export's data.",
      "training": { "format": "beyond-training-patch", "version": 1, "programId": "plan-2026-12", "baseRevision": 1, "operations": [ ... ] },
      "nutrition": { "expectCurrent": { "kcal": 3000, "protein": 170, "carbs": 380, "fat": 85 }, "kcal": 3100, "protein": 170, "carbs": 405, "fat": 85, "why": "Two weeks below the chosen gain band with complete logs." },
      "reminders": [ { "kind": "bodyCheck", "text": "Take a body check on Sunday, before training." } ]
    }

- "training" is a patch exactly as above (the same checks: current revision, workouts not started); it applies whole.
- "nutrition": expectCurrent must be the person's four current targets as shown in the export. Only when the person's own food review would be allowed now: 14 days since the last one, at least 10 complete food days and 8 weigh-ins spread over both weeks (nutritionTargets and the complete flags in the export show this; a day is complete once it is over and has food logged, not by the person's own judgement); a change of at most 150 kcal a day; protein, carbs and fat must add up to the calories within 25 kcal (4, 4 and 9 kcal per gram); protein 1.2–3 g and fat at least 0.5 g per kg of bodyweight. Applying it counts as that review.
- "reminders": "bodyCheck" or "checkIn", up to 5, as suggestions. Never write measurements, weights or check-ins: only the person records those.
- A decision with the same id is applied once. Unknown fields are refused with their path.

Version 1 files:
- To fix a file: change it, keep the same file "id" and entry "id"s, import again, and choose "Use import" for the entries you changed.
- To add more history later: write a NEW file with a new id. Earlier imports stay as they are.
- A rest entry replaces what is only planned on that day (a workout or a run imported before, or planned in the app), never what was done. To move a workout to another day, give its old day a rest entry and put the workout on its new day. When the file is a new version of one imported before, Beyond offers "Replace this period": the whole period then follows the file.
- Two workouts of the same type on one day are possible: give them different entry ids; if the app already has one that day, choose "Both".
- Program > Share exports your current program as a one-week file in this format, ready to edit and import as plans.


## 10. Error messages

Version 2: each error names the place in the file, what was expected, what came and what to change, such as:

    $.entries[0].exercises[1].workingSets[0].rir: expected a whole number 0–5, got 7.
    $.entries[0].exercises[2].name: expected an exact catalog exercise name, got "Side Raises". Use "Side Lateral Raise" if that is the exercise (exact names only).
    $.entries[0].exercises[0].cadence: expected one of the known fields (id, name, exerciseId, ...), got "cadence". Remove it, or use a supported field.
    $.entries[0].exercises[3].workingSets[0].minReps: expected nothing with "hold" (a hold is timed, not counted), got 10. Remove it, or remove "hold".
    $.revision: expected a new revision number for changed content (revision 1 was imported with other content), got 1. Set "revision" to 2.

Paste them back to the AI that wrote the file: they say exactly what to fix. Nothing is imported until there are none.

Version 1: if any entry has a problem, nothing is imported and the first errors are shown:

- "The file is not valid JSON." The reply has comments, trailing commas or missing quotes.
- "Unknown format. Expected "beyond-training", version 1." Check "format" and "version".
- "The file has no entries." "entries" is missing or empty.
- "Entry N: missing or duplicate id." Every entry needs its own "id".
- "Entry N: date must be YYYY-MM-DD." Use a real date such as 2026-09-14.
- "Entry N: type must be "strength", "cardio" or "rest"."
- "Entry N: a rest day has no results." Remove "performed" from the rest entry.
- "Entry N: a future date cannot have results." Remove "performed" or fix the date.
- "Entry N: a workout needs "exercises" or performed "sets"."
- "Entry N: unknown exercise "X"." / "a performed set names an unknown exercise." Rename it (see section 7).
- "Entry N: cardio needs workSeconds (or workMinutes), or segments."
- "Entry N: segments[K] needs "seconds" (5 to 14400) or "minutes"." / "segments[K]: settings need a "machine"." / "segments[K].settings: Treadmill has no level." Fix that segment (K counts from 1).
- "Entry N: activityType "X" is not one of ..." Use one of the eight activities in section 8.
- "Entry N: workPace "X" is not a pace." (or warmupPace, recoveryPace, cooldownPace) Write minutes:seconds per km: "7:30" or "7:15-8:15".
- "Entry N: rounds must be a whole number from 1 to 50." / "...Seconds must be a number from A to B." / "countdownSeconds must be 0 to 30."
- "Entry N: already in progress in the app." Finish or discard that workout first.


## 11. Complete example, version 2 plan

A week's plan with a top set and back-offs, a drop on a chosen set, a superset with a timed transition, a treadmill session with two hills, rest days and one coach rule:

    {
      "format": "beyond-training",
      "version": 2,
      "id": "example-plan-2026-12",
      "revision": 1,
      "name": "Example week",
      "entries": [
        {
          "id": "upper-2026-12-07", "date": "2026-12-07", "type": "strength", "name": "Upper A", "durationTargetMinutes": 70,
          "exercises": [
            { "id": "press", "name": "Incline Dumbbell Press", "priority": "essential", "setup": { "benchAngleDeg": 30 },
              "warmups": [ { "percent": 40, "reps": 8, "restSeconds": 60 }, { "percent": 80, "reps": 3, "restSeconds": 90 } ],
              "workingSets": [
                { "id": "press-top", "type": "topSet", "load": { "mode": "auto" }, "minReps": 6, "maxReps": 8, "rir": 1, "restSeconds": 180 },
                { "id": "press-b1", "type": "backOff", "load": { "mode": "relative", "referenceSetId": "press-top", "percent": 90 }, "minReps": 8, "maxReps": 12, "rir": 2, "restSeconds": 150 },
                { "id": "press-b2", "type": "backOff", "load": { "mode": "relative", "referenceSetId": "press-top", "percent": 90 }, "minReps": 8, "maxReps": 12, "rir": 2, "restSeconds": 150 }
              ],
              "alternatives": [ { "name": "Smith Machine Incline Bench Press", "reason": "equipmentUnavailable", "loadMode": "independent" } ] },
            { "id": "row", "name": "Seated Cable Row", "setup": { "attachment": "neutral-medium" },
              "workingSets": [
                { "id": "row1", "type": "working", "load": { "mode": "auto" }, "minReps": 8, "maxReps": 12, "rir": 2, "restSeconds": 120 },
                { "id": "row2", "type": "working", "load": { "mode": "auto" }, "minReps": 8, "maxReps": 12, "rir": 1, "restSeconds": 120 }
              ] },
            { "id": "lateral", "name": "Cable Lateral Raise", "priority": "high",
              "workingSets": [
                { "id": "lat1", "type": "working", "load": { "mode": "auto" }, "minReps": 12, "maxReps": 20, "rir": 2, "restSeconds": 90 },
                { "id": "lat2", "type": "working", "load": { "mode": "auto" }, "minReps": 12, "maxReps": 20, "rir": 1, "restSeconds": 90,
                  "extensions": [ { "id": "lat2-drop", "type": "dropSet", "loadPercent": 75, "restBeforeSeconds": 0, "rir": 1, "maxReps": 15, "optional": true } ] }
              ] },
            { "id": "curl", "name": "Incline Dumbbell Curl", "priority": "optional",
              "workingSets": [
                { "id": "curl1", "type": "working", "load": { "mode": "auto" }, "minReps": 10, "maxReps": 15, "rir": 2, "restSeconds": 120 },
                { "id": "curl2", "type": "working", "load": { "mode": "auto" }, "minReps": 10, "maxReps": 15, "rir": 1, "restSeconds": 120 }
              ] },
            { "id": "pushdown", "name": "Cable Tricep Pushdown", "priority": "optional",
              "workingSets": [
                { "id": "push1", "type": "working", "load": { "mode": "auto" }, "minReps": 10, "maxReps": 15, "rir": 2, "restSeconds": 120 },
                { "id": "push2", "type": "working", "load": { "mode": "auto" }, "minReps": 10, "maxReps": 15, "rir": 1, "restSeconds": 120 }
              ] }
          ],
          "groups": [ { "id": "arms", "type": "superset", "members": ["curl", "pushdown"], "rounds": 2, "transitionSeconds": 15, "restBetweenRoundsSeconds": 120 } ]
        },
        { "id": "rest-2026-12-08", "date": "2026-12-08", "type": "rest" },
        {
          "id": "hills-2026-12-09", "date": "2026-12-09", "type": "cardio", "name": "Treadmill two hills",
          "intervals": {
            "machine": "treadmill", "activityType": "Walking", "warmupMinutes": 5, "warmupSettings": { "speedKmh": 5, "inclinePct": 1 },
            "segments": [
              { "minutes": 10, "settings": { "speedKmh": 5.5, "inclinePct": 6 }, "cue": "Hill" },
              { "minutes": 10, "settings": { "speedKmh": 5.5, "inclinePct": 10 }, "cue": "Steeper" }
            ],
            "cooldownMinutes": 5, "cooldownSettings": { "speedKmh": 4.5, "inclinePct": 0 }
          }
        },
        {
          "id": "lower-2026-12-10", "date": "2026-12-10", "type": "strength", "name": "Lower A",
          "exercises": [
            { "id": "squat", "name": "Hack Squat", "warmups": [ { "percent": 50, "reps": 6, "restSeconds": 90 } ],
              "workingSets": [
                { "id": "sq1", "type": "working", "load": { "mode": "auto" }, "minReps": 8, "maxReps": 10, "rir": 2, "restSeconds": 180 },
                { "id": "sq2", "type": "working", "load": { "mode": "auto" }, "minReps": 8, "maxReps": 10, "rir": 2, "restSeconds": 180 }
              ] },
            { "id": "legcurl", "name": "Seated Leg Curl",
              "workingSets": [
                { "id": "lc1", "type": "working", "load": { "mode": "auto" }, "minReps": 10, "maxReps": 15, "rir": 1, "restSeconds": 120,
                  "extensions": [ { "id": "lc1-rp", "type": "restPause", "restBeforeSeconds": 20, "rir": 1, "maxReps": 8, "optional": true } ] }
              ] },
            { "id": "plank", "name": "Plank",
              "workingSets": [
                { "id": "pl1", "type": "working", "load": { "mode": "auto" }, "hold": { "minSeconds": 30, "maxSeconds": 60 }, "rir": 2, "restSeconds": 60 }
              ] }
          ]
        }
      ],
      "rules": [
        { "id": "harder-than-planned", "when": { "metric": "rirBelowTarget", "op": ">=", "value": 2 }, "then": { "action": "addRestSeconds", "amount": 30 } }
      ]
    }


## 12. Complete example, version 1 (history and older plans)

One file with two past workouts, one past run, one planned workout, a planned rower session, a planned interval run and a planned treadmill walk with two hills:

    {
      "format": "beyond-training",
      "version": 1,
      "id": "example-2026-10",
      "name": "Example",
      "entries": [
        {
          "id": "push-2026-10-13", "date": "2026-10-13", "type": "strength", "name": "Push",
          "performed": {
            "startedAt": "2026-10-13T18:00:00+02:00", "finishedAt": "2026-10-13T19:10:00+02:00", "sessionRpe": 8,
            "sets": [
              { "name": "Bench Press", "reps": 10, "loadKg": 40, "warmup": true },
              { "name": "Bench Press", "reps": 8, "loadKg": 80, "rir": 2 },
              { "name": "Bench Press", "reps": 8, "loadKg": 80, "rir": 1 },
              { "name": "Bench Press", "reps": 7, "loadKg": 80, "rir": 0 },
              { "name": "Dumbbell Shoulder Press", "reps": 10, "loadKg": 24, "implements": 2, "rir": 2 },
              { "name": "Dumbbell Shoulder Press", "reps": 9, "loadKg": 24, "implements": 2, "rir": 1 },
              { "name": "Lateral Raises", "reps": 15, "loadKg": 10, "rir": 1 },
              { "name": "Tricep Pushdown", "reps": 12, "loadKg": 35, "rir": 1 }
            ]
          }
        },
        {
          "id": "legs-2026-10-15", "date": "2026-10-15", "type": "strength", "name": "Legs",
          "performed": {
            "sessionRpe": 9,
            "sets": [
              { "name": "Squat", "reps": 5, "loadKg": 120, "rir": 2 },
              { "name": "Squat", "reps": 5, "loadKg": 120, "rir": 1 },
              { "name": "Romanian Deadlift", "reps": 8, "loadKg": 100, "rir": 2 },
              { "name": "Leg Curl", "reps": 12, "loadKg": 45, "rir": 1 },
              { "name": "Bulgarian Split Squat", "reps": 10, "loadKg": 16, "implements": 2, "rir": 2 }
            ]
          }
        },
        {
          "id": "run-2026-10-16", "date": "2026-10-16", "type": "cardio", "name": "Easy run",
          "intervals": { "activityType": "Running", "workSeconds": 2400, "rounds": 1, "workCue": "Easy", "workPace": "5:45-6:15" },
          "performed": { "minutes": 41, "distanceKm": 6.9, "rpe": 5, "avgHr": 141 }
        },
        {
          "id": "pull-2026-11-03", "date": "2026-11-03", "type": "strength", "name": "Pull",
          "exercises": [
            { "name": "Pull-ups", "sets": 4, "minReps": 6, "maxReps": 10, "rir": 1, "restSeconds": 150, "warmupSets": 1 },
            { "name": "Barbell Row", "sets": 3, "minReps": 8, "maxReps": 10, "rir": 2, "restSeconds": 120, "loadKg": 70 },
            { "name": "Face Pull", "sets": 3, "minReps": 12, "maxReps": 15, "rir": 1, "restSeconds": 60, "superset": "A" },
            { "name": "Hammer Curl", "sets": 3, "minReps": 10, "maxReps": 12, "rir": 1, "restSeconds": 60, "superset": "A" }
          ]
        },
        {
          "id": "row-2026-11-03", "date": "2026-11-03", "type": "cardio", "name": "Rower 4 x 4 min",
          "intervals": {
            "machine": "rower", "warmupSeconds": 300, "warmupSettings": { "damper": 4, "strokeRate": 20 },
            "workSeconds": 240, "rounds": 4, "workSettings": { "damper": 4, "strokeRate": "26-28", "split500": "2:00-2:05" },
            "recoverySeconds": 120, "recoverySettings": { "strokeRate": 18 }, "cooldownSeconds": 180
          }
        },
        {
          "id": "intervals-2026-11-04", "date": "2026-11-04", "type": "cardio", "name": "6 x 1 min",
          "intervals": {
            "activityType": "Running", "warmupSeconds": 600, "workSeconds": 60, "recoverySeconds": 90, "rounds": 6,
            "cooldownSeconds": 300, "workCue": "Hard", "workPace": "4:20-4:40", "recoveryCue": "Easy jog", "recoveryPace": "6:30-7:30",
            "warmupPace": "6:00-6:45", "countdownSeconds": 5
          }
        },
        {
          "id": "hills-2026-11-05", "date": "2026-11-05", "type": "cardio", "name": "Treadmill two hills",
          "intervals": {
            "machine": "treadmill", "activityType": "Walking", "warmupMinutes": 5, "warmupSettings": { "speedKmh": 5, "inclinePct": 1 },
            "segments": [
              { "minutes": 10, "settings": { "speedKmh": 5.5, "inclinePct": 6 }, "cue": "Hill" },
              { "minutes": 10, "settings": { "speedKmh": 5.5, "inclinePct": 10 }, "cue": "Steeper" }
            ],
            "cooldownMinutes": 5, "cooldownSettings": { "speedKmh": 4.5, "inclinePct": 0 }
          }
        }
      ]
    }

Now, from what I tell you below, write the file:
`;
