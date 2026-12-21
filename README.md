# Chess Analysis Anywhere

Open completed games on Lichess or add them to your review list. Free, independent and unaffiliated with Chess.com, Chessgames.com or Lichess. **Imports are public.** For private work, use a private Lichess study directly.

![Actual popup with a synthetic saved game](docs/extension-popup.png)

## Use

1. Click **Import to Lichess** from the game page or the toolbar. Imports are public. Only share games you have permission to publish.
2. If the popup asks for a Chess.com username, enter either player’s username. Only a unique completed entry in the current or previous UTC month qualifies. Chess.com may take time to publish a finished game. If the extension offers **Try automatically**, it checks about once a minute for up to 15 minutes and opens or saves the game once Chess.com confirms it. Keep the original tab on that game. One game can wait at a time, and **Cancel automatic checks** stops it.
3. For older games or other sources, open the popup from a blank tab and paste one authorized completed PGN. The public ZIP uses manual entry for Chessgames.com. A manual score cannot prove that a real game finished. Never paste a game in progress.
4. Choose **Import & save** to add a game to your **Review list** without opening a tab. Both import buttons publish to Lichess when there is no existing import. Select a title in the list to open it and choose **Remove** when you are done. With multiple entries, type a player, opening or date in **Find a game**.
5. Open **Settings** for local diagnostics, unconfirmed import attempts and clearing local data. Public games remain on Lichess.

## Chessgames.com in the local extension

Load the repository root after npm ci and reload the game tab. On an authorized Chessgames.com record with a numeric gid, use **Import to Lichess** on the page or in the popup. The isolated reader only returns a single embedded PGN after an explicit request. The same public import disclosure, completion checks and import journal apply. No background collection. Use only where authorized. The live site could not be verified during testing.

The development manifest includes two additional Chessgames.com URL patterns. The release script removes that registration, omits the reader, replaces the optional adapter with a disabled implementation and rejects residual site and reader markers. Distribute only the generated store ZIP. CI tests both variants.

## Build and verify

Use Node.js 24 and npm from the repository root.

```sh
npm ci
npx playwright install chromium
npm run check
npm run lint
npm test
npm run bench
node tools/browser-bench.js
npm run release
```

Install copies pinned chess.js and its license into ignored vendor/. No application compilation or remote code. Load the root or extracted ZIP at chrome://extensions with Developer mode enabled. Reload matching tabs after updating. The ZIP works without Node. Focused commands are npm run test:unit and npm run test:e2e. Playwright blocks external traffic, provides synthetic archives, mocks writes and simulates the toolbar activeTab grant. The CI browser suite loads the extracted artifact via EXTENSION_ROOT. Never capture personal games, credentials or signed-in sessions.

## Design

```mermaid
flowchart LR
  A[Isolated game control] --> W[MV3 worker]
  B[Toolbar and library] --> W
  W --> S[Source adapter]
  S --> C[Chess.com PubAPI]
  S --> M[User supplied text]
  W --> J[Import journal]
  J --> V[PGN and chess.js]
  J --> L[Local storage]
  J --> H[Lichess client]
  H --> T[Bounded HTTPS transport]
  C --> T
```

```mermaid
sequenceDiagram
  participant U as Popup or game control
  participant W as Worker
  participant D as Local storage
  participant S as Source
  participant L as Lichess
  U->>W: Explicit import
  W->>W: Validate sender, shape and source
  W->>D: Check receipt and cooldown
  alt Known link
    W-->>U: Reopen verified link
  else Eligible new request
    W->>S: Read one completed game
    W->>W: Replay SAN, hash text, recheck source
    W->>D: Persist pending receipt
    W->>L: POST once
    alt Verified success
      W->>D: Commit link before opening tab
      W-->>U: Return link
    else Response uncertain
      W-->>U: Keep pending and warn
    end
  end
```

* The worker routes messages into a GameSource with optional stable key, read and verify operations. Register new authorized adapters at that boundary, update message and permission gates and test exact identity. The journal owns validation, content deduplication and publication. Chrome-native modules keep loading simple. TypeScript strict checkJs covers the application runtime, with shared declarations in scripts/contracts.d.ts. Browser messages, network data and PGNs also require runtime checks.
* Standard chess from the initial position or an explicit SetUp 1 and FEN pair, legal SAN, nested variations to depth 16, up to 2,048 moves including branches and 250,000 input characters. Conflicting results, archive players and identifiable links to another game fail closed. The exact completed archive URL establishes game identity. A PGN Link that does not identify a supported game is kept as metadata. Missing optional fields remain absent. Archive names can supplement the local index. The submitted string retains tags, clocks, ratings, comments, NAGs and variations apart from outer whitespace. SHA-256 identifies identical trimmed text, so editorial changes can produce different keys. No promise that Lichess displays every annotation. No supported selected-ply or orientation handoff verified.
* A single worker serializes mutations. Identical messages from the same document share a promise. Competing callers receive a busy response. One local array holds up to 200 import receipts, including up to 100 games explicitly saved for review. The oldest ordinary completed receipts are reclaimed first. No IndexedDB migration or background collection. Receipts contain a hash, source key, creation time, selected metadata, pending or saved state, optional URL and review timestamp. Ordinary imports retain receipts only for duplicate protection. Older entries with explicit review markers stay on the list. Old username settings and session link/cooldown remain readable. Ordinary source shortcuts expire after 30 days and require archive revalidation. Links on the review list remain directly usable.
* Pending is written before the external request. Death before sending may leave a false positive. Lost responses, 5xx or failed local commits require checking Lichess before deliberate removal. No exactly-once guarantee. Explicit PGN rejection or rate limit clears the failed receipt. A 429 pauses imports for at least 60 seconds, longer if Lichess requests it. Archive 429 pauses lookup for a minute. Automatic archive checks require an explicit click. They survive service worker suspension and end when the browser session ends. The journal prevents an uncertain Lichess upload from being repeated. Fetch cancellation uses a 15-second timeout per request. Responses capped at 16 MiB for archives and 64 KiB for imports.
* No AI planner or verification agent. Field search and deterministic fault tests meet the bounded use cases without model access to third-party data. No evidence established a usability gain. A review of [AfterChess](https://github.com/deus42/afterchess) identified a different overlay workflow. No controlled evidence supports a comparative data-loss claim. The synthetic annotated browser test verifies our own outgoing form body.

## Measurements

Windows, Node 24.24.0, Chromium 161.0.8219.4. A local run on 20 December 2026. Percentiles are nearest ranks in milliseconds. No real network or production traffic.

| Operation | p50 | p95 |
|---|---:|---:|
| Original token checks at 6ad06a8 | 0.004 | 0.0125 |
| Legal replay including variation | 0.837 | 1.019 |
| Node transfer with fake storage and fetch | 1.204 | 1.500 |
| Node source key hit | 0.016 | 0.023 |
| Chromium manual import message through tab creation and reply | 66.3 | 84.6 |
| Chromium repeated manual import | 50.6 | 69.3 |

Node uses a 47-character annotated fixture, 100 warmups then 1,000 parses. To reproduce baseline run the parsing portion of tools/bench.js against the original validator. Transfer uses 10 warmup pairs then 100 pairs. Browser uses the same text with a two-digit Round tag, five warmup pairs then 20 measured pairs. 50 user requests produced 25 mocked POSTs. Tab rendering and live network latency excluded. The additional parsing cost buys illegal move rejection. Original runtime files totaled 32,054 bytes. Version 2 is 178,235 bytes unpacked and 53,792 bytes compressed. Original suite passed 53 unit and 14 browser cases. The updated suite has 75 unit tests and 29 browser cases. The store variant runs 25 of those browser cases and excludes four local reader cases.

Local diagnostics retain the latest 50 correlation IDs, final phases, timings, request counts via the request list, cache and coalescing outcomes. Request times end at response headers. No browsing history or remote telemetry. Recovery has targeted fault tests, no production recovery rate. The Node benchmark also prints peak process RSS, including the harness and runtime. A Windows run measured 59,696 KiB. A separate Chromium benchmark recorded 784,180 bytes of popup JavaScript heap before the workload and 906,568 bytes after 25 saved games and 50 requests, with garbage collection before both readings. These snapshots exclude the worker and native memory and cannot establish a leak.

## Release

See [assessment](docs/assessment.md), [compliance and permissions](docs/compliance.md), [privacy draft](docs/privacy.md), [submission kit](docs/store.md) and [changelog](CHANGELOG.md). CI runs on pushes and pull requests, checks dependency advisories and selected secret formats, validates manifest permissions, compares repeat build hashes and uploads the tested ZIP. Require the test job in branch protection. No automatic publication.

Bump package and manifest versions together, update the lock and changelog, recheck policy and test the archive. For rollback, stop rollout and ship a higher patch version from the last reviewed compatible source, preserving pending receipts and public import disclosure. Never restore unapproved page access. Exercise upgrades on a synthetic profile before publishing.
