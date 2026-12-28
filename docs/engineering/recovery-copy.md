# P0.5-06 · Local recovery copies

Stage 04 on `feature/recovery-copy`. With a local document open, choose **File → Download Recovery Copy** or use the command palette. The same action is available when restoring a draft or resolving changed and missing files. A second prompt confirms discarding a persisted draft. Cancelling returns to the original choice.

The download contains the current Monaco text or the persisted draft, with its existing UTF-8 BOM setting and editor line endings. The browser chooses the download location and may block the download. Check that the copy arrived before discarding the draft. Treat it as sensitive plaintext. Export does not clear a draft, acknowledge a save, overwrite the workspace, upload data or claim success.

- Added `src/services/recovery.ts` for bounded filenames and local downloads. Updated commands, editor, dialog state and overlays. No schema, API or browser storage format changes.
- Added `tests/recovery.test.ts` and `tests/e2e/recovery.spec.ts`. Formatting, lint, type checking, 39 Vitest tests, build, 12 Chrome tests and dependency audit passed. Browser tests use the origin-private filesystem. They compare downloaded bytes, confirm cancellation and discard across reload, and check external changes and missing files.
- Scope is single-file guest recovery. Account-bound replicas, structural operations, access revocation policy and server restart recovery depend on authenticated sync. Recheck these controls against that policy before enabling them on remote documents.
