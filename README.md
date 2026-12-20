# Chess Analysis Anywhere

A Chrome extension that imports completed Chess.com and Chessgames.com games into Lichess for analysis. Start from the game page or the toolbar popup.

<img src="docs/extension-popup.png" width="312" alt="Chrome popup showing the Import to Lichess button">

## Install and use

1. Clone this repository and open `chrome://extensions` in Chrome.
2. Enable **Developer mode**, click **Load unpacked**, and select the directory containing `manifest.json`. Chrome loads the source directly.
3. Open a finished Chess.com game and click **Import to Lichess**. On Chessgames.com, use **Lichess Analysis** on the game page or **Import to Lichess** in the toolbar popup.

Chess.com support includes live and daily games, replay links, and Game Review or Analysis pages with a game ID. The extension uses player names from the URL, the browser tab title, or the last matching archive. The popup asks for a username only when it needs another way to find the archive.

The Chess.com lookup covers the current and previous UTC months. A freshly finished game can take time to appear, and import is available once the archive contains a completed record for that exact game. [Chess.com Published Data API](https://www.chess.com/news/view/published-data-api)

## How it works

```mermaid
flowchart TD
    UI["Game page or toolbar popup"] --> SW["Manifest V3 service worker"]
    SW --> Archive["Chess.com public archive"]
    SW --> Record["Chessgames.com game record"]
    Archive --> PGN["Check PGN and game result"]
    Record --> PGN
    PGN --> Import["Import and open on Lichess"]
```

- **Game identity.** Short, replay, and review links can point to the same game. One parser converts them to a platform-specific game key shared by the UI, archive lookup, and session cache. [URL parser](scripts/platforms/game-url.js)
- **Completion check.** On Chess.com, the archive entry must match the game type and ID and include an end time. On Chessgames.com, the extension reads the published PGN from the open record. Both paths check for a single game with a finished result. [Archive lookup](scripts/platforms/chess-com.js) · [PGN checks](scripts/pgn.js)
- **Import and recovery.** The service worker checks the sender and game tab before upload, serializes export requests, and verifies that the Lichess URL matches the returned game ID. Repeat requests for the most recent successful import reuse its link within the browser session. HTTP 429 triggers a cooldown. [Service worker](scripts/background.js) · [Lichess client](scripts/lichess.js)

Lichess imports are public. API requests omit site credentials. The extension keeps archive lookup names locally and retains the latest import link and cooldown for the browser session. [Lichess import API](https://github.com/lichess-org/api/blob/master/doc/specs/tags/games/api-import.yaml)

## Development

Use Node.js 24.

```sh
npm ci
npx playwright install chromium
npm test
```

`npm run test:unit` runs the Vitest suite for URL aliases, archive matching, PGN checks, and API responses. `npm run test:e2e` runs the unpacked extension in Chromium with synthetic games and mocked API calls. The browser tests cover both import buttons, navigation during export, duplicate clicks, and attempts to export an ongoing game.

Reload the extension and refresh open game pages after changing the source. [GitHub Actions workflow](.github/workflows/tests.yml) · [Repository guide](AGENTS.md)
