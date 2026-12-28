# Final specification: implementation log

Decisions, limits and verification evidence, phase by phase. "Automated" means a test in this repository
ran and passed; "device" means it can only be shown on a physical iPhone and is listed for the owner to
test; nothing is reported as verified on a device unless the owner reports it.

## P0 — integrity and ownership

| Item | What was done | Evidence |
|---|---|---|
| Catalog inputs pinned (ARCH-06) | `free-exercise-db` read at a fixed commit; both downloads checked against SHA-256 in `scripts/catalog-pin.json`; a changed source stops the build with instructions (`--update-pin`) | Two builds gave the same catalog hash (`83bf8be9…`); a tampered pin failed with the message and left the old catalog |
| State migrations (ARCH-02, ARCH-03) | `src/domain/migrate.ts`, version 1 → 2; the store keeps `state.v1.backup.json` before saving the migrated state; staging folder cleared at start | `integrity.test` (same ids twice, unknowns stay unknown, half-applied state, newer file untouched); `reliability` (backup kept once, staged left-overs removed) |
| Single photo field → photo sessions | One session per old photo: pose unknown, unstandardized, capture time unknown, path made relative to the app folder | `integrity.test` |
| Pain notes withheld by default (AI-01) | Export lists `privacy.withheld`; pain notes only with consent for that file | `integrity.test` (schema-valid both ways) |
| Round-trip fields (ARCH-05) | Repeated instance, one-sided sets, unknown RIR status, actual rest, skipped step kept | `integrity.test` |
| v1/v2 imports and patches (ARCH-04) | Unchanged; existing suites still pass | `v2.test`, `v2b.test`, `domain.test` |
| Owner guards (ARCH-01) | New rules: photo files deleted only by the store; the old photo field never written | Planted violations failed with file and rule, removed: passed |

## P1 — Body Studio

### Decisions
- **Where it lives:** Progress › Body (a card) and a Today shortcut open the same route, `/body-studio`; no new tab.
- **One check a day:** `store.bodyCheckFor(date)` finds or creates the day's body check. Photos, a weigh-in or
  readings taken the same day join it. A weigh-in never fabricates a weight: the stepper shows the last value
  with "?" and saves nothing until set or confirmed ("Save without weight" otherwise).
- **Camera:** `expo-camera` gives no frames to JavaScript, so live guidance uses a local native module
  (`modules/body-camera`, Swift, Apple frameworks only): AVFoundation preview and still capture, Vision
  `VNDetectHumanBodyPoseRequest` five times a second, CoreMotion tilt, luminance and a relative sharpness
  figure. It reports; `src/domain/capture.ts` decides. `expo-camera` stays for barcode scanning.
- **Hands-free:** off by default (opt-in); 10 s countdown; the checks must pass for 1.5 s before an automatic
  countdown; any failure stops it with a spoken reason. The manual shutter always works and its countdown is
  only stopped by the person. One photo per pose; late or repeated captures are ignored.
- **Front/back:** never decided from landmarks; the pose comes from the queue and is confirmed in review.
- **Storage:** captured JPEG → staging → committed into `photos/<id>.jpg` before the session that refers to
  it is saved; files are deleted only after the state without them is saved (an unused file can be left
  behind by a crash, never a record pointing at nothing). A record whose file is missing is shown as such.
- **Privacy:** Face ID or passcode gate (`expo-local-authentication`) on every screen that shows photos,
  re-locking when the app leaves the foreground, screen covered while inactive (app switcher). Progress shows
  counts only. A biometric prompt is a gate in the app, not encryption: photos sit in the app's private
  Documents folder under iOS's default data protection; no extra file encryption is claimed.
- **Comparison:** split, overlay, blink (hold), shared zoom and pan, the second photo can be moved and turned;
  zoom between the two only with a known common scale (never, unless entered setups match; changed 2026-12-20: each photo zooms by hand, sizes set apart are said). Match strip per
  item (pose, camera, lens, orientation, protocol, framing, scale); anything not "same" means visual only.
- **Reminder:** chosen weekday, every 1 or 2 weeks from an anchor date, a time, "tomorrow instead"; planned by
  the existing notification scheduler; a day that already has a check moves it to the next.

### Limits (not done, stated)
- Saving copies to the photo library is not offered (no new media-library dependency); originals stay private.
- Voice commands are not implemented (optional in the contract; would need the microphone).
- Linked zoom is a display zoom; there is no landmark-based automatic alignment (manual move/turn only).
- Live guidance, Face ID, interruptions, overheating and audio cues can only be verified on the iPhone.

### Acceptance status
| Id | Automated | Device (owner) |
|---|---|---|
| BODY-01 | routes registered, type-checked | open from Progress and Today |
| BODY-02 | `bodyCheckFor`, weigh-in joins the day (code), weight never fabricated | photo-only check, then a weigh-in |
| BODY-03 | permission state in the machine (`bodyStudio.test`) | deny the camera, check the Settings and import path |
| BODY-04 | queue, right side default, one photo per pose, retake, skip (`bodyStudio.test`) | five poses solo with the phone on a stand |
| BODY-05 | auto countdown pauses on lost tracking; manual unaffected (`bodyStudio.test`) | walk out of frame during a countdown |
| BODY-06 | import marked unstandardized, pose labelled by the person | rotated photo from the library |
| BODY-07 | commit order, staging cleared at start (`reliability`) | kill the app while saving |
| BODY-08 | rigid placement; since 2026-12-20 each photo zooms by hand (0.5 to 4) and sizes set apart are said (`bodyStudio.test`) | split, overlay, blink, zoom, reset |
| BODY-09 | lens or scale differences → visual only (`bodyStudio.test`) | |
| BODY-10 | deleting a photo keeps the check; lost baseline reported (`reliability`, `bodyStudio.test`) | |
| BODY-11 | — | Face ID off/failed, deep link, background, app switcher |
| MEAS-07 | fortnightly Sunday, DST, snooze (`bodyStudio.test`) | notification arrives |

### Independent review 1 (P0 + P1): BLOCK → fixed
Seven critical findings, all fixed before any commit:
1. Photos were in Documents (shown in the Files app, backed up to iCloud). Now in `Library/Application Support/beyond/photos`, moved once at start, the folder excluded from backup and each photo given complete file protection (unreadable while the phone is locked). `state.json` stays where it was.
2. The lock could be turned off without authenticating: the settings sheet is behind the same gate.
3. A snoozed reminder vanished on its new day: `nextCheckDay` keeps the snooze until its day has passed; one owner `nextCheck` for reminders, Today and settings.
4. A flagged photo was saved as standardized without a decision: `keptStandardized` (kept explicitly, or never flagged).
5. A double tap saved twice: synchronous guards.
6. One photo could not be deleted without the check: long press on a photo in the timeline.
7. Rules written twice (day's check, due day, quality thresholds, waist in the PDF report): one owner each.
Major findings also fixed: camera and lens recorded from the camera, restored files migrated, unlinked photo files offered back (never deleted silently), sessions saved at once, failed saves cleaned up, deleted baseline cleared and said, held hands-free after a stop, one beep per second, camera released off screen, pinned catalog inputs cached by hash in CI.

## P2 — Anthropometry and evidence (optional until there is a tape)

| Item | Decision | Evidence |
|---|---|---|
| Protocols | Versioned per site (`body.ts PROTOCOLS`); navel and hip-bone waist separate; flexed arm separate | `measure.test` |
| Readings | Two, the tape put back in between; previous value hidden until both are in; third suggested above the setting (0.5 cm default); all kept | `measure.test` MEAS-02 |
| Error | TEM per site, side, protocol, instrument and measurer; MDC95 = 1.96·√2·TEM; 5 pairs minimum; another context is never paired | MEAS-03, MEAS-04 |
| Left–right | 1.96·√(TEM_L² + TEM_R²) | MEAS-04 |
| Corrected girth | Only with a same-site skinfold | MEAS-05 |
| Evidence | Four streams (size, performance, training, photos), availability dots; agree/mixed only from two measured directions; suggestion for the coach, never applied | MEAS-06 |
| Exposure | Direct working sets per week, each set once (warm-ups and steps left out) | `measure.test` |
| Performance | Same exercise and machine profile only, first vs last session (2% flat band, a product setting) | MEAS-06 |

### Independent reviews 2–4
Each round blocked, each finding fixed before going on. Notable: a failed camera save could delete the
photos just taken (now rolled back to staging); same-day readings were replaced (now added); body evidence
and dose suggestions had parallel owners (now `coach.ts`); missed program workouts were never found and a
move could hide one (now `schedule.missedProgramDays`, `busyDates`, `programSessions`); "missed" was ignored
by counts, calendar and export (now one owner in `coverage`, exported as `missedWorkouts`); pain level and
flags were exported without consent (now withheld like the note); the dose advice suggested more work after
one flat comparison (now two comparable four-week windows, no pain, no missed workouts).

## P3 — Training

| Item | Decision | Evidence |
|---|---|---|
| Missed workout | Options move / merge priority work / keep the calendar, ranked; 120 min cap (sets, rests, warm-ups, steps via `calc.sessionLeft`, plus 90 s transitions, a product default); rest days, days cleared by hand, program days and cardio respected; recovery spacing by regions worked the day before or after (sets done, else plan); a missed workout is marked, never deleted | `training.test` TRAIN-01, `reliability` |
| Program workouts | Found when missed (`missedProgramDays`), seen by the planner as workouts of their dates (`programSessions`), written down only when a change touches them (`holdProgramDay`, deterministic id) | `reliability` |
| Apply / undo | Atomic; refused when anything touched changed since the preview; undo only before an affected workout starts | `reliability` TRAIN-02 |
| Preview | Per region over the weeks touched: done, planned before → after, projected; minutes per day | screen |
| Volume | Per muscle or whole region (overall chest counts each set once); direct and helper apart, helper weight 0/½/1 display only; ranges yours, suggested from recent weeks (marked), or none; priorities chosen in the app | `training.test` TRAIN-03 |
| Dose advice | Hold while improving (even below range); nothing when exercises disagree; more work only after two comparable flat four-week windows with no pain and no missed workouts | `training.test` TRAIN-04 |
| Substitution | Fingerprint item by item (muscles, helpers, movement, resistance, stability, grip, sides, equipment), no similarity score; weights never carried over | `training.test` TRAIN-05 |
| Large jumps | Reps first, the jump shown to one decimal (3.75 → 5 kg: +33.3%) | `governance.test` SET-07 |
| Sets | SET-01 to SET-06 and SET-08 are covered by existing suites (back-off from the actual top set, drop rounding to the stack, rest-pause, supersets' round rest, myo-reps stop, coaching only after two hard sets, machine-specific history) | `v2b.test`, `governance.test`, `workout-engine`, `imported-plan` |

## P4 — Recovery and nutrition

| Item | Decision | Evidence |
|---|---|---|
| Check-in | Every answer optional and empty until given; sleep from bedtime and wake time across midnight and clock changes; offered times count only when changed or confirmed; pain apart from soreness (none/mild/sharp, new, getting worse) | `recovery.test` REC-01 |
| Readiness | What you said, what workouts show, what is not known; the decision at the warm-up; new, sharp or worsening pain → stop what provokes it, pain-free alternative, check-up advice, no diagnosis; never a percentage | `recovery.test` REC-01, REC-02 |
| Fatigue signals | Read only answered fields | `recovery.test` |

### Nutrient references
US values: FNB / NIH Office of Dietary Supplements fact sheets (adults 19–50). EFSA: upper levels only, from
EFSA's "Overview on Tolerable Upper Intake Levels" version 11 (August 2025), read from EFSA's own file. EFSA's
intake references (PRI/AI) could not be read from an EFSA source here, so none are given until verified.

| Item | Decision | Evidence |
|---|---|---|
| Food day status | Complete only when you confirm it; partial when some meals are logged; missing otherwise. Averages use complete days only | `nutrition.test` FOOD-01 |
| Target review | Every 14 days; needs 10 complete food days and 8 weigh-ins (3 a week) in the window; gain band 0.25–0.35 %/week to start, widened up to 0.5 % in the review (Q23, a setting); step 100 kcal, never more than 150; a proposal you accept or not | `nutrition.test` FOOD-02/03 |
| Micronutrients | Food and supplements counted apart; unknown amounts shown as unknown, never as zero; upper levels compared only in their scope (total, supplements only, or one form) | `nutrition.test` FOOD-04 |
| Supplement cost | Pack price and currency on the stock; cost per dose = price ÷ doses per pack | `nutrition.test` FOOD-05 |

## P5 — Coach

| Item | Decision | Evidence |
|---|---|---|
| Weekly review | Four completeness rings (training, food, body, recovery) with their denominators; suggestions from the existing owners (`doseAdvice`, `energyReview`); nothing applies by itself | screen |
| Decision file | `beyond-decision` v1: `basedOn` must be the `exportedAt` of an export made on this iPhone (the last 20 are kept); training = a `beyond-training-patch` read by the existing patch engine; nutrition only if the current target is the one the coach saw, within 300 kcal; reminders are suggestions, never records. Unknown fields refused with their path; an id applies once; groups ticked one by one, applied at once; undo while nothing changed since | `reliability` AI-03/04, `integrity.test`, `decision-v1.schema.json` |
| Photos for a coach | The coach export carries no photos. One photo at a time is shared from Body Studio's compare view after a confirmation, as a new copy (re-encoded, so no location or camera details; faces pixelated where Vision finds one, on by default); the copy is deleted after the share sheet closes. Face detection can miss a face: the share sheet's preview is the check | iPhone only (native) |

## P6 — Device

| Item | Decision | Evidence |
|---|---|---|
| Backup | A folder chosen in Files (On My iPhone suggested, Q32): state.json, photos only if chosen, then manifest.json last with each file's SHA-256 and size. Not encrypted, and said so | `backup.test` |
| Restore | Manifest checked (safe paths only), every file's checksum and size checked before anything changes; a preview of what it holds; current data saved beside the app's data first; photos copied without overwriting; state replaced in one step and migrated. Photos of the replaced data stay on the phone and are offered back (keep / delete), never deleted by themselves | `backup.test`, reliability (migration) |
| Lock Screen rest | −15 s, +15 s, Skip under a running rest (iOS 17+). The button carries the rest's end; the press is applied to the activity at once and to the app's single rest timer by `store.restPress` with the same rule; repeats and late deliveries do nothing | `reliability` (rest presses) |
| Cardio run, VoiceOver | Minimize, End session, Pause/Resume and Skip to next step were icon-only with no label. They now have labels; with VoiceOver a double-tap on End session ends at once (a finger still has to hold 0.8 s). Ending only opens Save/Discard, and Discard asks first | review 8 (PASS), device check pending |
| Workout order | Hold an exercise at the top of the workout: let go for Remove / Move earlier / Move later, or drag it to a new place (VoiceOver: the same as actions). Sets stay on the entry they were logged on (`steps.movePlan`); removing asks first and takes its sets, draft and superset membership (`steps.dropFromPlan`) | `v2b.test`, `workout-engine` |
| Open exercise on the Lock Screen | The session keeps the exercise open on the workout screen (`Session.current`); the Lock Screen, the dock and a reopened workout follow it, else the next one with sets left after it (`currentExercise`) | `live.test` |
| Lock Screen set tiles | The next set as four tiles across the width (SET: W1 for a warm-up, 2/3 for a working set; weight; target reps; target RIR), so a clock past an hour (up to 10 h and beyond) no longer squeezes them | `live.test`, device check pending |
| Intake reminders | A reminder on screen and due stays until it is answered, also past midnight; answering one time no longer closes another (`intakeLive.liveSlots` with what is shown) | `intake.test` |
| Group names | Groups show as A, B (A1, A2 for members) instead of the file's group id (`planV2.groupLabel`) | `v2b.test` |
| Food day swipe | Meals and Quick add sliders have a taller touch band and hold the day swipe while they slide (`InnerSlider`); a day swipe needs 80 pt, or a flick that still travels 45 pt | device check pending |
| Set actions row | + Set, − Set, Drop set, Rest-pause, Move sets wrap to a second line instead of running past the card | device check pending |
| Errors kept, app not closed | A screen error shows its message with Try again and Close instead of closing the app (route ErrorBoundary on the workout and the root); an error that still closes the app is kept on the phone and shown once at the next start (`crashLog`). iOS crash reports hold no JavaScript message: the superset crash of 16 December (seven reports, all a JavaScript fatal) could not be reproduced here with the same plan, so its message is what this captures | `crash-log`, device check pending |
| Superset crash, cause | Captured on the phone by the error screen: `[Reanimated] Invalid color value: "rgba(NaN, 186, NaN, 0.3)"`. The superset strip made the theme's grey (an rgba colour) see-through with `alpha()`, which read only #RRGGBB. `alpha()` now reads #RGB, #RRGGBB(AA), rgb() and rgba(), and returns a colour it cannot read unchanged. The test renderer's Reanimated stand-in accepts any colour, so the screens are now also checked for NaN anywhere in their styles | `theme-alpha`, `workout-engine` (no NaN on the superset screen); fails without the fix |
| Superset warm-ups and header | Confirmed on the phone that supersets work in 1.0.72. Warm-ups now alternate like the sets (the next member with a warm-up left, then the first member with a working set left). The numbers the workout screen computes are saved when an exercise is opened, marked automatic, so the Lock Screen shows a warm-up's weight (it read only saved numbers); while automatic they are recalculated (a swap, a machine, a plan edit), and the first number you change makes them yours. The group header puts the rests under the name instead of beside it, where they ran past the box. The workout screen is split so that it has no early return between its hooks | `workout-engine` (fails on the previous screen) |
| Workout card logo | A long workout name pushed the logo past the card's right edge; the name now takes the room beside the logo and wraps there (both faces) | device check pending |
| Food card | The Macros / Micros switch is gone: a tap turns the card. The front shows where the calories came from: one bar by the energy of protein, carbs and fat, then each macro's grams against its goal, its calories and its share | device check pending |
| Day by meal | New card: each meal's share of the day's calories, then of each macro, meals in one violet scale (light morning to deep night, ordinal palette checked on the card surface); tap a meal to pick it out. Each meal section shows its calories, % of the day and its macro split | device check pending |
| Saved meal as one block | Foods logged from a saved meal share a group id and show as one block (name, time, foods, kcal): open it to see its foods, change its time or amounts, or remove the whole meal (also by swiping left, after a question). Older logs are grouped by meal name and the moment they were added | device check pending |
| Meal time | Adding a saved meal now has the same day and time panel as a single food (shared `WhenPanel`); a later time plans it. A logged meal opens in the same sheet and Update replaces it in one step | device check pending |
| Days complete themselves | Owner decision: no more "Day complete" button. Any past day with food counts as complete; food added later joins it; today counts once it ends. Every past logged day counts at once (derived, nothing to migrate). Reverses N01 (confirmation) | `nutrition.test` FOOD-01b |
| Food trends | 7–90 days. Calories with weekend vs weekdays (Racette 2008); protein per kg against 1.6–2.2 (Morton 2018); meals of 0.4 g/kg (Schoenfeld & Aragon 2018); protein within 2 h after training and training vs rest days (ISSN 2017); fibre per 1000 kcal (IOM), energy density (Rolls 2009), ultra-processed share (Hall 2019), saturated fat and sugars (WHO); eating window and calories within 3 h of sleep (Vujović 2022); caffeine within 6 h of sleep (Drake 2013); short sleep and next-day calories (Al Khatib 2017); steadiness. Each source opens a short explanation | `foodday.test` TRENDS-01–04 |
| Food card, second pass | Owner feedback on 1.0.74: the ring and "Over 103 kcal" left empty room on the right and repeated the bar below. Now one ring: a full turn is the goal (or what was eaten, when more), filled by protein, carbs and fat by energy, with a tick where the goal was reached; each macro sits beside it (share, grams against goal, kcal); "x kcal left / over" in text inks, not the fat amber. Micros at most five rows a page so the front sets the card's height | device check pending |
| Zoom on progress photos | The full-screen photo viewer (opened from any Body Studio photo) now zooms: pinch up to 5x, move while zoomed, double-tap a spot to zoom in or back out (iOS scroll-view zoom, `ZoomPhoto`). Paging holds still while zoomed and a photo goes back to full view when another is shown. Compare already had pinch zoom | device check pending |
| Suggestion at the next set's RIR | Owner report with a screenshot: set 2 planned at RIR 1, the live suggestion said "at RIR 2". The workout screen gave `liveAim` and the label the exercise's RIR (set 1's); now the next set's own target (`targetAt`). Test: `workout-engine` "the suggestion aims at the RIR of the next set" (fails without the fix) | fixed |
| Today redesign | Owner: too loaded, too much writing. Top: readiness as a small button by the greeting (details on its screen); one fuel card, calories left large with protein, carbs and fat as gauges. Workout card: body lit by sets per muscle with bars; each exercise's sets as tiles (reps, RIR, effort marks, ×n for the same sets, steps as chips, rest as one clock); supersets A1, A2 on a rail. Owner decision: designs over writing, so a step's full text (pause, weight, reps cap, RIR, and that the rest waits for it) is one tap on its chips and in the spoken label, no longer printed; the imported-plan "before starting" test now checks the tiles, chips and those labels. Done: sets as done in tiles (weight, kg × reps, RIR). Cardio and Body Studio as two small tiles | device check pending |
| Train redesign | Kept Start, Cardio, Library, Import, the plan, blocks and machines. Planned: the next two weeks as day tiles, one size. History: a map of 17 weeks a page, a square a day by sets (cardio ringed); tap a day for its workout, tap that to open it | device check pending |
| Machines per exercise | A machine lists the exercises done on it (edit, or picked from an exercise); from an exercise only its machines show, the others under "Other machines" | device check pending |
| Food card centre | Owner: the calories left looked like nothing. The ring's centre is now what is left (or over), large; eaten of the goal under the ring | device check pending |
| Tiles and day strip, phone check | Owner screenshots of 1.0.76: "10–12" was cut to "10–…" on the iPhone font; the number now sizes to its length (20 to 14 pt) on a 76 pt tile. The day tiles' names touched the bottom: the plan's name before "|" is left out, the tile is 152 pt; the strip now holds two weeks back too and opens on today (past days: done ✓ or missed) | device check pending |
| History map, phone check | Month names were cut to dots: each month is named in full over its first week; the map slides sideways, opens with this week in the middle ("This week" goes back), squares 24 pt; the eight weeks ahead show what is planned, dashed (cyan workout, lime cardio), tap for it | device check pending |
| Save to Photos | Photo viewer: a button saves the photo shown to Photos (add-only access), as a clean copy (upright, no metadata or location), the head pixelated when "Hide my face" is on. Native `saveToPhotos` in the Body Studio camera module, no new dependency; Info.plist `NSPhotoLibraryAddUsageDescription` | device check pending |
| Face hidden after each photo | Owner request: right after a photo (camera or import), front, side or back, the head is pixelated in the file itself before its checksum. The head is found from Vision's face rectangles and from the body pose (nose, eyes, ears; else above the neck by half the shoulders' width), so sides and backs are covered. On unless turned off in Body Studio settings (owner decision: on by default, and the photo itself is changed, which cannot be undone); earlier photos are not changed. When no head is found, or hiding fails, the save says so. Compare's share toggle starts from the setting | device check pending |
| Body Studio camera redesign | Owner: too basic, too much writing. Approved render 1: the pose to stand in as an outline (dashed amber, solid lime when the checks pass), the level as the iPhone camera's horizon (two halves, one lime line when straight), one instruction only while something is off, the four checks as icons, poses as a thin track, a large quiet countdown with the shutter's ring emptying, the last photo as the ghost button | device check pending |
| Compare: each photo its own zoom, the cut on the line | Owner screenshots of 1.0.77: a pinch zoomed both photos, and after a zoom the split's cut drifted off the white line (the cut was made inside the zoomed layer). Now each photo has its own place and zoom: in split, pinch or drag on a side moves that side's photo, a drag starting on the line moves the line; in overlay and blink, the photo picked (First, Second) or Together. The cut is made outside the photos, so it stays on the line. Owner decision: a photo can be zoomed out past the frame (0.5 to 4, blank around it) to match a photo taken from further away, so BODY-08 changed: zoom is no longer only with a known common scale; sizes set apart by hand are said (`sizedByHand`). At least a quarter of a photo stays inside the frame | device check pending |
| Weights the gym really has | Owner: 49 kg logged on a stack in 7s, 47.5 suggested next time (every suggestion was rounded to 2.5 kg). Without a machine profile, a stack whose logged weights are off the usual steps now goes by the step most of its logged sets agree on, down to the first plate for warm-ups and up past the heaviest; the + and − of the weight control follow it (`equipment.learnedWeights`). An odd weight that no step explains stays as one extra weight: the usual steps never count from it, so 56 typed for 55 cannot turn 57.5 into 58.5 | tests WEIGHTS-01/02/06/07/08/09 |
| Bars | Owner: the Smith bar is 9 kg, and curls use fixed barbells. `equipment.barOf`: Smith 9 kg (one setting for every Smith exercise), fixed barbells for curls, extensions, raises and the like, EZ 10 kg, 20 kg otherwise; each can be changed under the picture. Plates are counted from the bar, so a Smith goes 19, 29, 39 | tests WEIGHTS-03/04 |
| Records as done | Owner: 2×8 kg read "16 kg", and "Most reps · before 13 kg" meant 13 reps. A record keeps the set it is and the set it beats (`PR.kg`, `implements`, `was`); two dumbbells are never added together | test WEIGHTS-05 |
| Back from the finish screen | Owner saw no way back: "Keep training" was grey text under Save. Now "Back to workout" is first on the screen | device check pending |
| Photo camera: the voice after the first pose | expo-audio closes the audio session 0.1 s after a sound ends; the next line, begun right after the shutter beep, was silenced with it. A line now lets that pass and opens the session itself (`sound.openSession`) | `sound-lane` test (fails without it), device check pending |
| Photo camera: plain timer | One press, then every pose follows its countdown, without the voice or the checks. Seconds, timer and voice are buttons on the camera | test BODY-13, device check pending |
| Compare: tilt, faces hidden where you look | A photo's top can be leaned away or closer (25° at most) to match a phone held higher or lower; said as adjusted by hand. "Hide faces" now changes the photos on screen, not only the shared copy; a photo taken with the face hidden stays so, and the screen says it | device check pending |
| Compare: a face that was not found is said | Compare showed "Faces hidden" over a photo in which no head was found. It now names that photo, says "Hiding…" while the copies are made, and says when a copy could not be made | `body-photos` test, device check pending |
| Compare: lining up | Lean and turn are dials that move the photo as you drag, with one degree at each end; the photo, dials and arrows fit one screen, and the page goes to its top when they open. While a face is being hidden, that photo is not shown | `body-photos` test, seen in the browser, device check pending |
| Body Studio: small fixes | The latest photo shows head to feet instead of a cut middle; left and right of a measured site come before its name, which was cut; the third-reading setting has its full width | seen in the browser |
| Duplicates removed | Owner asked for a search for duplicated elements. Findings C36 to C41 in ARCHITECTURE.md; two new guard rules; the accepted duplicates went from 4 file pairs to 2 | `shared.test`, `body-photos` |

### Independent review 5
Blocked on six major findings, all fixed before the commit:
- M1: a decision could overwrite a workout edited by hand after the preview, and two patch appliers existed. Now there is one applier that refuses when any workout differs from the preview.
- M2: a decision's food change was capped at 300 kcal, with no 4/4/9 check. Now the energy owner's 150 kcal cap applies, macros must add up within 25 kcal, all four current targets must match, and protein and fat have bounds per kg.
- M3: the 14-day cadence was not enforced. Now it is, and an answer to "ill in these two weeks?" is required before applying.
- M4: the old JSON backup was still live. It is retired.
- M5: the "Rest over" alert ignored Lock Screen presses. It is now moved or cancelled by the intent.
- M6: a refused reschedule left program workouts written down. Now nothing is stored unless the change applies, and undo removes them.

Minors fixed:
- Lock Screen presses are stored one key each, so none is lost.
- Unticked decision parts are declined, and the button says so.
- Undo removes the reminders it added.
- Decision ids are kept without limit.
- A restore re-checks every file at the moment it runs and says which photos were copied if it fails.
- A rest or cardio run in progress when the backup was made is not brought back.
- Sharing warns when pixelation found no face.

### Independent review 6
One blocker: R1, the Lock Screen moved the "Rest over" alert from the trigger's reported next date. Expo
schedules even date triggers as interval triggers on iOS (checked in expo-notifications' TriggerRecords.swift),
so that date is not the due time. Fixed by working the time out from the rest's new end minus the countdown
lead, which sound.ts puts in the notification's data (`lead`; local notification data is the request's
userInfo, as expo's NotificationRecords.swift shows). Minors fixed:
- a coach's food change now goes through the energy review's own gate (complete days, weigh-ins, cadence) and asks about illness;
- the review date is the local date;
- the program workout copy has one builder (`program.programDaySession`);
- a restore does not reopen a workout that was open when the backup was made.

Known: opening a missed program day from Today writes it down as a workout of its past date before an option is
chosen (same id each time, nothing else changes).

Product bounds set here (not from a study):
- protein 1.2–3 g and fat at least 0.5 g per kg in a coach's decision;
- a 25 kcal rounding allowance;
- the band starts at 0.25–0.35 %, as the contract asks.

## Verification status

Automated here (Windows): type check, lint baseline, node and jest suites, schemas and AI pack, architecture
check, privacy grep, web export. Not run here: the Swift code (body camera, Face ID gate, rest intent) compiles
only in the macOS CI build; the Maestro walkthrough runs there on the simulator. Physical iPhone only: camera
guidance and capture, Vision pose and level, voice and beeps with the phone propped, Face ID and re-lock,
interruptions (call, background), Lock Screen buttons, Files backup and restore, VoiceOver, SE and Pro Max sizes.


## 1.0.79: the workout as a deck

- The set to do is a card: its load drawn (bar and plates, dumbbells, kettlebell, fixed bar, stack, or the body
  for body-weight exercises), the same set last time under it with its reps in reserve and the difference with
  what is entered. Swiped sideways it turns over (picture, muscles, all of last time).
- Tiles above for every warm-up, set and chained step; a logged one is tapped to change it. The changes are kept
  apart until saved, so the next set's numbers and the Lock Screen do not move.
- Weight, reps and RIR are wheels; a long press or the keyboard button opens a pad to type any number.
- The rest is the card's edge draining with a large clock, while the next load is put together. The suggested
  weight stays beside the clock.
- The whole workout in one sheet: every set of every exercise, drag to reorder, swap, remove, add.
- Rules live in `src/domain/deck.ts` (cards and words) and the owners it calls; the saved data is unchanged.
- Retired: `LoadVisual.tsx`, `RestBar.tsx`, `equipment.nextOnMachine`, `steps.stepRowName`.

### After 1.0.79

- The number pad's rows were drawn over each other on iOS and RIR could not be tapped: `Press` gave its inside
  `flex: 1`, which starts from no height, so a button sharing a row had none. It now grows from its content.
  Found by the simulator walkthrough; a browser hides it. Every panel of the deck was then laid out with Yoga.
- Each plate's weight is on its edge, not its face: the plates in front covered it on a heavy bar. The thin plates
  are drawn a little thicker for it.
- The deck's wheels vibrated but were silent: they click at each value, and the load clanks once when it settles
  (`touch` in `src/sound.ts`; it mixes with other apps' music and follows the Sound switch and volume).
- The countdown's beeps were late: the file was loaded and the music lowered only when the first beep was due.
  `countdownTo` makes both ready a second ahead and starts on the second; begun late, it starts inside the file.
  Adding 15 seconds during a countdown stops its beeps, and the deck's clock turns exactly on each second.
- The weights on the plates' edges read from the bottom up, in the middle of the edge and clear of its borders.
- Weight carried on the body is what the body stands on: its plates lie in the ring, all of them, and nothing covers
  the muscles. The card's drawings have their box to themselves: the suggestion stands beside what the set asks for,
  what is particular to the set under it, and `loadParts` (`src/domain/deck.ts`) gives the line under the drawing
  its plates as tokens and the total. A first time takes no strip, only two words.
- Last time is on the front as a tile for each of its sets, with its effort, the one to beat now lit.
- A fast spin of a wheel lagged by seconds: every value passed redrew the whole screen, built new plates with their
  movements, and opened iOS's audio session for a click. The wheel now hands on a value at most each 140 ms, the
  parts that do not change are left alone (`Hold`), what is drawn changes in place, and clicks keep 90 ms apart.
  Measured on an optimised web build slowed 4 times: 4 to 8 frames a second before, 30 to 42 after.
- The wheels' sounds have their own switch, in the card's options and with the timer's sounds.
- The rest's line runs down without a light at its end.
- A button pressed while a wheel still rolls stops it first (`stopWheels`), so the set
  keeps the value that was seen.

### After 1.0.82

- The wheels still lagged on the phone and could stop between two numbers. Nothing is told while a wheel rolls: the
  value is handed on once, when it stands still, and the wheel lines up exactly on it. The start position no longer
  changes while it rolls, which made iOS reset the scroll view mid-way (`Wheel.tsx`). Two wheels stopped together
  both count, and a set logged mid-roll takes what the wheels show.
- The rest has a screen of its own (`RestLevel.tsx`): the colour of the next set drains as it runs, with the time, what
  comes next and three buttons. Tapping the next set puts it aside; it goes on in a button.
- A machine made for an exercise with earlier sets takes them as it is made, or later: they are listed by machine with
  their count, best and last day, and a tap moves them (`calc.setsByMachine`, `store.setMachine`). Before, a new
  machine was not even selected when another was in use, and sets on another or deleted machine could not move.
- The drawings on the card are pictures from 3D (`assets/deck`, `deck/pictures.ts`): black metal plates, bars, dumbbells,
  kettlebells and stacks with every number in chrome, the plate's colour kept as a ring (`LoadArt.tsx`). Every plate's
  weight is on its edge, read from the bottom up, and on its face. A stack's chosen weights lift off the rest.
- Body exercises show an athlete in black chrome with a red visor making the exercise's own movement, 38 in all
  (`domain/movement.ts`, `BodyArt.tsx`), in the ring that counts reps or seconds. Added weight hangs from a leather dip
  belt on its chain (pull-ups, chin-ups, dips), or stands beside the athlete. The worked muscles are on the card's back.
  One rep plays, then rests; holds and reduced motion are still.

### After 1.0.83

- The athlete was too small to see. Upright, he now stands close on the card's right, cut by its lower edge, with all
  that is written down its left side: name, what is asked, the suggestion, what the weight is made of and last time's
  sets, as many as fit (`LastList`). Lying down he is above last time's tiles, as before. The ring under him is gone.
- He has a new body in the same chrome: every muscle modelled, hands and feet with their fingers and toes, a closed
  helmet with only a red strap of light.
- Only the push-up and the dip themselves move. A variant done another way is still, at its start; all that is
  done on a pull-up bar is still at the top of the pull-up. He is never shown hanging with straight arms: that picture is
  not in the app. Rows are at their top too.
- Added weight lies on the back in a push-up or a plank and on the hips or thighs where it is put there, and is held
  against the chest for squats and lunges.
- The rest is pulled down with a finger to open the workout under it; it goes on in its button, which opens it again.
  A small pull springs back (`RestLevel.tsx`).
- The bar's collar is gone. When a wheel stops on another weight, all the plates come off and go on again.

### After 1.0.84

- Added weights were missing, or floated beside the athlete, and changed with every switch of exercise. Their holders had no
  size: iOS uses its views again, and React Native leaves one whose new frame is all zeros where it was before
  (`RCTViewComponentView`: the layout it compares with is emptied when the view is put back). Every holder has a size now
  (`PEG` in `BodyArt.tsx`), and a test refuses one without.
- The athlete makes four movements: pull-up or chin-up, push-up, plank and dip. For everything else without a weight to draw
  he stands with a hand to the sky and light behind him, in the colour of the set. How an exercise is done is on the back
  of the card: each exercise's card tips to its side twice when it opens, to show that it turns. He is bare metal.
- Weights stand on the right of the card like he does, with the writing on the left: bars, dumbbells, kettlebells, stacks.
- About 200 exercises were drawn and counted as a machine's stack: parallel bar dips, one-arm chin-ups, back extensions,
  stretches, sleds, bikes, Smith machine lifts. `scripts/exercise-loads.mjs` says what each is loaded with.
- Assisted pull-ups and dips count what the machine takes off the body: the wheel is the help, under zero, and the set
  counts body weight less that help. Less help is the step up; a warm-up has more. Sets logged before as a weight are help.
- A warm-up in a superset shows its own rest, not the working sets' ones. The timer already ran its own.
- When a rest runs out the workout is simply there: the "Go" screen is gone. The rest put aside drains in its button, from
  right to left, and changes colour for its last ten seconds (or last third). A new rest dips once to show the workout under it.

### After 1.0.85

- The athlete, with the weight on him, was missing from a card now and then, on the phone only. Never seen on the simulator
  in 22 switches; what the missing pictures share is the image view, which cancels and loads again each time its size
  changes and draws nothing when a picture arrives before it has a size. The deck's pictures are now loaded once, shared by
  the cards, tried again when they fail, and let go 30 seconds after the last card (`Picture.tsx`).
- Compare: a tilted photo cut through the other one, because iOS sorts what shares a frame by depth. Each photo has a frame
  of its own, and both stay loaded, so Blink no longer starts with a small one. Blink shows the photo picked.
- Every weight stays inside the card: the size comes from what the drawing really takes, and many plates close up before
  they get small. The bar's end is always in sight.
- About 330 exercises are done for time (holds, stretches, carries, ropes, sprints, cardio machines) and are now counted in
  time: the button starts and stops the set, weight can still be added, and the next time goes on from the last one. Plans
  being used were turned from reps into seconds; logged sets were not touched. "Counted in time / In reps" is in the
  exercise's targets. The import guide, both import versions, the names list and the AI pack say which they are.
- A last set in reps is not compared with one in seconds.
- The athlete has a sculpted head in place of the helmet: square skull, brow, cheekbones, wide jaw, ears; the eyes are cut
  into it as headlight blades. Still no nose or mouth.
- The rest's buttons take a tap during the dip that shows the workout under it.

### After 1.0.86

- Timed sets lagged at the least and the most they ask for. At those two moments a tone was played with nothing made ready:
  the audio session was closed (which pauses every player), opened again to lower the music, and the same once more when the
  tone ended, while the numbers waited for the same thread. The beeps are now the rest's countdown, asked for a second
  before the first one, and the seconds run on the UI thread from the phone's clock.
- The seconds wheel is the target, one button starts and stops, and it fills up to the target. Stopped, the set is logged,
  the rest starts, and a card shows the seconds on a ring (a second lap for what is over the target): change them, rate the
  set, save it, or throw it away and go again. The rest is where it is for every exercise.
- Standing in his pose the athlete carries nothing; added weight is written on the card.
- The app's icon, launch screen and summary card show his face, on the blue of the cards.

### After 1.0.88

- Yond is the app's character. What he has to say takes the whole screen (`YondPop`): he comes out of the dark, says one thing,
  you answer and he is gone. The workout card carries no strip of his. Over a rest he stands under the level (`YondBand`).
  He never comes over a running set, typed numbers, the drops of a set or a rest put aside.
- (Until 1.0.90) A proverb after the first finished exercise of every workout, three at most. A superset counts as one exercise. Without an
  automatic rest it comes on its own.
- He is asked by tapping him on Today: the lift, what to eat, the week. A word after a meal, and the muscles behind the
  others on Progress. How much he talks is in Profile.
- His recorded voice (`yondVoice`, `yondLine`, `scripts/voice`) is cardio's alone; the photo camera keeps the phone's.
- Every tab opens on him, with its title in chrome (`Hero`). Food is drawn in blades. Cuts only where the eye should go.
- The rest is a level that cools from green to red, with lightning at the end; the cardio timer changes colour with each phase.
- A machine belongs to one exercise, and earlier records can be given to a machine. The target RIR is on the set before it is done.
- On iOS a light given as shares of a box runs along the slant: every box and button now gets it in points (`Panel.slope`).
- `scripts/live` runs the app on an iPhone simulator on a GitHub Mac, driven from Windows.
- A live session is the upper floor of the tab bar, in bright steel; in a rest and in cardio it is the level itself. Pulled down,
  the session shrinks into his head and lands there (`Tuck`).
- Spacing, type and touch were measured on 108 screens: a 4-point grid with 2 and 6 as half steps, no text under 11 points, quiet
  text at 4.5 to 1, 44 points to touch, 16 at the side of a page and 20 of a sheet. A row that is only read is not faded.
- 334 proverbs on ten sides of life, one of them hard on you: no line comes back before 111 workouts, no subject twice in a row,
  104 characters at most; past 64 his words go one size down.
- He drinks from a gallon jug held by its post, with his chrome head on it and no writing. On Food he stands further in, so the hand is seen.
- Sent away, he writes nothing down: Skip on "Ready?" was kept as tired until 1.0.89 (`checkFrom`). Set to never, he does not ask on a
  training day either.
- On iOS `flex: 1` in a column without a height of its own has no height at all, where a browser gives it its content: the macros on Food
  lay on each other. The preview now measures as the phone does.

### After 1.0.90

- A proverb in every rest, once what he asks is answered: 690 of them on 13 sides of life. Which one follows from the rests ever started.
- A gradient view is painted by the processor, a whole screen at a time: the light of the rest had three that changed colour 40 times a
  rest. Now they are black, painted once, over one plain colour that the UI thread changes (`Level`); under the rest the workout is not drawn.
- The workout is a transparent modal: on iOS it lies over whatever the root layout draws around the screens. Lightning drawn there was never
  seen on a phone; the workout draws it itself (`useStrikes`).
- Dynamic Island and Lock Screen: a rest is red from start to end, the head draining and the blades going out, as first drawn.
- A tap late for "Skip rest" logs nothing; a workout put away before its last small sets stays on that exercise.
- The picture beside an exercise is as tall as its row; the line of a superset lies on the edge of the pictures, in one piece. The pauses
  inside a set (cluster, rest-pause, between two sides) keep the proverb of the rest before them.
- The supplement reminder has its own mark: a capsule in 3D, its cap with his carved eyes. Two pictures (`assets/widget/`), 46 and 25 points,
  at the pixels they are shown at: iOS may refuse an activity whose picture is larger than its place.
- Add exercise could open without its row of muscles: in a free workout, on the second exercise, and it was back on the next opening. React
  Native keeps closed scroll views and gives them to the next screen, with what they still carry. Not reproduced on the simulator, so the
  way in is closed instead: no scroll view is reused (`modules/fresh-scroll`).
- Exercise pictures seen for the first time could stay black until the app was opened again: two dozen recoloured at once took every thread
  there was. Now one after another (`modules/toned-image`). Seen on the simulator.
