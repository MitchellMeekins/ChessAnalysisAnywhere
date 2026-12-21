# Chess Analysis Anywhere

Chrome Manifest V3 extension for sending completed Chess.com and Chessgames.com games to Lichess. Start with targeted searches and read the relevant implementation, manifest entries, and tests before editing.

- `manifest.json` declares the popup, module service worker, permissions, and game-page content script.
- `popup/` owns Import to Lichess, Import & save, the opt-in review list and Settings for diagnostics and local data.
- `scripts/background.js` validates message senders and tab identity, coordinates exports and opens verified links. `scripts/journal.js` handles import receipts, cooldowns, link checks and explicit review membership. `scripts/archive-watch.js` tracks one user-requested Chess.com recheck in session storage and uses a Chrome alarm for bounded retries. Keep ordinary receipts out of the review list.
- `scripts/platforms/` contains the shared game URL parser and the Chess.com archive client. `scripts/content.js` provides the in-page import action. `scripts/chessgames-reader.js` reads the PGN in the local build.
- `scripts/pgn.js`, `scripts/lichess.js`, `scripts/http.js`, and `scripts/request-headers.js` own PGN checks and API transport.
- `tests/unit/` uses Vitest. `tests/e2e/` uses Playwright with the unpacked extension. `.github/workflows/tests.yml` runs both.

Use Node.js 24 and run `npm ci`, then `npx playwright install chromium` and `npm test`. Use `npm run test:unit` or `npm run test:e2e` for focused checks. Load the repository root through `chrome://extensions` in Developer mode. The extension uses browser-native JavaScript. npm ci prepares chess.js and declarations. The root includes the local Chessgames.com reader. Only distribute the npm run release ZIP, which excludes this integration pending verified permission. Run npm run check and npm run lint alongside both browser suites.

Keep UI, platform lookup, PGN handling, and imports separate. Prefer descriptive names, small ES modules, and comments for external contracts or surprising browser behaviour. Keep the content script isolated. Route privileged requests through the service worker with narrow host permissions, validated messages, fixed HTTPS API origins, and omitted credentials.

Use documented Chess.com APIs and require an exact completed archive match when exporting from an active Chess.com game tab. Public usernames in the game URL or a browser-visible title tied to the game ID may guide the lookup. Never scrape Chess.com, access private endpoints or authentication data, or enable analysis for ongoing games. Never commit credentials, personal PGNs, or authenticated page captures. Treat page data and API responses as untrusted.

Use minimal synthetic fixtures and mock every external write in tests. Cover completion, failure handling, and duplicate submission when changing the export flow. Browser tests accelerate the Chrome alarm to test archive delays, expiration and cancellation without waiting for real intervals. Update the README and test instructions as behaviour and permissions change.
