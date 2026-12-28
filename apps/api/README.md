# CodyArc development API

This branch supports registration, sessions, private projects and [live workspaces](../../docs/engineering/collaboration.md). For the Windows development host use the [website guide](../../docs/local-website.md). For an independent API process follow the instructions below. Local folders remain available without authentication. External identities are pending.

## Password recovery

POST /api/v1/auth/password-reset with email. The API accepts valid requests before looking up the address. A matching account can receive up to three reset codes in 15 minutes. Delivery runs in process and may be interrupted during a restart. POST /api/v1/auth/password-reset/confirm with email, code and password. A valid, single-use code allows a password change within 15 minutes and revokes all sessions and sibling codes in one transaction. Registration and reset codes are separate. Sign in again after the reset.

## Local setup

Install Node 24 LTS, PostgreSQL 17 and a loopback SMTP inbox such as Mailpit. Keep the inbox private. The root and API have separate npm lockfiles. Run npm ci at the root, then from apps/api run the following.

```powershell
npm ci
Copy-Item .env.example .env -NoClobber
```

Create an empty development database owned by the API role. Replace the placeholders in .env locally. WEB_ORIGIN must match the exact browser origin including port, with no path. Start the local inbox on 127.0.0.1 port 1025. From apps/api run the following.

```powershell
npm run db:deploy
npm run build
npm run dev
```

In another shell from the root enable the public UI switch and use the default development port. The Vite API proxy targets 127.0.0.1 port 4100.

```powershell
$env:VITE_EMAIL_REGISTRATION='1'
npm run dev -- --strictPort
```

Open Create account, request a code, copy it from the disposable mailbox, enter a display name and a unique passphrase. Completion creates an account without issuing a session. The frontend sends only these explicit fields. Do not put any secret in VITE variables.

## Trust and data boundaries

The service listens on IPv4 loopback and expects a same-host reverse proxy for production. Use HTTPS, a same-origin registration route, authenticated SMTP with TLS and PostgreSQL with sslmode=verify-full. Keep the default UI flag off until those dependencies are ready. Development and test require a local origin and local mail host. The registration page requests no filesystem permissions.

JSON writes require the configured Origin. No cross-origin access, session cookies or query tokens are needed. PostgreSQL stores only the verification digest until success. Each challenge binds the normalized address to a random 32-byte code valid for 15 minutes. Use a new code after expiry or a lost email. The completion transaction removes the challenge and attempts a unique insert. Existing credentials cannot be overwritten. Passwords are hashed with Argon2id before insertion. Account rows persist until an authorized lifecycle operation is implemented.

IP requests and email deliveries have separate atomic PostgreSQL counters. They store hashed identifiers for 15-minute windows. Cleanup runs on startup and every five minutes. The app ignores forwarding headers, so a proxy shares the IP bucket. Configure upstream limits and revisit trusted proxy topology before public rollout. The protocol is designed for direct mail delivery. Timeout or delivery failure may require another request. No durable mail queue exists yet. Transport details, requests, codes and credentials are omitted from logs. See [contract](openapi.json).

## Test isolation

Use a disposable database called codyarc_test on loopback. Set TEST_DATABASE_URL in the shell. No resets or production credentials are needed. Execute from apps/api after installing both dependency sets.

```powershell
$env:DATABASE_URL=$env:TEST_DATABASE_URL
npm run db:deploy
npm run build
npm test
$env:VITE_EMAIL_REGISTRATION='1'
npm run build --prefix ../..
npm run test:browser
```

Tests run SMTP on an ephemeral localhost port, exercise real HTTP requests, and clean up their own generated user. Expired counters are normally swept by the running API. Start a fresh isolated database for repeated load runs. The browser test uses the root Playwright installation. The production web build must be regenerated without the flag to restore the local-only UI.

Prisma CLI dependencies effect and mysql2 are overridden to patched compatible versions. MySQL is not used by the application.

## Sessions and private workspaces

All routes are under `/api/v1`. Clients send JSON with the exact configured Origin for mutations. Sign in via `POST /auth/login` with email and password. The response includes a public user profile and CSRF token. The seven-day session cookie is HttpOnly and SameSite Strict, with Secure and the __Host- prefix on HTTPS. PostgreSQL stores a digest of the session credential. `GET /auth/session` restores the profile and token. Send the session cookie and `X-CSRF-Token` on all protected POSTs. `POST /auth/logout` accepts an empty object or `{"all":true}`. Invalid credentials yield 401. Rate limits yield 429.

| Method and path       | Request and result                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------ |
| GET /workspaces       | Owned and shared projects, last modification first, with entry counts                      |
| POST /workspaces      | A name creates an empty private project and returns its ID                                 |
| POST /workspaces/{id} | An operation object with the op field below. A missing or unauthorized project returns 404 |

| op       | Fields                   | Result                                                                                                   |
| -------- | ------------------------ | -------------------------------------------------------------------------------------------------------- |
| list     | path, empty for root     | Immediate entries with relative paths and directory flags                                                |
| read     | path                     | Entry ID, text, revision and directory flag, or null if missing                                          |
| create   | path, dir                | Empty file or folder                                                                                     |
| write    | path, id, revision, text | Next revision. A stale ID or revision returns 409                                                        |
| transfer | path, to, move           | Move a subtree with stable IDs or copy with fresh IDs                                                    |
| remove   | path                     | Delete a file or subtree                                                                                 |
| snapshot | None                     | All saved paths, directory flags and text in one owner-authorized read. The browser filters the download |
| rename   | name                     | Updated project                                                                                          |
| delete   | name                     | Delete only if the name still matches                                                                    |

Project operations lock the workspace row in a transaction and validate membership. The browser passes the validated read version into each private write. For live projects, write text through /live. Request status to check the tree revision. Use the id and tree values from list when removing or transferring an existing live entry. Refresh after a 409. Limits return 413. Invalid inputs return 400. See the registration OpenAPI file for the email challenge contract and the tests in tests/registration.test.ts and tests/browser.test.ts for request examples.

## Active sessions

Authenticated GET /api/v1/auth/sessions returns the current account's unexpired sessions. Each row contains an independent public UUID, device label, expiry and current flag. The device label is an approximate browser and platform derived at sign-in. Existing sessions receive a generic label during migration. The raw User-Agent is not stored.

POST /api/v1/auth/sessions/revoke with the session's public id in JSON and the current CSRF header to sign out another browser. The current session requires the existing logout action. A missing, foreign or expired target returns 404. Revocation takes effect on subsequent authorized requests and live session checks. It cannot erase existing local copies.

## Account profile

GET /api/v1/account/profile returns displayName, verified, projects and bytes for the signed-in account. Storage is the sum of current text bytes in owned projects. The count and size use a consistent database snapshot. POST to the same route with the previous display name in previous, the proposed value in displayName and the current CSRF header. A concurrent name change returns 409. The endpoint rejects changes to email, roles or credentials.
