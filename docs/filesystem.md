# Local filesystem

The picker requests read/write access. Reopening checks permission and requests access when prompted. Use File → Reconnect Folder after access loss. A denied browser setting may require restoring permission in site settings. Copy any unsaved text somewhere safe before clearing site data.

Only relative names are stored. Each path is traversed from the selected directory. Empty names, dot segments, separators, control characters, reserved Windows names and ambiguous endings are rejected. The root cannot be removed. New entries reject existing names and case variants conservatively. Case-only moves depend on native support.

Copy transfers the saved disk version, including binary files and hidden descendants. Save edits first to include them. Native move is used when exposed. Otherwise a recursive copy builds a manifest including empty directories, file sizes and SHA-256 hashes of 4 MiB chunks. Both destination and source are checked against it before source removal. A failed transfer can leave a partial destination. Inspect both paths before retrying. Recursive removal can itself fail partway through.

Refresh, activation, focus and saving can trigger disk checks. A conflict blocks automatic writes. Compare shows disk on the left and editor text on the right. Reload discards changes. Overwrite asks for confirmation and rereads disk. Missing files require explicit recreation. Recovered drafts require a manual save. The application cannot lock out other programs.
