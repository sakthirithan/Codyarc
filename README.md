<img src="public/branding/codyarc-icon.svg" width="60" alt="CodyArc">

# CodyArc development website

**Browser code editor with local folders, private projects and live collaboration**

S6 Mini-Project · Project 1433

Code. Connect. Create.

On Windows x64 with Node 24, run `npm ci` once and `npm run dev` to start the editor, API, PostgreSQL and development inbox. Open [CodyArc](http://localhost:5173/) or use the address Vite prints. Choose **Create account** and use **Open test inbox** to get the verification code. Use test credentials only. See the [website guide](docs/local-website.md) for data storage, shutdown and the standalone server.

Use **Open Folder** for guest editing or create an account for private projects. The two storage modes are independent. Private projects use version checks. To edit together, select the people icon in **Projects** and invite a teammate. Read the [collaboration guide](docs/engineering/collaboration.md) for roles, offline edits, server synchronization and deployment limits. Isolated execution remains future work. See [implementation status](docs/engineering/progress.md).

## P0.1.1 · UI redesign and rebranding

The violet arc and angular A identify the editor. A workspace selector, searchable preferences and theme-aware Monaco surfaces share the [design system](docs/design-system.md). The [rebranding notes](docs/rebranding.md) explain compatibility with existing local data.

![CodyArc welcome](docs/screenshots/welcome-dark.png)
![Editor in light mode](docs/screenshots/editor-light.png)

## Frontend only

Use Node.js 24 LTS with npm and desktop Chrome or Edge. Run these from the project root.

```sh
npm ci
npm run dev:guest
```

Open the localhost address printed by Vite. Select **Open Folder** and grant read/write access to a disposable project first. Auto Save starts enabled after 1 second of inactivity. Deletion is permanent. Close Folder preserves the list of open files for the next explicit reopen.

## Features

- Lazy explorer with inline creation and rename, clipboard, internal drag moves and recursive operations
- Monaco tabs, view state, syntax highlighting, suggestions, multi-cursor editing, find and replace
- Save All, four Auto Save behaviors including Off, conflicts, diff and local draft recovery
- Quick Open, workspace text search, menus and searchable command palette
- Persistent appearance, editor, exclusion and saving preferences

## Commands

| Keys                                 | Action                                |
| ------------------------------------ | ------------------------------------- |
| Ctrl+S / Ctrl+K then S               | Save / Save All                       |
| Ctrl+P / F1 or Ctrl+Shift+P          | Quick Open / Command Palette          |
| Ctrl+B / Ctrl+Shift+E / Ctrl+Shift+F | Sidebar / Explorer / Search           |
| Ctrl+Shift+[ / Ctrl+Shift+]          | Previous / next editor tab            |
| Ctrl+F / Ctrl+H                      | Find / Replace                        |
| Ctrl+C / X / V                       | Copy / Cut / Paste according to focus |
| F2 / Delete in tree                  | Rename / permanently delete           |
| Ctrl+, / Escape                      | Settings / dismiss                    |

Use Command in place of Ctrl on macOS. Browser shortcuts can take priority. Menus provide alternatives. Exclusions accept comma-separated entry names. The Auto Save toggle controls whether the selected timing mode runs.

## Quality checks and production

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:coverage
npm run build
npm run test:e2e
npm run preview
```

Use `npm run format` to rewrite formatting. Playwright uses installed Chrome locally and Playwright Chromium in CI. Build before running browser tests. Serve the resulting dist directory over HTTPS. Keep the development server local. The production content security policy permits local workers and Monaco inline styling. The default frontend build runs without an API. The Windows launcher also starts the account and collaboration API and test inbox. IndexedDB stores handles and unencrypted drafts on this browser profile. Only use a trusted origin and profile.

## Project map

| Location                          | Purpose                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| apps/api                          | Express, PostgreSQL, Prisma, session and workspace routes                              |
| src/components                    | Application frame, menus, dialogs, palette and notifications                           |
| src/features                      | Welcome, directory tree, editor tabs, preferences and search                           |
| src/services                      | Local provider, workspace lifecycle, Monaco workers, documents, write queue and search |
| src/stores.ts and src/commands.ts | Zustand stores, idb persistence helpers and shared actions                             |
| public                            | Original logo                                                                          |
| tests                             | Vitest, React Testing Library and Playwright                                           |
| .github/workflows                 | Automated checks on pushes and pull requests                                           |

React and TypeScript run through Vite with Tailwind and Lucide icons. The Monaco React adapter receives locally bundled Monaco. The browser API types supplement TypeScript's DOM definitions. jsdom supplies a component test DOM and the V8 adapter measures unit coverage. The npm override selects a patched DOMPurify release for Monaco.

See [architecture](docs/architecture.md), [requirements](docs/requirements.md), [filesystem](docs/filesystem.md), [testing](docs/testing.md) and [limitations](docs/limitations.md). In particular, fallback moves are non-atomic and [offline startup](docs/engineering/offline-shell.md) requires a successful production cache installation.
