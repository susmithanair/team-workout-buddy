---
document: verification
feature: full-repo-test-coverage
status: in-progress
source_kind: manual
source_url: https://github.com/susmithanair/team-workout-buddy
source_captured_at: 2026-12-30
---

# Verification: Full repository test coverage

## Automated coverage

| Criterion | Automated test (path and test/scenario name) | Test type | Expected assertion |
| --- | --- | --- | --- |
| AC-01 | `npm run test:coverage` | integration | Coverage output includes all four metrics for `src/` and `scripts/`. |
| AC-02 | `npm run test:coverage` | integration | Final statements, branches, functions, and lines are each exactly 100%. |
| AC-03 | `npm run test:coverage -- --coverage.thresholds.lines=100 src/lib/dates.test.ts` | integration | A run below the forced threshold exits nonzero. |
| TAC-01 | Vitest coverage configuration | integration | The report includes production modules under `src/` and `scripts/`, excluding only tests and type declarations. |
| TAC-02 | Vitest `coverage.thresholds` configuration | integration | All four metrics are threshold checked; final values are 100%. |
| TAC-03 | `npm run test:coverage` and the forced-threshold command above | integration | Text and LCOV reports are generated and threshold regressions fail the command. |

## Commands and environment

| Command | Purpose |
| --- | --- |
| `npm run test:coverage` | Full-source coverage report and threshold enforcement. |
| `npm test` | Standard unit and integration test suite. |
| `npm run build` | Type check and production build. |
| Pull request CI workflow | Runs coverage, lint, and production build before merge. |

## Evidence

- **Business criteria:** AC-01 and AC-03 are implemented in this phase; AC-02 is not yet met.
- **Technical criteria:** TAC-01 and TAC-03 are implemented; the full 100% target in TAC-02 remains in progress.
- **Lint / type check / build:** On 2026-12-30, `npm run test:coverage` passed (19 files, 90 tests) and generated text/LCOV reports. Current coverage is 44.96% statements, 44.40% branches, 39.06% functions, and 46.35% lines. `npm run build` passed. `npm run lint` exited successfully with an existing warning in `src/context/AppState.tsx:236`.
- **Threshold failure test:** `npm run test:coverage -- --coverage.thresholds.lines=100 src/lib/dates.test.ts` failed as expected below the forced threshold.
- **Unverified items or limitations:** The initial baseline was 27.34% statements, 26.09% branches, 19.25% functions, and 28.29% lines. Thresholds now enforce the improved baseline in the pull-request CI workflow and will be raised in subsequent phases. The entire-repository 100% goal is not yet complete. `npm audit` reports four moderate advisories in existing Vite PWA/Workbox dependencies; the new test dependencies add no high-severity findings.
