---
document: verification
feature: planned-day-muscle-focus
status: done
source_kind: manual
source_url: https://github.com/susmithanair/team-workout-buddy
source_captured_at: 2026-12-30
---

# Verification: Planned-day muscle focus

## Automated coverage

| Criterion | Automated test (path and test/scenario name) | Test type | Expected assertion |
| --- | --- | --- | --- |
| AC-01 | `src/engine/planner.test.ts` — `limits safe swaps to exercises with the same primary muscle` | unit | Safe choices share the programmed primary muscle, and excluded or unsafe choices are absent. |
| AC-02 | `src/engine/planner.test.ts` — `lists catalog exercises matching selected muscles` | unit | The focus exercise selector returns only catalog exercises containing a selected muscle. |
| AC-03 | `src/engine/planner.test.ts` — `regenerates a day from chosen muscles without mutating its source plan`; `accepts focused saved plans and legacy plans without muscle metadata` | unit | Applying focus creates only matching exercises and saves optional focus metadata while preserving legacy plan compatibility. |
| AC-04 | `src/engine/planner.test.ts` — `rejects empty and unavailable focus selections and blocks group or empty days` | unit | Empty or unavailable choices cannot be applied, and group-mode or empty-day focus controls are unavailable. |
| TAC-01 | `src/engine/planner.test.ts` — `accepts focused saved plans and legacy plans without muscle metadata` | unit | Focus metadata is accepted by the plan schema and plans without the optional field remain valid. |
| TAC-02 | `src/engine/planner.test.ts` — `regenerates a day from chosen muscles without mutating its source plan` | unit | Excluded and unsafe candidates are not selected, and the source plan is unchanged. |
| TAC-03 | `src/engine/planner.test.ts` — `lists catalog exercises matching selected muscles`; `rejects empty and unavailable focus selections and blocks group or empty days` | unit | The exercise list follows the selected muscles; Apply requires available selections and group or empty days cannot be edited. |

## Commands and environment

| Command | Purpose |
| --- | --- |
| `npm run specs:validate -- specs/planned-day-muscle-focus` | Validate feature metadata and document structure. |
| `npm test -- src/engine/planner.test.ts` | Run focused planner, swap, persistence, and muscle-focus behavior tests. |
| `npm run lint` | Check repository lint rules. |
| `npm run build` | Type-check and build the web application. |
| `git diff --check` | Check patch whitespace and formatting. |

## Evidence

- **Business criteria:** AC-01 through AC-04 covered by the passing Vitest tests listed above.
- **Technical criteria:** TAC-01 through TAC-03 covered by the passing Vitest tests listed above.
- **Lint / type check / build:** `npm run lint` passed with one existing Fast Refresh warning in `src/context/AppState.tsx:236`; `npm run build` passed with the existing large-chunk warning; `git diff --check` passed.
- **Unverified items or limitations:** No browser-level UI test framework is configured, so dialog interaction and screen-reader behavior were not automated. Secret-scanning and coordinated review/CodeQL tools were unavailable in this session.
