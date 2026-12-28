# P0.2-01 · Verified registration

Stage 02, feature/email-registration. Covers registration, verification, resend and the registration-specific parts of P0.2-02. Added apps/api with Express, Prisma, PostgreSQL, Zod, Nodemailer, Argon2id, Helmet and Pino. The registration UI is opt-in and uses the existing shell. The Vite development proxy, CI jobs, generated-code exclusions and test harness support this slice. See [setup and limits](../../apps/api/README.md).

```mermaid
sequenceDiagram
    Browser->>API: Request a code for an address
    API->>PostgreSQL: Reserve rate budget and store expiring digest
    API->>SMTP: Deliver code
    Browser->>API: Confirm code with email, name and password
    API->>PostgreSQL: Atomically consume digest and insert unique verified user
    API-->>Browser: Registered or generic failure
```

Migration 202612280001_registration adds User, Registration and RegistrationLimit. The latter tables are intentionally independent of users. No pre-verification user rows or recoverable verification secrets are stored. Roll back exposure by disabling the UI and registration route, retaining data and using a forward corrective migration when needed.

Local evidence includes migration on disposable PostgreSQL 17, API compilation, six Supertest and database cases, and a Chrome registration round trip with a real loopback SMTP test receiver. Security cases include rejected origins, invalid bodies, concurrent redemption, duplicate account protection, throttling and transport failure. No external email, public deployment or production database was used.

This branch does not implement login, sessions, password changes, OAuth or remote storage. After review and integration, branch from updated develop for password sign-in with server sessions, CSRF protection, revocation and expiry.
