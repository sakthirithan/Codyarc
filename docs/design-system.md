# CodyArc design system

## Identity

Use the open violet C and angular A as a single mark. The arc leaves space for the rising stroke of the A. Keep its proportions and allow at least a quarter of the mark width around it when used alone. The 16 px favicon uses the same geometry as the header and the welcome emblem. Use the light-background wordmark on white, the dark-background version on charcoal, and the monochrome asset for single-color reproduction. All artwork lives in [public/branding](../public/branding). The tagline is “Code. Connect. Create.”

## Interface

[Theme variables](../src/styles/themes.css) supply semantic colors. [Tokens](../src/styles/tokens.css) define spacing, type, radii, icon colors and component dimensions. The shell resolves the persisted system preference through a media query and passes the same theme to Monaco.

| Role              | Dark    | Light                     |
| ----------------- | ------- | ------------------------- |
| App and rail base | #0D0F14 | #F5F6FA app, #E9EDF4 rail |
| Editor            | #111318 | #FFFFFF                   |
| Sidebar           | #151820 | #F0F2F7                   |
| Surface           | #1C2029 | #FFFFFF                   |
| Text              | #E6EAF2 | #202532                   |
| Violet accent     | #8B5CF6 | #7C3AED                   |
| Primary button    | #7C3AED | #6D28D9                   |
| Secondary         | #38BDF8 | #0284C7                   |
| Saved             | #34D399 | #047857                   |

Use Inter with system UI fallbacks at 13 px and a 14 px code font with JetBrains Mono, Cascadia Code and Consolas fallbacks. The editor honors stored font settings. No remote fonts load. Use 4 px spacing increments, 4–8 px control radii, a 48 px title bar and rail, 28 px tree rows and a 38 px tab strip. Keep file paths readable with truncation and hover or focus details.

The selector opens workspace commands. The rail controls panels. Violet fill marks tree selection. The active file also carries a dot and heavier text. Unsaved tabs carry a separate dot and accessible name alongside the close control. File icons use local Lucide shapes and language colors, with a neutral fallback.

## Editing and access

[Monaco themes](../src/themes/monaco.ts) inherit the built-in tokenizers. Both codyarc-dark and codyarc-light style text, selection, guides, line numbers, input widgets, find matches, minimap and scrollbars. Token classification depends on the language. Switching theme keeps the existing model and undo history.

Menus support arrows and Escape. The palette and Quick Open also accept Enter. Native modal dialogs contain focus. Keep destructive actions clearly named and separate from cancel. Use visible keyboard outlines, text labels alongside color feedback, and reduced motion. On small screens access the menu categories from the overflow button and use the sidebar toggle to uncover the editor.

## Screens

[Welcome in dark mode](screenshots/welcome-dark.png) · [Welcome in light mode](screenshots/welcome-light.png) · [Open workspace](screenshots/workspace.png) · [Dark editor](screenshots/editor-dark.png) · [Light editor](screenshots/editor-light.png) · [Explorer menu](screenshots/explorer-context-menu.png) · [Command palette](screenshots/command-palette.png) · [Search](screenshots/search-panel.png) · [Settings](screenshots/settings.png)
