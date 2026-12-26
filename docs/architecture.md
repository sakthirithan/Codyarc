# Architecture

The React shell subscribes to separate workspace, explorer, layout, tabs, settings, dialog and notification stores. Shared commands route toolbar, keyboard, menu and palette events. UI components render service results. The Local implementation of Provider owns filesystem access. Tests substitute browser handles or a controlled provider.

Each Doc owns a Monaco model with a workspace-specific URI and a disk baseline. The model contains current text. Zustand stores references, selection and a change counter. Switching tabs saves and restores model view state. Closing disposes the model. Relocation creates a model with the new URI, transfers text and view state and moves the draft key.

## Saving

1. Each model schedules independent idle and 240 ms draft timers. Focus modes use editor and window events.
2. A single promise queue serializes writes and tree mutations. It trades throughput for predictable sequencing. Jobs check workspace identity and save jobs check document membership.
3. Compare disk text and BOM against the baseline. Offer comparison, reload, confirmed overwrite or cancellation on divergence.
4. Snapshot the model, write through the provider and await stream closure. Compare the snapshot with the current model again. Later edits remain dirty.
5. Update the baseline and draft. Errors retain editor text and block automatic retries until manual intervention.

IndexedDB database syncforge, version 1, stores validated settings, structured-cloned recent handles, per-workspace sessions and workspace/path drafts. Recent workspaces are reopened by user interaction. No initial permission request occurs.

Search traverses one directory at a time and reads files sequentially. A cancellation signal suppresses obsolete results. Search prefers open models. The result limit bounds rendering work.
