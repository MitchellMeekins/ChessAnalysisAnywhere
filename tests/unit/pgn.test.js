import { expect, test } from "vitest";
import { validateCompletedPgn } from "../../scripts/pgn.js";

test("preserves SAN, ordering, tags, comments, and variations", () => {
  const pgn = '[White "Example"]\n[Result "1-0"]\n\n1.e4 {[%clk 0:03:00]} e5 (1...c5) 2. Nf3 $1 Nc6 3. Bb5 1-0';
  expect(validateCompletedPgn(pgn)).toBe(pgn);
});

test.each([
  undefined, "", "1. e4 e5", '1. e4 e5 *', "1-0",
  "1. banana 1-0", '[Result "1-0"]\n1. e4 0-1',
  "1. e4 1-0\n1. d4 1-0", "1. e4 (1. d4 1-0",
  '1. e4 {1-0}', '[Result "1-0"]\n1. e4',
])("rejects incomplete or malformed PGN %s", pgn => {
  expect(() => validateCompletedPgn(pgn)).toThrow();
});
