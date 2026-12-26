# CodyArc P0.1.1 rebranding

SyncForge P0.1 became CodyArc P0.1.1. Project 1433 retains its S6 title, Real-Time Collaborative Code Editor with Distributed Synchronization. The package, browser title, favicon, local SVG assets, help, error fallback, documentation and workflow labels now use CodyArc.

The shell uses an action rail, workspace selector, command center and neutral status bar. Tab indicators, grouped search, searchable settings, contextual menus, recovery dialogs and Monaco themes share the new palette. The original filesystem provider, save queue, permission checks, draft timers, worker setup and exclusions remain in place. No dependencies were added.

## Compatibility

The internal IndexedDB database remains `syncforge` version 1. The `data` store retains settings, recent handles, session records keyed by workspace ID and drafts keyed by workspace ID and relative path. The values dark, light and system retain their previous meanings. New defaults apply only where preferences are missing or invalid. No records are migrated, duplicated, renamed or deleted by the rebrand.

Use the same browser profile and origin, including the port, to reach previous data. Different origins have separate storage. Permission renewal can still be necessary. Removing site data can erase recovery records. No project directory, source filename or remote repository was renamed.

The browser compatibility test seeds the old schema in an isolated context and reopens a stored handle with a draft. The browser tests use disposable origin-private files. Native permission prompts, OS-specific interactions and assistive technology require separate manual checks. See [testing](testing.md) and [limitations](limitations.md).
