# Acceptance test matrix
Draft smoke tests run locally for the included contracts only. the coding agent must implement and execute these tests against actual Beyond. For each test record build, OS/device, fixture, result, screenshots/logs, issue link. Tests with physical device requirements cannot be substituted by a browser screenshot.

| ID | Case | Expected | Phase |
|---|---|---|---|
| A01 | Import existing v1 full 17-day plan including cardio + strength same day | Original date/entry identity, all settings/notes/techniques preserved | P1 |
| A02 | Legacy kinetic-training v1 | Same behavior as pre-update | P1 |
| A03 | Import same file twice, then edit one existing entry | No duplicate; conflict preview only changed entry | P1 |
| A04 | Replace period containing completed and active session | Completed logs and active snapshot unchanged, planned only replaced | P1 |
| A05 | Invalid JSON, range, unknown field/version, invalid date/catalog | Specific errors, no partial write | P1 |
| A06 | Two different programs, identical entry ID | Scoped IDs do not collide | P1 |
| A07 | v2 demo top + back-off, top actual 22 kg | 90% = 19.8 kg pre-rounding; actual chosen from available inventory | P1 |
| A08 | Self/forward/cross-exercise relative ref | Reject atomically | P1 |
| A09 | V1 on last vs all techniques and warmups | Correct deterministic child count, no warmup extensions | P1 |
| A10 | Patch wrong base revision, nonexistent target, duplicate IDs | Reject entire patch, original hash unchanged | P1 |
| A11 | Patch preview, approval and repeat | Preview equals diff, increments once, repeated patch stale/no-op | P1 |
| A12 | Crash during migration/import transaction | Restore valid state, no half-written records | P1 |
| A13 | Export and restore backup on clean test store | All history/plan IDs/values preserved | P1 |
| A14 | Drop 8 kg ×75% | Suggest 6 kg if available; no ordinary rest before child | P2 |
| A15 | Drop 5 kg with no lower available increment | Offer choose/skip, never silently repeat load | P2 |
| A16 | Rest-pause 45 kg, 20s | Same actual load; timer 20s before child, normal 120s after | P2 |
| A17 | Skip child or undo parent | Chain coherent; skipped child no volume; undo events idempotent | P2 |
| A18 | Superset 2 rounds | A1 → transition → A2 → round rest → A1 → A2; no hidden double-rest | P2 |
| A19 | Unequal round counts, same exercise in two groups | Reject or explicitly supported scheduling, never truncate | P2 |
| A20 | Unilateral L complete, R skipped | Partial status, actual L volume only, no fabricated R | P2 |
| A21 | Kill/relaunch during rest, wall-clock change, pause/resume | Restore timer from state/deadline; explicit reconciliation if ambiguous | P2 |
| A22 | Double tap log or duplicate lockscreen/watch event | Exactly one result | P2 |
| A23 | Physical iPhone lock with music, Bluetooth interruption | Document actual behavior, supported cues/fallback, no lost state | P2 |
| A24 | Change exercise due to busy station | New occurrence/setup provenance, independent load, old plan retained for comparison | P2 |
| A25 | v1 cardio 5 work phases, 4 recoveries | Correct duration; no extra recovery | P2 |
| A26 | Machine segmented speed/incline vs GPS paces | Full settings per segment; correct cues and units | P2 |
| A27 | Offline all workout steps and import | No internet requirement, data persists after relaunch | P2 |
| A28 | 3 press working, 1 warmup, 1 drop | Global working=3; chest direct=3; triceps secondary=3; fractional=1.5; drop separate=1 | P3 |
| A29 | One set maps to two chest regions | Parent chest counted once; global set once | P3 |
| A30 | RIR unknown, mapping missing | Unknown category visible, no fabricated 0 or no-muscle assertion | P3 |
| A31 | Two different machines or grip profile | Noncomparable history flagged and separate baseline | P3 |
| A32 | Paired unilateral set | 1 set per muscle exposure, actual side tonnage correct | P3 |
| A33 | Import duration and volume preview | Matches normalized plan, separate extensions, estimate assumptions shown | P3 |
| A34 | AI export selected range/modules | Stable IDs, actual vs planned, provenance, no keys or photos, unknown null | P3 |
| A35 | Irregular stack, smallest jump exceeds cap | Suggest rep progression/approval; no impossible automatic load | P4 |
| A36 | Rule actualRIR missing | No rule fires, no fabricated value | P4 |
| A37 | Imported arbitrary script or unbounded rule | Reject; no execution or remote schema fetch | P4 |
| A38 | Suggest reduce rest-pause after declining performance | Reason, accept/dismiss and audit; no silent rewrite | P4 |
| A39 | Time-limited session | Optional omission preview and muscle-volume impact | P4 |
| A40 | Circumference 34 cm, triceps skinfold 10 mm | Corrected girth ≈30.8584 cm; labeled estimate, no claim pure muscle | P5 |
| A41 | Inconsistent measurement site or missing repeated readings | No unjustified precision; uncertainty shown | P5 |
| A42 | Photo vault export disabled/default | Photos not shared; explicit opt-in required | P5 |
| A43 | Health permissions denied/duplicate health sample | Graceful local use, dedup, source recorded | P5 |
| A44 | Dynamic Type/VoiceOver/reduced motion/light-dark | All critical controls accessible and usable | all |
| A45 | Unsupported v2 extension with v1-only importer | Clear block/compatibility explanation, no silent loss | P1 |
| A46 | Patch/replace with old history and new plan | Historical target snapshot unchanged | P1 |

## Golden fixtures to add against actual app
Owner-provided v1 sample (full guide), existing real app-generated program export sanitized, old persistence snapshot from every supported migration version, completed v1 strength and cardio, same-day strength+cardio, zero/unknown actuals, v2 full/partial chain, interrupted state checkpoint, unavailable load, unsupported v2 feature, stale patch and data round-trip. Synthetic fixtures supplied in this archive cover only a narrow subset. Add property-based tests for ID/references, schema fuzzing, timer fake-clock tests, snapshot/semantic equivalence tests, and E2E smoke (native or web as applicable). Baseline tests must run before migration. Use deterministic fake clocks, no real athlete personal data.
