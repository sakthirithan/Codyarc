# Verified email registration

This P0.2 slice registers an email address, display name and password. There is no login session, password reset or cloud project access yet. Local editing stays anonymous and does not read these accounts.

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

In another shell from the root enable the public UI switch and use the default development port. The Vite registration proxy targets 127.0.0.1 port 4100.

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
