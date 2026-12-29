# CodyArc on Windows x64

## Daily development

With Node.js 24 and npm, run `npm ci` once at the repository root. Then run `npm run dev` and open the Vite address, usually [localhost:5173](http://localhost:5173/). The first launch may take a minute while it provisions the local database and builds the website. If the CodyArc API is already running, the launcher reuses it. Vite forwards local account requests, live document connections and the test inbox. **Create account** and **Sign in** appear in the header. After signing in, choose **Projects** to create or join a shared project.

Use the same address in both browser profiles when testing invitations. Browser sessions and local folder permissions can differ between localhost and 127.0.0.1. Ctrl+C in the Vite terminal stops the frontend. The background API, inbox and database remain available for the next launch. See the shutdown instructions below. After backend changes, stop the background website and rerun `npm run dev`. Launch logs are in `%LOCALAPPDATA%\CodyArc\development\website.log` and `website-error.log`.

Use `npm run dev:guest` for a local-folder editor without provisioning server services. The Windows automatic launcher is disabled when VITE_EMAIL_REGISTRATION is set explicitly. For an independently hosted API, follow [API setup](../apps/api/README.md). Other platforms default to the guest editor.

## Standalone website

Use PowerShell 7.4 or newer, Node.js 24 and npm. Run `pwsh -File scripts/start-local.ps1` from the repository. On first start this installs PostgreSQL 17 in the current Windows user's LocalAppData/CodyArc/development directory, creates a local database, applies migrations and builds both applications. Use Ctrl+C in that terminal to stop the website. The database keeps running between launches. To stop that instance after exiting the site, run the following.

```powershell
$dev = Join-Path $env:LOCALAPPDATA 'CodyArc\development'
& "$dev\node_modules\@embedded-postgres\windows-x64\native\bin\pg_ctl.exe" stop -D "$dev\data" -m fast -w
```

Open [CodyArc](http://127.0.0.1:4100). Use the Create account button, enter a test email address and request a code. Open the [test inbox](http://127.0.0.1:18025/), copy the newest code, finish registration and sign in. Use test credentials only. The inbox is shared by local users and stores codes in memory for development. This confirms the development flow without verifying real mailbox ownership. The local host binds only to loopback, uses HTTP and a private development database on port 55479. Never forward its ports or publish this configuration. Keep the generated password file and database private.

The account session expires after seven days. Signing out clears the session on the server. Sign out everywhere revokes the account's other sessions as well. Use **Projects → Profile** to edit your display name or check verification status and saved project sizes. Storage totals cover the current contents of projects you own. Use **Projects → Active sessions** to check expiration times or revoke a specific other session. Select **Revoke**, then **Confirm sign out** for that browser. The current session stays active. Local folder access remains optional.

To recover a test account, choose **Sign in → Forgot password?** and enter the account email. Copy the latest code from the test inbox. Choose a new password within 15 minutes and sign in again. The reset invalidates all earlier sessions. Anyone with access to this development inbox can reset test accounts.

## Editing a project

After signing in, enter a project name and choose **Create**. Use **New File** or **New Folder** in Explorer. Save with Ctrl+S or wait for Auto Save. The footer identifies server and local workspaces. Open **Projects** to find a saved project or sign out. Use **File → Close Folder** before renaming or permanently deleting the current project.

To verify persistence in a private project, sign in from another browser profile on the same machine and open the same project. Save a change, then refresh the first editor. Compare both versions and reload or confirm an overwrite. Choose **File → Export Workspace ZIP** to review exclusions and download the saved snapshot. Excluded files and unsaved edits are omitted. No local folder is automatically uploaded.

To start [live editing](engineering/collaboration.md), invite an editor or viewer from the people icon in Projects. The first invitation switches this project to live mode. Recipients can select **Join a project** to accept an invitation or paste a link. Use separate browser profiles to try it locally.

The server stores private and shared text projects. Limits are 25 workspaces per account, 1,000 entries and 10 MiB per workspace, and 1 MiB per file. The database and browser drafts are unencrypted at rest. Browser recovery keys include the account and workspace IDs. A trusted browser profile is required. Session revocation blocks subsequent server access but does not erase text already loaded by other clients. Do not use shared browsers for sensitive projects. Server reads and writes require connectivity.

## Running in the background

For a background launch, stop only the CodyArc process that owns the loopback listener before restarting. Confirm the displayed command is the local host for this repository.

```powershell
$listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 4100 -State Listen
$site = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
$site | Select-Object ProcessId, CommandLine
if ($site.Name -eq 'node.exe' -and $site.CommandLine -like '*node.exe" apps/api/local.mjs') {
  Stop-Process -Id $site.ProcessId
}
```

Restart with the launcher from the repository root. PostgreSQL data persists across restarts. The website uses port 4100, the local SMTP receiver uses 11025 and its temporary code viewer uses 18025. The default guest-only build and the account-enabled website both use the root dist directory. Restart the website with a full build after testing a different configuration.

## Independent server configuration

The Windows launcher sets its own development values. For a separately managed API, put local configuration in the ignored file `apps/api/.env`. Use `apps/api/.env.example` for variable names. Keep production credentials in the hosting provider's secret store. See [API setup](../apps/api/README.md).

A production environment requires NODE_ENV=production, WEB_ORIGIN with the exact HTTPS address, DATABASE_URL with verified PostgreSQL TLS, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and a verified EMAIL_FROM. Set API_PORT to the internal listener. Build the frontend with VITE_EMAIL_REGISTRATION=1 and omit VITE_LOCAL_INBOX. Use the same origin for the application, /api/v1 and WebSocket upgrades. Never publish the test inbox or embed credentials in frontend settings. OAuth and GitHub integration are pending.
