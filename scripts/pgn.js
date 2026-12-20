import { ExportError } from "./errors.js";

const completedResult = /^(1-0|0-1|1\/2-1\/2)$/;
const san = /^(?:O-O(?:-O)?|0-0(?:-0)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[QRBN])?)[+#]?[!?]{0,2}$/;

function invalidPgn() {
  return new ExportError("The source did not provide a valid single-game PGN with moves.");
}

export function validateCompletedPgn(value) {
  if (typeof value !== "string" || value.length > 250_000) throw invalidPgn();
  const pgn = value.trim();
  const tagPattern = /\s*\[([A-Za-z0-9_]+)\s+"((?:[^"\\\r\n]|\\["\\])*)"\s*\]/y;
  let offset = 0;
  let headerResult;
  while (true) {
    tagPattern.lastIndex = offset;
    const tag = tagPattern.exec(pgn);
    if (!tag) break;
    offset = tagPattern.lastIndex;
    if (tag[1] === "Result") {
      if (headerResult !== undefined) throw invalidPgn();
      headerResult = tag[2];
    }
  }

  // Check the single-game envelope and move tokens while preserving the source PGN.
  // Lichess validates board legality and handles annotated variations on import.
  const tokenPattern = /\s+|\{[^}]*\}|;[^\r\n]*|[()]|\d+\.(?:\.\.)?|\$\d+|[^{}\s();\[\]$]+/y;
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
      depth++;
    } else if (token === ")") {
      if (depth === 0) throw invalidPgn();
      depth--;
    } else if (!depth && (completedResult.test(token) || token === "*")) {
      result = token;
    } else if (san.test(token)) {
      if (!depth) hasMove = true;
    } else if (!/^(?:\d+\.(?:\.\.)?|\$\d+)$/.test(token)) {
      throw invalidPgn();
    }
  }

  if (!hasMove || depth || (result && headerResult !== undefined && result !== headerResult)) {
    throw invalidPgn();
  }
  if (!completedResult.test(result ?? "")) {
    throw new ExportError("The PGN does not contain a completed game result.");
  }
  return pgn;
}
