# Feature specifications

This folder is the intake and implementation record for feature slices derived from user requirements, including Slack requests. Each independently deliverable slice lives in `specs/<feature-name>/` and contains:

- `spec.md` — user-facing problem, scope, assumptions, and business acceptance criteria (`AC-01`, ...).
- `plan.md` — repository-specific design, technical acceptance criteria (`TAC-01`, ...), data/security considerations, and rollout.
- `verification.md` — an automated test mapped to every business and technical criterion, plus the evidence recorded after execution.

Use the templates in [`templates/`](./templates/). Do not create feature folders until there is an actual requirement to capture.

## Intake and delivery

1. Capture the original Slack message permalink and date received. Do not copy sensitive message content into the repository.
2. Clarify material ambiguity with the requester. Break a request into one folder per independently deliverable slice; identify dependencies between slices in their plans.
3. Draft the three documents, preserving clear business/technical boundaries and stable criterion IDs. A criterion is not complete until `verification.md` points to an executable automated test that asserts it.
4. After each document edit, validate that document. Before implementation and completion, validate the whole slice:

   ```sh
   npm run specs:validate -- specs/<feature-name> --document spec.md
   npm run specs:validate -- specs/<feature-name> --document plan.md
   npm run specs:validate -- specs/<feature-name> --document verification.md
   npm run specs:validate -- specs/<feature-name>
   ```

   The validator checks front matter, required sections, local links, and remote HTTP(S) links. Use `--offline` only when external network access is unavailable; this still validates metadata and local links, but does not prove remote links are reachable.
5. Implement against the actual repository. The intended product stack may include Supabase, Next.js, and Expo, but this repository currently uses Vite/React and Supabase. Reassess the real app architecture when its location is supplied; do not install or assume Next.js, Expo, Playwright, or a native E2E framework based on this template alone.
6. Run the repository's applicable automated checks and fill in the verification evidence. Prefer unit/integration tests for isolated behavior and browser/device E2E tests for end-user flows. Given/When/Then wording is encouraged; choose executable tools already present in the target application.
7. In the completion response, report the slice, criterion coverage, exact checks and results, build status, and any gaps. Do not claim complete verification when checks are skipped.

## Provenance scope

The validator verifies the presence and shape of recorded source metadata and checks links. It cannot authenticate the contents of Slack or establish who authored a change; source links and Git history provide traceability. GitHub's [artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations) establish provenance for built artifacts through a suitably configured GitHub Actions workflow. That mechanism is separate and is not required to validate these Markdown documents.
