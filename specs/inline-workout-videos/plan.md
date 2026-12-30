---
document: plan
feature: inline-workout-videos
status: done
source_kind: manual
source_url: https://github.com/susmithanair/team-workout-buddy
source_captured_at: 2026-12-30
---

# Technical plan: Playing workout videos inline

## Repository fit

The app is a Vite/React PWA. Workout cards and their existing YouTube previews are rendered in `src/App.tsx`; shared styles live in `src/App.css`. URL validation and video ID extraction are in `src/lib/youtube.ts`. Existing unit tests use Vitest in a Node environment.

## Design and data flow

Reuse the validated YouTube URL and video ID to construct a privacy-enhanced `youtube-nocookie.com` embed URL. Render the preview as a native `<details>` disclosure: its `<summary>` is the video thumbnail/play affordance, replaced by a close-video label while expanded, and the embedded player appears inside the same card. Set `playsinline=1` for iOS PWA playback and keep a link to YouTube available. Do not persist new state or load video content until the preview is near the viewport, using native lazy loading.

## Implementation slices

1. Add a tested YouTube embed URL helper for accepted video links.
2. Replace the external-only preview with an accessible inline disclosure/player and responsive styling.
3. Record automated checks and any real-player limitations.

## Technical acceptance criteria

- **TAC-01 — Safe embed URL:** Only URLs accepted by the existing YouTube URL validator produce a YouTube privacy-enhanced embed URL.
- **TAC-02 — Accessible inline player:** The preview uses keyboard-operable native disclosure semantics, a descriptive iframe title, inline playback configuration, lazy loading, and an external fallback.
- **TAC-03 — Replace preview while open:** When the native disclosure is open, CSS hides the thumbnail/play affordance and displays a close-video label within the summary so the player can still be collapsed.

## Risks and decisions

- YouTube may prohibit embedding or require additional interaction; the external link remains available.
- Autoplay is not required. The user opens the preview and uses the YouTube player's controls, which avoids relying on browser autoplay policies.

## Rollout and recovery

No data or deployment migration is needed. Reverting the preview component restores the previous external-link behavior.
