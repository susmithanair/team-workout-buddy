---
document: spec
feature: prefill-video-suggestion-issues
status: done
source_kind: issue
source_url: https://github.com/susmithanair/team-workout-buddy/issues/5
source_captured_at: 2026-12-30
---

# Prefilling video suggestion issues

## Summary

When a user suggests an exercise video from the app, the GitHub issue should arrive with the selected exercise and suggestion details already filled in.

## Context

The video suggestion UI knows the selected exercise ID and name, its current primary video, and the proposed video details. Re-entering these values in GitHub can introduce mismatches that prevent the automation from creating a pull request.

The current GitHub issue form is a YAML issue form. GitHub does not map the URL's `body` query parameter into its separate form fields, so the generated suggestion details are missing when the issue opens.

## Goals and non-goals

### Goals

- Carry the exercise ID and catalog name, current primary URL, suggested URL, link type, and notes into the new issue.
- Keep the GitHub label and descriptive issue title.
- Leave video-accuracy confirmation explicit for the submitter.

### Non-goals

- Automatically submit the GitHub issue or confirm the video's accuracy.
- Change suggestion validation or pull-request automation.

## User experience

From an exercise's video suggestion dialog, the user enters the suggested URL and optional link type and notes. Continuing to GitHub opens a new issue with the exercise details and entered values prefilled. The user reviews the details, confirms the video is accurate, and submits the issue.

## Business acceptance criteria

- **AC-01 — Prefilled issue details:** Given a video suggestion in the app, when the user continues to GitHub, then the issue title and body include the selected exercise ID and name, current primary URL when available, suggested URL, link type, and notes without asking the user to re-enter them.
- **AC-02 — Explicit confirmation:** Given a prefilled suggestion issue, when it opens, then the accuracy confirmation remains unchecked so the submitter must affirm it.

## Constraints and assumptions

- GitHub issue creation remains a user action and requires a GitHub account.
- The repository's issue automation continues to parse the existing Markdown headings.

## Open questions

- [ ] None.
