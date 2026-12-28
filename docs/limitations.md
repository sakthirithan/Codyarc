# Limitations

- Use desktop Chromium with the directory picker in a secure top-level context. Permissions can expire. Mobile and browsers without write access have no virtual filesystem fallback.
- The browser has no atomic compare-and-swap or exclusive create guarantee across external applications. Avoid simultaneous writes, moves or deletions from other processes and browser tabs. Verified copy/delete is non-atomic. File timestamps, permissions and special filesystem metadata may change. Undo history resets on relocation.
- Only UTF-8 text with uniform LF or CRLF is editable. BOM is preserved. NUL bytes, invalid UTF-8 and mixed or legacy line endings are rejected. Binary detection is heuristic. The initial text limit is 5 MiB, configurable from 1 to 50 MiB.
- Search and Quick Open stop at 1,500 results per query. Refine the query for large trees. Exclusions are exact entry names. Whole-word search uses JavaScript word boundaries. Search reports matching lines. Expanded directories are not virtualized.
- Offline startup requires a successful production service worker install and retained storage. Development builds, uncached locations and authenticated network services need a connection. Local permission renewal can still be required. See [offline startup](engineering/offline-shell.md).
- Draft storage is debounced, profile-local and subject to quotas and eviction. A crash can lose recent edits. Removing a recent handle can make old sessions and drafts inaccessible. Browser shutdown cannot guarantee pending writes.
- Permanent delete always requires confirmation. The preference enables a second folder confirmation. There is no recycle bin integration.
- Monaco language support varies. Full language servers, execution, collaboration and distributed offline merging are outside P0.1.1.
