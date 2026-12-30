---
document: spec
feature: inline-workout-videos
status: done
source_kind: manual
source_url: https://github.com/susmithanair/team-workout-buddy
source_captured_at: 2026-12-30
---

# Playing workout videos inline

## Summary

Let people open an exercise video in the workout card and play it without leaving the app.

## Context

Workout video previews currently open YouTube in a new tab or app. This is inconvenient when the app is installed as a PWA, where browser navigation controls are not visible. This requirement came from a non-Slack request in a Copilot conversation; the repository URL is provided as project context because the conversation has no public permalink.

## Goals and non-goals

### Goals

- Play supported YouTube exercise videos inside their workout cards.
- Keep an external YouTube link available as a fallback.

### Non-goals

- Host or transcode video files.
- Change which video is assigned to an exercise.
- Remove the option to open a video on YouTube.

## User experience

In a workout card, the user taps the video preview to expand an inline YouTube player. The preview image is replaced by a close-video control while the player is open, so it does not remain visible behind the player. The user can play the video using the player's controls without leaving the app. The workout remains visible, and the existing external YouTube link remains available. The video preview can be collapsed again.

## Business acceptance criteria

- **AC-01 — Inline workout playback:** Given an exercise with a supported YouTube link, when the user opens its preview in a workout card, then an inline player is shown in that card and can play without navigating away from the app.
- **AC-02 — External fallback:** Given an inline preview, when the user prefers YouTube's site or the embed cannot play, then the existing external video link remains available.
- **AC-03 — Hide preview while playing inline:** Given an exercise video preview, when the user opens it, then the placeholder is hidden while the inline player is shown and a close-video control remains available.

## Constraints and assumptions

- Exercise video links are YouTube watch, short, or Shorts URLs already accepted by the app.
- Playback requires an internet connection and remains subject to YouTube's embedding and playback restrictions.
- Native disclosure controls should support mouse, touch, and keyboard activation.

## Open questions

- [x] None; clicking the preview reveals the player, and playback uses YouTube's own controls.
