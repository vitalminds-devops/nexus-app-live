# 0014: Permanent UI governance and CI shape

**Status:** ACCEPTED (2026-12-18). The owner accepted it as written during the Phase 06 review.

## Context

The UI/UX modernization (Phases 0 to 5) moved `apps/web` onto official shadcn Radix Nova primitives. Nothing stopped the next change from drifting back. The first CI job also ran every gate in series, so the Browser E2E step (the longest) started only after API E2E and the build.

## Decision

1. **Policy.** The rules in [DESIGN-SYSTEM.md § 12](../design/DESIGN-SYSTEM.md#12-permanent-ui-governance), `CLAUDE.md` and the `AGENTS.md` files are permanent. They cover official primitives only, generated-file provenance, escalation, real-browser evidence for UI, PostgreSQL tests for backend rules, and independent review.
2. **Enforcement.** `pnpm test:governance` is offline and deterministic and runs first in CI. It checks provenance coverage, unapproved dependencies and competing UI kits, direct Radix/Base UI imports, duplicate primitives, native controls and hard-coded colours. It is a guard rail with documented gaps, not proof of compliance.
3. **Exceptions.** Only `apps/web/ui-governance.json`, one file and one rule each, with a count, a reason and owner approval. The seven recorded in Phase 06 are canvas, native colour input, browser metadata and the VeriFi light-only token file. The owner approved all seven on 2026-12-18. A later widening needs a new approval.
4. **CI shape.** The `check` job becomes three parallel jobs (`static`, `api-e2e`, `browser`) and an aggregate job still named `check` that fails unless all three pass. No gate, trigger, service or Compose rehearsal is removed. Playwright stays on one worker. Affected-test selection is not adopted: the shared packages, Prisma schema and generated UI touch every suite, and the browser suite is not safely partitionable by path today.

## Consequences

- A new primitive, UI dependency or colour literal fails CI until the owner approves it.
- Repository settings stay with the owner: required status checks and branch protection are not configured through this change. The owner should require `check` and the seven Compose rehearsals (the API reported no protection rule or ruleset on `main` when this was written).
- VeriFi's light-only tokens (decision 0013) remain an exception to the Light, Dark and System policy. The owner kept it as an exception on 2026-12-18. Aligning VeriFi with Nexus themes is a separate later decision.
