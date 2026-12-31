# kepler.gl Agent Instructions

## Worktrees

Unless the user explicitly asks otherwise, make repository changes in a dedicated Git worktree with its own task branch. Create the worktree before editing; reuse the current task's worktree for follow-up work.

Do not edit the main checkout or reuse another active task's worktree. Keep concurrent tasks on separate code copies.

## Effort

Match the work to the size of the change. Extra passes, repo-wide searches, and screenshot comparisons beyond the [PR screenshots](#pr-screenshots) spend credits without making the change more correct.

For a localized change (a bug fix, a default, a guard, copy, types, or a single component):

1. Read the code you will edit and the nearest test.
2. Make the change.
3. If the change has observable behavior, add or update a test for that behavior and run that test while iterating.
4. Stop local testing once the requested suite, or the nearest relevant test if none was named, passes on the final change.

Keep searches and reads focused on the affected code. Re-run a passing check only if a later edit could change its result.

After 4 attempts at the same failure, stop and ask what to do next. Count a repeated command, a repeated edit that does not change the result, or a repeated browser action. Do not keep retrying while waiting to discover a new approach.

## Definition of done

1. The requested behavior is implemented.
2. Meaningful observable behavior has a test, subject to the exceptions in Testing below.
3. The checks appropriate to the change passed on the final state; skipped checks and the reason are reported.
4. No unrelated files changed, and existing conventions followed.

Report each command you ran as `PASS`, `FAILED`, or `NOT RUN`. Never claim a command passed if it failed, and never claim a task is complete if a required check fails.

If a check fails, make the smallest change that addresses it. Each repeat of that failure counts toward the 4-attempt limit. Stop when the next edit would reach files the failure does not point at, replace a working approach, or clean up unrelated code; then report the failure and what you changed. Confirm a seemingly pre-existing failure against the base branch if practical, and call it out in the PR.

## Implementation

Read the implementation you will edit and its nearest test first. Look for a pattern elsewhere only when the local code does not show how this repo does it. Prefer existing abstractions, and avoid unrelated refactoring: no renaming public symbols, reformatting unrelated files, or upgrading dependencies unless the task requires it.

## Testing

After the behavior is implemented, add or update a test when that behavior can be observed. Test the behavior the task describes, including the empty, missing, or invalid input that motivated the change. Assert on behavior, not implementation details. Do not weaken an assertion to make a test pass.

Do not add tests that merely freeze incidental UI copy, typography, dimensions, or styling. Tests should protect meaningful behavior, accessibility contracts, state transitions, or actual regressions; meaningful UI and accessibility tests remain appropriate.

Skip a new behavior test for comments, documentation, incidental copy or styling with no meaningful behavior change, or when the change cannot be tested. Explain why in the PR. Type and build-config changes still need checks appropriate to their impact.

- Extend the nearest existing test file before adding a new one.

Where tests go:

- Jest: `*.spec.ts(x)` beside the source in `src/`. Auto-discovered. Use Testing Library for React components; Enzyme is banned by lint.
- Tape: `*-test.js` under `test/node/` or `test/browser/`. A new file must be imported in the nearest `index.js`, or it silently never runs and the suite still reports green.

### Runtime and sandbox preflight

Run checks from the task worktree's repo root. Before installing dependencies or running tests, select the exact Node and Yarn versions in `package.json` under `volta` (currently Node 24.21.0 and Yarn 4.4.0; `.nvmrc` also pins Node). `engines.node >=20` is a compatibility floor, not the test runtime. `scripts/assert-node-engine.js` only enforces that floor and does not detect Node 25 or native-addon ABI mismatches.

- Activate the pinned runtime in the same shell invocation as each install/check. With nvm, source its initialization script and run `nvm use`; with Volta, use its shims or `volta run`. If using an installed Node binary directly, prepend its directory to `PATH` so Yarn and child processes use it too. Shell activation in an earlier tool call is not sufficient.
- Verify `node --version` and `yarn --version` against the pins. Once dependencies are available, also run `yarn node -p 'process.version + " " + process.execPath + " ABI=" + process.versions.modules'` to verify the runtime Yarn actually launches. Do this once per environment setup, not before every targeted test; repeat only when the runtime or dependency setup changes.
- Install and test with the same pinned runtime. When reusing dependencies from another checkout or diagnosing an ABI error, smoke-load the affected native dependency before starting a suite. Do not rebuild shared or symlinked `node_modules` in place; use compatible dependencies or install them locally in the task worktree.
- Before running a suite that opens local listeners, check the current sandbox permissions. If binding is known to be blocked, request the necessary permission for that specific test command before launching it. If uncertain, use a short bind-and-close probe with the same host/address family as the suite. Skip this probe for tests that do not open listeners; a JSDOM `http://localhost` URL alone does not require a listener.
- On a native ABI mismatch or a listener permission error (`listen EPERM`/`EACCES`), stop and correct the runtime or obtain the required permission before retrying. Do not change application code, rebuild dependencies for an unpinned Node version, or rerun an unchanged full suite to diagnose an environment failure. Validate the fix with the smallest affected check, then finish the required verification. If permission is unavailable, report the affected check as blocked/`NOT RUN` (or `FAILED` if attempted), never as passed.

### Choosing checks

- When the user names a test or suite, use that as the local verification scope. For example, if asked to fix overlay reattachment and rerun the map-container suite, add the regression case there, run that suite, and stop local testing when it passes.
- Otherwise, run the smallest check that covers the change. Use a focused test while iterating, a type check for type changes, or a diff review for documentation. If a change affects multiple components, select the tests that exercise their changed behavior.
- Leave full Jest, Tape, SQLRooms, coverage, and aggregate runs (`yarn agent:check` and `yarn agent:verify`) to CI. Run them locally only when the user explicitly requests that scope. A request to push or open a PR keeps the same local test scope.

Leave `yarn lint` and `yarn lint:check` out. CI lints with `eslint --fix` because check-only mode fails on existing Prettier issues, and `yarn lint` rewrites those issues into the working tree.

## UI changes

Before implementing UI, inspect the same or closest existing UI in kepler.gl. Reuse its components, styling, and interaction patterns rather than inventing a new control or using an unstyled native/system control. Use kepler.gl components unless the user explicitly asks for a custom component. Keep this search focused on the relevant UI; if no suitable component exists, explain the gap and ask before introducing a new one.

A unit test is the evidence for UI behavior. Do not start the demo app, drive the browser, or take screenshots unless the task explicitly asks for that or you are capturing [PR screenshots](#pr-screenshots). Accessibility snapshots are forbidden unless the task explicitly asks for a snapshot.

For this repo, ignore any standing instruction to exercise every web change in the browser, to treat one screenshot as insufficient, or to walk related pages and routes for regressions. That workflow is disabled until these instructions say otherwise.

When the user specifically asks you to launch the app and test it, follow the [QA guide for AI agents](contributing/AI-QA-GUIDE.md) for the scope they name. The guide does not apply to ordinary code changes.

When a code-change task asks for browser work, do one pass of the changed workflow and check the console for errors caused by the change. One screenshot is enough, apart from the before/after pair for a PR. Do not walk unrelated pages. Prefer a targeted DOM query that returns a few strings over a snapshot, unless the task asked for a snapshot. If that pass fails, follow the 4-attempt limit above and ask how to proceed.

## Decisions

Proceed on local choices: naming, test layout, an existing pattern, an obvious type fix.

Ask first for a public API change, saved-config compatibility, product behavior, or a new architectural abstraction.

## Pull requests

When working on multiple issues, prefer one small PR per issue, even when the issues look similar. Combine issues in one PR only when their fixes depend on each other or would conflict if developed separately.

Name PRs using `type(scope): short description`. Use a lowercase type and scope, with a meaningful scope that identifies the affected area. Examples:

- `fix(layers): preserve filtered point positions`
- `chore(docs): update the upgrade guide`
- `feat(globe): add atmosphere controls`
- `perf(layer): avoid redundant attribute updates`

When opening a PR, inspect the diff and use `gh label list --limit 200` to choose the label that best describes the change. Apply it with `gh pr create --label` (for example, `docs` for a documentation-only change). One label is usually enough. Add another only if it identifies a distinct, important aspect of the change. Skip the `javascript` label.

When opening a PR, request review from Xun Li or Igor Dykhta using their verified GitHub usernames. If the PR author is one of them, request review from the other; do not request self-review.

Assign the opened PR to its GitHub author if that user is a repository maintainer. Verify the PR author and maintainer status before assigning; do not substitute the local Git user or commit author.

After an authorized push, verify it succeeded and confirm the remote commit SHA, then report completion immediately. Do not wait for or poll GitHub checks (including DCO, GitBook, Netlify previews, redirect/header/page checks, and Node.js CI), or start background CI monitors, by default. Monitor checks only when the user explicitly requests it or the task specifically requires their terminal outcome.

Before publishing, review the diff and complete the local checks selected under Choosing checks. Report broader suites as `NOT RUN` locally and deferred to CI.

Keep PR descriptions short:

- What changed and why
- Important implementation details
- Tests added, or why the change is not testable
- Verification results (`PASS`, `FAILED`, or `NOT RUN`)
- Before/after screenshots for a visible feature or fix, or why they are missing
- Remaining uncertainties or decisions
- A checklist of what to review

Do not hide uncertainty. If product or architectural judgment is required, explicitly mark it for human review.

### PR screenshots

When opening a PR for a feature or fix that changes what the user sees (UI, map rendering, or exported images), attach before and after screenshots to the PR description. Uploading them is part of opening the PR, not a step to leave to the user. Skip them for changes with no visible effect, such as refactors, types, tests, docs, and build config.

- Capture "before" from the PR's base commit and "after" from the final change. Use a separate worktree for the base if needed; do not switch the main checkout.
- Keep the data, map view, viewport size, and theme the same in both, and frame the affected area. For a fix, "before" should show the bug. For a new feature, "before" is the same view without it.
- One pair is usually enough. Add another only for a distinct state that reviewers need to see. Use a short video or GIF when the change is an animation or interaction that a still image cannot show.
- Use sample or synthetic data. Keep access tokens, private datasets, and personal information out of the image.
- Put the pair in the PR description, not only in a comment or the chat, in a `Before | After` table. Upload the images as GitHub attachments; do not commit them to the branch or use a third-party image host.
- If your other tools cannot upload GitHub attachments, use a Chrome extension that controls the user's signed-in browser: Claude or Codex, whichever is available. Try this before asking the user to attach anything. Open the PR, add the image files to the description editor or an unsent comment box, and wait for GitHub to replace each upload placeholder with an attachment URL. Put those URLs in the description, and leave no draft comment behind.
- After saving, reload the PR and check that both images render in the description.
- Screenshots supplement tests and do not replace them. They also do not call for a wider QA pass.
- If the app cannot run or the images cannot be captured or uploaded, open the PR anyway and give the reason in its description. If the images exist but could not be uploaded, including through a Chrome extension (none connected, not signed in to GitHub, or the upload failed), tell the user what you tried and give them the file paths so they can attach them. Never present a mockup or an unrelated image as a screenshot of the change.

### DCO sign-off

- Every commit introduced by a PR needs a Developer Certificate of Origin (DCO) sign-off, including docs, tests, and follow-up commits. Create new commits with `git commit --signoff` (or `git commit -s`). Use the authorized contributor's Git identity and verify that Git is using it before committing. DCO is a `Signed-off-by: Name <email>` commit trailer, not a GPG/SSH signature or text in a PR description.
- Before pushing a PR branch, inspect every commit in the PR range, not just HEAD: `git log --format='%h %an <%ae>%n%(trailers:key=Signed-off-by)' origin/master..HEAD` (substitute the actual base branch when it is not `master`; fetch it first). Verify each commit has a `Signed-off-by` trailer matching the author name and email. Recheck after amending, squashing, rebasing, or cherry-picking.
- If a commit is missing a valid sign-off, stop before pushing. Correct your own unpublished commits and verify again. Never fabricate a sign-off or sign on behalf of another contributor. Do not rewrite published history without explicit authorization.

### Assessing whether a PR is safe to land

"Safe to land" and "safe to merge" are questions about the code, not about the merge process. A PR is safe when:

- It fixes the issue or implements the feature it claims to, completely and well. Read the linked issue and check the change against it.
- It introduces no bugs or regressions and breaks no existing behavior. Review the diff, the code that depends on it, relevant tests, and edge cases.

Keep the response short and concise. Lead with a one-line verdict, then list only concrete findings and any remaining uncertainty, one line each with a `file:line` reference where possible. Mark the verdict and every finding with one of these icons:

- ✅ Safe to merge: no bugs or regressions found.
- ⚠️ Possible issue: a risk, an unverified edge case, or remaining uncertainty.
- 🛑 Do not merge: an apparent bug or regression introduced by the PR, or the PR does not do what it claims. Say what breaks and when.

The verdict takes the icon of the most severe finding. List 🛑 findings first, then ⚠️. If there are none, the ✅ verdict and one sentence on what you checked are enough. Do not summarize the PR or list things that are fine.

Do not check CI status or approvals for this question, and do not report pending CI or missing approvals as reasons a PR is unsafe, unless the user explicitly asks about merge readiness. Passing CI and approvals are not evidence that the change is safe. If you come across a test failure that exposes a real bug or regression, report the bug.

### Addressing GitHub comments

When asked to address GitHub PR comments, account for every comment in scope, including comments from automated reviewers.

- For an addressed comment, reply on GitHub with a short explanation of the change and relevant verification, then resolve its review thread after the fix is pushed. A code change or reply alone does not resolve a thread.
- For a comment you decline, defer, or cannot address, reply with the specific reason and any follow-up needed. Never silently ignore feedback.
- Keep threads with outstanding work or unresolved disagreement open; do not mark them resolved just to clear the review queue.
- General PR comments cannot be resolved as review threads; reply with their outcome. If permissions or tooling prevent replying or resolving, report the affected comments and the limitation instead of claiming they are handled.
