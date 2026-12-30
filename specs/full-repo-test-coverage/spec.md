---
document: spec
feature: full-repo-test-coverage
status: in-progress
source_kind: manual
source_url: https://github.com/susmithanair/team-workout-buddy
source_captured_at: 2026-12-30
---

# Full repository test coverage

## Summary

Raise automated coverage for executable application and repository-script code to 100% of statements, branches, functions, and lines.

## Context

The user requested full-repository coverage and confirmed that all four standard coverage metrics should reach 100%. The initial test suite had no coverage provider and exercised only a subset of the app. The baseline with all `src` and `scripts` TypeScript/JavaScript files included was 27.34% statements, 26.09% branches, 19.25% functions, and 28.29% lines.

## Goals and non-goals

### Goals

- Make coverage measurable across executable code under `src/` and `scripts/`.
- Add focused tests for untested application and script behavior.
- Gradually raise enforced coverage thresholds until all four metrics are 100%.

### Non-goals

- Count test files, declaration-only files, CSS, static data, or generated build artifacts as executable code.
- Exclude untested application or script modules merely to inflate the reported percentage.

## User experience

Contributors run `npm run test:coverage` to see the four coverage metrics. The test command fails when the enforced baseline is regressed; as coverage expands, thresholds increase until the complete source tree is at 100%.

## Business acceptance criteria

- **AC-01 — Full-source coverage report:** Given the repository test suite, when the coverage command runs, then it reports statements, branches, functions, and lines for executable code under `src/` and `scripts/`.
- **AC-02 — Complete coverage:** Given the complete application and script test suite, when coverage runs, then statements, branches, functions, and lines each reach 100% without excluding production modules.
- **AC-03 — Enforced progress:** Given a test run that falls below the current staged thresholds, when coverage completes, then it exits unsuccessfully.

## Constraints and assumptions

- Coverage uses Vitest's V8 provider and excludes only test files and declaration-only TypeScript files.
- Reaching full coverage is a staged effort because interactive app, cloud repository, and automation-script behavior currently have substantial uncovered paths.
- Third-party services are mocked or tested with local fixtures; tests do not access production Supabase data.

## Open questions

- [x] Coverage scope and metrics confirmed by the user.
