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
| TAC-01 | `src/lib/youtube.test.ts` — builds embeds only for accepted YouTube links | unit | Supported watch, short, and Shorts links map to privacy-enhanced embed URLs; invalid hosts are rejected. |
| TAC-02 | `src/components/InlineYoutubePreview.test.ts` — renders an accessible, lazy, inline player | unit | The summary is keyboard-operable native disclosure markup; iframe has a title, lazy loading, and `playsinline=1`. |

## Commands and environment

| Command | Purpose |
| --- | --- |
| `npm test -- --run src/lib/youtube.test.ts src/components/InlineYoutubePreview.test.ts` | Focused URL and preview markup tests. |
| `npm run build` | Type check and production build. |
| `npm run lint` | Lint changed TypeScript and React code. |
| `npm run specs:validate -- specs/inline-workout-videos --offline` | Validate feature specification metadata, criteria, and document structure without external network checks. |

## Evidence

- **Business criteria:** AC-01 and AC-02 markup assertions passed in `src/components/InlineYoutubePreview.test.ts`.
- **Technical criteria:** TAC-01 supported-link and invalid-host tests passed in `src/lib/youtube.test.ts`; TAC-02 accessibility/player markup assertions passed in `src/components/InlineYoutubePreview.test.ts`.
- **Lint / type check / build:** On 2026-12-30, `npm test` passed (5 files, 59 tests); `npm run build` passed; `npm run lint` exited successfully with one existing `react(only-export-components)` warning in `src/context/AppState.tsx:236`. The build reported the existing large-chunk warning.
- **Unverified items or limitations:** Actual playback against YouTube and iOS standalone behavior need a device/network check; playback remains subject to YouTube embed availability.
