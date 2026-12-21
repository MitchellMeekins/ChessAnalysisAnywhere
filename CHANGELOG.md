# Changelog

## 2.0.0 • release candidate

* Restore Chessgames.com page and popup imports for local development. Exclude that integration from the store ZIP pending verified authorization. Add authorized manual input from outside supported game tabs.
* Disclose public sharing at the import button, verify legal moves and branches, persist uncertain writes and reuse saved links.
* Add an opt-in review list with plain-text search. Import & save keeps the game on the list without opening a tab. Keep diagnostics and clear-data controls in Settings. Add original artwork, release packaging and CI gates.

* Support declared standard chess starting positions, check all runtime modules with strict TypeScript and test queue recovery across browser restarts.

* Accept optional PGN links that cannot be resolved to a supported game when the archive confirms the exact completed record. Reject links that identify a different game.

* Explain Chess.com archive delays and offer opt-in automatic checks for an exact completed game for up to 15 minutes.

## 1.0.0

Initial MV3 archive lookup, Chessgames page extraction and session-level import reuse.
