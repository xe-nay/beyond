# Beyond 2.0 — implementation handoff
10 December 2026 | Product specification, reference architecture and tested contract examples

This is a development handoff, not a replacement application or a training prescription. The existing source code was not provided; the current v1 contract is inferred only from the owner's detailed import guide. The coding agent must inspect the actual repository, preserve its architecture and reconcile this proposed v2 contract with production data before enabling it. No dependencies have been installed, no external code copied, no paid service authorized.

## Start here (the coding agent)
1. Extract this archive to `docs/beyond-v2-handoff/` in the existing Beyond repository. Do not overwrite the repository's existing agent instructions. Read the master instructions (kept outside the repository) and `PRODUCT_SPEC.md` first. Copy/merge the custom skill from the local programming skill (kept outside the repository) only after reviewing it. The leading dot directory may be hidden in Finder.
2. Open `visuals/preview.html` in any browser. It is a local, dependency-free interaction prototype; not the production UI. Consult `VISUAL_SPEC.md` for states, accessibility and behavior.
3. Review `REFERENCES.md`, especially the licensing and selection rules. Audit installed libraries first. Do not blindly install skills or copy third-party implementations.
4. Run `python qa/validate_contract.py` from this folder (requires Python jsonschema, install into an isolated environment if necessary). This validates sample contracts and semantic checks, not your existing app.
5. Ask the coding agent to perform Phase 0 and write its findings, then proceed in small vertical slices. Do not import the sample fixture into your live workout calendar; it is synthetic.

## Files
- the master instructions (kept outside the repository): ready-to-paste master coding prompt and completion gates.
- `PRODUCT_SPEC.md`: detailed requirements, science boundaries, engine, analytics, migration, adaptive coaching and phases.
- `VISUAL_SPEC.md` and `visuals/preview.html`: screen-by-screen behavior and interactive visual reference.
- `CONTRACT.md`: explicit JSON semantics, compatibility, patch and export definitions.
- `contracts/`: draft plan/patch/export JSON Schemas (2020-12), intentionally a proposed contract requiring repo integration and future expansion.
- `fixtures/`: synthetic examples of v1 compatibility, v2 advanced methods, patch and export.
- `qa/`: runnable contract smoke test and acceptance test matrix.
- `REFERENCES.md`: researched repository/skill shortlist, stars where directly verified, recommended use and licensing boundaries.
- the local programming skill (kept outside the repository): custom local instruction skill.

## Prompt to send the coding agent
> Read the master instructions (kept outside the repository) and follow it. Inspect the existing Beyond app before choosing any implementation. Use the specifications, schemas, fixtures, QA matrix and HTML visual prototype as requirements. Start with the audit and preservation tests; implement the prioritized slices without breaking existing workout, cardio, timer or import/export behavior. Record any necessary deviations and show test evidence. Do not substitute a new app or install dependencies without reviewing licenses and security.
