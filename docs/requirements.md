# P0.1.1 requirements

| Area         | Acceptance                                                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace    | Select a single local root, explicitly authorize writes, reopen recent handles and restore available tabs. Guard unsaved edits before switching.        |
| Explorer     | Lazily enumerate sorted directories, create entries, rename, copy, move, refresh and confirm recursive deletion. Protect the root and reject conflicts. |
| Editing      | Reuse Monaco models, preserve tab state, support keyboard editing, relative breadcrumbs and configurable preferences.                                   |
| Durability   | Serialize manual and automatic saves, detect concurrent changes, keep failed changes editable and offer draft recovery.                                 |
| Navigation   | Provide in-file search, incremental workspace search, path matching, menus and palette.                                                                 |
| Privacy      | Keep project contents local, treat source as text and use bundled assets on secure origins.                                                             |
| Usability    | Support resizable panels, keyboard navigation, native modal focus behavior, accessible labels, status feedback and dark, light and system themes.       |
| Verification | Run strict type checking, format, lint, unit, integration, production build and browser tests. Native OS behavior needs separate acceptance.            |

No identity service, backend, execution, synchronization, chat, terminal, extension or cloud storage belongs to this milestone.
