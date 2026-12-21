# Assessment and order of work • 2026-12-20

6ad06a8 uses native ESM, MV3, Vitest and isolated Chromium. The 32,054-byte runtime has no compile step. Keep exact archive matching, bounded sequential month lookup, URL rechecks, fixed form POST, credential omission, timeout, validated links, username fallback and scoped identification rules.

1. Release blockers (high impact, low cost). Remove unverified Chessgames DOM extraction and host matches. Disclose public sharing at each import control before the user initiates a POST. Provide manual entry outside Chess.com games.
2. Integrity (high impact, moderate cost). Regex accepts illegal sequences. Replay legal SAN including branches, preserve source text and cap network reads.
3. Reliability (high impact, moderate cost). A worker boolean rejects contention and session storage loses the last link on restart. Serialize writes and journal before POST. Never retry an uncertain write. Bound local retention and avoid repeat archive downloads.
4. Review (medium cost). Reuse imported links for a small local queue. Keep controls off the game page.
5. Verify with synthetic faults, timing, artifact checks and CI. Defer AI absent evidence of benefit. Document distribution gates.
