# Delivery sequence

Use the [contribution workflow](../../CONTRIBUTING.md) for each change below. Each item names a sequence of separate topics. Only an integrated and verified prerequisite can be used as the basis of a dependent branch.

1. P0.2 — API process and readiness, schema and migrations, registration and verification, sign-in and sessions, recovery, profile, OAuth providers, authorization, workspace records, entry hierarchy, optimistic writes, dashboard, explicit imports and exports.
2. P0.3–P0.4 — memberships, invitations, authorization checks, Yjs document persistence, WebSocket access, Monaco binding, presence, filesystem events, compaction and multi-instance convergence. Require partition and revocation tests before promoting collaboration.
3. P0.5 — offline shell, replica isolation, operation journal, reconnect and recovery. Shell caching can proceed independently of cloud accounts.
4. P0.6 — isolated execution adapter, job queue, constrained runtimes, output and test cases. Verify isolation before accepting untrusted programs.
5. P1.1 — GitHub App consent, repository binding, branch mapping, checkpoints, webhooks, review, divergence and restoration.
6. P1.2–P1.5 — chat, private messaging, discussions, LAN identity, LAN synchronization, reconciliation, snapshots, replay, attributable events and reports.
7. P1.6 — interviews, role separation, protected tests and assessment records.
8. P2.1 — editor layout, multi-root, isolated terminal, previews, formatting, language services, debugging, dependencies, templates and extensions.
9. P2.2 — administration, MFA, passkeys, privacy, security events and audit controls.
10. P2.3 — service packaging, local stack, gateway, observability, scale tests, backup restore and protected deployment. Recheck all acceptance scenarios on develop before a release PR.

All topics need tests for failures and access boundaries alongside their successful path. Do not include a live integration in a release based solely on test doubles.
