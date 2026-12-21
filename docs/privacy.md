# Chess Analysis Anywhere privacy policy

Public ZIP draft for owner review • 20 December 2026

This independent extension helps you open completed games on Lichess and return to them for review. It has no developer-operated server, advertising, tracking or account system.

The separately loaded development version also reads the embedded PGN of a selected Chessgames.com record on user request. The public ZIP has no Chessgames.com page access.

On supported Chess.com pages, the extension checks the page address locally to show the import control. When you invoke the popup it can see the selected tab address and title. For a requested lookup it uses game identifiers and public username hints. It sends player usernames and requested months to the Chess.com public API. Monthly archive responses are processed in memory. It does not save unrelated games. If you choose automatic checks, a single job in browser-session storage keeps the source tab and game identifiers, username hints and requested import action. Checks run roughly once a minute for up to 15 minutes and are canceled when you leave the game or close its tab. The job ends when the browser session ends.

When you request a new import, the full game PGN goes to Lichess. **Anyone can access the imported game.** It may contain names, dates, ratings, comments, clock data and links. Only submit completed games you have permission to publish. Do not submit private or sensitive information. Opening a game visits Lichess in a regular tab. Services receive normal connection information such as IP address. API requests identify the extension and omit credentials. See [Chess.com privacy](https://www.chess.com/legal/privacy) and [Lichess privacy](https://lichess.org/privacy).

The extension keeps up to 200 import receipts in your Chrome profile, including source identifiers, content fingerprints, selected player and game details, status, links and review order. Up to 100 games can be explicitly added to the review list. Other receipts help the extension reuse prior imports. It remembers username hints, rate limits and up to 50 technical timing and outcome records. It does not save full PGNs, cookies, credentials or browsing history. The oldest ordinary receipts are reclaimed when storage reaches the receipt limit. Review entries and unresolved receipts persist until removed or uninstalled. Older diagnostics roll off. Cooldowns expire automatically.

Use Review list to remove a game from the list. Its receipt stays available for duplicate protection. Use Settings to forget an unconfirmed attempt or clear the review list, receipts, hints and diagnostics. Temporary service cooldowns still apply. Removing local data cannot retract a public game. Contact Lichess about published content. For extension questions use the developer support contact on the store listing. Never include private PGNs in a report.

Data is used only for these user-facing features. It is never sold, used for advertising, credit decisions or AI training. The extension follows the Chrome Web Store User Data Policy, including Limited Use restrictions.
