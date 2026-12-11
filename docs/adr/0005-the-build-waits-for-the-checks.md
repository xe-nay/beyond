# 0005 · The build waits for the checks

Date: 2026-12-11 · Status: accepted

## Context
Before this change the iOS build ran on every push to `main` with nothing in front of it: the types, tests
and the new architecture check ran only on the developer's machine (preflight), so a build (and a new
SideStore version) could ship while one of them failed. The first draft of `checks.yml` ran beside the
build on the same push, still with no dependency.

## Decision
`build.yml` calls `checks.yml` as its first job; the build job `needs` it. `checks.yml` also runs on pull
requests and by hand. A push that changes only documentation or the walkthrough still builds nothing.

## Consequences
One push still makes at most one build. A failing check stops the build before the macOS runner starts.
