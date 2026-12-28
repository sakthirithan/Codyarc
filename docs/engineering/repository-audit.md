# Initial repository audit

The starting point was a clean checkout of main at c6d2a7d with a single remote branch. The initial develop branch points at the same commit. The root npm lockfile and package declare CodyArc 0.1.1. Vite bundles the React and TypeScript client, Tailwind and local Monaco workers. No application backend, server environment contract, database migrations, authentication, service worker or deployment stack was present.

- The shell and panels use src/styles, src/themes and src/components. src/commands.ts centralizes actions. Search scans sequentially and checks open models first.
- src/services/filesystem.ts exposes a Provider that currently depends on a native directory handle. src/services/workspace.ts coordinates permission, switching, recent handles and session restore. Both require a capability boundary before remote integration.
- src/services/editor.ts reuses Monaco models and compares saved text with disk before writing. src/services/queue.ts serializes writes. The browser provides no atomic comparison against concurrent OS writes.
- src/stores.ts retains the legacy syncforge IndexedDB database at version 1. Preserve the data store, paths, recent directory handles, settings and drafts. No implicit project upload is authorized.
- CI already ran npm ci, formatting, lint, TypeScript, Vitest, build and Playwright. No branch protections existed at audit time. The new rules and CI scope are described in CONTRIBUTING.md.

Baseline on Windows using installed Node 27 alpha and desktop Chrome passed formatting, lint, type checking, 36 Vitest tests, coverage collection (30.93% lines), production build and 10 Playwright tests. npm audit reported no vulnerabilities. GitHub CI uses Node 24. Read docs/testing.md for the limits of browser-managed filesystem fixtures. Docker CLI was present without a running engine. PostgreSQL and Redis services have not been verified on this host.
