<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Nexus web rules

- UI follows [DESIGN-SYSTEM.md § 12](../../docs/design/DESIGN-SYSTEM.md#12-permanent-ui-governance) and the root [AGENTS.md](../../AGENTS.md). Official Radix Nova primitives only. `src/components/ui/*` is generated: never edit it by hand.
- Colours come from tokens in `src/app/globals.css` or the tenant's data, never literals or Tailwind palette classes. Use Input, Textarea, Select, Dialog and Button, not native controls. Hidden inputs and the hidden file input behind a Button are fine.
- `pnpm test:governance` from the repo root must pass. `ui-governance.json` and `components.provenance.json` change only by the documented procedure and owner approval.
- The web talks to the API over HTTP only and never imports `apps/api`.
- Test UI changes in a real browser with `pnpm test:browser`. It runs one worker against an isolated API on 3100 and a fresh build on 3101.
