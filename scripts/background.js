import { recordMessage } from "./platforms/optional.js";
import { validMessage } from "./messages.js";
import { identifyApiRequests } from "./request-headers.js";
import {
  ArchivePendingError,
  ArchiveRateLimitError,
  ExportError,
} from "./errors.js";
import {
  archiveAlarm,
  archiveNotice,
  cancelArchiveWatch,
  checkArchiveWatch,
  completeArchiveWatch,
  resetArchiveWatch,
  startArchiveWatch,
  verifyArchiveWatch,
} from "./archive-watch.js";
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
/** @typedef {{durationMs:number,id:string,phase:string,cache:string,coalesced:number,retries:number}} Trace */
/** @type {{sender?:string,message:string,trace:Trace,promise:Promise<string|void|ArchiveNotice>}|null} */
let active;

/** @param {Wire} request @param {chrome.runtime.MessageSender} sender */
async function run(request, sender) {
  const popup = sender.url === popupUrl;
  const settings = sender.url === settingsUrl;
  if (!popup && !settings && sender.frameId !== 0)
    throw new ExportError("Invalid sender.");
  if (
    request.type === "export-completed-game" &&
    request.archiveAction === "cancel"
  ) {
    const source = await archiveSource(request, sender);
    if (source.chessCom) return cancelArchiveWatch(source.chessCom);
    return;
  }
  return serialize(
    sender.documentId,
    JSON.stringify(request),
    async (trace) => {
      if ((popup || settings) && request.type === "library") {
        if (request.action === "clear") await resetArchiveWatch();
        return manage(request);
      }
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
      } else if (request.type === "export-completed-game") {
        source = await archiveSource(request, sender);
      } else throw new ExportError("Unsupported request.");
      const saveForReview = request.saveForReview === true;
      const target = "chessCom" in source ? source.chessCom : undefined;
      if (request.archiveAction) {
        if (!target)
          throw new ExportError(
            "Automatic checks are available for Chess.com games.",
          );
        if (request.archiveAction === "cancel")
          return cancelArchiveWatch(target);
        const lookup = await target.lookup();
        if (!lookup.players.length || lookup.usingFallback)
          throw new ExportError(
            "Enter either player’s Chess.com username before starting automatic checks.",
            { allowUsername: true },
          );
        return startArchiveWatch({
          tabId: target.tabId,
          key: target.key,
          game: target.game,
          players: lookup.players,
          saveForReview,
        });
      }
      await identifyApiRequests();
      const url = await transfer(source, trace, saveForReview);
      if (target)
        await completeArchiveWatch(target, url, saveForReview).catch(() => {});
      trace.phase = "saved";
      return url;
    },
    request.type !== "library" && !request.archiveAction,
  );
}

/** @param {string|undefined} sender @param {string} message @param {(trace:Trace)=>Promise<string|void|ArchiveNotice>} execute @param {boolean} [recordDiagnostics] */
function serialize(sender, message, execute, recordDiagnostics = true) {
  if (active) {
    if (active.sender === sender && active.message === message) {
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
  async function task() {
    try {
      return await execute(trace);
    } finally {
      if (recordDiagnostics) await saveTrace();
    }
  }
  async function saveTrace() {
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
  active = {
    sender,
    message,
    trace,
    promise: task().finally(() => {
      active = null;
    }),
  };
  return active.promise;
}

chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name !== archiveAlarm || active) return;
  serialize(undefined, archiveAlarm, async (trace) => {
    await checkArchiveWatch(async (watch) => {
      const verify = async () => {
        if (watch.expiresAt <= Date.now())
          throw new ExportError("The wait for this game expired.");
        await readGamePage(watch.tabId, watch.key).catch(() => {
          throw new ExportError("The original game tab was closed or changed.");
        });
        await verifyArchiveWatch(watch);
      };
      await verify();
      await identifyApiRequests();
      const url = await transfer(
        {
          key: watch.key,
          verify,
          async read() {
            const archived = await readArchivedGame(watch.game, watch.players);
            if (!archived) throw new ArchivePendingError();
            return archived;
          },
        },
        trace,
        watch.saveForReview,
      );
      trace.phase = "saved";
      return url;
    });
  }).catch(() => {});
});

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
  const lookup = async () =>
    chessComLookup(
      game,
      tab ?? (await readGamePage(tabId, game.key)),
      suppliedPlayer,
    );
  return {
    chessCom: { tabId, key: game.key, game, lookup },
    key: game.key,
    verify,
    async read() {
      const { players, usingFallback, gameRecordUrl } = await lookup();
      if (!players.length) {
        throw new ExportError(
          "Enter either player’s Chess.com username in the extension popup so it can find the public archive.",
          { allowUsername: true, gameRecordUrl },
        );
      }
      const archivedGame = await readArchivedGame(game, players);
      if (!archivedGame)
        throw new ArchivePendingError({
          allowUsername: usingFallback,
          gameRecordUrl: usingFallback ? gameRecordUrl : undefined,
        });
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
async function chessComLookup(game, page, suppliedPlayer) {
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
  return {
    players,
    gameRecordUrl,
    usingFallback: !suppliedPlayer && !archivePlayers(game, page.title).length,
  };
}

/** @param {GameRef} game @param {string[]} players */
async function readArchivedGame(game, players) {
  const { archiveCooldown } = await local.get("archiveCooldown");
  if (typeof archiveCooldown === "number" && archiveCooldown > Date.now())
    throw new ArchiveRateLimitError();
  return findRecentArchivedGame(game, players);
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
    const game = identifyReportedGame(request.pageUrl, sender.url);
    const tabId = sender.tab?.id;
    if (sender.frameId !== 0 || typeof tabId !== "number" || !game) {
      respond({ supported: false });
      return false;
    }
    archiveNotice({ tabId, key: game.key }).then(
      (watch) => respond({ supported: true, watch }),
      () => respond({ supported: true }),
    );
    return true;
  }
  if (!["manual", "library", "export-completed-game"].includes(request?.type))
    return false;
  run(request, sender).then(
    (result) =>
      respond(typeof result === "string" ? { url: result } : { watch: result }),
    (error) =>
      respond({
        error:
          error instanceof ExportError
            ? error.message
            : "The export could not finish. Check the open tabs before trying again.",
        gameRecordUrl:
          error instanceof ExportError ? error.gameRecordUrl : undefined,
        allowUsername: error instanceof ExportError && error.allowUsername,
        retryAvailable:
          error instanceof ArchivePendingError && !error.allowUsername,
      }),
  );
  return true;
});
