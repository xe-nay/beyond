# Beyond AI pack

Everything an AI chat needs to write plans Beyond imports and to read what Beyond exports. Generated from the app's own code where it can be (`scripts/make-schemas.mjs`, `scripts/make-ai-pack.mjs`, `scripts/make-import-doc.mjs`), and checked by the tests and by `scripts/preflight.mjs` before every push.

| File | What it is |
|---|---|
| [../../IMPORT-FORMAT.md](../../IMPORT-FORMAT.md) | The import guide, the same text the app copies (Import > Copy the guide). Version 2 plans (section 4), version 1 history (4b, 5), cardio (8), revisions and patches (9), errors (10), complete examples (11, 12). |
| [../schemas/plan-v2.schema.json](../schemas/plan-v2.schema.json) | JSON Schema (2020-12) of a version 2 plan, with exactly the app's fields and limits. |
| [../schemas/patch-v1.schema.json](../schemas/patch-v1.schema.json) | JSON Schema of a patch. Specification: [PATCH-SPEC.md](PATCH-SPEC.md). |
| [../schemas/coach-export-v1.schema.json](../schemas/coach-export-v1.schema.json) | JSON Schema of the coach export. Guide: [COACH-EXPORT-GUIDE.md](COACH-EXPORT-GUIDE.md). |
| [capabilities.json](capabilities.json) | Versions, features, step types, limits and the catalog version this app supports. Anything not listed is not supported: say so instead of inventing a field. |
| [catalog.json](catalog.json) | Stable exercise ids and exact names that may be republished (free-exercise-db and Beyond's own). The app's full list, RepDB's included, is copied from the app: Import > Copy exercise names. |
| [synthetic-plan.json](synthetic-plan.json) | A made-up plan that uses every technique; it imports with no errors and passes the schema. |
| [SYNTHETIC-TEST-PLAN.md](SYNTHETIC-TEST-PLAN.md) | What the synthetic plan covers, the edge cases, and where each is tested. |
| [SCHEMA-PARITY.md](SCHEMA-PARITY.md) | How the published schemas are kept equal to the app's reader, and the few checks only the app can make. |

## How to use it with an AI chat
1. Paste the import guide (Import > Copy the guide) and, for exact names, the exercise list (Import > Copy exercise names).
2. Optionally attach the coach export (Export > Export for an AI coach) so the plan starts from what you did.
3. Ask for a version 2 plan. Paste the reply in Import: every error says where, what was expected and what to change; paste the errors back to the chat.
4. For small changes later, ask for a patch against the plan's current revision.
