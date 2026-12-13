# Nexus phase verification report — [phase / slice]

> Template only. Replace placeholders with observed results; never fill illustrative numbers as if real. Missing evidence is NOT RUN / BLOCKED, not PASS. Remove secrets and real personal data from all artifacts.

## 1. Identity and scope
- Date/time/timezone:
- Repository, base branch, exact baseline commit SHA, implementation branch:
- Tested code SHA / final PR head SHA (if available; explain docs-only follow-up commits):
- Approved plan, approval evidence, scope and finding IDs:
- Agent, Superpowers workflow actually used, independent reviewer/context:
- Status: VERIFIED / PARTIALLY VERIFIED / FAILED / BLOCKED
- Summary and limitations:

## 2. Environment and baseline
| Item | Observed value / evidence |
|---|---|
| Node/pnpm/framework/shadcn/Playwright versions | |
| Browser/OS, locale/timezone, viewport | |
| Disposable database/storage/process identity (redacted) | |
| Synthetic tenant/role fixture identifiers | |
| Baseline commands/results and pre-existing failures | |
| Registry source/preset/provenance | |
| Before screenshot links | |

## 3. Findings and changes
| ID / priority | Route / role / state | Reproduction and actual vs expected | Code path / evidence | Fix or proposed remediation | Acceptance test / status |
|---|---|---|---|---|---|
| | | | | | |

Describe changed files, dependencies and lockfile/provenance deltas, design decisions and any approved exceptions. For discovery, specify proposed changes only; separate candidates from confirmed findings. Include no unrelated scope.

## 4. Coverage ledger (one row per meaningful case or justified equivalence group)
| Case ID | Route / module / role / tenant | State / interaction | Viewport / theme | Verification type | Result | Evidence / gap |
|---|---|---|---|---|---|---|
| | | | | | | |

Include allowed and denied roles, login/recovery, relevant states and mutation read-back. List discovered routes not visited and reasons. Identify equivalent roles/states and why equivalence is valid; do not silently omit them. Record actual coverage versus planned coverage.

## 5. Automated command evidence
| Command (exact, redact secrets) | Scope / revision | Exit code | Pass / fail / skip | Duration | Result and artifact |
|---|---|---|---|---|---|
| | | | | | |

Record lint, typecheck, unit/integration, API E2E, build, Playwright, architecture checks, CI/Compose and other applicable tests. Existing failures: exact reproduction, evidence they predate change, impact, disposition. Tests not run: explicit reason and risk.

## 6. Interactive browser and visual evidence
| Scenario | Actions actually performed | Expected / observed behavior | Before / after artifact | Visual review / result |
|---|---|---|---|---|
| | | | | |

- Browser tooling and build/API identity:
- Console errors, uncaught exceptions, unexpected network failures (expected errors distinguished):
- Visual baseline additions/changes, review rationale, deterministic capture settings:
- Responsive, theme and tenant branding observations:
- Accessibility: automated tool/version and findings, manual checks and results, remaining WCAG gaps:
- Performance comparison (same environment, samples, actual metrics, limits):

## 7. Independent review
| Reviewer finding | Severity | Evidence | Resolution | Reverification / reviewer disposition |
|---|---|---|---|---|
| | | | | |

Record separate reviewer or fresh-context method; if unavailable, state explicitly and do not mark VERIFIED.

## 8. Governance and delivery
- Official component registry evidence / approved exception links:
- Docs and progress-report links:
- Actual branch, commit(s), PR and CI run links/status (pending is pending):
- Artifact locations and retention limitations; sanitized data confirmation:
- Acceptance checklist link and status:

## 9. Remaining gaps, blockers and decisions
| Item | Category (pre-existing / unverified / failed / approval / operational) | Impact | Next action / owner |
|---|---|---|---|
| | | | |

For Phase 0 add the prioritized remediation plan: finding IDs, phase/slice, dependencies, scope, proposed components, acceptance tests, risks and approval requirements. Identify P0/P1 items to resolve before polish. For Phase 7 reconcile all approved findings and explicit deferrals. Do not claim launch readiness beyond evidence.

## 10. Recommendation to owner
- Phase acceptance status and reason:
- Specific owner decision requested:
- Next phase eligibility: verify the owner-authorized merge as final approval and verify all mandatory gates. Record any remaining restrictions and await the owner's next-phase instruction.
