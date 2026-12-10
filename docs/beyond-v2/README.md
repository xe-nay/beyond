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

## 7. Rollback
- Code: `git revert` the Beyond 2.0 commits, or install the previous IPA from SideStore.
- Data: new fields are optional and ignored by older builds; a backup of `state.json` taken before installing restores everything.
