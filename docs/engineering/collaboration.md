# Shared editing and synchronization

## Start a session

Start the [local website](../local-website.md). In two separate Chrome profiles, register two development accounts using the local test inbox. Sign in as the owner, create a project and save a text file. Choose **Projects**, then the people icon next to the project. Choose **Editor** or **Viewer** and invite by account email, or omit the address for a one-time invite. Links expire after 48 hours. A link for this local installation opens only on the same computer. The project menu accepts either a full link or its code.

For an account-email invitation, sign in as the recipient and look under **Join a project** to accept or decline. Invitations appear in the application. The development inbox is for registration. Verify the intended recipient before sharing a link. Anyone signed in with an unrestricted link can redeem it once.

Open the same file on both clients. **Live** identifies an active stream. **Sync pending** indicates that the server has not acknowledged all local edits. Select a collaborator's name to keep their cursor in view. Select it again to stop. Collaborative undo tracks only local transactions. Auto Save settings continue to apply to private and local files. Live files send changes automatically.

## Access

The first invitation switches the workspace to shared editing. Revoking invitations does not switch off that mode. The owner can revoke pending invitations, change roles and remove collaborators. Close the project to transfer ownership to a member or leave a workspace. Transfer revokes outstanding invitations and demotes the previous owner to editor. Owners can export, rename or delete projects. Editors can change text and the file hierarchy. Viewers can read and observe. Removing a user blocks future authorized operations. Text already received, local replicas and copies remain on that device.

All HTTP paths here are under /api/v1. Requests require the existing session. POST requests require origin checks, JSON and the session CSRF header.

| Route                          | Operations                                                                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| GET /sharing                   | List unexpired invitations addressed to the signed-in account                                                                 |
| POST /sharing/respond          | Supply accept plus an invitation ID for the addressed user or a code for a link                                               |
| POST /sharing/{workspaceId}    | list, invite, revoke, role, remove, handover, leave                                                                           |
| POST /workspaces/{workspaceId} | status, list, read, create, transfer, remove, snapshot and owner operations. Ordinary writes are rejected for live workspaces |
| WebSocket /live                | Join with account, CSRF, workspace, file and state vector. Send updates with a sequence or send transient cursor positions    |

## Consistency

PostgreSQL is authoritative. API instances share one database. The workspace row serializes file initialization, role changes and mutations. The file UUID identifies the document generation. Moves retain it. Recreation and copying allocate a new identity. Folder operations use path boundaries and structural revision checks. A stale destructive operation is rejected and the client must refresh.

The server seeds one Y.Text named source, stores a full snapshot, then appends accepted updates with revision numbers. A transaction writes the new projection, quota accounting and history together. Each acknowledgment is sent after commit. Snapshot compaction replaces the log at 32 changes or after a large patch. On reconnect, replicas exchange state vectors. A client sends missing changes after it receives the server state. Duplicate updates leave the durable revision unchanged. Incomplete updates with missing dependencies are rejected. The normal client sends a cumulative diff and waits for acknowledgment before its next batch.

Monaco changes map to local Yjs transactions. IndexedDB holds the document state and a pending flag keyed by signed-in user, workspace and file ID. A connected document can continue to accept edits after a disconnect. Reauthentication and workspace access precede synchronization. Switching accounts does not submit another account's pending work. The browser still needs the server to open a project from scratch. Use **Download Recovery Copy** to keep a copy before closing or clearing storage.

Cross-instance cursor notifications use PostgreSQL LISTEN and NOTIFY. Presence is ephemeral. No source text, credentials or CRDT updates travel on that channel. Only trusted application roles should have access to this database. Notifications may be missed during outages. Authoritative revision polling reconciles the document independently. The fallback checks open documents every second, with workspace metadata checked every two seconds.

## Deployment and limits

Use a single HTTPS application origin. Serve the built frontend and proxy /api/v1 including WebSocket upgrades to the loopback API. Preserve Origin and cookies. Use a direct PostgreSQL connection supporting long-lived LISTEN sessions. All instances require the same database. No extra collaboration API key is required. The development launcher uses a separate local configuration and test inbox. Never expose it publicly.

- One socket per open live document, with 32 per session per instance and 256 total per instance. No production concurrency or stress testing yet. Large documents and high contention can increase lock time.
- Server limits include a 1 MiB text file, 10 MiB project, 1.6 MB socket frame and 3 MiB encoded document state. Download pending work when synchronization is blocked.
- Presence applies to collaborators with the same document active. Selection offsets can briefly shift under concurrent edits. Large room behavior, multi-region outages, hostile input resource isolation and accessibility review still need validation.
- Browser storage is unencrypted. Quota, eviction, crashes and multiple same-account tabs can affect recovery. Offline folder-operation journaling, a recovery dashboard and GitHub checkpoints remain pending.
- Shared editing does not supply code execution, GitHub synchronization, chat, LAN hosting, production backups or a deployment approval.
