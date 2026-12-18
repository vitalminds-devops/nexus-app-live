# Nexus UI/UX Phase 06 coverage ledger

Phase 06 changes governance, checks and CI, not routes. No route, role, theme or viewport case was added or re-verified. The existing Browser E2E suite, API E2E and seven Compose rehearsals ran in hosted CI on the tested head.

| Area | Verified | Gap |
| --- | --- | --- |
| Generated primitives (28) | Hash and registry-regeneration match; coverage rule | Registry drift after the pinned CLI is found only when someone regenerates. |
| Source rules | Positive and negative fixtures, the real tree, a local and a hosted deliberate violation | Text patterns: runtime-built classes, named colours, `createElement`, renamed duplicates, `<button>` where Button fits, call-site overrides. |
| Dependencies | `dependencies` allowlist, UI kits in both dependency blocks | A new devDependency that is not a UI kit is not reviewed. |
| CI | Job split, aggregate gate, triggers, Compose, retention | No Next build cache, affected selection or workers. Branch protection unverified. |
