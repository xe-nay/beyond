# Beyond 2.0: audit, decisions, requirement matrix

What was built from the Beyond 2.0 handoff (`docs/beyond-v2-handoff/`), how, what is not done, and how it was checked. Written 10–11 December 2026.

## 1. Audit (Phase 0)

### Stack and structure
| Area | What Beyond is | Where |
|---|---|---|
| App | Expo SDK 57, React Native 0.86, React 19, TypeScript 6 (strict), expo-router | `app/` (screens), `src/` |
| State | One zustand store, saved as one JSON file in the app's documents folder (temp file then copy, 250 ms debounce). No database. Hydration merges the saved file over the defaults, so new optional fields need no migration step | `src/store.ts`, `src/storage.ts` |
| Domain | Pure TypeScript, no React: calculations, importer, intervals, catalog mapping | `src/domain/` |
| Import | Version 1 file (`beyond-training` / `kinetic-training`), lenient, fuzzy exercise names, keep/replace, keep-my-logs prompt, undo of replaced logs | `src/domain/importer.ts`, `app/import.tsx` |
| Workout engine | Screen-driven: drafts per exercise persisted in the session (resume after a kill), rest timer from a stored deadline, v1 drop/rest-pause chains, supersets by letter | `app/workout.tsx`, `src/store.ts` (rest) |
| Progression | Start weight from last session: reps + RIR → Epley, median of sets, ±10% cap, step guarantees; live aim from the latest rated set | `src/domain/calc.ts` (`startWeight`, `liveAim`) |
| Catalog | 1,439 exercises (RepDB, free-exercise-db, own), regions + named muscles; body map with study-based rules | `src/data/exercises.json`, `src/domain/anatomy.ts` |
| Cardio | Interval engine, machines and settings, segments, GPS pace, voice coach | `src/domain/intervals.ts`, `machines.ts`, `app/cardio-run.tsx` |
| Native | Live Activity / Dynamic Island module and widget target (ActivityKit), notifications, audio | `modules/live-activity`, `targets/widget` |
| Not present | Apple Watch app, HealthKit, cloud sync (none added) | — |
| Build | GitHub Actions builds an unsigned IPA, published to a SideStore source; `scripts/preflight.mjs` runs every check before a push | `.github/workflows`, `scripts/` |

### Baseline before any change (app 1.0.58, commit a30726e)
- TypeScript: no errors. Calculation tests: 49 passed, 0 failed. App tests (jest): passed. Lint: 45 known errors (baseline file), no new ones. iOS bundle: builds. Walkthrough texts: match.
- Known: the GitHub walkthrough job (simulator) failed on the 1.0.56 push; it is not part of the build that ships.

### Compatibility and data risks
| Risk | Handling |
|---|---|
| Existing state file | Every new field is optional (`setPlan`, `groups`, `rules`, `target`, `planFiles`, `setups`, `sites`...). Old data loads unchanged; nothing is rewritten on start |
| Rolling back to 1.0.58 | The old app ignores the new fields: v2 sessions run as plain sets × reps (first set's targets); logs are kept |
| v1 import behavior | Unchanged code path; v1 fixtures and the guide's v1 example tested |
| Logged history overwritten by an import | Asked per workout (1.0.58), and kept aside for "Bring them back" |
| Patches touching history | Refused: only workouts not started, never sets |
| Untrusted files | JSON only, size cap 2 MB, no code, no URLs fetched, unknown v2 fields refused, rules limited to listed metrics/actions/bounds |

### Backup before installing
Take a copy of Beyond's data before installing a new build (the same way as the 6 December backup: the app's `Documents/beyond/state.json` through the PC). Restoring is copying that file back.

## 2. Decisions (owner answers, 10 Dec)
- Scope P0 to P4 in one night; P5 extends what exists (weigh-ins, check-in). One build at the end.
- Design: the prototype's logic in Beyond's own look (dark, cyan/lime/amber, existing components); no new visual language, no light theme added.
- v2 is the AI guide's default; v1 stays as it was. v2 refuses unknown fields with fix-it messages.
- Finer muscle taxonomy now, built on the existing study-based body map.
- Dependencies: permissive, maintained, justified. Added: **Ajv 8.20.0** (MIT, dev only, pinned) to check the published schemas against fixtures and the app's own output in tests. Not added: XState (the session flow stays in the existing screen + persisted drafts; a pure reducer rewrite is open below), any UI kit, any analytics.
- Agent skills: none installed. The repository already runs test-first checks and preflight; no listed skill was needed to deliver this, and installing tools into the owner's environment without review was avoided.
- AGPL apps (Liftosaur, LiftLog, wger) and other references: behavior described in the handoff only; no code read or copied.

## 3. What was built
- **Plan v2 import** (`src/domain/planV2.ts`): strict reader with path/expected/got/fix errors and the closest catalog name offered; per-set targets (working, top, back-off), loads auto / fixed / relative to an earlier set's actual weight, chained drop and rest-pause steps, warm-ups with their own rest, setup, notes, priority, alternatives, groups (superset, giant set, circuit) with transition and round rest, coach rules; revisions (older or same-number-different-content refused); cardio and rest entries through the existing decoder.
- **Patches** (`beyond-training-patch` v1): replaceExercise, replaceSet, addExtension, removeExtension; base revision checked; all or nothing; preview on the Import screen; only workouts not started.
- **Workout**: each set's own target shown and on the Lock Screen; back-off weight from the top set actually lifted; chains from the plan (or v1 technique, or started by hand) with Skip step, End chain, "nothing lighter here"; normal rest only after the chain; group transition timer between members and round rest after the last; warm-up rests from the plan; effort never prefilled from the plan; one log per tap; the planned target saved with every set; coach suggestions with Do it / Not now, kept with the session; "Short on time" leaves out optional exercises with the time saved; your setup note per exercise; plan alternatives first in Swap, fixed weights not carried over, the swap recorded.
- **Muscle coverage** (`src/domain/taxonomy.ts`, `app/coverage.tsx`): taxonomy `beyond-muscles-2` (chest clavicular/sternal/costal, triceps long vs lateral+medial, glute max vs med/min, the rest from the body map), each with role, confidence and reason; weekly direct, helper and fractional (0 / 0.5 / 1) sets, planned or done, parents once per set, drops apart, unknowns listed, sets without RIR counted; day grid with cardio.
- **Coach export** (`src/domain/coachExport.ts`, `app/coach-export.tsx`): JSON with capabilities, profile (no name), plan snapshot as an editable v2 plan, every set with its target and provenance, chosen modules (cardio, coverage, body without photos, check-ins, nutrition totals).
- **Review**: exercises weaker three sessions running prompt a list to consider, lightest first, never applied.
- **Body and check-in**: left/right girths and skinfolds with repeat readings, median, corrected girth for matching sites, measuring error after 5 repeats; stress, sore areas, pain in your words.
- **Guide**: v2 by default (sections 4, 9, 10, 11), v1 kept (4b, 5, 12); both examples import in a build check. Schemas in `docs/beyond-v2/schemas/` (the handoff's, extended for what the app accepts).

## 4. Requirement matrix
Status: **done** (implemented and tested), **done, device** (implemented; needs a check on the iPhone), **partial**, **open**, **won't** (decided against, reason given).

| Req | Status | Notes |
|---|---|---|
| R01 domain model | partial | Plan, revision (per file), entry, per-set target, logged set with target snapshot, parent via chain order. Same exercise twice in one entry is refused (capability error), not supported |
| R02 set nodes | partial | working/topSet/backOff, rep ranges, RIR 0–5, actual RIR nullable. Timed, distance, hold, AMRAP-to-RIR not supported (refused in v2) |
| R03 load modes | partial | auto, fixedKg, relative (actual or provisional). Assistance and bands: as v1 (exercise kind), not a v2 load mode |
| R04 advanced sets | partial | Drop and rest-pause chains with skip, rounding, no lighter weight. Myo-reps, clusters, mechanical drops, partials, tempo: not supported, refused |
| R05 groups | done, device | Superset/giant/circuit, equal rounds, contiguous, one group per exercise, transition and round rest. Temporary ungroup/reorder: open |
| R06 unilateral | partial | Existing left/right logging; one record per paired set; exported with both sides. Starting side and side rest: open |
| R07 session state machine | partial | Persisted drafts, deadline-based rest, double-tap guard, undo by delete. Pure reducer with event journal and idempotency keys: open |
| R08 today/live | partial | Live screen updated as above. Today card unchanged (no extensions count / time range there yet) |
| R09 setup | partial | Plan setup shown, own setup note per exercise. Machine profiles with increments and photos: open |
| R10 substitution | partial | Plan alternatives first, no load transfer, recorded. Availability settings, ranking by joint action: open |
| R11 native surfaces | partial | Lock Screen shows each set's own target. Actions from the Lock Screen, watch: open |
| R12 cardio | done | Unchanged; v2 cardio entries use the same decoder |
| R13 taxonomy | done | `beyond-muscles-2`, roles, confidence, reasons, unknown visible |
| R14 counts | done | Direct, helper, fractional, parents once, drops apart, warm-ups never, unrated counted |
| R15 heat map / warnings | partial | Weekly grid with cardio. Overlap warnings (grip before hinge, biceps before pulls): open |
| R16 performance | partial | Existing strength trends; dips review added. Comparable-setup filter: open |
| R17 workload simulator | partial | Time range and set counts per planned workout in the import preview |
| R18 progression policies | partial | Existing RIR rule (regression-tested). Per-exercise policy choice: open. A35 (step bigger than the cap): the step is still suggested; see open issues |
| R19 bounded rules | done | Metrics, ops, actions, bounds, once per exercise, suggestion only, audit kept |
| R20 readiness / mesocycle | partial | Check-in extended; review prompt; short-on-time trim. Mesocycle editor and calendar rotation: open |
| R21 measurements | done, device | Sites L/R, repeats, median, corrected girth, TEM, change threshold. Photo alignment overlay: open |
| R22 import lifecycle | done | v1 exact, v2 strict, revisions, patches, preview, keep-my-logs, undo of replaced logs |
| R23 coach export | done | JSON with modules, provenance, no photos or name. CSV and markdown summary: open |
| R24 validation | done | Paths, expected, fixes, limits, future versions refused, schema tests |
| R25 persistence | partial | Additive fields, atomic file write, undo of replaced logs. Versioned migrations framework: not needed yet |

### Acceptance tests (handoff `qa/ACCEPTANCE_TESTS.md`)
Automated in `src/domain/v2.test.ts` (Node test runner; fixtures from the handoff): A01, A02, A03, A04, A05, A06, A07, A08, A09, A10, A11, A14, A15, A19, A28, A29, A30, A32, A34, A36, A37, A40, A41, A45, A46. Also: schema conformance of fixtures, the app's v2 example and the app's export (Ajv, JSON Schema 2020-12).
Need the iPhone (not run here): A16 (20 s pause then 120 s rest), A17, A18 (superset rounds on screen), A21 (kill during rest), A22, A23 (music, lock, Bluetooth), A24, A27, A42, A44.
Open: A12 (crash mid-write: the temp-file write keeps the previous state, not tested by killing), A13 (backup restore test on a clean store), A20, A25, A26, A31, A33 partly, A35, A38, A39 partly, A43.

## 5. Open issues by severity
1. **Medium: not run on the iPhone yet.** Every screen change is checked by TypeScript, lint and tests only. Try a v2 plan, a superset, a drop chain and a rest-pause on the phone.
2. **Medium: A35, a weight step bigger than the 10% cap.** The start-weight rule still suggests the next step (for example 3.75 → 5 kg on a cable). Changing it would alter suggestions you use every day, so it was left as is.
3. **Low: same exercise twice in one workout** is refused in v2 (drafts and history are kept per exercise).
4. **Low: the session engine** is not yet a pure reducer with an event journal.

## 6. Test report (11 Dec, before the push)
- Preflight, all 10 checks passed: lockfile for npm 10, catalog, TypeScript, calculation tests **65 passed, 0 failed** (49 before + 16 new in `src/domain/v2.test.ts`), app tests (jest), lint (no new errors over the baseline of 45), iOS JavaScript bundle, walkthrough texts, workflow files, privacy scan.
- The guide's two complete examples (v2 plan, v1 history) import without errors (`scripts/make-import-doc.mjs`).
- Not run: the app on a simulator or the iPhone; the GitHub walkthrough job.

## 7. Rollback (phase 1)
- Code: `git revert` the Beyond 2.0 commits, or install the previous IPA from SideStore.
- Data: new fields are optional and ignored by older builds; a backup of `state.json` taken before installing restores everything.

---

# Phase 2: optimization and verification (11 December 2026)

What the owner asked for after phase 1, what was built, and what is proven by what. Status words: **implemented** (in the code), **tested** (an automated test exercises it), **screenshot** (captured on the iOS simulator by the GitHub walkthrough), **device** (needs the owner's iPhone), **pending** (not done), **blocked** (cannot be done here, with why).

## 8. What was built
| # | Request | What it is | Where |
|---|---|---|---|
| 1 | Equipment-aware progression | Machine and equipment profiles (name, gym, kind, the exact weights: a step with add-ons, or listed one by one; settings; unavailable). Each exercise picks its profile; sets keep the profile id; only sets on the same profile are compared (earlier sets count only when you say they were on it). Suggested weights snap to the profile and step by its next weight. **Big steps**: when the next available weight is more than 10% heavier, it is never filled in: the reps predicted there (reps + RIR → Epley; a lower bound without RIR) decide between offering it to confirm ("Use 5 kg") and building reps first to a computed target. Fixes A35. | `src/domain/equipment.ts`, `calc.ts` `startWeight`, `app/equipment.tsx`, workout screen |
| 2 | Exercise instances | The same catalog exercise any number of times per workout: each place has its own key (the plan's exercise id), sets carry it, drafts, warm-ups, time left, the Lock Screen and progression history follow it (same key, else same place among that exercise's entries; never borrowed from another instance). Older sets without a key belong to the first instance. | `src/domain/steps.ts`, `calc.ts`, `live.ts`, workout screen |
| 3 | Advanced sets | One step engine for: drop, rest-pause, **myo-reps** (series with a stop rule), **cluster** (bouts that are one set), **mechanical drop** (an easier variation, optional catalog exercise), **partials** (lengthened, chained); and on the set: **tempo**, **timed holds** (hold timer that survives closing the app), **lengthened-partial sets**; on the exercise: **unilateral** (start side or weaker side, side rest), **progression rule**. Each is imported (strict), executed and logged on the workout screen, kept in the set's target snapshot, written back in the editable plan snapshot, patchable (add/remove a whole series), and exported. v1 drop/rest-pause unchanged. | `planV2.ts`, `steps.ts`, `types.ts`, workout screen |
| 4 | Actual RIR | "?" next to 0–5+: logged as not assessed (`rirUnknown`), exported as `rirStatus`. The plan's RIR is never put in its place: progression judges such sets by reps only and says so; rules do not fire; the live suggestion skips them. | workout screen, `calc.ts`, `rules.ts`, export |
| 5 | Muscle analytics | Roles primary / secondary / **stabilizer** (listed apart, never in totals); per role a confidence level (high only for a growth study of that comparison, moderate for activity studies, low for joint actions and catalog lists), basis, regional emphasis, the evidence key and verification status. Five studies checked against their abstracts (Maeo 2023, Kinoshita 2023, Rodríguez-Ridao 2020, Ema 2016, Campos 2020); vaguer sources stay unverified. No activation percentages anywhere. Coverage shows "held" counts and what each group's mapping rests on. | `taxonomy.ts`, `app/coverage.tsx`, export |
| 6 | Visual and interaction quality | Every new control in the existing look (dark surfaces, cyan/lime/amber, existing components). Buttons are read by VoiceOver as their title (they were read with their icon's name), disabled state exposed, labels on set rows ("Set 2, back-off, done: 26 kg × 9 reps, RIR 2"), RIR chips and icon buttons, small touch targets given hit areas of 44 pt or more. Screenshots: see section 10. | `src/components/ui.tsx`, screens |
| 7 | Execution reliability | Logging is idempotent in the store (the same set within 1.5 s is the set already there: double taps, repeated Lock Screen actions), as well as on the screen. Drafts are written from the latest state (two quick changes no longer overwrite each other). See the tests in section 9. | `store.ts`, workout screen |
| 8 | Mesocycle editor | Training blocks: start Monday, 1–12 weeks, per week sets (−3 to +3) and RIR (−2 to +3) changes, deload weeks (half the sets, RIR +2, optional steps and optional exercises out, groups that lose a member broken up), priorities per exercise, a progression rule. Applied only to workouts not started, from today or from the block's start (partial revision), always from the plan as imported (`Session.base`), so applying again never stacks; undo of the last apply; deleting a block releases its workouts. | `src/domain/mesocycle.ts`, `app/blocks.tsx` (Train > Training blocks) |
| 9 | AI interoperability | Guide updated for every technique; production schemas generated from one source with the reader's exact limits; the republishable catalog with stable ids; capabilities; patch specification; coach export guide; the synthetic plan using every technique; schema parity proven by a differential test. | `docs/beyond-v2/ai/`, `docs/beyond-v2/schemas/`, `docs/IMPORT-FORMAT.md` |
| 10 | Tools | See section 11. | |

## 9. Requirement status (phase 2)
### Implemented and tested
| Requirement | Automated evidence |
|---|---|
| Equipment profiles, snapping, add-ons, irregular weights, comparability | `v2b.test.ts` "equipment"; `workout-engine.test.tsx` "a machine profile" (the real screen) |
| Big steps never forced; confirm vs build reps; RIR-less lower bound | `v2b.test.ts` "big steps (A35)"; `domain.test.ts` start-weight regression (two expectations changed on purpose: 15 → 17.5 kg and 3.75 → 5 kg are now offered / deferred, not filled in) |
| Progression rules rir / double / reps / fixed | `v2b.test.ts` "big steps" |
| Instances: sets, drafts, warm-ups, history, start weight per instance; legacy sets | `v2b.test.ts` "instances"; screen test (myo-reps on the second press land on it, none on the first) |
| Every step type: import, run on the real screen, log, export, round trip, patch | `v2b.test.ts` (import, strict errors, round trip, patches, steps); `workout-engine.test.tsx` (rest-pause, cluster, myo-reps with stop rule and the skipped steps recorded, mechanical drop, drops with a skipped step and partials, superset transition and round rest, hold timer, side rest) |
| Unknown RIR end to end | `v2b.test.ts` "unknown RIR"; screen test "unknown RIR"; export test (`rirStatus`) |
| Taxonomy roles, confidence, evidence, stabilizers never counted, no numbers on roles | `v2b.test.ts` "taxonomy" (checks every catalog exercise) |
| Training blocks: weeks, deload, priorities, no stacking, partial revision, history untouched, undo | `v2b.test.ts` "training blocks"; `reliability.test.ts` (on the store, with logged workouts) |
| Duplicate sets impossible | screen test (same button twice), store test (repeat within 1.5 s; real repeats still logged) |
| Restart: session, drafts, rest deadline | screen test (closed and reopened mid-chain: same step, same deadline); `reliability.test.ts` (from the saved file through `hydrate`) |
| Save killed half-way (A12) | `reliability.test.ts` (copy killed after the temp write; corrupt file) |
| Import / patch / block never change history | `reliability.test.ts` (keep my logs, replace anyway → bring back, block skips the logged workout) |
| Schema = reader | `v2b.test.ts` "schema parity": 10,054 altered plans and 800+ altered patches, no difference beyond the app-only checks ([ai/SCHEMA-PARITY.md](ai/SCHEMA-PARITY.md)); preflight checks the files are what their scripts write |

### Implemented; on the iPhone only
| Requirement | Why it needs the device |
|---|---|
| Rest and transition timers with the screen locked, the Lock Screen activity, sound and voice over music, Bluetooth audio, background | Simulator audio and Lock Screen are not the phone's; the existing behaviour (deadline-based timers, end tone, Live Activity) is unchanged and was not re-tested here. |
| Dynamic Type at large sizes, VoiceOver walk-through | Labels were added and checked in code and the test renderer; a VoiceOver pass needs a person. |

### Pending
| Requirement | State |
|---|---|
| Editing a version 2 set's steps inside the app | Steps are changed by a patch or a new revision (the AI path), by a training block's deload, or skipped on the screen. The in-app prescription editor still edits the exercise-level numbers only. |
| Lock Screen buttons (log, skip rest) | Not built; the store is ready for them (idempotent logging). |
| Uneven superset rounds, distance and AMRAP sets, the app timing reps to a tempo | Refused with a clear message, listed in capabilities. |
| Per-muscle soreness → suggestions; overlap warnings (grip before hinge) | Not built. |
| Light theme | Beyond is dark only (owner's decision in phase 1). |

### Blocked here
| Item | Why |
|---|---|
| Physical-device testing | Done by the owner; nothing here can lock an iPhone or play music on it. |
| Republishing the whole exercise catalog | RepDB's terms forbid it; [ai/catalog.json](ai/catalog.json) holds the 738 republishable exercises, the app copies the full list. |

## 10. Screenshots
Taken by `.maestro/sub/v2.yaml` on the iOS simulator in the GitHub walkthrough (iPhone 14 Pro Max, iOS 26, and again on an iPhone SE for the small screen), from the synthetic plan: import preview (40, 41), today (42), top set and back-offs (43, 44), rest-pause (45), cluster (46), the same exercise twice (47), drop chain (48, 49), RIR not assessed (50), superset transition (51), restored after closing the app (52), coverage done / planned / day by day (53–55), measurements (56), machines (57), training block (58), AI export (59). The run's results are added below once it has finished.

## 11. Tools and references evaluated
| Candidate | Decision | Why |
|---|---|---|
| Maestro (already used) | **Extended** | New flow for every technique and a second, small-screen simulator: real iOS screenshots without a device. |
| Ajv 8.20.0 (dev only, already used) | **Kept** | Runs the published schemas in the parity test. |
| React Native Testing Library (already installed) | **Now used** | Drives the real workout screen in Node with a fake clock: chains, timers, double taps and restart tested end to end without a simulator. |
| fast-check (property testing) | Not added | A deterministic mutation generator (in the test, no dependency) produced 10,000+ cases and reproducible failures. |
| XState | Not added | The engine's risky parts (idempotent logging, persisted drafts, deadline timers, restart) are now covered on the real screen; a rewrite into a statechart would replace working code without a demonstrated defect. |
| Playwright / agent-browser | Not added | Beyond is a native iOS app; the web preview would not show the screens that matter. |
| Liftosaur, LiftLog, wger (AGPL), Iron (GPL) | Reference only, no code read | Behaviour as the handoff describes it; Beyond's code is written independently. |
| Agent skills (superpowers, UI/UX Pro Max, Expo, Vercel React Native) | Not installed into the repository | The repository keeps no agent-specific files (owner's rule); none would change a result here. |

## 12. Test report (11 Dec, phase 2, before the push)
- Preflight, all 11 checks passed: lockfile for npm 10, catalog, TypeScript, calculation tests **79 passed, 0 failed** (65 before + 14 in `src/domain/v2b.test.ts`), app tests (jest) **19 passed in 6 suites** (11 new: 7 on the real workout screen, 4 on reliability), lint (no new errors), iOS bundle, walkthrough texts, the new check that schemas, AI pack and import guide match the app, workflows, privacy.
- Not run here: the app on the iPhone.

## 13. Rollback (phase 2)
All new data is optional (`instanceId`, `seconds`, `profileId`, `rirUnknown`, `variant`, `base`, `block`, `equipmentProfiles`, `profileUse`, `blocks`, `blockUndo`). An older build ignores it; sets logged with a second instance of an exercise would show under its first one there. Take a `state.json` backup before installing, as before.

---

# Phase 3: consolidated audit (11 December 2026)

Findings from the owner's iPhone screenshots and the advanced-set specification, traced to the code. Statuses: **Implemented and verified** (automated test or simulator evidence), **Implemented but not verified** (code only), **Partially implemented**, **Failed**, **Blocked**, **Not executed**.

## 14. Findings, root causes and corrections
| # | Observed | Root cause (traced) | Correction | Evidence |
|---|---|---|---|---|
| F1 | Imported drop and rest-pause steps looked like plain sets with a subtitle ("then drop 75%"); the planned card before Start showed none of them | The plan's JSON was correct (imports with no errors, steps kept through saving). The **planned card** (`WorkoutCard.PlanCard`) was written for version 1: one summary line per exercise from the first set's numbers, steps never read. The **workout screen** showed steps only as a caption until the chain started | Planned card lists every set (TOP, back-off with "90% of the top set", set n) and each step as a connected line. Workout screen: each step a connected card under its set from the start (locked, provisional weight, reps cap, RIR, pause before), live after the set, then "rest after the whole chain". Set column shows TOP / BO1 / BO2 | `__tests__/imported-plan.test.tsx` (the exact plan file when present locally, a synthetic copy in CI); walkthrough 42b, 43–49 |
| F2 | "drop 75%" read as dropping by 75% | Wording | "Drop −25% (75% of the weight before)" everywhere | same tests |
| F3 | Leg Press 163.3 kg in its detail, 195 kg in Progress | Three rules: detail used Epley ≤10 reps; Progress ≤15 reps and counted drops and rest-pause steps; the body view added RIR to reps (≤15). 130 × 15 gives exactly 195 | One rule, `calc.estimateOf`: Epley, conventional working sets of ≤10 reps, no warm-ups, steps or holds; used by detail, Progress, records and the body view. Detail shows the source set (date, RIR, top/back-off, machine) and the rule | `v2b.test.ts` "gate B: 140 × 5 and 130 × 15" |
| F4 | Glutes +16.6% is not the mean of the four lifts shown | Weighted by each lift's working sets in the last 4 weeks (and used the RIR-added estimate) | Same estimate as everywhere; renamed **Performance** with the formula written out per muscle ("+30% × 6 sets + … ÷ n sets") and "not a measure of the muscle's strength or growth" | code: `muscles.ts`, `MuscleViews.tsx` |
| F5 | Radar: Legs 31.5 against a 10-set line | Legs added quads, hamstrings, adductors, calves and shins separately, so one leg press set counted 2.5. The 10-set target was fixed in code | One set counts once per group (`taxonomy.groupSets`); no target line unless you set your own per group (Progress > Set your own weekly targets) | `v2b.test.ts` "a leg press is one Legs set" |
| F6 | Coverage "Planned 18" next to "Done 46" | "Planned" counted only workouts not started (it was "remaining") | Done / Full plan / Remaining, with dates and what each counts; Done shows "x planned" per region | `v2b.test.ts` "coverage separates…" |
| F7 | Helper set bar coloured with helpers at None | Bar drew raw helpers in all modes | Helpers drawn as counted (half/full) or as a dashed outline "not counted" at None | screenshot 53–55 |
| F8 | One 0-RIR set → "skip the optional drops and rest-pause" | The plan's own rule `rirBelowTarget >= 2 → skipOptionalExtensions` did exactly that; the app followed it | Imported rules unchanged, but the card now says it is **"Rule from your plan"**, its id, and exactly which optional steps it would skip (required ones stay; nothing asked when nothing optional is left). The app's own suggestion is separate ("App suggestion") and appears only after **two** sets in a row 2+ reps harder than planned (−5% on the next set). Extra rest taken during a chain is added to the normal rest after it, never to a drop's or pause's timer | `workout.tsx` (complete, answer, afterSet) |
| F9 | "Ready" without context | A count of signals | Shown as "No signals / One signal / Several signals", with workouts, rated sets and the last check-in; sRPE defined (minutes × session RPE, 7 days, arbitrary units) | code |
| F10 | Timer and button covering the last rows | 160 pt of bottom room under a rest bar + button | 280 pt + safe area on the workout screen; no rest timer when nothing is left in the workout | code |
| F11 | Walkthrough could not import the synthetic plan | The whole plan in a link was cut by iOS ("not valid JSON") | `beyond://import?example=techniques` builds it in the app, dated today; linked patches open in the patch preview | walkthrough |

## 15. Status matrix (audit gates)
| Gate / item | Status | Notes |
|---|---|---|
| A · T01 import & preview, all child rows visible | Implemented and verified | imported-plan test (planned card), walkthrough 42b |
| A · T02 zero-rest drop, 75% kept, rounded lower, no silent same weight | Implemented and verified | imported-plan test (67.5 → 50 kg, no rest), v2b "steps" |
| A · T03 rest-pause 20 s then 120 s only after the chain | Implemented and verified | imported-plan test; walkthrough recording 45 |
| A · T04 top/back-off, independent ranges, from the actual top set | Implemented and verified | imported-plan test (20 → 18 kg), workout-engine test |
| A · T05 group timing, no stacked timers | Implemented and verified | workout-engine "superset" |
| A · T06 multiple drops, myo stop, cluster alone, partials, mechanical | Implemented and verified | workout-engine, v2b |
| A · T07 skip and interruption, no duplicate sets | Implemented and verified (simulator relaunch in walkthrough 52); lock / background on a phone: Blocked here | reliability, workout-engine |
| A · T08 persistence → history → export, unknown RIR | Implemented and verified | reliability, v2b export, imported-plan (saved and reloaded) |
| A · T09 small iPhone, VoiceOver, large text, light theme | Partially implemented | Small iPhone in the walkthrough; labels added; VoiceOver and Dynamic Type passes need a person; Beyond has no light theme |
| B · one strength estimate everywhere | Implemented and verified | gate B tests |
| B · 4 + 6 → 4 / 7 / 10, no double counting | Implemented and verified | gate B tests |
| B · two machines kept apart | Implemented and verified | equipment tests (comparability); Progress trend per machine: Partially implemented (detail names the machine of the best set) |
| C · imported rule vs app suggestion, scope shown, one deviation does not change future work | Implemented but not verified | code; to be shown in the walkthrough when a rule fires |
| D · tab bar / dock clearance | Implemented but not verified | code; screenshots in the run |
| Fatigue map recovery times (24–72 h estimates) | Partially implemented | Kept as labelled estimates citing their source; no recovery percentages; a rewrite to "recent training load" only is open |
| Per-muscle (not per-group) user targets | Partially implemented | Per radar group |
| Lock Screen, Dynamic Island, audio with music, background on the phone | Blocked | Needs the owner's iPhone (no paid device service, no personal-device access) |
| Progress photos with synthetic images | Not executed | No photo screen exercise in the walkthrough yet |
| Cardio active treadmill / GPS screens | Implemented (earlier) and captured by the journey flow (15–17) | GPS on a simulator is simulated |

## 16. Privacy
The audit PDF, the owner's screenshots and the exact plan file stay on the owner's PC: `__tests__/fixtures/BEYOND_*.json` is git-ignored and the tests fall back to a synthetic copy. Nothing personal is in the repository.
