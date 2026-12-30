---
document: plan
feature: prefill-video-suggestion-issues
status: done
source_kind: issue
source_url: https://github.com/susmithanair/team-workout-buddy/issues/5
source_captured_at: 2026-12-30
---

# Technical plan: Prefilling video suggestion issues

## Repository fit

The app is a Vite/React/TypeScript client. `YoutubeSuggestionModal` in `src/App.tsx` calls the shared helper in `scripts/youtube-suggestion.mjs` to build the GitHub issue URL. Its existing unit tests live in `src/lib/youtubeSuggestions.test.ts`.

## Design and data flow

The app already provides the exercise ID and name, current primary URL, suggested URL, link type, and notes to the URL builder. Open GitHub's generic new-issue page with the generated title, label, and Markdown body instead of selecting the YAML issue form, so the body query parameter remains the source of the prefilled details. Keep the confirmation checkbox unchecked; no credentials or additional data storage are introduced.

## Implementation slices

1. Update the issue URL builder to use the prefilled Markdown body directly.
2. Add focused tests for all prefilled details and the explicit confirmation state; update the app guidance if needed.

## Technical acceptance criteria

- **TAC-01 — Preserve generated issue body:** The generated URL does not select the YAML issue form and retains the app-generated issue title, label, and body parameters.
- **TAC-02 — Cover prefill contents:** Unit tests assert all suggestion fields are carried into the generated issue body and that confirmation is unchecked.

## Risks and decisions

- The generated body must retain the headings parsed by the existing GitHub Actions workflow.
- The user still reviews and submits the issue; the automation remains responsible for validation and PR creation.

## Rollout and recovery

No migration or feature flag is required. Reverting the URL-builder change restores the current behavior.
