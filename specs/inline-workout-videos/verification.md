---
document: verification
feature: inline-workout-videos
status: done
source_kind: manual
source_url: https://github.com/susmithanair/team-workout-buddy
source_captured_at: 2026-12-30
---

# Verification: Playing workout videos inline

## Automated coverage

| Criterion | Automated test (path and test/scenario name) | Test type | Expected assertion |
| --- | --- | --- | --- |
| AC-01 | `src/components/InlineYoutubePreview.test.ts` — renders an inline player inside a native disclosure | unit | The preview contains a summary and an inline iframe URL for the selected video. |
| AC-02 | `src/components/InlineYoutubePreview.test.ts` — keeps an external YouTube fallback | unit | The preview retains a link to the original YouTube URL. |
| AC-03 | `src/components/InlineYoutubePreview.test.ts` — hides the placeholder and retains a close control while the player is open | unit | Open-state styles hide the thumbnail/play affordance and show the summary's close-video control. |
| TAC-01 | `src/lib/youtube.test.ts` — builds embeds only for accepted YouTube links | unit | Supported watch, short, and Shorts links map to privacy-enhanced embed URLs; invalid hosts are rejected. |
| TAC-02 | `src/components/InlineYoutubePreview.test.ts` — renders an accessible, lazy, inline player | unit | The summary is keyboard-operable native disclosure markup; iframe has a title, lazy loading, and `playsinline=1`. |
| TAC-03 | `src/components/InlineYoutubePreview.test.ts` — hides the placeholder and retains a close control while the player is open | unit | Open-state CSS hides the preview content without removing the summary disclosure control. |

## Commands and environment

| Command | Purpose |
| --- | --- |
| `npm test -- src/lib/youtube.test.ts src/components/InlineYoutubePreview.test.ts` | Focused URL and preview markup and open-state style tests. |
| `npm run build` | Type check and production build. |
| `npm run lint` | Lint changed TypeScript and React code. |
| `npm run specs:validate -- specs/inline-workout-videos --offline` | Validate feature specification metadata, criteria, and document structure without external network checks. |

## Evidence

- **Business criteria:** On 2026-12-30, AC-01, AC-02, and AC-03 passed in the focused Vitest run (7 tests across 2 files); AC-03 verifies the open-state CSS hides the preview image/fallback and displays the close control.
- **Technical criteria:** TAC-01, TAC-02, and TAC-03 passed in the same focused Vitest run.
- **Lint / type check / build:** On 2026-12-30, `npm run lint` exited successfully with one existing warning in `src/context/AppState.tsx:236`; `npm run build` passed with the existing large-chunk warning.
- **Unverified items or limitations:** Actual playback against YouTube and iOS standalone behavior need a device/network check; playback remains subject to YouTube embed availability.
