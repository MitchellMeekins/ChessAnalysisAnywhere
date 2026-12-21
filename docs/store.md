# Submission kit

**Chess Analysis Anywhere**

Open a completed Chess.com game on Lichess from the game page or toolbar. Recent games require an exact public archive match. If needed, enter a player's username. You can also paste one completed standard game you have permission to share from another tab.

Lichess imports are public. Imports start when you click the import button. Choose Import & save to add up to 100 games to your review list without opening a tab. Both import buttons use public Lichess imports. No subscription or account required. No in-game advice.

Independent project. Not affiliated with, sponsored by or endorsed by Chess.com, Chessgames.com or Lichess.

## Reviewer walkthrough

1. Load the extracted ZIP in Developer mode. On a blank tab open the toolbar, inspect the disclosure and expand Paste a completed PGN. Try 1. e4 * and confirm no import.
2. Use the automated Chromium suite for a complete mocked success path. The synthetic fixture is 1. e4 e5 2. Nf3 Nc6 1-0. A real submission would publish it. Avoid test writes on production.
3. With an authorized completed Chess.com game in a current or previous UTC month, confirm a single click opens Lichess. Repeat to reuse the link. Choose Import & save on the original game, reopen the popup, open the game from Review list and then remove it. Settings contains local diagnostics and the clear-data action. Missing archive entries must fail closed. With a delayed archive fixture, click Try automatically, then confirm the exact completed match is required before Lichess opens. Cancel or leave the original game to stop the check.

## Dashboard and publication gates

Use the single purpose and permission explanations in [compliance](compliance.md). Disclose website content, game URL and title access, public identifiers and user-provided text conservatively. Explain each recipient, local-only fields and public transmission. Review browsing activity and personal information categories against the current dashboard. Do not declare zero data handling. No sale or unrelated use. Publish the approved privacy policy at a stable HTTPS URL and supply real monitored contact details. Verify owner rights and sign declarations personally.

Use images/icon.png (128 square), docs/promo.png (440 by 280) and docs/store-review.png (1280 by 800). Regenerate from synthetic data with node tools/assets.js. Check final artwork and store cropping before upload. Keep the extension free. No publishing credentials or store upload step in CI.
