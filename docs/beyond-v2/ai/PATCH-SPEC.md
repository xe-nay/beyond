# Patch specification, `beyond-training-patch` version 1

A patch changes a plan already imported, without sending the whole plan again. Schema: [../schemas/patch-v1.schema.json](../schemas/patch-v1.schema.json). Reader: `readPatch` in `src/domain/planV2.ts`.

## File
```json
{
  "format": "beyond-training-patch", "version": 1,
  "programId": "plan-2026-12", "baseRevision": 3,
  "operations": [ ... 1 to 100 operations ... ]
}
```
- `programId`: the plan file's `id`. The plan must have been imported in this app.
- `baseRevision`: the plan's current revision. A different number refuses the whole patch: lower means stale or already applied; higher means a revision the app does not have.
- After applying, the plan is at `baseRevision + 1`.

## Operations
Every operation names the entry (`entryId`), the exercise by its id inside the entry (`exerciseId`, the plan's own id, so the same catalog exercise twice is two different targets) and, where needed, the set (`setId`).

| Operation | Fields | Effect |
|---|---|---|
| `replaceExercise` | `replacement: { "name": exact catalog name or id }`, `preservePrescription: true` | Another exercise with the same sets and targets. Fixed weights become `auto` (weights never carry over between exercises or machines). Groups keep pointing at the same plan id. |
| `replaceSet` | `replacement`: a full working set with the **same id** | The set is replaced. A relative load must point to an earlier set of the same exercise. Holds, tempo and range of motion are allowed as in a plan. |
| `addExtension` | `extension`: one step (`dropSet`, `restPause`, `myoReps`, `cluster`, `mechanicalDrop`, `partials`) | Appended to the set's steps. A myo-rep series or a cluster is one step here, run as its mini-sets or bouts. Refused on a hold, next to a cluster, past 10 steps in all, or with an id already used in the entry. |
| `removeExtension` | `extensionId` | Removes that step; a myo-rep series or a cluster's bouts by the id they were written with. |

## Guarantees
- **All or nothing.** The operations are applied to copies; one problem refuses the patch and nothing changes.
- **History is never patched.** Only workouts not started (no sets, not started, not finished) can be changed; a workout started meanwhile keeps the plan it was run with.
- **Preview first.** The Import screen lists every change in words before "Apply".
- **Strict.** Unknown fields, unknown operations, a stale revision and anything outside the limits are errors with a path, what was expected and what to change.

## Not in version 1
Moving workouts to other dates, adding or removing exercises or sets, changing groups. Send a new revision of the plan for those, or use the app's Training blocks for weekly sets, effort and deloads.
