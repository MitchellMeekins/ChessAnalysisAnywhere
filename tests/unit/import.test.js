import { afterEach, expect, test, vi } from "vitest";
import { importGame } from "../../scripts/lichess.js";

const url = "https://lichess.org/abcdefgh";
const pgn = '[Event "A & B"]\n\n1. e4 e5 1-0';

afterEach(() => vi.unstubAllGlobals());

test("posts the unchanged PGN as form data without credentials", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ id: "abcdefgh", url }));
  vi.stubGlobal("fetch", fetch);
  await expect(importGame(pgn)).resolves.toBe(url);
  expect(fetch).toHaveBeenCalledTimes(1);
  const [endpoint, options] = fetch.mock.calls[0];
  expect(endpoint).toBe("https://lichess.org/api/import");
  expect(options).toMatchObject({ method: "POST", credentials: "omit", redirect: "error" });
  expect(options.body.toString()).toBe(new URLSearchParams({ pgn }).toString());
});

test("opens the game URL from the current Lichess import example", async () => {
  const gameUrl = "https://lichess.org/game/F8KICFJb";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ id: "F8KICFJb", url: gameUrl })));
  await expect(importGame(pgn)).resolves.toBe(gameUrl);
});

test.each([
  [Response.json({ error: "Bad PGN" }, { status: 400 }), /invalid or unsupported/],
  [new Response("down", { status: 503 }), /try again later/i],
  [new Response("unexpected"), /unexpected response/],
  [Response.json({ id: "abcdefgh", url: "https://elsewhere.test/abcdefgh" }), /unexpected game link/],
  [Response.json({ id: "abcdefgh", url: "https://lichess.org/another1" }), /unexpected game link/],
  [Response.json({ id: "abcdefgh", url: "https://lichess.org/game/another1" }), /unexpected game link/],
  [Response.json({ id: "abcdefgh", url: "https://lichess.org.evil.test/game/abcdefgh" }), /unexpected game link/],
  [Response.json({ id: "../bad!!", url: "https://lichess.org/game/../bad!!" }), /unexpected game link/],
])("handles failed or unexpected imports", async (response, error) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  await expect(importGame(pgn)).rejects.toThrow(error);
});

test("handles a network failure", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
  await expect(importGame(pgn)).rejects.toThrow(/did not respond/);
});

test.each([[null, 60_000], ["10", 60_000], ["180", 180_000]])(
  "honors the rate-limit cooldown for Retry-After %s",
  async (retryAfter, delay) => {
    const recordCooldown = vi.fn();
    const headers = retryAfter ? { "Retry-After": retryAfter } : {};
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 429, headers }));
    vi.stubGlobal("fetch", fetch);
    const before = Date.now();
    await expect(importGame(pgn, recordCooldown)).rejects.toThrow(/limiting imports/);
    expect(recordCooldown.mock.calls[0][0]).toBeGreaterThanOrEqual(before + delay);
    expect(fetch).toHaveBeenCalledTimes(1);
  },
);
