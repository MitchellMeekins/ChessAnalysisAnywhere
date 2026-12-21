import {
  ArchivePendingError,
  ArchiveRateLimitError,
  ExportError,
} from "./errors.js";

export const archiveAlarm = "chess-com-archive";
const session = chrome.storage.session;
const waitingMessage =
  "Checking Chess.com about once a minute for up to 15 minutes. Keep this tab on the game.";

/** @param {ArchiveTarget} target */
export async function archiveNotice(target) {
  /** @type {{archiveNotice?: ArchiveNotice}} */
  const { archiveNotice: notice } = await session.get("archiveNotice");
  return notice?.tabId === target.tabId && notice.key === target.key
    ? notice
    : undefined;
}

/** @param {ArchiveTarget} target @param {{waiting:boolean,message:string,url?:string}} update */
async function announce({ tabId, key }, update) {
  const notice = { tabId, key, ...update };
  await session.set({ archiveNotice: notice });
  await chrome.tabs
    .sendMessage(tabId, { type: "archive-watch-update" }, { frameId: 0 })
    .catch(() => {});
  return notice;
}

/** @param {ArchiveTarget} target @param {{message:string,url?:string}} update */
async function finish(target, update) {
  await session.remove("archiveWatch");
  await chrome.alarms.clear(archiveAlarm);
  return announce(target, { waiting: false, ...update });
}

/** @param {ArchiveTarget} target */
async function current(target) {
  /** @type {{archiveWatch?: ArchiveWatch}} */
  const { archiveWatch: watch } = await session.get("archiveWatch");
  return watch?.tabId === target.tabId && watch.key === target.key
    ? watch
    : undefined;
}

/** @param {Omit<ArchiveWatch,"expiresAt">} job */
export async function startArchiveWatch(job) {
  /** @type {{archiveWatch?: ArchiveWatch}} */
  const { archiveWatch: active } = await session.get("archiveWatch");
  if (active && active.expiresAt > Date.now() && !(await current(job))) {
    throw new ExportError(
      "Another game is already being checked. Cancel it from that game or wait for it to finish.",
    );
  }
  // Session storage survives worker suspension. A repeating alarm allows the
  // next check to recover if the worker stops partway through this check.
  if (!active || active.expiresAt <= Date.now()) {
    await chrome.alarms.create(archiveAlarm, { periodInMinutes: 1 });
    await session.set({
      archiveWatch: { ...job, expiresAt: Date.now() + 15 * 60_000 },
    });
  } else if (!(await chrome.alarms.get(archiveAlarm))) {
    await chrome.alarms.create(archiveAlarm, { periodInMinutes: 1 });
  }
  const saveForReview =
    active && active.expiresAt > Date.now()
      ? active.saveForReview
      : job.saveForReview;
  const outcome = saveForReview
    ? "The game will be added to your review list once confirmed."
    : "The game will open on Lichess once confirmed.";
  return announce(job, {
    waiting: true,
    message: waitingMessage + " " + outcome,
  });
}

/** @param {ArchiveTarget} target */
export async function cancelArchiveWatch(target) {
  if (await current(target))
    return finish(target, { message: "Automatic archive checks canceled." });
  return archiveNotice(target);
}

/** @param {ArchiveTarget} target */
export async function verifyArchiveWatch(target) {
  if (!(await current(target)))
    throw new ExportError("Automatic archive checks canceled.");
}

/** @param {ArchiveTarget} target @param {string} url @param {boolean} saved */
export async function completeArchiveWatch(target, url, saved) {
  if (await current(target)) {
    await finish(target, {
      message: saved ? "Added to your review list." : "Game ready on Lichess.",
      url: saved ? undefined : url,
    });
  }
}

export async function resetArchiveWatch() {
  /** @type {{archiveNotice?: ArchiveNotice}} */
  const { archiveNotice: oldNotice } = await session.get("archiveNotice");
  await session.remove(["archiveWatch", "archiveNotice"]);
  await chrome.alarms.clear(archiveAlarm);
  if (oldNotice)
    await chrome.tabs
      .sendMessage(
        oldNotice.tabId,
        { type: "archive-watch-update" },
        { frameId: 0 },
      )
      .catch(() => {});
}

/** @param {(watch:ArchiveWatch)=>Promise<string>} importReadyGame */
export async function checkArchiveWatch(importReadyGame) {
  /** @type {{archiveWatch?: ArchiveWatch}} */
  const { archiveWatch: watch } = await session.get("archiveWatch");
  if (!watch) {
    await chrome.alarms.clear(archiveAlarm);
    return;
  }
  if (watch.expiresAt <= Date.now()) {
    await finish(watch, {
      message:
        "Chess.com still hasn’t confirmed this game. Try importing it again later.",
    });
    return;
  }

  try {
    const url = await importReadyGame(watch);
    await completeArchiveWatch(watch, url, watch.saveForReview);
  } catch (error) {
    if (
      error instanceof ArchivePendingError ||
      error instanceof ArchiveRateLimitError
    )
      return;
    if (!(await current(watch))) return;
    const message =
      error instanceof ExportError
        ? error.message
        : "Try importing the game again from its game tab.";
    await finish(watch, { message: "Automatic checks stopped. " + message });
  }
}
