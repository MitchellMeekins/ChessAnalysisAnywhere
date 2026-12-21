import { Chess } from "../vendor/chess.js";
import { ExportError } from "./errors.js";

const completedResult = /^(1-0|0-1|1\/2-1\/2)$/;
const san =
  /^(?:O-O(?:-O)?|0-0(?:-0)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[QRBN])?)[+#]?[!?]{0,2}$/;

function invalidPgn() {
  return new ExportError(
    "The source did not provide a valid single-game PGN with moves.",
  );
}

/** @param {unknown} value */
export function parseGame(value) {
  if (typeof value !== "string" || value.length > 250_000) throw invalidPgn();
  const pgn = value.trim();
  const tagPattern = /\s*\[([A-Za-z0-9_]+)\s+"((?:[^"\\\r\n]|\\["\\])*)"\s*\]/y;
  let offset = 0;
  let headerResult;
  const tags = Object.create(null);
  while (true) {
    tagPattern.lastIndex = offset;
    const tag = tagPattern.exec(pgn);
    if (!tag) break;
    offset = tagPattern.lastIndex;
    if (tag[1] in tags || tag[2].length > 2048) throw invalidPgn();
    tags[tag[1]] = tag[2];
    if (tag[1] === "Result") headerResult = tag[2];
  }

  if (
    (tags.FEN !== undefined &&
      (tags.SetUp !== "1" ||
        tags.FEN.length > 100 ||
        tags.FEN.split(" ").length !== 6)) ||
    (tags.SetUp !== undefined && !["0", "1"].includes(tags.SetUp)) ||
    (tags.SetUp === "1" && !tags.FEN) ||
    (tags.Variant && tags.Variant !== "Standard")
  )
    throw invalidPgn();
  let board;
  try {
    board = new Chess(tags.FEN);
  } catch {
    throw invalidPgn();
  }
  /** @type {string|undefined} */
  let previous;
  /** @type {{board:Chess,previous:string}[]} */
  const stack = [];
  let count = 0;
  const tokenPattern =
    /\s+|\{[^}]*\}|;[^\r\n]*|[()]|\d+\.(?:\.\.)?|\$\d+|[^{}\s();[\]$]+/y;
  let depth = 0;
  let hasMove = false;
  let result;
  while (offset < pgn.length) {
    tokenPattern.lastIndex = offset;
    const token = tokenPattern.exec(pgn)?.[0];
    if (!token) throw invalidPgn();
    offset = tokenPattern.lastIndex;
    if (/^[\s{;]/.test(token)) continue;
    if (result) throw invalidPgn();
    if (token === "(") {
      if (!hasMove) throw invalidPgn();
      if (!previous || depth >= 16) throw invalidPgn();
      stack.push({ board, previous });
      board = new Chess(previous);
      previous = undefined;
      depth++;
    } else if (token === ")") {
      if (depth === 0) throw invalidPgn();
      if (!previous) throw invalidPgn();
      const parent = stack.pop();
      if (!parent) throw invalidPgn();
      ({ board, previous } = parent);
      depth--;
    } else if (!depth && (completedResult.test(token) || token === "*")) {
      result = token;
    } else if (san.test(token)) {
      if (++count > 2048 || board.isCheckmate() || board.isStalemate())
        throw invalidPgn();
      previous = board.fen();
      try {
        const move = token.replace(/[!?]+$/, "").replaceAll("0", "O");
        const actual = board.move(move, { strict: true });
        if (actual.san !== move) throw invalidPgn();
      } catch {
        throw invalidPgn();
      }
      if (!depth) hasMove = true;
    } else if (!/^(?:\d+\.(?:\.\.)?|\$\d+)$/.test(token)) {
      throw invalidPgn();
    }
  }

  if (
    !hasMove ||
    depth ||
    (result && headerResult !== undefined && result !== headerResult)
  ) {
    throw invalidPgn();
  }
  if (!result || !completedResult.test(result)) {
    throw new ExportError("The PGN does not contain a completed game result.");
  }
  if (
    (board.isCheckmate() &&
      result !== (board.turn() === "w" ? "0-1" : "1-0")) ||
    (board.isStalemate() && result !== "1/2-1/2")
  )
    throw invalidPgn();
  /** @type {Record<string,string>} */
  const metadata = { Result: result };
  for (const field of [
    "White",
    "Black",
    "Date",
    "Opening",
    "ECO",
    "TimeControl",
  ])
    if (tags[field] && tags[field] !== "?")
      metadata[field] = tags[field].slice(0, 128);
  return { pgn, metadata, link: tags.Link };
}
/** @param {unknown} value */
export function validateCompletedPgn(value) {
  return parseGame(value).pgn;
}
