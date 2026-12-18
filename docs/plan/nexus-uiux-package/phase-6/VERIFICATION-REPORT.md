# Nexus UI/UX Phase 06 verification report: governance and CI

**Status: PARTIALLY VERIFIED.** The implementation passed every hosted gate on the tested head. The owner merged PR #65 and the post-merge `main` run passed. Branch protection and CODEOWNERS remain owner actions, and a fresh reviewer did not re-review the fixes.

## 1. Identity and scope

| Item | Value |
| --- | --- |
| Date | 18 December 2026 (Asia/Manila) |
| Baseline | `25404b35610f6948dbcb9ffbc0abcefea4029984` (`main` after PR #64) |
| Branch and PR | `feat/uiux-phase-06-governance-ci`, [PR #65](https://github.com/vitalminds-devops/nexus-app-live/pull/65) |
| Tested code head | `faa60c4c75ffcaa27f2420df67f10d86196b4f44`. Later commits only add a deliberately failing fixture, its revert and these reports. |
| Scope | [Phase 06 prompt](../prompts/06-governance-ci.md). No application, API, schema or business change. |
| Prerequisites | The owner merged PRs #62, #63 (closeout) and #64 as `nodexmon`. The Phase 05 reports hold no "pending" entry. `main` CI passed on the push run [50231703017](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50231703017). |
| Workflow | Superpowers using-superpowers guided the work. One fresh-context subagent reviewed the diff. |

## 2. Findings and changes

| Change | Result |
| --- | --- |
| Provenance | The manifest registered 9 of 28 primitives. The other 19 are now registered. Each was regenerated with `shadcn@4.24.1 add <name> --view` in an isolated fixture (copied `components.json`, `tsconfig.json`, `globals.css`). All 19 normalized outputs equal the installed files, and all 19 registry JSON hashes equal the Phase 0 inventory. No primitive changed. |
| Offline checks | `.github/scripts/ui-governance.mjs` with `apps/web/ui-governance.json`. Rules: provenance coverage, unapproved dependency, competing UI kit, direct Radix/Base UI import, duplicate primitive, native control, colour literal, palette class, exception record. `pnpm test:governance` runs it with the existing provenance test and the new fixture tests. |
| Exceptions | Seven, each one file, one rule, a count and a reason: tenant swatch fallback, tenant form default and native colour input, SAR signature canvas, VeriFi capture stamp, VeriFi viewport colour, VeriFi light-only token file. The owner approved all seven on 2026-12-18 during review. |
| CI | `check` is split into parallel `static`, `api-e2e` and `browser` jobs plus an aggregate job still named `check`, and a composite setup action. Triggers, services, env, steps, the eight smoke syntax checks (plus one new) and the seven Compose jobs are unchanged. Artifact retention is 7 days. |
| Policy | Root `AGENTS.md`, nested `apps/web` and `apps/api` rules, a `CLAUDE.md` section, `DESIGN-SYSTEM.md` § 12 (WCAG 2.1 corrected to 2.2), `WEB-UI.md` § 9, proposed [decision 0014](../../../decisions/0014-ui-governance.md). |

## 3. Automated evidence

| Command | Result |
| --- | --- |
| `pnpm test:governance` (local, Node 26.13 on Windows; CI uses Node 24) | Governance script: 207 files, 0 violations, 7 exceptions. `node --test`: 62 passed, 0 failed. |
| Positive fixtures | Layout HTML, `href="#add"`, hidden and file inputs, token classes, `bg-white`, tenant `style` colours, a Field composing the official Field, comments and spec files pass. |
| Negative fixtures | Each rule fails on its own case, plus stale, exceeded, incomplete, wildcard and wrong-target exceptions, a colour after `//` in a string, `.jsx`, `.scss` and a devDependency UI kit. |
| Local deliberate violation | A temporary file with `bg-red-500` and `<select>` exited 1 with both findings. Without it, exit 0. Editing `card.tsx` made the provenance test fail. Both were restored. |
| Hosted deliberate violation | Commit `ccf350a` (reverted afterwards) failed the `static` job at the governance step and the aggregate `check` failed. [Run 50239023632](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50239023632). Cancelled after that. |
| Hosted, `8efa5d9` | All 11 jobs passed. [Run 50236294724](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50236294724). |
| Hosted, `f3daf91` | All 11 jobs passed. [Run 50236407669](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50236407669). |
| Hosted, tested head `faa60c4` | All 11 jobs passed: static, API E2E, Browser E2E, `check` and the seven Compose rehearsals. [Run 50237029024](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50237029024). |
| Not run locally | Lint, typecheck, unit, API E2E, Browser E2E, build and Compose. No application code changed, and the hosted runs ran them on this branch. YAML syntax was parsed with PyYAML; `actionlint` is not installed. |
| Interactive browser and visual checks | Not applicable. No UI behavior or style changed. The existing Playwright suite ran in CI. |

## 4. CI timing

Durations come from GitHub job timestamps.

| Run | Wall clock | Static | API E2E | Browser E2E |
| --- | --- | --- | --- | --- |
| Baseline `check` job, PR runs 50228806064, 50223965217, 50216916482 | 881 s, 921 s, 924 s (one serial job) | n/a | 112 s step | 628 s step |
| `8efa5d9` | 916 s | 98 s | 183 s | 909 s |
| `f3daf91` | 778 s | 72 s | 162 s | 769 s |
| `faa60c4` | 857 s | 100 s | 193 s | 842 s |

Conclusion: the split reports a failing lint, type, unit, governance or build result in about 100 s, but **the wall-clock gain is not established**. The three samples (778 to 916 s) overlap the baseline (881 to 924 s). Browser E2E is the critical path. It ran 769 to 909 s against a 628 s baseline step, possibly because the old job warmed the Next build first. The split is kept for early feedback and isolation, and later runs should be compared. Affected-test selection, a Next build cache and Playwright workers are not adopted: no evidence supports them, shared packages and the Prisma schema affect every suite, and the suite shares one database and one uploads directory. Full checks and triggers are unchanged.

## 5. Independent review

One fresh-context subagent reviewed the diff and ran about 37 probes. It did not edit the repository.

| Finding | Severity | Resolution |
| --- | --- | --- |
| `//` inside a string hid the rest of the line | Medium | Fixed: only whitespace-preceded `//` starts a comment. Test added. |
| `.jsx`, `.scss` and `.mjs` unscanned. A UI kit in `devDependencies` unseen. | Medium | Fixed with tests. |
| Dynamic class names, named CSS colours, `createElement("select")`, a duplicate under a non-primitive name, a `"/*"` string, and a coordinated edit of a primitive and its hash | Medium | Not detectable by text patterns. Documented under "Known gaps" in DESIGN-SYSTEM § 12.3. |
| `href="#add"` flagged | Low | Fixed with a test. |
| Dynamic `<input type={t}>`, `<select>` in generics, a `duplicate-primitive` import check satisfied by a string | Low | Accepted and documented as noisy or heuristic. An exception handles a legitimate case. |
| Exception caps have no ratchet. Approval text is free-form. | Low | Accepted. Review enforces it. |
| No CODEOWNERS, so owner approval of the config, manifest and `ui/*` is a convention | Medium | **Owner action.** Add CODEOWNERS and required reviews. Not changed here. |

The reviewer found no CI regression (triggers, steps, services, env, Compose jobs, serial Playwright, aggregate failure on fail, cancel and skip). It did not regenerate the manifest hashes; the author did, and they match the Phase 0 inventory. No fresh reviewer re-checked the fixes. Their tests and the hosted runs passed.

## 6. Unresolved and prerequisites

- **Owner decisions (made 2026-12-18):** approved the seven exceptions, kept VeriFi's light-only token file as an exception, and accepted decision 0014 as written.
- **Admin actions, not changed:** `gh api` returned 404 for branch protection and an empty ruleset list for `main`, so no required checks appear configured (the token may lack permission to read them). Require `check` and the seven Compose rehearsal jobs, and add CODEOWNERS.
- **Merge (verified with `gh` and git):** `nodexmon` merged PR #65 on 2026-12-18 07:01 UTC as squash commit `0bc75d3d5c6a3ac8eda155c465e3dc8abe4ff4e1`. The PR head `d51701d38cf6498d9eecd51fac5143654d8153aa` and the merge commit have the same tree (`40c7cb4ab379db4afe02746e8075de41484b0070`).
- **Checks:** the PR run on `d51701d` passed all 11 jobs ([PR #65 check run 50242173898](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50242173898)). The [post-merge main run 50244710711](https://github.com/vitalminds-devops/nexus-app-live/actions/runs/50244710711) on `0bc75d3` passed Static (77 s), API E2E (215 s), Browser E2E (715 s) and `check`. The Compose matrix is skipped on push by design.
- **Cleanup:** the work used no disposable database or storage. Temporary fixture files were deleted.
- **Final status: PARTIALLY VERIFIED.** Open: a fresh review of the review fixes, and the owner's branch protection and CODEOWNERS.
- **Housekeeping:** commit `faa60c4` also carried the owner's uncommitted edit of `prompts/kick-off.md` (Phase 03 to 06). It was staged by mistake.
