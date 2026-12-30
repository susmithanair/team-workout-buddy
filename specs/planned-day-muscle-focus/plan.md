---
document: plan
feature: planned-day-muscle-focus
status: done
source_kind: manual
source_url: https://github.com/susmithanair/team-workout-buddy
source_captured_at: 2026-12-30
---

# Technical plan: Planned-day muscle focus

## Repository fit

The app is a Vite/React/TypeScript client. `src/App.tsx` owns the selected plan and local override actions; `src/engine/resolve.ts` builds safety-filtered exercise swaps; `src/engine/planner.ts` contains plan generation; and `src/types/workout.ts` validates persisted plans. Vitest tests engine behavior in `src/engine/planner.test.ts`.

## Design and data flow

The existing Swap dialog will use a same-primary-muscle filter in the shared safe-swap helper. A new planned-day focus dialog will derive muscle names and matching exercise choices from the merged exercise catalog, show choices for the selected muscles, and apply the selection to a regenerated copy of that day's plan. Only exercises containing one of the selected muscle names are eligible; current day equipment limits and exercise exclusions remain enforced. The updated plan will be saved in `pinnedPlans`, carrying its selected muscle names through the existing local storage schema. An optional field in the session-plan schema preserves compatibility with older saved plans. No new service, table, or dependency is required.

## Implementation slices

1. Add a pure plan transformation that regenerates the day's slots from safe, available catalog exercises containing the selected muscles, and records the chosen muscles on the plan.
2. Restrict exercise-level swap candidates to the programmed exercise's primary muscle while retaining existing safety and preference handling.
3. Add the accessible focus dialog, muscle-selection controls, available exercise list, and a save/apply action for eligible planned days.
4. Add focused Vitest coverage for same-muscle swaps, muscle-focused regeneration, and persisted-plan compatibility.

## Technical acceptance criteria

- **TAC-01 — Focused plan persistence:** Given a saved plan with selected muscles or an older plan without them, when the plan is parsed and reloaded, then the selected muscles are preserved and older plans remain valid.
- **TAC-02 — Safe matching regeneration:** Given a planned day, available exercise catalog, and selected muscles, when focus is applied, then each generated slot uses a non-excluded exercise matching at least one selected muscle, without introducing unsafe candidates or mutating the original plan.
- **TAC-03 — Catalog-driven, scoped focus controls:** Given eligible catalog exercises, when the user selects muscles, then the matching exercise list reflects those muscles, Apply requires selected muscles with available exercises, and group-assigned or empty days do not expose the control.

## Risks and decisions

- Muscle names are free-form catalog strings. Selection and matching use exact string values to avoid silently merging distinct catalog groups.
- The plan transformation preserves the number and sections of existing slots, but the exercise mix may differ from the original movement patterns to keep the selected muscle focus.
- Focus edits are saved as a local pinned override, consistent with the existing per-date override model.

## Rollout and recovery

No migration or feature flag is required. The added plan field is optional and older stored plans remain valid. Removing the muscle-focus control or clearing a local pinned override restores normal recommendation behavior.
