# Architecture decisions

- Keep the existing web root, browser origin, offline drafts and UI tokens. A local guest must remain able to work without the API. Only explicit imports can cross that boundary.
- Add versioned backend domains incrementally. Enforce access on the server. PostgreSQL will own account and workspace state. Validate migrations in disposable databases and never reset user data.
- Use Yjs from the first collaborative edit. Authoritative durable updates and ordinary conditional file writes must be mutually exclusive. Repository checkpoints cannot replace the working document log.
- Separate application development branches from user-owned repository synchronization. Only develop promotes to main. An independent approval and successful required checks are mandatory. Keep the checks job name stable across service additions.
- Keep project execution outside web, API and persistence services. Remote execution is disabled until a verified isolated runtime exists.

Only the local editor and repository controls exist at the baseline. The other decisions define boundaries for future PRs.
