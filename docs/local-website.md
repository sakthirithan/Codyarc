# CodyArc on Windows x64

Use PowerShell 7.4 or newer, Node.js 24 and npm. Run `pwsh -File scripts/start-local.ps1` from the repository. On first start this installs PostgreSQL 17 in the current Windows user's LocalAppData/CodyArc/development directory, creates a local database, applies migrations and builds both applications. Use Ctrl+C in that terminal to stop the website. The database keeps running between launches. To stop that instance after exiting the site, run the following.

```powershell
$dev = Join-Path $env:LOCALAPPDATA 'CodyArc\development'
& "$dev\node_modules\@embedded-postgres\windows-x64\native\bin\pg_ctl.exe" stop -D "$dev\data" -m fast -w
```

Open [CodyArc](http://127.0.0.1:4100). Use the Create account button, enter a test email address and request a code. Open the [test inbox](http://127.0.0.1:18025/), copy the newest code, finish registration and sign in. Use test credentials only. The inbox is shared by local users and stores codes in memory for development. This confirms the development flow without verifying real mailbox ownership. The local host binds only to loopback, uses HTTP and a private development database on port 55479. Never forward its ports or publish this configuration. Keep the generated password file and database private.

The account session expires after seven days. Signing out clears the session on the server. Sign out everywhere revokes the account's other sessions as well. Local folder access remains optional.
