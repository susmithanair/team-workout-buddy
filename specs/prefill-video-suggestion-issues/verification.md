---
document: verification
feature: prefill-video-suggestion-issues
status: done
source_kind: issue
source_url: https://github.com/susmithanair/team-workout-buddy/issues/5
source_captured_at: 2026-12-30
---

# Verification: Prefilling video suggestion issues

## Automated coverage

| Criterion | Automated test (path and test/scenario name) | Test type | Expected assertion |
| --- | --- | --- | --- |
| AC-01 | `src/lib/youtubeSuggestions.test.ts` — creates an issue URL with all suggestion details prefilled | unit | URL title, label, and body contain the selected exercise and submitted suggestion details. |
| AC-02 | `src/lib/youtubeSuggestions.test.ts` — creates an issue URL with all suggestion details prefilled | unit | Body retains an unchecked accuracy-confirmation box. |
| TAC-01 | `src/lib/youtubeSuggestions.test.ts` — creates an issue URL with all suggestion details prefilled | unit | URL does not select the YAML issue form and retains title, label, and body. |
| TAC-02 | `src/lib/youtubeSuggestions.test.ts` — creates an issue URL with all suggestion details prefilled | unit | Body contains every optional and required suggestion field. |

## Commands and environment

| Command | Purpose |
| --- | --- |
| `npm run specs:validate -- specs/prefill-video-suggestion-issues --offline` | Validate feature documents and local links. |
| `npm test -- src/lib/youtubeSuggestions.test.ts` | Run focused suggestion URL and body tests. |
| `npm run build` | Type-check and build the app. |

## Evidence

- **Business criteria:** AC-01 and AC-02 verified by `npm test` (53 tests passed), including full URL/body contents and the unchecked confirmation.
- **Technical criteria:** TAC-01 and TAC-02 verified by `npm test` (53 tests passed).
- **Lint / type check / build:** `npm run lint` passed with an existing warning in `src/context/AppState.tsx:236`; `npm run build` passed with the existing chunk-size advisory.
- **Unverified items or limitations:** Browser-level navigation to GitHub's issue composer is not covered by the unit tests.
