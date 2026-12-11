# 0002 · The workout state machine stays in the screen for now

Date: 2026-12-11 · Status: accepted

## Context
`app/workout.tsx` decides the next set, chains, groups and rests, with drafts persisted in `Session.drafts` and
one deadline-based timer in the store. A pure reducer with an event journal was proposed (handoff R07).

## Decision
Keep it. The risky behaviour (one log per tap, chains, group timers, restart at the same step and deadline) is
covered end to end on the real screen (`__tests__/workout-engine.test.tsx`, `imported-plan.test.tsx`) and in the
store (`reliability.test.ts`). Business rules it needs live in the domain (`steps.ts`, `rules.ts`, `calc.ts`,
`equipment.ts`); the screen only sequences them.

## Consequences
Revisit when a defect shows the screen cannot hold the sequence (for example Lock Screen buttons that must log
without the screen). Then extract the sequencing into `src/domain`, keeping the same tests.
