---
document: verification
feature: <feature-name>
status: draft
source_kind: slack
source_url: https://<workspace>.slack.com/archives/<channel>/p<message-timestamp>
source_captured_at: YYYY-MM-DD
---

# Verification: <Feature name>

## Automated coverage

Map every business and technical criterion to an executable automated test. Use stable test names/paths and Given/When/Then scenario descriptions. Prefer unit/integration tests for logic and data behavior, browser E2E for web user journeys, and the repository's established device E2E runner for Expo-only behavior.

| Criterion | Automated test (path and test/scenario name) | Test type | Expected assertion |
| --- | --- | --- | --- |
| AC-01 | ... | unit / integration / browser E2E / device E2E | ... |
| TAC-01 | ... | unit / integration / browser E2E / device E2E | ... |

Every `AC-*` in `spec.md` and `TAC-*` in `plan.md` must appear in this table. Do not mark a criterion covered by a manual check alone.

## Commands and environment

Record exact commands, required local services/fixtures, and environment assumptions. Never use production credentials or data in tests.

| Command | Purpose |
| --- | --- |
| ... | ... |

## Evidence

Complete after running the checks. Record the date, commit (when available), environment, exact command outcomes, and failures or skipped checks. Include links to CI runs or test reports when available; do not include credentials or sensitive user data.

- **Business criteria:** ...
- **Technical criteria:** ...
- **Lint / type check / build:** ...
- **Unverified items or limitations:** None / ...
