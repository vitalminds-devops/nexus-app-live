# Phase 0 owner decisions

The owner approved the following decisions for the Nexus UI/UX modernization closeout against product baseline `3536b891d41a1e9a8d5f893ae0fb95cd42baf1d4`. This record supplements the [master specification](../MASTER-SPEC.md) and [execution protocol](../AGENT-PROTOCOL.md).

## 01 — SAR signature accessibility (UX-05, Phase 4D)

Preserve the specialized handwritten signature canvas, separate engineer and customer signatures, signed PDFs, existing evidentiary requirements, and correction with fresh signatures. Use official shadcn components for surrounding controls.

Investigate a genuinely accessible, non-pointer method. The issue remains open pending approval of the design and business implications. Obtain explicit business approval for any change to signature semantics or evidence requirements. Typed names, checkboxes, generated signatures and acknowledgment text cannot silently substitute for handwritten signatures. Retaining the canvas leaves the keyboard barrier open.

**18 December 2026 scope confirmation.** The owner accepted handwritten touchscreen signing by the technician and customer for Phase 05. Keyboard-only signing remains a known accessibility limitation and would require a separately approved workflow.

## 02 — Tablet navigation (UX-02 and UX-12, Phase 3)

Use drawer-based staff navigation below **1024 CSS px** and the standard collapsible desktop sidebar at **1024 CSS px and above**. Use supported official shadcn Sidebar and Sheet composition. Keep existing routes, permissions, role destinations and phone-first technician workflows.

Verify 1023, 1024 and 1025 CSS px. Test keyboard opening and dismissal, Escape, an accessible Close control and focus return to the opener. Check Tab and Shift+Tab, ensure users can leave the drawer via supported dismissal and verify that the page has no horizontal overflow. Approval covers this breakpoint and its required behavior. Unrelated major navigation changes require separate approval.

## 03 — Super Administrator branding (UX-03, UX-06 and UX-08, Phases 1, 3 and 4H)

Keep Nexus platform branding for Super Administrators, including when acting in a selected tenant. Wherever operational scope needs to be clear, show a prominent, accurate active-tenant indicator based on effective scope. Regular tenant users continue to receive their organization's logo and approved primary color through dynamic white labeling. Tenant identities remain data-driven.

Preserve effective tenant scope, isolation and authenticated tenant logo handling. Test platform and tenant branding in both themes. Verify tenant and theme switches, including loading and failed switching, so labels accurately reflect the current scope and cached data from another tenant never appears.

## 04 — shadcn upgrade evaluation (UX-09, Phase 1)

The owner authorizes isolated compatibility testing of the latest stable compatible shadcn release in the applicable implementation phase. The installed CLI was `4.23.0`. The audit candidate was `4.24.1` and both generated identical output for the 21 examined families. Runtime compatibility remains unverified.

Reconfirm the latest stable compatible release, preserve Radix Nova, and review release notes, registry output, dependencies, manifests and lockfile. Validate against Node 24 CI and the deployment configuration. Run a frozen install, lint, type checking, unit and API E2E tests, production builds and applicable Playwright verification. Adopt only after all required gates pass. Retain the existing compatible version if the upgrade cannot be verified. This closeout is documentation-only.

## 05 — Remediation order (UX-01–UX-12, Phases 1–7)

The [remediation sequence](AUDIT-AND-REMEDIATION.md#approved-remediation-sequence) is approved. Resolve or explicitly block applicable P1 accessibility, functional and component-compliance findings before visual polish within each phase or module slice. Keep finding IDs traceable throughout verification. Refactors outside the approved scope, new product features and changes to established business workflows require separate authorization.

## 06 — Baseline verification gaps

The owner accepts a representative baseline audit as the foundation for phased remediation, subject to preserving browser and test evidence, running hosted PR CI including the existing Compose matrix, and resolving relevant baseline gaps before changing affected behavior. Track remaining cases by phase and keep coverage limitations explicit. Future-state checks such as complete Dark/System persistence belong to the implementing phase. See the [evidence manifest](EVIDENCE-MANIFEST.md) and [gap disposition matrix](COVERAGE.md#closeout-gap-disposition-matrix).

## 07 — Conditional authorization for Phase 1

All prerequisites apply in order of readiness.

1. Commit the Phase 0 owner decisions.
2. Preserve required baseline evidence.
3. Address or explicitly disposition relevant Phase 0 verification gaps.
4. Pass required hosted PR CI.
5. Complete an independent closeout review.
6. Verify the owner-authorized merge of the audit PR into main as final owner approval.

The owner confirmed that the merge of [PR #23](https://github.com/vitalminds-devops/nexus-app-live/pull/23) into main at `d30a379060086596b129d69fba52d69c817212a2` was authorized and constitutes final approval of Phase 0. The owner directed Phase 1 to proceed. A separate GitHub review or approval comment is optional. Verify all mandatory gates and stop if evidence shows an unauthorized merge or failed mandatory gate. Outstanding verification and approved scope restrictions carry forward. Agents must never automatically merge their own pull requests.
