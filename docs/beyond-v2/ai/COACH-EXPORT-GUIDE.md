# Coach export guide, `beyond-coach-export` version 1

Made on the phone (Export > Export for an AI coach), shared by you. Nothing is sent by the app. Schema: [../schemas/coach-export-v1.schema.json](../schemas/coach-export-v1.schema.json). Builder: `src/domain/coachExport.ts`.

## What is in it
| Part | Content | Notes |
|---|---|---|
| `capabilities` | Plan versions, features, catalog version | Write only what is listed. |
| `profile` | Goal, experience, unit, days, minutes, equipment | No name, birth date or contact details. |
| `range` | Dates, modules chosen, taxonomy version | |
| `planSnapshots` | The planned workouts in the range as an editable **version 2 plan** | Same entry and exercise ids: send it back with a new `id`/`revision`, or edit and re-import to update instead of duplicating. |
| `sessions[].sets[]` | Every set: `type` (working, warmup, dropSet, restPause, myoRep, cluster, mechanicalDrop, partials), `role` (topSet, backOff), `exerciseInstanceId` when an exercise was in the workout more than once, weight, reps or `holdSeconds`, `rir`, actual rest, time, the `target` the plan asked (reps, RIR, weight, tempo, hold), `equipmentProfileId`, `variant` for a mechanical drop, `source` | See "Reading effort" below. |
| `sessions[].skipped`, `adjustments` | Steps or exercises skipped on purpose (and why), coach suggestions taken or dismissed, swaps | |
| `equipment` | Machines and equipment with the exact weights they can be set to, settings, availability, which exercises use them | Plan weights the machine has; a step bigger than 10% is a reason for more reps first. |
| `blocks` | Training blocks: weeks with set and RIR changes, deloads, priorities, progression rule | |
| `cardio`, `bodyMeasurements`, `readiness`, `nutrition` | When those modules are chosen | Body measurements never include photos. |
| `muscleCoverage` | Weekly direct, secondary (helper), fractional (direct + 0.5 × helper), steps, and `heldAsStabilizer` per muscle; the evidence list behind the mapping | Estimates, not growth measurements. Stabilizer counts are never part of any total. No activation percentages. |

## Reading effort
- `rir` is what the lifter logged. When it is `null`, `rirStatus` says why: `notAssessed` (deliberately "?") or `notEntered`. **Never treat a missing RIR as the planned RIR.**
- Steps (drops, mini-sets, myo-reps, cluster bouts, variations, partials) are separate records after their working set. Compare progression on working sets only.
- A set's `target` is the plan as it was when the set was logged, even if the plan changed later.
- Sets on different `equipmentProfileId`s are different machines: do not compare their weights.

## Writing the next plan from it
1. Keep exercise ids of exercises that continue, so history lines up.
2. Use exact catalog names (or ids) and only the weights in `equipment[].availableKg` for fixed loads, or `auto`.
3. Raise `revision` when sending a plan with an id already imported; for a few changes send a patch ([PATCH-SPEC.md](PATCH-SPEC.md)).
