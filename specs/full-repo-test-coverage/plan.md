---
document: plan
feature: full-repo-test-coverage
status: in-progress
source_kind: manual
source_url: https://github.com/susmithanair/team-workout-buddy
source_captured_at: 2026-12-30
---

# Technical plan: Full repository test coverage

## Repository fit

The repository uses Vite and Vitest for a React/TypeScript PWA, with executable automation scripts under `scripts/`. Existing tests mostly exercise planner and data helpers; there was no coverage provider configured.

## Design and data flow

Vitest's V8 provider instruments `src/**/*.{ts,tsx}` and `scripts/**/*.mjs`, excluding test files and `.d.ts` declarations. A `test:coverage` script writes text and LCOV reports. Coverage thresholds are checked for statements, branches, functions, and lines; they start at the measured baseline and are raised with each phase rather than excluding untested modules.

## Implementation slices

1. Establish the full-source coverage runner and a no-regression baseline, and run it for pull requests.
2. Add tests for pure domain, utility, and storage behavior.
3. Add isolated UI and cloud-repository tests with controlled browser and Supabase fixtures.
4. Add automation-script tests and complete remaining branch cases.
5. Raise all four thresholds to 100% and verify the full suite and production build.

## Technical acceptance criteria

- **TAC-01 — Complete instrumentation scope:** Coverage includes executable TypeScript/TSX under `src/` and JavaScript modules under `scripts/`, with no production-source exclusions.
- **TAC-02 — Four-metric enforcement:** Vitest enforces statements, branches, functions, and lines against repository-wide thresholds; each threshold is raised as tests are added and reaches 100% at completion.
- **TAC-03 — Reproducible report:** `npm run test:coverage` generates text and LCOV reports and exits nonzero on threshold regressions.

## Risks and decisions

- Achieving 100% branch coverage across the large interactive app requires broad component tests and careful isolation of timers, browser APIs, and Supabase calls.
- Test-only dependencies must remain compatible with the repository's Node 22 CI runtime.

## Rollout and recovery

The coverage command is additive to the regular test command. If a coverage-tool upgrade causes a false regression, retain the existing test suite and adjust tooling only after confirming the source mapping and coverage scope.
