# Phase acceptance checklist

Use one copy per phase or approved module slice. A checked box requires evidence, not intention. Mark N/A with reason; material exclusions require owner approval. Link the verification report and actual artifacts. Phase 0 assesses audit completeness, not product correctness.

Phase / slice:  
Approved finding IDs and plan link:  
Baseline SHA / tested HEAD SHA / PR:  
Reviewer / date:  
Report link:  

## Entry
- [ ] Current repository rules, master specification and protocol read; contradictions resolved.
- [ ] Scope, priorities and acceptance criteria approved; prior dependency approvals/merges confirmed.
- [ ] Short-lived branch from approved main; unrelated work protected.
- [ ] Superpowers available and actual relevant workflow followed.
- [ ] Isolated synthetic test environment verified; no live tenant data, production DB or shared uploads.
- [ ] Baseline behavior and pre-existing failures recorded; no blocker undermines evidence.

## Implementation (N/A for baseline-only audit)
- [ ] Every change maps to approved findings; no unrelated feature/architecture/dependency changes.
- [ ] Official shadcn Radix Nova primitives/patterns, validated provenance, no unauthorized edits or duplicates.
- [ ] Business compositions, specialized functionality, semantic markup and centralized tokens comply.
- [ ] Dynamic tenant branding, permissions, authentication, API contracts, cursor semantics, timezones, financial/data integrity preserved.
- [ ] Existing route/role workflows and specialized field behavior preserved; significant exceptions approved separately.
- [ ] Loading, empty, error, validation, pending, success and destructive states handled where relevant.

## Verification
- [ ] Actual commands, exit codes, pass/fail/skip counts, environment and evidence recorded.
- [ ] Relevant lint, type checks, unit/integration, API E2E and production build passed; pre-existing issues distinguished.
- [ ] Existing browser suite and added targeted tests executed at required scope, no weakened assertions.
- [ ] Actual interactive Playwright navigation and user actions inspected; real API path and controlled error tests distinguished.
- [ ] Positive and denied roles/tenant boundaries exercised; mutation outcomes read back as appropriate.
- [ ] Before/after screenshots captured and visually inspected for visual changes; snapshot changes justified.
- [ ] Relevant desktop/tablet/mobile and technician phone-first behavior verified; actual coverage matrix linked.
- [ ] Light/dark/system, persistence, OS change and tenant theme behavior verified where affected.
- [ ] Automated accessibility checks plus manual keyboard/focus/contrast/reflow/touch checks documented; no unsupported certification.
- [ ] Console exceptions/network failures checked; expected responses distinguished.
- [ ] Performance/CI impact measured where relevant; existing required checks retained.
- [ ] No fabricated test results, false pass claims, secret exposure, skipped/hidden failures or blind snapshot updates.

## Review and delivery
- [ ] Separate reviewer or fresh review context examined actual diff/evidence; findings resolved or explicitly blocked.
- [ ] Reverification after fixes; final tested revision matches code under review.
- [ ] Relevant docs and progress report updated in milestone PR; sanitized artifacts linked.
- [ ] Atomic commits and clean, focused diff; actual commit/PR and CI status recorded.
- [ ] Blockers, limitations, untested states and N/A rationale disclosed.
- [ ] No unauthorized main push, merge, release or next-phase implementation.
- [ ] Post-merge closeout PR records the merge, the final PR checks and the `main` push check (AGENT-PROTOCOL.md section E).
- [ ] Phase evidence submitted to owner. An owner-authorized merge into main records final approval. Verify prerequisite merges and mandatory gates before remediation or any later phase. Agents must never automatically merge their own PRs.

Final status (choose one): VERIFIED / PARTIALLY VERIFIED / FAILED / BLOCKED  
Rationale:  
Owner decision (owner fills or agent records actual explicit response): pending / approved / changes requested  
