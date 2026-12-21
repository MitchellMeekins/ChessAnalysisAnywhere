import { recordMessage } from "./platforms/optional.js";
import { validMessage } from "./messages.js";
import { identifyApiRequests } from "./request-headers.js";
import { ExportError } from "./errors.js";
import { transfer, manage } from "./journal.js";
import { requests } from "./http.js";

import {
  archivePlayers,
  findRecentArchivedGame,
} from "./platforms/chess-com.js";
import {
  identifyGame,
  identifyReportedGame,
  validPlayer,
} from "./platforms/game-url.js";

const popupUrl = chrome.runtime.getURL("popup/popup.html");
const settingsUrl = chrome.runtime.getURL("popup/settings.html");
const local = chrome.storage.local;
local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
/** @type {{sender?:string,message:string,trace:{coalesced:number},promise:Promise<string|void>}|null} */
let active;

/** @param {Wire} request @param {chrome.runtime.MessageSender} sender */
async function run(request, sender) {
  const popup = sender.url === popupUrl;
  const settings = sender.url === settingsUrl;
  if (!popup && !settings && sender.frameId !== 0)
    throw new ExportError("Invalid sender.");
  if (active) {
    if (
      active.sender === sender.documentId &&
      active.message === JSON.stringify(request)
    ) {
      active.trace.coalesced++;
      return active.promise;
    }
    throw new ExportError("An export is already in progress.");
  }
  const trace = {
    durationMs: 0,
    id: crypto.randomUUID(),
    phase: "lookup",
    cache: "miss",
    coalesced: 0,
    retries: 0,
  };
  const start = performance.now();
  requests.length = 0;
  async function execute() {
    if ((popup || settings) && request.type === "library")
      return manage(request);
    try {
      await identifyApiRequests();
      let source;
      if (popup && request.type === "manual") {
        if (
          typeof request.pgn !== "string" ||
          request.pgn.length > 250000 ||
          identifyGame((await chrome.tabs.get(request.tabId)).url)
        )
          throw new ExportError("Use an authorized PGN outside the game tab.");
        const pgn = request.pgn;
        source = { read: () => ({ pgn }), verify: async () => {} };
      } else if (request.type === "export-completed-game")
        source = await archiveSource(request, sender);
      else throw new ExportError("Unsupported request.");
      const url = await transfer(source, trace, request.saveForReview === true);
      trace.phase = "saved";
      return url;
    } finally {
      trace.durationMs = performance.now() - start;
      if (trace.phase === "lookup") trace.phase = "failed";
      const { events = [] } = await local
        .get("events")
        .catch(() => ({ events: [] }));
      await local
        .set({
          events: [
            { ...trace, requests: [...requests] },
            ...(Array.isArray(events) ? events : []).slice(0, 49),
          ],
        })
        .catch(() => {});
    }
  }
  active = {
    sender: sender.documentId,
    message: JSON.stringify(request),
    trace,
    promise: execute().finally(() => {
      active = null;
    }),
  };
  return active.promise;
}

/** @param {number} tabId @param {string} key */
async function readGamePage(tabId, key) {
  const page = await chrome.tabs.sendMessage(
    tabId,
    { type: "check-export-page" },
    { frameId: 0 },
  );
  if (identifyGame(page?.url)?.key !== key) {
    throw new ExportError("The game page changed before export.");
  }
  return page;
}

/** @param {Wire} request @param {chrome.runtime.MessageSender} sender */
async function archiveSource(request, sender) {
  const fromPopup = sender.url === popupUrl;
  // Chrome can keep the original sender URL after Chess.com's same-document navigation.
  const source = identifyReportedGame(request.pageUrl, sender.url);
  const fromGamePage = sender.frameId === 0 && source !== null;
  const tabId = fromPopup ? request.tabId : sender.tab?.id;
  const expectedKey = fromPopup ? request.key : source?.key;

  if (
    sender.id !== chrome.runtime.id ||
    (!fromPopup && !fromGamePage) ||
    typeof tabId !== "number" ||
    !Number.isInteger(tabId)
  ) {
    throw new ExportError(
      "This export request did not come from a supported extension view.",
    );
  }
  const tab = fromPopup ? await chrome.tabs.get(tabId) : null;
  const game = fromPopup ? identifyGame(tab?.url) : source;
  if (!game || game.key !== expectedKey) {
    throw new ExportError(
      "The game page changed. Open the extension on the game you want to export.",
    );
  }
  const suppliedPlayer =
    fromPopup && validPlayer(request.player)
      ? request.player.toLowerCase()
      : undefined;

  const verify = async () => {
    if (
      fromPopup &&
      identifyGame((await chrome.tabs.get(tabId)).url)?.key !== game.key
    )
      throw new ExportError("The game page changed before export.");
    if (!fromPopup) await readGamePage(tabId, game.key);
  };
  await verify();
  if (!("recordUrl" in game)) {
    return {
      key: game.key,
      verify,
      async read() {
        const record = await chrome.tabs.sendMessage(
          tabId,
          { type: recordMessage },
          { frameId: 0 },
        );
        if (
          identifyGame(record?.url)?.key !== game.key ||
          typeof record.pgn !== "string"
        )
          throw new ExportError("No single PGN found. Reload the game record.");
        return { pgn: record.pgn };
      },
    };
  }
  return {
    key: game.key,
    verify,
    async read() {
      const { archiveCooldown } = await local.get("archiveCooldown");
      if (typeof archiveCooldown === "number" && archiveCooldown > Date.now())
        throw new ExportError(
          "Chess.com is limiting requests. Try again later.",
        );
      const archivedGame = await readChessComGame(
        game,
        tab ?? (await readGamePage(tabId, game.key)),
        suppliedPlayer,
      );
      await verify();
      await local.set({
        lastChessComPlayers: archivedGame.participants,
        ...(suppliedPlayer ? { chessComPlayer: suppliedPlayer } : {}),
      });
      return archivedGame;
    },
  };
}

/** @param {GameRef} game @param {{url:string,title?:string}} page @param {string|undefined} suppliedPlayer */
async function readChessComGame(game, page, suppliedPlayer) {
  const { lastChessComPlayers, chessComPlayer } =
    await chrome.storage.local.get(["lastChessComPlayers", "chessComPlayer"]);
  const remembered = Array.isArray(lastChessComPlayers)
    ? lastChessComPlayers.slice(0, 2)
    : [];
  const players = suppliedPlayer
    ? [suppliedPlayer]
    : archivePlayers(game, page.title, [...remembered, chessComPlayer]);
  const onRecord =
    new URL(page.url).pathname.replace(/\/$/, "") ===
    new URL(game.recordUrl).pathname;
  const gameRecordUrl = onRecord ? undefined : game.recordUrl;
  if (!players.length) {
    throw new ExportError(
      "Chess.com has not identified the players. Use the extension popup to enter either player's username.",
      {
        allowUsername: true,
        gameRecordUrl,
      },
    );
  }
  const archivedGame = await findRecentArchivedGame(game, players);
  if (archivedGame) return archivedGame;
  const usingFallback = !archivePlayers(game, page.title).length;
  throw new ExportError(
    "Chess.com has not confirmed this game in its recent archives.",
    {
      allowUsername: usingFallback,
      gameRecordUrl: usingFallback ? gameRecordUrl : undefined,
    },
  );
}

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  const view =
    sender.url === settingsUrl
      ? "settings"
      : sender.url === popupUrl
        ? "popup"
        : "page";
  if (sender.id !== chrome.runtime.id || !validMessage(request, view))
    return false;
  if (request?.type === "is-supported-game") {
    respond(
      sender.id === chrome.runtime.id &&
        sender.frameId === 0 &&
        identifyReportedGame(request.pageUrl, sender.url) !== null,
    );
    return false;
  }
  if (!["manual", "library", "export-completed-game"].includes(request?.type))
    return false;
  run(request, sender).then(
    (url) => respond({ url }),
    (error) =>
      respond({
        error:
          error instanceof ExportError
            ? error.message
            : "The export could not finish. Check the open tabs before trying again.",
        gameRecordUrl:
          error instanceof ExportError ? error.gameRecordUrl : undefined,
        allowUsername: error instanceof ExportError && error.allowUsername,
      }),
  );
  return true;
});
