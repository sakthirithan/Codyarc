# P0.5-01 · Offline startup for the local editor

Stage 04, feature/offline-shell. Covers the PWA shell only. No account-specific replicas, remote files, shared operations, conflict resolution or synchronization server have been added. There are no API, database or IndexedDB schema changes. A cached shell does not guarantee filesystem authorization or durable cloud storage.

## Try it

1. Run npm ci, npm run build and npm run preview. Use the production preview on a dedicated localhost origin. For deployment serve the dist directory at the root of a dedicated HTTPS origin, with a revalidating /sw.js and unmodified build bytes. Keep development on a separate origin.
2. Open Settings and scroll to the CodyArc section. Wait until the editor reports that assets were cached. Installation can fail if browser storage is restricted. Installation of a standalone window is optional and browser dependent.
3. Open a disposable local project, save and close the document. Disconnect networking and reopen the root URL. Reopen the folder explicitly, granting access if asked. Edit a file and verify its saved text externally. Do not clear site data because that also removes recovery drafts.
4. To apply an update, save and close all tabs for this origin before reopening. No forced reload takes place. The previous worker can continue serving its version during an upgrade.

## Cache boundary and failure handling

The production Vite plugin in build/offline-shell.ts includes emitted scripts, workers, styles and fonts, plus index.html, the manifest, favicon and two local PNG renders of the existing mark. Each entry has an integrity digest. The worker revision covers the asset inventory and worker logic. Startup uses one atomic addAll operation with credentials omitted and redirects denied. Never serve personalized HTML or transform these files at the proxy.

build/shell-worker.js serves only exact same-origin public GET paths without queries, authorization or range headers. It does not add runtime responses, source files or account data to Cache Storage. It does not intercept API requests. Cache cleanup is scoped to CodyArc's static prefix. If eviction leaves an incomplete release, navigation attempts repair, then a network fetch, then an offline retry page. Browser eviction of the worker itself can require online startup. The web manifest, startup registration in src/services/offline.ts and status in Settings are independent of the local filesystem provider.

Run npm run test:e2e after building. tests/e2e/offline.spec.ts exercises offline navigation, a cold Python document, saving, cache boundaries, eviction, integrity failures and upgrade waiting with disposable browser storage. The next remote offline topic depends on authorized workspace identities and durable CRDT updates on develop. Until those exist the product cannot reconcile cloud edits.

Local production validation passed formatting, lint, type checking, 36 Vitest tests, all 13 Chrome tests, the Vite build and npm audit. This includes three offline-specific browser cases. Standalone installation prompts, real network outages and native OS permissions remain unverified.
