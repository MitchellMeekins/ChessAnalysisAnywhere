import { identifyApiRequests } from "./request-headers.js";
import { ExportError } from "./errors.js";
import { importGame } from "./lichess.js";
import { validateCompletedPgn } from "./pgn.js";
import { archivePlayers, findRecentArchivedGame } from "./platforms/chess-com.js";
import { identifyGame, identifyReportedGame, validPlayer } from "./platforms/game-url.js";

const popupUrl = chrome.runtime.getURL("popup/popup.html");
let exporting = false;

async function runExport(exportGame) {
  if (exporting) throw new ExportError("An export is already in progress.");
  exporting = true;
  try {
    return await exportGame();
  } finally {
    exporting = false;
  }
}

async function importOnce(key, readPgn) {
  const { lastImport, lichessCooldown } = await chrome.storage.session.get(["lastImport", "lichessCooldown"]);
  if (lastImport?.key === key) return lastImport.url;
  if (lichessCooldown > Date.now()) {
    throw new ExportError("Lichess is limiting imports. Try again after the cooldown.");
  }

  await identifyApiRequests();
  const pgn = await readPgn();
  const url = await importGame(pgn, lichessCooldown => chrome.storage.session.set({ lichessCooldown }));
  await chrome.storage.session.set({ lastImport: { key, url } });
  // The returned link remains available if Chrome cannot open a new tab.
  await chrome.tabs.create({ url }).catch(() => {});
  return url;
}

async function readChessgamesPgn(tabId, key) {
  try {
    const page = await chrome.tabs.sendMessage(tabId, { type: "read-chessgames-pgn" }, { frameId: 0 });
    if (identifyGame(page?.url)?.key === key) return page.pgn;
  } catch {
    throw new ExportError("Reload the Chessgames.com game page and try again.");
  }
  throw new ExportError("The Chessgames.com game page changed before export.");
}

async function readChessComPage(tabId, key) {
  const page = await chrome.tabs.sendMessage(tabId, { type: "check-export-page" }, { frameId: 0 });
  if (identifyGame(page?.url)?.key !== key) {
    throw new ExportError("The game page changed before export.");
  }
  return page;
}

async function exportCompletedGame(request, sender) {
  const fromPopup = sender.url === popupUrl;
  // Chrome can keep the original sender URL after Chess.com's same-document navigation.
  const source = identifyReportedGame(request.pageUrl, sender.url);
  const fromGamePage = sender.frameId === 0 && source !== null;
  const tabId = fromPopup ? request.tabId : sender.tab?.id;
  const expectedKey = fromPopup ? request.key : source?.key;

  if (sender.id !== chrome.runtime.id || (!fromPopup && !fromGamePage) || !Number.isInteger(tabId)) {
    throw new ExportError("This export request did not come from a supported extension view.");
  }
  const tab = fromPopup ? await chrome.tabs.get(tabId) : null;
  const game = fromPopup ? identifyGame(tab.url) : source;
  if (!game || game.key !== expectedKey) {
    throw new ExportError("The game page changed. Open the extension on the game you want to export.");
  }
  const suppliedPlayer = fromPopup && validPlayer(request.player) ? request.player.toLowerCase() : undefined;

  return importOnce(game.key, async () => {
    const archivedGame = game.platform === "chess.com"
      ? await readChessComGame(game, tab ?? await readChessComPage(tabId, game.key), suppliedPlayer)
      : null;
    const pgn = validateCompletedPgn(archivedGame
      ? archivedGame.pgn
      : await readChessgamesPgn(tabId, game.key));
    if (fromPopup && identifyGame((await chrome.tabs.get(tabId)).url)?.key !== game.key) {
      throw new ExportError("The game page changed before export.");
    }
    if (!fromPopup && archivedGame) await readChessComPage(tabId, game.key);
    if (archivedGame) {
      await chrome.storage.local.set(suppliedPlayer
        ? { lastChessComPlayers: archivedGame.participants, chessComPlayer: suppliedPlayer }
        : { lastChessComPlayers: archivedGame.participants });
    }
    return pgn;
  });
}

async function readChessComGame(game, page, suppliedPlayer) {
  const { lastChessComPlayers, chessComPlayer } = await chrome.storage.local.get(["lastChessComPlayers", "chessComPlayer"]);
  const remembered = Array.isArray(lastChessComPlayers) ? lastChessComPlayers.slice(0, 2) : [];
  const players = suppliedPlayer ? [suppliedPlayer] : archivePlayers(game, page.title, [...remembered, chessComPlayer]);
  const onRecord = new URL(page.url).pathname.replace(/\/$/, "") === new URL(game.recordUrl).pathname;
  const gameRecordUrl = onRecord ? undefined : game.recordUrl;
  if (!players.length) {
    throw new ExportError("Chess.com hasn’t identified the players. Use the extension popup to enter either player's username.", {
      allowUsername: true,
      gameRecordUrl,
    });
  }
  const archivedGame = await findRecentArchivedGame(game, players);
  if (archivedGame) return archivedGame;
  const usingFallback = !archivePlayers(game, page.title).length;
  throw new ExportError("Chess.com has not confirmed this game in its recent archives.", {
    allowUsername: usingFallback,
    gameRecordUrl: usingFallback ? gameRecordUrl : undefined,
  });
}

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (request?.type === "is-chess-com-game") {
    respond(sender.id === chrome.runtime.id && sender.frameId === 0 &&
      identifyReportedGame(request.pageUrl, sender.url)?.platform === "chess.com");
    return false;
  }
  if (request?.type !== "export-completed-game") return false;
  runExport(() => exportCompletedGame(request, sender)).then(
    url => respond({ url }),
    error => respond({
      error: error instanceof ExportError ? error.message : "The export could not finish. Check the open tabs before trying again.",
      gameRecordUrl: error instanceof ExportError ? error.gameRecordUrl : undefined,
      allowUsername: error instanceof ExportError && error.allowUsername,
    }),
  );
  return true;
});
