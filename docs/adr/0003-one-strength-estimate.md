# 0003 · One strength estimate

Date: 2026-12-11 · Status: accepted

## Decision
`calc.estimateOf`: Epley on conventional working sets of 10 reps or fewer (no warm-ups, steps or holds), used by
the exercise page, Progress, records, the body's Performance index and the report. `e1rmWithRir`/`loadForRir`
(reps + RIR) stay a separate, labelled metric for prescribing loads and spotting dips.

## Consequences
A 15-rep set no longer counts as an estimated max (it can be a reps record). The Epley formula may only appear
in `calc.ts` (checked).
