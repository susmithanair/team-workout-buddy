---
document: spec
feature: planned-day-muscle-focus
status: done
source_kind: manual
source_url: https://github.com/susmithanair/team-workout-buddy
source_captured_at: 2026-12-30
---

# Planned-day muscle focus

## Summary

Let people tailor a planned day to chosen muscle groups and swap an exercise for a safe alternative that works the same primary muscle.

## Context

People planning workouts need to adjust the muscle groups a day targets, and need replacements that remain appropriate for the exercise's muscle group. The existing exercise swap list is based on movement pattern and related exercise IDs, and planned days do not offer a per-day muscle focus control.

## Goals and non-goals

### Goals

- Offer exercise replacements that target the planned exercise's primary muscle.
- Let people select one or more muscle groups for a planned day.
- Show exercises available for the selected muscles before applying the change.
- Regenerate and save the day's exercises to match the selected muscle groups.

### Non-goals

- Change a group's shared assignment or teammate-specific safety settings.
- Change recurring weekday or team-wide focus settings.
- Add, rename, or otherwise edit the exercise catalog.

## User experience

On an editable planned day, the user can open a muscle-focus control and select one or more muscle groups. The dialog lists catalog exercises that target the selected groups. Applying the selection replaces the day's exercises with movements for those groups and saves the edited day as a local override. Canceling leaves the plan unchanged. Existing exercise-level Swap choices remain safe for the active member and are limited to exercises sharing the planned movement's primary muscle. The muscle-focus control is unavailable for group-assigned or empty days.

## Business acceptance criteria

- **AC-01 — Same-muscle exercise replacements:** Given an exercise in a planned day, when the user opens Swap, then available replacements target the same primary muscle and still respect safety, equipment, exclusions, and exercise preferences.
- **AC-02 — Preview exercises for chosen muscles:** Given an editable planned day, when the user chooses one or more muscle groups, then the focus control lists catalog exercises targeting those groups before the change is applied.
- **AC-03 — Apply a muscle-focused day:** Given one or more selected muscle groups with available exercises, when the user applies the focus, then the day's exercises are regenerated from those groups and the updated plan is saved for that date.
- **AC-04 — Require a valid focus selection:** Given the muscle-focus control, when no available muscle is selected, then the focus cannot be applied; the control is unavailable for group assignments and empty days.

## Constraints and assumptions

- Muscle group names come from exercise catalog metadata; no new muscle taxonomy is introduced.
- Muscle-focus edits save as device-local day overrides, consistent with other manual plan edits.
- Exercise-level swaps remain personal to the active teammate and preserve existing safety filters.
- This request was received in a Copilot conversation; the repository URL is project context and not a public conversation permalink.

## Open questions

- [x] Muscle-focus changes replace the day's target groups and regenerate its exercises.
