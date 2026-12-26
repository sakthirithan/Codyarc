# Testing

Run the checks in the README. Vitest covers validation, sorting, language lookup, settings UI, command registration, shortcuts, debounce, queue ordering and save integration with controlled models. Coverage measures Vitest only. Playwright starts the production preview and substitutes an isolated origin-private directory for the picker in each test. Production code never selects that test provider.

Browser scenarios cover creation, tabs, search, settings, recent handles, permission failure, retry, edits during a slow save, independent timers, manual saving, offline editing, external deletion and conflict, recovery, canceled closing, switching, rename, clipboard, recursive fallback, failed copy and pending timers. The native picker, desktop disk interoperability, actual OS permissions, macOS shortcuts, screen readers and Edge need manual verification.

## Disposable real-disk acceptance

1. Create an empty disposable folder using the OS. Open it in desktop VS Code and in Chrome via CodyArc on localhost. Confirm cancellation leaves the current workspace unchanged, then grant read/write access.
2. Create src and src/main.js. Turn Auto Save off. Enter `console.log("Hello CodyArc");` and press Ctrl+S. Inspect the actual file in VS Code. Enable Auto Save, edit, wait a second and verify the new disk text.
3. Add a second file. Switch tabs and verify scroll, cursor and undo. Copy a file to the root, rename it, cut it into another folder and check both locations outside the browser. Cancel deletion once. Confirm only on disposable data.
4. Disable Auto Save. Edit the same file differently in both applications. Save in VS Code first. Save in CodyArc, compare and cancel. Verify the external version survives. Test reload and confirmed overwrite separately.
5. Revoke write access where supported without unloading the page. Verify a failed save retains edits. Restore permission and retry. With unsaved changes wait for Local draft, reload, reopen via Recents, and compare before recovering.
6. Disconnect networking after assets have loaded. Edit and verify saving through another local editor. Restore networking before reloading. Repeat in Edge, including keyboard-only tree and modal navigation.
7. Close the project, remove its recent handle and clean up only the disposable directory. Record browser version, OS and failures.

Passing automated tests alone does not certify the native acceptance steps.

## Redesign checks

The design suite exercises the workspace selector, keyboard tab switching, light and dark appearance, emulated system appearance changes, undo and redo, the prior storage schema, common viewport sizes and menu bounds. It opens representative JS, TS, TSX, Python, Java, C, C++, JSON, CSS, HTML and Markdown files and checks rendered Monaco tokens. The automated viewport checks include reduced CSS dimensions as a proxy for zoom. For full acceptance repeat at actual browser zoom levels of 80%, 100%, 125% and 150% with a screen reader and keyboard.

After building, regenerate the documentation images in PowerShell using disposable fixtures.

```powershell
$env:CODYARC_SCREENSHOTS = '1'
npm run test:e2e -- design
Remove-Item Env:CODYARC_SCREENSHOTS
```

Ordinary test runs write images to the ignored test-results folder. The screenshots are for visual inspection. They are not pixel-difference assertions.
