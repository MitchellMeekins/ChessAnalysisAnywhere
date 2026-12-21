import { afterEach, expect, test, vi } from "vitest";
import { archivePlayers, findRecentArchivedGame } from "../../scripts/platforms/chess-com.js";
import { identifyGame, identifyReportedGame } from "../../scripts/platforms/game-url.js";

const url = "https://www.chess.com/game/live/123";
const game = identifyGame(url + "?username=OtherPlayer");
const entry = { url, end_time: 1735689600, pgn: '[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 0-1' };
const now = new Date("2025-01-02T12:00:00Z");

afterEach(() => vi.unstubAllGlobals());

test.each([
  "/game/123?username=OtherPlayer",
  "/live/game/123?move=0&username=OtherPlayer",
  "/analysis/game/live/123?username=OtherPlayer",
  "/analysis/game/live/123/review?username=OtherPlayer",
  "/analysis/game/live/123/analysis?username=OtherPlayer",
])("matches %s to the exact live entry in a player's monthly archive", async path => {
  const fetch = vi.fn().mockResolvedValue(Response.json({
    games: [
      { ...entry, url: url + "4", pgn: "wrong game" },
      { ...entry, url: url.replace("/live/", "/daily/"), pgn: "wrong game type" },
      { ...entry, url: url + "?username=HistoricalOpponent" },
    ],
  }));
  vi.stubGlobal("fetch", fetch);
  const liveGame = identifyGame("https://www.chess.com" + path);
  expect(liveGame).toEqual(game);
  await expect(findRecentArchivedGame(liveGame, ["playertwo"], now))
    .resolves.toMatchObject({ pgn: entry.pgn, participants: ["playertwo"] });
  expect(fetch).toHaveBeenCalledWith(
    "https://api.chess.com/pub/player/playertwo/games/2025/01",
    expect.objectContaining({ credentials: "omit", redirect: "error" }),
  );
});

test.each([[], [{ ...entry, url: url + "4" }], [{ ...entry, url: url.replace("/live/", "/daily/") }]])(
  "cannot infer completion for an ongoing or freshly finished game missing from the archive",
  async (...games) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ games })));
    const shortGame = identifyGame("https://www.chess.com/game/123");
    await expect(findRecentArchivedGame(shortGame, ["playertwo"], now)).resolves.toBeNull();
  },
);

test.each([[{ ...entry, end_time: null }], [entry, entry]])(
  "rejects an incomplete or ambiguous archive match",
  async (...games) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ games })));
    await expect(findRecentArchivedGame(game, ["playertwo"], now)).rejects.toThrow(/unambiguous/);
  },
);

test("rejects unsafe archive input before fetching", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(findRecentArchivedGame(game, ["player/../other"], now)).rejects.toThrow(/username/);
  expect(fetch).not.toHaveBeenCalled();
});

test("checks the previous UTC month when a game is absent from the current archive", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ games: [entry] }));
  vi.stubGlobal("fetch", fetch);
  await expect(findRecentArchivedGame(game, ["playertwo"], now))
    .resolves.toMatchObject({ pgn: entry.pgn, participants: ["playertwo"] });
  expect(fetch.mock.calls.map(([request]) => request)).toEqual([
    "https://api.chess.com/pub/player/playertwo/games/2025/01",
    "https://api.chess.com/pub/player/playertwo/games/2024/12",
  ]);
});

test("uses distinct lookup names from the URL and matching browser title before saved accounts", () => {
  expect(archivePlayers(game, "Chess: OtherPlayer vs Player-two - 123 - Chess.com", ["PLAYER-TWO", "Saved_Player"]))
    .toEqual(["otherplayer", "player-two"]);
});

test("ignores a title for another game and invalid saved names", () => {
  const shortGame = identifyGame("https://www.chess.com/game/123");
  expect(archivePlayers(shortGame, "Chess: A vs B - 124 - Chess.com", ["bad/../player"])).toEqual([]);
  expect(archivePlayers(shortGame, "Chess: A vs B - 124 - Chess.com", ["Player-one", "PLAYER-ONE"])).toEqual(["player-one"]);
});

test("tries the opponent's current archive before looking in the previous month", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ games: [] }))
    .mockResolvedValueOnce(Response.json({
      games: [{ ...entry, white: { username: "PlayerOne" }, black: { username: "PlayerTwo" } }],
    }));
  vi.stubGlobal("fetch", fetch);
  await expect(findRecentArchivedGame(game, ["playerone", "playertwo"], now))
    .resolves.toMatchObject({ pgn: entry.pgn, participants: ["playerone", "playertwo"] });
  expect(fetch.mock.calls.map(([request]) => request)).toEqual([
    "https://api.chess.com/pub/player/playerone/games/2025/01",
    "https://api.chess.com/pub/player/playertwo/games/2025/01",
  ]);
});

test("keeps daily review pages mapped to the daily archive identity", () => {
  expect(identifyGame("https://www.chess.com/analysis/game/daily/123/review"))
    .toEqual(identifyGame("https://www.chess.com/game/daily/123"));
});

test("accepts the reported game after same-origin navigation and rejects forged cross-origin URLs", () => {
  expect(identifyReportedGame(url, "https://www.chess.com/play/online")).toEqual(identifyGame(url));
  expect(identifyReportedGame(url, "https://www.chessgames.com/perl/chessgame?gid=123")).toBeNull();
});

test.each([
  "https://chess.com.evil.test/game/live/123",
  "https://chess.com.evil.test/game/123",
  "https://www.chess.com/play/online",
  "https://www.chess.com/game/live/",
  "https://www.chess.com/game/123/analysis",
  "https://www.chess.com/live/game/",
  "https://www.chess.com/live/game/123/analysis",
  "https://www.chess.com/analysis/game/live/123/unrecognized",
  "https://www.chessgames.com/perl/chessgame",
  "http://www.chessgames.com/perl/chessgame?gid=123",
])("rejects unsupported page %s", url => expect(identifyGame(url)).toBeNull());
