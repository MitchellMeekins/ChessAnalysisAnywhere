# Distribution review • 20 December 2026

This is an engineering assessment. Approval and legal review remain open.

## External services

* [Chess.com PubAPI and extension guidance](https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it), [User Agreement](https://www.chess.com/legal/user-agreement), [Fair Play](https://www.chess.com/legal/fair-play). Independent noncommercial use only. Match URL and ID-bound public title locally. GET public monthly player archives only on demand. A confirmed past end time, unique live/daily ID and completed PGN are required. No board inspection, engine, AI ingestion, training, automated play or private APIs. Public API access alone does not establish republication rights for every tag, personal identifier or annotation. Owner should confirm the public forwarding use case with Chess.com before distribution and review content rights, especially games involving other players.
* [Chessgames.com](https://www.chessgames.com/). Terms could not be verified from the available access. Copyright, database extraction, page automation and redistribution permissions remain unresolved. Rechecked 21 December 2026. The site returned an access error. The public ZIP has no site access or reader. The unpacked development root includes a user-initiated reader on /perl/chessgame records on the bare and www hosts. It reads the embedded PGN and passes it through the same local and public import flow. Test only with synthetic or authorized material. Do not submit the root. Manual input requires independent authorization. Draft request for the operator, unsent

  > May our free, independent extension retrieve a single completed game at a user's explicit request and publish its PGN to Lichess? Please identify the authorized endpoint, fields, copyright and database license, exclusions for annotations and user contributions, attribution, rate limits, retention and revocation requirements. May users keep a local link and search metadata? We will leave the integration disabled pending written permission.

* [Lichess API](https://lichess.org/api), [API tips](https://lichess.org/page/api-tips), [terms](https://lichess.org/terms-of-service), [public import](https://lichess.org/paste). POST a single authorized PGN to /api/import with credentials omitted. One request at a time. On 429 wait at least a minute and honor longer Retry-After. No blind retry. Show a public import disclosure beside each import action. Upload only after an explicit import click. Users needing privacy should use a private study directly. No study credentials or scopes requested.
* [Chrome Web Store policies](https://developer.chrome.com/docs/webstore/program-policies), [developer agreement](https://developer.chrome.com/docs/webstore/program-policies/terms). Single purpose is transferring completed games for review. [Privacy draft](privacy.md) and [store checklist](store.md) cover the data flows. No remote executable code, eval, ads, centralized logging, analytics, cloud sync or model. Developer must confirm dashboard answers, Limited Use commitments, rights, jurisdiction, applicable minors' and other privacy requirements, retention, lawful basis and consumer disclosures before submission.

## Permissions and threats

| Capability or risk | Scope and controls |
|---|---|
| alarms | Rechecks a selected Chess.com game roughly once a minute for up to 15 minutes after an explicit request. One game per browser session. Rechecks use the same exact completion and tab verification as manual imports. |
| activeTab | Popup reads selected URL and title on invocation. No history or general tabs permission. |
| Chess.com content matches | Only listed game and play routes, including same-document navigation. Isolated script checks trusted clicks. Page can influence title and overlay controls. Treat hints as untrusted and recheck tab plus archive. |
| storage | Trusted contexts store username hints, cooldowns, review markers, pending and saved receipts and timing events. Profile access can expose these. No local encryption claim. |
| api.chess.com and lichess.org | Fixed HTTPS origins, no redirects or credentials, bounded bodies and timeouts, allowlisted response URLs. No arbitrary fetch message. |
| declarativeNetRequestWithHostAccess | Chromium User-Agent identification for extension-origin API GET and POST only. Session rules scoped to endpoint patterns, method and initiator. |
| Messages and markup | Check extension ID, popup URL or top frame and matching reported origin, game identity and action. Render text and safe links. No HTML interpretation of PGN. |
| Supply chain | Exact direct versions and integrity lock, CI audit, limited key-pattern scan, allowlisted ZIP. Only chess.js 1.4.0 (BSD-2-Clause) ships as third-party code, with its upstream license in vendor/LICENSE.txt. Original generated mark, synthetic fixtures and popup captures. Review upstream changes and ownership of the existing code before release. |

Recheck live terms, publisher identity, repository support URL, data deletion process and any required permissions before each submission. A successful build grants no third-party rights.

## License inventory

On the Windows Node 24 clean install, the 123 installed package manifests declared MIT (88), Apache-2.0 (18), BSD-2-Clause (6), BSD-3-Clause (2), ISC (5), BlueOak-1.0.0 (2) and MPL-2.0 (2). This counts installed entries including platform-specific binaries. Only chess.js enters the runtime allowlist. Its copyright, conditions and disclaimer accompany the ZIP. Build and test tooling stays outside the artifact. Recheck other platform binaries and any changed packaging before redistribution.
