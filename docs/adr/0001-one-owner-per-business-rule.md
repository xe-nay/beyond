# 0001 · One owner per business rule, enforced by a check

Date: 2026-12-11 · Status: accepted

## Context
New features were added next to existing code instead of extending it: two drop-weight functions
(`planV2.dropWeight`, `steps.stepWeight`), three rounding rules, three strength estimates, two muscle-counting
data sources. Screens then disagreed (Leg Press 163.3 vs 195 kg).

## Decision
`ARCHITECTURE.md` names the owner of every business rule. `npm run arch` (`scripts/arch-check.mjs`) fails a push
or pull request on: import cycles; `src/domain` importing UI, store or screens; new unused files, exports or
dependencies (knip) or new duplicated blocks (jscpd) beyond `scripts/arch-baseline.json`; rule-specific patterns
outside their owner (Epley, equipment step, catalog set counting, drop weight, step names); removed
implementations reappearing; schemas or AI pack differing from their source. Tools are dev-only and pinned:
dependency-cruiser 18.9.1, knip 6.55.0, jscpd 5.4.3, ast-grep 0.51.3.

## Consequences
A second implementation needs an ARCHITECTURE.md entry with its reason. The baseline only shrinks. Not chosen:
GitNexus (PolyForm Noncommercial licence, a graph database for what dependency-cruiser already gives), Periphery
(Swift only, archived), the small audit skills (no licence or single-author, overlapping).
