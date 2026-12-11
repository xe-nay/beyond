# Schema parity: the published schemas and the app's reader

The app does not validate plans with the JSON Schemas at runtime: its reader (`src/domain/planV2.ts`, `rules.ts`) is hand-written, so its errors can say where, what was expected and what to change, and name the closest catalog exercise. The schemas are published for AI chats and tools. Two things keep them equal:

1. **One source for the schemas.** `scripts/make-schemas.mjs` writes all three schema files from one description, with the reader's limits. `node scripts/make-schemas.mjs --check` (run by `scripts/preflight.mjs`) fails when a file differs.
2. **A differential test against the real reader.** `src/domain/v2b.test.ts`, "schema parity", takes the synthetic plan ([synthetic-plan.json](synthetic-plan.json)) and makes every altered copy of it: each value swapped for values on and past its limits and for wrong types, each field removed, an unknown field added to each object (10,054 plans on 11 December 2026), and the same for a patch (over 800). For each one:
   - if the app accepts it, the schema must accept it;
   - if the schema accepts it but the app refuses it, every error must be one of the checks a schema cannot express (below).

   Result on 11 December 2026: no differences. 581 altered plans are refused by the app only, each for one of the reasons below.

## Checks only the app can make
- An exercise name or id that is an exact catalog name or id; a name and id that agree.
- A relative load pointing to an earlier set of the same exercise (not itself, not a later set).
- Ids used once (entries; sets and steps inside an entry; groups; rule ids).
- `minReps` not above `maxReps`; `minSeconds` not above `maxSeconds`; `stopBelowReps` not above `maxReps`.
- Groups: members are this entry's exercise ids, listed next to each other in order, each in one group, each with as many working sets as the group has rounds.
- A cluster alone on its set; at most 10 steps once myo-rep mini-sets and cluster bouts are counted.
- Real calendar dates (the schema checks the YYYY-MM-DD shape).
- What the cardio decoder can run (machines, ranges, paces: the guide's section 8).
- Revisions: not older than the one imported, and a new number for changed content. Patches: the plan exists in the app, its revision, and the entry, exercise, set and step they name.
- A file of `"version": 1` is a different format (the version 1 reader, described in the guide's sections 4b and 5).

## Not validated by schema: Ajv's role
Ajv 8.20.0 (MIT, dev only) is used in the tests to run the published schemas; it is not shipped in the app.
