# Synthetic test plan

[synthetic-plan.json](synthetic-plan.json) (from `scripts/synthetic-plan.mjs`, dated 7 January 2030; the walkthrough dates it from the day it runs) is made up for testing. It uses every supported technique once, in the places a real plan would.

## Coverage
| Day | Exercise (plan id) | What it exercises |
|---|---|---|
| Upper | Incline Dumbbell Press (`press-heavy`) | Warm-ups with their own rest; top set (auto load); two back-offs at 85% of the top set's **actual** weight; tempo `3-1-1-0` on the back-offs; setup (bench 30°); an alternative; priority essential |
| | Seated Cable Row (`row`) | Attachment (V-handle); rest-pause after 20 s on the last set (optional) |
| | Pull-Up (`pullup`) | Cluster set: 3 reps then 3 more bouts of 3 after 20 s, all one set |
| | Incline Dumbbell Press again (`press-pump`) | **Same exercise twice**: its own sets and history; myo-reps: 4 mini-sets of up to 5 after 5 s, stopping under 3 |
| | Machine Chest Press (`chest-machine`) | Mechanical drop to "close grip" at the same weight |
| | Dumbbell Lateral Raise (`raise`) | Two drops of 75% (the second optional) then lengthened partials |
| | Incline Dumbbell Curl + Cable Tricep Pushdown (`curl`, `pushdown`) | Superset: 2 rounds, 15 s transition, 90 s round rest; both optional (short-on-time trim) |
| Lower | Bulgarian Split Squat (`split-squat`) | One side at a time, weaker side first, 30 s between sides; tempo with X |
| | Leg Extension (`leg-ext`) | A set done as lengthened partials; progression rule "double" |
| | Standing Calf Raise (`calves`) | Myo-reps (not optional, no stop rule); progression rule "reps" |
| | Plank (`plank`) | Timed holds, 30–45 s, no reps |
| +2 | Easy run | Cardio through the version 1 decoder |
| +3 | Rest | Rest day |
| File | `rules` | Two coach rules (rest +30 s when harder than planned; −5% when short on reps) |

## Edge cases and where they are tested
| Case | Expected | Test |
|---|---|---|
| Whole plan | Imports with no errors; every structure as written | `v2b.test.ts` "the synthetic plan imports" |
| Export → import | The coach export's plan snapshot imports back to the same plans and groups | "round trip" |
| Hold with reps, bad tempo, cluster with a drop, stop above max, mechanical drop without variation, partials after a rest | Refused; each error names the field, what was expected and what to change | "strict errors for the new set types" |
| Patch adds a myo-rep series, removes one by its id | Series expanded and removed whole | "patches add and remove whole series" |
| Same exercise twice; old sets without an instance key | Each instance keeps its own sets, drafts, warm-ups, history and start weight | "instances" |
| Drop rounding to the same weight; nothing lighter | Next lighter weight; or none (pick or skip) | "steps" |
| Myo-rep stop rule | The series ends; the rest is recorded as skipped with the reason | "steps"; workout screen |
| Machine weights, add-ons, irregular racks; sets on another machine | Snaps to what exists; only same-machine sets compared | "equipment" |
| Next weight more than 10% heavier (A35) | Never forced: offered to confirm when predicted reps fit the range, else build reps first | "big steps" |
| RIR not assessed / not entered | Never replaced by the plan's RIR; rules do not fire; reasons say "judged by reps only" | "unknown RIR" |
| Training block: weeks, deload, priorities; applied twice; from a later date; logged workouts | No stacking; earlier weeks and logged workouts untouched; release restores the import | "training blocks" |
| Coach export with instances, holds, unknown RIR, steps, machines, blocks | Fields present, no name, passes its schema | "coach export" |
| Schema vs app on 10,054 altered plans and 800+ altered patches | No difference beyond the app-only checks | "schema parity" |
| Double tap, repeated Lock Screen action | One set logged | `__tests__/reliability.test.ts` |
| Rest timer after the app is closed and reopened | Same deadline; resumes where it was | `__tests__/reliability.test.ts` |
| On the simulator: import preview, each technique on screen, coverage, measurements, export | Screenshots | `.maestro/sub/v2.yaml` (GitHub walkthrough) |
