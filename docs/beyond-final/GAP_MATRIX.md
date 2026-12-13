# Final specification: gap and owner matrix

Audit of the repository at commit `1cad904` (12 December 2026) against the final implementation contract,
both visual specifications (requirement IDs B01–B21, T01–T06, R01–R03, N01–N06, E01, C01–C02, I01–I03,
X01–X03) and the 54 acceptance scenarios. Status: **existing** (works as required), **partial** (exists, needs
extension), **missing**, **conflict** (current behaviour contradicts the contract). The owner column names
the one place the rule lives or will live (ARCHITECTURE.md section 2). Personal preferences from the
contract are product defaults or settings the owner enters in the app; none are written into this repository.

## P0: integrity and ownership

| Req | Status | Evidence (file:line) | Owner (planned) | Acceptance |
|---|---|---|---|---|
| Domain owners (estimate, start weight, rounding, steps, taxonomy, rules) | existing | ARCHITECTURE.md §2; `scripts/arch-check.mjs` | unchanged | ARCH-01 |
| Owner guards for new body, food, coach, rest rules | missing | arch-check has no body/food/coach rules | `scripts/arch-check.mjs` | ARCH-01 |
| Versioned state migrations with backup, idempotence, rollback | missing | `src/store.ts:33` `version: 1`, `hydrate()` merges defaults only (`store.ts:214`) | new `src/domain/migrate.ts` (pure), run by `store.hydrate` | ARCH-02, ARCH-03 |
| Interrupted write recovery | existing | `src/storage.ts:27` temp file then copy; read falls back to temp | `storage.ts` | ARCH-03 (test to add) |
| Legacy photo as one absolute URI per entry | conflict | `types.ts:481`; `storage.ts:38` absolute `uri` breaks when the app container moves | migration to relative asset path, photo-session model | ARCH-02, BODY-06 |
| v1 history, v2 plans and patches | existing | `importer.ts`, `planV2.ts`; `v2.test`, `v2b.test` | unchanged | ARCH-04 |
| Export round-trip of instances, unilateral, null RIR, actual rest, skipped steps | partial | `coachExport.ts:124-136` keeps them; no golden round-trip test | `coachExport.ts` | ARCH-05 |
| Pain notes left out of the export by default | conflict | `coachExport.ts:151` exports the whole check, `pain` included | `coachExport.ts` (privacy allowlist) | AI-01 |
| Pinned exercise catalog per build | conflict | `scripts/build-exercises.mjs:9` reads `free-exercise-db/main` and RepDB unpinned | build script + pin file with input hashes | ARCH-06 |
| C8 shared conflict construction | scheduled | `importer.ts:270`, `planV2.ts:288` | consolidate when decision files reuse conflicts (P5) | AI-03 |

## P1: Body Studio and camera

| Req | Status | Evidence | Owner (planned) | Acceptance |
|---|---|---|---|---|
| B01 Body Studio inside Progress › Body, Today shortcut | missing | Progress body section `progress/index.tsx:236-272` (weigh-ins + 6-photo strip) | route `app/body-studio.tsx`; Today card | BODY-01 |
| B02 Checkpoint = existing `BodyEntry` + photo sessions + readings | partial | `BodyEntry` has weight, sites, conditions, one `photo` | `types.ts` BodyEntry extended; `PhotoSession`, `PhotoAsset` in the store | BODY-02 |
| B03 Timeline, filters, baseline, delete one photo only | missing | list of weigh-ins only | `src/domain/bodyStudio.ts` (pure selectors) | BODY-10 |
| B04 Capture protocol and setup card, five-pose queue | missing | — | `bodyStudio.ts` protocol; `app/photo-session.tsx` | BODY-04 |
| B05–B08 Live guidance, hands-free capture, quality signals | missing | `expo-camera` used only by `app/scan.tsx` (barcodes); it gives no video frames | local native module `modules/body-camera` (AVFoundation preview + Vision body pose + CoreMotion level); one capture state machine in `src/domain/capture.ts` | BODY-03/04/05 |
| B09 Durable private storage, Face ID gate | partial | `storage.ts:37` copies into `photos/`; no staging, no checksum, no gate | `storage.ts` staging/commit; Face ID via `expo-local-authentication` | BODY-07, BODY-11 |
| Gallery import with EXIF orientation, unknown pose | partial | `body-entry.tsx:47` picker with crop | photo session `source: 'import'`, unstandardized | BODY-06 |
| B10–B12 Compare: split, overlay, blink, linked zoom, match strip | missing | — | `app/body-compare.tsx`; geometry in `bodyStudio.ts` (rigid only) | BODY-08, BODY-09 |
| B21 Fortnightly Sunday reminder, hide body features | missing | `src/reminders.ts` covers food, supplements | `reminders.ts` | MEAS-07 |

## P2: Anthropometry and evidence

| Req | Status | Evidence | Owner | Acceptance |
|---|---|---|---|---|
| B13 Protocol registry, separate iliac-crest waist, flexed arm | partial | `body.ts:13` `SITES` (no protocol version, no measurer/instrument) | `body.ts` | MEAS-04 |
| B14 No auto-saved placeholders, hidden previous reading | conflict | `body-entry.tsx:24-30` prefills girths from the last entry and saves them when "measurements" is on | `body.ts` + guided entry route | MEAS-01/02 |
| B15 Two readings, adaptive third (>0.5 cm) | partial | `readReadings`, `median` exist; no spread rule | `body.ts` | MEAS-02 |
| B16 TEM / MDC95 by site, side, instrument, protocol, measurer | partial | `body.ts:64` pairs by site only | `body.ts repeatability` | MEAS-03/04 |
| B17 Corrected girth only with same-site skinfold | existing | `body.ts:44-60` | `body.ts` | MEAS-05 |
| B18–B20 Evidence map, four streams, no growth score | missing | — | `src/domain/evidence.ts` | MEAS-06 |

## P3: Training

| Req | Status | Evidence | Owner | Acceptance |
|---|---|---|---|---|
| T01–T03 Missed-session options, preview, undo before start | missing | `mesocycle.ts` applies blocks; no missed-day planner | `src/domain/reschedule.ts` + store action reusing `applyPatch` semantics | TRAIN-01/02 |
| T04 Volume by set identity, parent not additive, 0/0.5/1 display | partial | `taxonomy.ts:258-397` (`fractional` 0/0.5/1) | `taxonomy.ts` | TRAIN-03 |
| T06 Dose review: hold when improving | missing | — | `rules.ts` (coach rule) | TRAIN-04 |
| T05 Substitution fingerprint, no load copy | partial | `program.ts:120 substitutes` ranks by overlap | `program.ts` | TRAIN-05 |
| Step engine (top/back-off, drop, rest-pause, myo, cluster, partial, mechanical) | existing | `steps.ts`, `planV2.ts`, `app/workout.tsx` | unchanged | SET-01…06 (tests to add where missing) |
| E01 Reps first on large jumps (3.75 → 5 kg) | partial | `equipment.ts` steps and snapping | `equipment.ts` + `calc.startFor` advice | SET-07 |
| C01–C02 Cardio comparison, separate indoor/outdoor, null HR | partial | `cardioStats.ts`, `intervals.ts` | `cardioStats.ts` | CARD-01 |

## P4: Recovery and nutrition

| Req | Status | Evidence | Owner | Acceptance |
|---|---|---|---|---|
| R01 Check-in: sleep start/end crossing midnight, nullable fields | partial | `types.ts:494` `sleepHours` required number | `RecoveryCheck` + `src/domain/readiness.ts` | REC-01 |
| R02–R03 Readiness without percentage, pain distinct from soreness | partial | `check-in.tsx`; pain free text | `readiness.ts` | REC-02 |
| N01 Complete day confirmed by the user | missing | no day status | `nutrition.ts` + store `dayStatus` | FOOD-01 |
| N02–N03 Fortnightly energy review, gain band, ≤100–150 kcal | missing | — | `src/domain/energy.ts` | FOOD-02/03 |
| N04–N06 Reference profiles (US default, EFSA option), UL scope, unknown not zero | partial | `micros.ts:12` one `dv` and `limit` per nutrient | `micros.ts` | FOOD-04 |
| Supplement ledger, inventory transactions, cost per dose | partial | `Stock` (`types.ts:536`), intakes | `supplements.ts` | FOOD-05 |

## P5: Coach and interchange

| Req | Status | Evidence | Owner | Acceptance |
|---|---|---|---|---|
| I01 Snapshot with privacy allowlist and listed redactions | partial | `coachExport.ts` (no redaction list, pain included) | `coachExport.ts` | AI-01/02 |
| I02–I03 Decision file, preconditions, atomic subset apply, receipt | partial | plan patches (`planV2.readPatch`, `store.applyPatch`) | extend the patch engine; envelope schema generated by `make-schemas.mjs` | AI-03/04 |
| Weekly review with completeness | missing | — | `src/domain/review.ts` | — |

## P6: Native and backup

| Req | Status | Evidence | Owner | Acceptance |
|---|---|---|---|---|
| X01 Lock Screen −15 s / +15 s / Skip on the same timer | partial | display only (`BeyondLiveActivity.swift`); intents exist for intake (`IntakeAnswerIntent.swift`) | new `RestIntent` beside `IntakeAnswerIntent`, applied by the store's one rest timer | NATIVE-01 |
| X02 Privacy (app-switcher hiding, EXIF strip on share) | missing | — | Face ID gate component; share derivative in body-camera module | BODY-11, AI-02 |
| X03 Backup to Files with manifest, checksums, preview, atomic restore | missing | `export.tsx` makes a PDF report only | `src/domain/backup.ts` + `app/backup.tsx` | NATIVE-03 |
| Accessibility, SE and 14 Pro Max | partial | walkthrough on both simulators | Maestro flows | NATIVE-04 |

## Native approach (decided by the contract's "existing camera if present; native adapter if necessary")
`expo-camera` exposes a preview and still capture but no frames to JavaScript, so live pose guidance
cannot run on it. A local Expo module (`modules/body-camera`, Swift, no third-party code) provides the
preview view (AVFoundation), Vision `VNDetectHumanBodyPoseRequest` on throttled frames, CoreMotion roll and
pitch, brightness and sharpness heuristics, and still capture to app-private staging. Swift compiles only on
the macOS CI runner; nothing native is claimed from Windows or the simulator (no camera there).
New dependency: `expo-local-authentication` (Expo SDK, MIT) for Face ID, because the gate must use the
system biometric prompt; checksums use a pure TypeScript SHA-256 in the domain (tested against published
vectors) rather than a native crypto dependency.
