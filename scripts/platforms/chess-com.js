import { ExportError } from "../errors.js";
import { identifyGame, validPlayer } from "./game-url.js";
import { fetchService, readJson } from "../http.js";

/** @param {unknown[]} names */
function uniquePlayers(names) {
  return [
    ...new Set(names.filter(validPlayer).map((name) => name.toLowerCase())),
  ];
}

/** @param {GameRef} game @param {unknown} title @param {unknown[]} savedPlayers */
export function archivePlayers(game, title, savedPlayers = []) {
  const titleMatch =
    typeof title === "string"
      ? title.match(
          /^Chess:\s+([a-z0-9_-]+)\s+vs\s+([a-z0-9_-]+)\s+-\s+([1-9]\d*)\s+-\s+Chess\.com$/i,
        )
      : null;
  const titlePlayers =
    titleMatch?.[3] === game.id ? titleMatch.slice(1, 3) : [];
  const namedPlayers = uniquePlayers([game.player, ...titlePlayers]);
  return namedPlayers.length ? namedPlayers : uniquePlayers(savedPlayers);
}

/** @param {GameRef} game @param {string} player @param {string} month */
async function findArchiveEntry(game, player, month) {
  if (
    !validPlayer(player) ||
    typeof month !== "string" ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)
  ) {
    throw new ExportError(
      "A valid Chess.com username and archive month are required.",
    );
  }

  const archive =
    "https://api.chess.com/pub/player/" +
    player.toLowerCase() +
    "/games/" +
    month.replace("-", "/");
  const response = await fetchService(archive, "Chess.com");
  if (response.status === 429) {
    await globalThis.chrome?.storage.local.set({
      archiveCooldown: Date.now() + 60000,
    });
    throw new ExportError("Chess.com is limiting requests. Try again later.");
  }
  if (response.status !== 404 && !response.ok) {
    throw new ExportError(
      "Chess.com could not load this archive. Try again later.",
    );
  }
  const data =
    response.status === 404
      ? { games: [] }
      : await readJson(response, "Chess.com");
  if (!Array.isArray(data?.games))
    throw new ExportError("Chess.com returned an unexpected archive.");

  const matches = data.games.filter(
    (/** @type {{url?:string}} */ entry) =>
      identifyGame(entry?.url)?.key === game.key,
  );
  if (matches.length === 0) return null;
  const [entry] = matches;
  const endTime = entry.end_time;
  if (
    matches.length !== 1 ||
    !Number.isSafeInteger(endTime) ||
    endTime <= 0 ||
    endTime * 1000 > Date.now()
  ) {
    throw new ExportError(
      "Chess.com did not provide an unambiguous completed game.",
    );
  }
  return entry;
}

/** @param {GameRef} game @param {string[]} players */
export async function findRecentArchivedGame(game, players, now = new Date()) {
  const previousMonth = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1),
  );
  for (const date of [now, previousMonth]) {
    const month = date.toISOString().slice(0, 7);
    for (const player of players) {
      const entry = await findArchiveEntry(game, player, month);
      if (entry) {
        const participants = uniquePlayers([
          entry.white?.username,
          entry.black?.username,
        ]);
        return {
          pgn: entry.pgn,
          players: Object.fromEntries(
            [
              ["White", entry.white?.username],
              ["Black", entry.black?.username],
            ].filter(([, name]) => validPlayer(name)),
          ),
          participants: participants.length ? participants : [player],
        };
      }
    }
  }
  return null;
}
