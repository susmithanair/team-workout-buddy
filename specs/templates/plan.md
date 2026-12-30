---
document: plan
feature: <feature-name>
status: draft
source_kind: slack
source_url: https://<workspace>.slack.com/archives/<channel>/p<message-timestamp>
source_captured_at: YYYY-MM-DD
---

# Technical plan: <Feature name>

## Repository fit

Identify the actual app, framework, relevant modules, and existing patterns. Do not infer the framework from the intended stack if the repository differs.

## Design and data flow

Describe the UI/client/server boundary, state/data flow, and relevant Supabase tables, migrations, Row Level Security policies, or storage. State how secrets and user data remain protected.

## Implementation slices

List the ordered implementation tasks and dependencies. Keep this folder scoped to one independently deliverable feature slice.

## Technical acceptance criteria

Add testable implementation, security, accessibility, compatibility, or operational requirements not already expressed as user-facing outcomes.

- **TAC-01 — <short outcome>:** ...

## Risks and decisions

- ...

## Rollout and recovery

Describe migration ordering, feature flags, compatibility, and rollback where applicable.
