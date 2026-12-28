# Engineering progress

## Stage 01 · Review gates and audit

Branch `feature/branch-quality-gates` from c6d2a7d. See [audit](repository-audit.md), [decisions](architecture-decisions.md), [delivery sequence](implementation-plan.md) and [traceability](requirements-traceability.md).

Updated .github/workflows/ci.yml and added scripts/delivery.mjs, scripts/check-delivery.mjs, scripts/delivery.test.mjs, CONTRIBUTING.md, the PR template and these engineering records. The workflow validates source and destination, topic commit subjects, build, coverage, browser regressions and dependency advisories. No schema, API, editor or local data changes.

Baseline passed 36 Vitest and 10 Chrome tests. The delivery policy suite passed three cases covering valid and invalid routes, forbidden workspace refs, fork impersonation and malformed commit subjects. GitHub protection readback showed one required review, stale approval dismissal, strict Actions checks, required conversation resolution, no force pushes or deletion and enforcement for admins. An eligible second reviewer is needed before integration.

## Work awaiting review

Each topic starts at c6d2a7d on develop. [PR #1](https://github.com/sakthirithan/Codyarc/pull/1) contains the delivery policy and record. All features below have separate branches. Each linked record lists touched files, decisions, tests, limits and next steps. Individual test counts overlap.

| Stage | Topic and review                                                                                                                                                                                              | Local evidence                                                                                                                     | Remaining work                                                                           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 02    | [Verified registration](https://github.com/sakthirithan/Codyarc/blob/9f6822c1d06562535a2fe526a0c5b6ca2ac6e5ea/docs/engineering/email-registration.md) in [#2](https://github.com/sakthirithan/Codyarc/pull/2) | PostgreSQL 17 migration, six API/database cases, a browser registration through a test inbox, 36 Vitest and 10 guest browser tests | No login, sessions, password resets, OAuth or workspaces. The registration UI is opt-in. |
| 04    | [Offline startup](https://github.com/sakthirithan/Codyarc/blob/fbe930c2d0a30e1e4a9152330c8189f7942762c6/docs/engineering/offline-shell.md) in [#3](https://github.com/sakthirithan/Codyarc/pull/3)            | 36 Vitest and 13 browser tests, including offline refresh, cache repair and upgrades                                               | No cloud replicas or synchronization. Standalone installation needs device checks.       |
| 04    | [Recovery copy](https://github.com/sakthirithan/Codyarc/blob/c58ccf76eabcda46f10721fddce48a82034795a7/docs/engineering/recovery-copy.md) in [#4](https://github.com/sakthirithan/Codyarc/pull/4)              | 39 Vitest and 12 browser tests, including downloaded bytes and discard cancellation                                                | Single local text document. No account or server recovery.                               |
| 02    | [ZIP export](https://github.com/sakthirithan/Codyarc/blob/2359a5763f53160da03660db52d6c6f8a88e4a53/docs/engineering/workspace-zip.md) in [#5](https://github.com/sakthirithan/Codyarc/pull/5)                 | 52 Vitest and 11 browser tests, including binary and empty directory round trips                                                   | Saved local files up to 64 MiB. No remote import or export.                              |

Registration adds User, Registration and RegistrationLimit, live and ready probes, and the registration and confirmation endpoints. No other topic changes application schemas, APIs or existing IndexedDB data. No real user projects or external mail services were used.

## Compatibility rehearsal

A dry run surfaced a CI timeout conflict with the new PostgreSQL service. Preserving the existing timeout resolved it. All ten branch pairs then passed Git conflict checks. A disposable directory assembled via a temporary Git index exercised the five proposed changes together at c0d1ba0, 9f6822c, fbe930c, c58ccf7 and 2359a57. This did not update any branch or create a merge commit.

- Passed clean root and API installs, formatting, lint, type checks, the three delivery-policy cases, 55 Vitest cases and 16 production Chrome scenarios. Vitest line coverage was 34.05%. Both dependency audits reported zero vulnerabilities.
- Passed the default and registration-enabled frontend builds, API build, migration replay, six nested database/API cases and one additional registration browser case with SMTP on loopback. The disposable PostgreSQL instance was stopped.
- Verification was automated. The file picker used browser origin-private storage. Real OS permissions, native installation, external delivery, deployed infrastructure, penetration testing, production performance and user acceptance remain unverified. No production artifacts were published.

## Local website integration

The subsequent direction authorized local integration without further pull requests. `integration/working-website` includes the five tested branches above. Protected develop and main remain unchanged. The original five PRs remain separate from this integration branch. No deployment, release approval or tag has occurred.

| Topic              | Code, decisions and evidence                                                                                                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| password-sessions  | Session migration, apps/api/src/sessions.ts, Account.tsx and account.ts. Login, restore, CSRF, expiry and revocation verified with database and browser tests.                           |
| local-web-host     | scripts/start-local.ps1, apps/api/local.mjs, Registration.tsx. The loopback host serves production-built assets and forwards test codes to an in-memory development inbox.               |
| private-workspaces | Workspace and Entry migration and apps/api/src/workspaces.ts. Owner authorization, hierarchy, quota, concurrent stale writes and recursive copy, move and deletion covered by API tests. |
| workspace-editor   | Projects.tsx, services/project.ts, provider and save changes. Two distinct browser contexts signed in, opened the same project and handled a conflicting edit.                           |
| server-zip         | Snapshot operation, WorkspaceZip.tsx and archive.ts. A browser test verified downloaded bytes. An access-denial test covers another owner's snapshot.                                    |

Verification on the local website included registration through the test inbox, private file creation and save, ZIP comparison, session restoration and sign-out. Disposable accounts were removed. Checked the welcome, editor and project picker in Chrome. The development host and data stay on this machine. See the [operator guide](../local-website.md) and [API contract](../../apps/api/README.md) for use and limitations.

The combined website passed 56 Vitest cases, eight nested API cases, one two-context account and editor browser test, and both builds. The guest editor suite contains 16 browser cases. Vitest line coverage was 35.55%. No production SMTP, public cloud, performance or independent security review has been verified.

## Next work

Stages 02 and 04 remain partial. Continue P0.2 with password recovery, account management and explicit project import. Add account-bound authorization for shared workspaces before collaboration. Offline replicas, distributed sync and all later product stages remain open. See the [delivery sequence](implementation-plan.md). Do not infer a production release from the local integration result.
