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

The app already provides the exercise ID and name, current primary URL, suggested URL, link type, and notes to the URL builder. GitHub's YAML issue forms do not populate their individual fields from the `body` query parameter. Replace the YAML form with a Markdown issue template and explicitly select it in the generated issue URL, so GitHub opens a Markdown-body editor populated with the generated details. Keep the confirmation checkbox unchecked and preserve the headings consumed by the existing issue automation; no credentials or additional data storage are introduced.

## Implementation slices

1. Replace the YAML form with a Markdown issue template and select that template when building the issue URL.
2. Add focused tests for the selected template, all prefilled details, and the explicit confirmation state.

## Technical acceptance criteria

- **TAC-01 — Select a body-prefill-compatible template:** The generated URL explicitly selects the Markdown issue template and retains the app-generated issue title, label, and body parameters.
- **TAC-02 — Cover prefill contents:** Unit tests assert all suggestion fields are carried into the generated issue body and that confirmation is unchecked.

## Risks and decisions

- The Markdown template and generated body must retain the headings parsed by the existing GitHub Actions workflow.
- The user still reviews and submits the issue; the automation remains responsible for validation and PR creation.

## Rollout and recovery

No migration or feature flag is required. Reverting the URL-builder change restores the current behavior.
