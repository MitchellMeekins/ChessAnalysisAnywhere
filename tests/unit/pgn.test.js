import { expect, test } from "vitest";
import { validateCompletedPgn } from "../../scripts/pgn.js";

test("preserves SAN, ordering, tags, comments, and variations", () => {
  const pgn =
    '[White "Example"]\n[Result "1-0"]\n\n1.e4 {[%clk 0:03:00]} e5 (1...c5) 2. Nf3 $1 Nc6 3. Bb5 1-0';
  expect(validateCompletedPgn(pgn)).toBe(pgn);
});

test.each([
  undefined,
  "",
  "1. e4 e5",
  "1. e4 e5 *",
  "1-0",
  "1. banana 1-0",
  '[Result "1-0"]\n1. e4 0-1',
  "1. e4 1-0\n1. d4 1-0",
  "1. e4 (1. d4 1-0",
  "1. e4 {1-0}",
  '[Result "1-0"]\n1. e4',
])("rejects incomplete or malformed PGN %s", (pgn) => {
  expect(() => validateCompletedPgn(pgn)).toThrow();
});

test.each([
  "1.e5 1-0",
  "1.e4 e5 (1...e4) 1-0",
  "1.e4 () 1-0",
  "1.f3 e5 2.g4 Qh4# 1-0",
  '[White "A"] [White "B"] 1.e4 1-0',
])("rejects contradictory or illegal %s", (pgn) =>
  expect(() => validateCompletedPgn(pgn)).toThrow(),
);
test("preserves generated legal opening pairs", () => {
  for (const a of "abcdefgh")
    for (const b of "abcdefgh") {
      const pgn = "1. " + a + "4 " + b + "5 1/2-1/2";
      expect(validateCompletedPgn(pgn)).toBe(pgn);
    }
});

test("replays a promotion from a declared setup", () => {
  const game = '[SetUp "1"] [FEN "7k/P7/8/8/8/8/8/7K w - - 0 1"] 1.a8=Q+ 1-0';
  expect(validateCompletedPgn(game)).toBe(game);
  expect(() => validateCompletedPgn(game.replace("7k", "9k"))).toThrow();
});
