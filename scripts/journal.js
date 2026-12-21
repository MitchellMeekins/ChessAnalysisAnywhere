import { identifyGame } from "./platforms/game-url.js";
import { ExportError } from "./errors.js";
import { importGame } from "./lichess.js";
import { parseGame } from "./pgn.js";
import { safeLink } from "./review.js";

const local = chrome.storage.local;
const reviewLimit = 100;
const receiptLimit = 200;
const uncertain =
  "Import status unknown. Check Lichess before forgetting this attempt in Settings. Retrying could publish a duplicate.";
/**
 * @typedef {{key?:string,read:()=>Promise<{pgn:string,players?:Record<string,string>}>|{pgn:string,players?:Record<string,string>},verify:()=>Promise<void>}} GameSource
 * @param {GameSource} source
 * @param {Record<string,unknown>} trace
 * @param {boolean} [saveForReview]
 */
export async function transfer(source, trace, saveForReview = false) {
  /** @type {Library} */
  const { records = [], lichessCooldown = 0 } = await local.get([
    "records",
    "lichessCooldown",
  ]);
  /** @type {{lastImport?:{key:string,url:string},lichessCooldown?:number}} */
  const legacy = await chrome.storage.session.get([
    "lastImport",
    "lichessCooldown",
  ]);
  function ensureReviewSpace() {
    if (records.filter((record) => record.queued).length >= reviewLimit)
      throw new ExportError(
        "Remove a game from your review list to make room.",
      );
  }
  /** @param {Receipt} record */
  async function reopen(record) {
    if (!safeLink(record.url)) throw new ExportError(uncertain);
    trace.cache = "hit";
    if (saveForReview && !record.queued) {
      ensureReviewSpace();
      record.queued = Date.now();
      await local.set({ records });
    }
    if (!saveForReview)
      await chrome.tabs.create({ url: record.url }).catch(() => {});
    return record.url;
  }
  const existing = source.key && records.find((r) => r.key === source.key);
  if (
    existing &&
    (existing.state === "pending" ||
      existing.queued ||
      Date.now() - existing.created < 30 * 86400000)
  )
    return reopen(existing);
  const legacyUrl =
    source.key && legacy.lastImport?.key === source.key
      ? legacy.lastImport.url
      : undefined;
  if (!saveForReview && safeLink(legacyUrl)) {
    trace.cache = "hit";
    await chrome.tabs.create({ url: legacyUrl }).catch(() => {});
    return legacyUrl;
  }
  if (
    !safeLink(legacyUrl) &&
    Math.max(lichessCooldown, legacy.lichessCooldown ?? 0) > Date.now()
  )
    throw new ExportError(
      "Lichess is limiting imports. Try again after the cooldown.",
    );
  const { pgn: raw, players } = await source.read();
  const start = performance.now();
  const { pgn, metadata, link } = parseGame(raw);
  // The source adapter verifies the selected record. A PGN Link may be a
  // share or analysis URL with no parseable ID, so only reject a known mismatch.
  const linkedGame = identifyGame(link);
  if (source.key && linkedGame && linkedGame.key !== source.key)
    throw new ExportError(
      "Game link conflicts with the selected archive entry.",
    );
  for (const color of ["White", "Black"]) {
    const expected = players?.[color];
    if (
      expected &&
      metadata[color] &&
      expected.toLowerCase() !== metadata[color].toLowerCase()
    )
      throw new ExportError("Player names conflict with the archive.");
    if (expected && !metadata[color]) metadata[color] = expected;
  }
  trace.parseMs = performance.now() - start;
  const id = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pgn)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  if (existing && existing.id !== id)
    throw new ExportError(
      "The archived game changed. Check the game on its source site and the earlier import on Lichess.",
    );
  const duplicate = records.find((r) => r.id === id);
  if (duplicate) return reopen(duplicate);
  if (saveForReview) ensureReviewSpace();
  // Keep explicit choices and unresolved writes. Reclaim the oldest ordinary
  // receipt when the cache is full so regular imports don't fill the review list.
  const retained = records.slice();
  if (records.length >= receiptLimit) {
    const oldest = retained.findLastIndex(
      (entry) => entry.state === "saved" && !entry.queued,
    );
    if (oldest < 0)
      throw new ExportError(
        "Resolve unconfirmed imports in Settings or remove a game from your review list.",
      );
    retained.splice(oldest, 1);
  }
  await source.verify();
  /** @type {Receipt} */
  const record = {
    id,
    key: source.key ?? "manual",
    metadata,
    state: "pending",
    created: Date.now(),
  };
  if (safeLink(legacyUrl)) {
    trace.cache = "hit";
    await local.set({
      records: [
        { ...record, state: "saved", url: legacyUrl, queued: Date.now() },
        ...retained,
      ],
    });
    return legacyUrl;
  }
  await local.set({ records: [record, ...retained] });
  trace.phase = "posting";
  let limited = false;
  try {
    record.url = await importGame(pgn, async (lichessCooldown) => {
      await local.set({ lichessCooldown });
      limited = true;
    });
    record.state = "saved";
    if (saveForReview) record.queued = Date.now();
    await local.set({ records: [record, ...retained] });
  } catch (error) {
    if (
      limited ||
      (error instanceof Error && "rejected" in error && error.rejected)
    ) {
      await local.set({ records });
      trace.phase = limited ? "limited" : "rejected";
      throw error;
    }
    trace.phase = "unknown";
    throw new ExportError(uncertain);
  }
  if (!safeLink(record.url)) throw new ExportError(uncertain);
  if (!saveForReview)
    await chrome.tabs.create({ url: record.url }).catch(() => {});
  return record.url;
}

/** @param {{action?:string,id?:string}} request */
export async function manage({ action, id }) {
  /** @type {Library} */
  const { records = [] } = await local.get("records");
  if (action === "clear") {
    await local.remove([
      "records",
      "lastChessComPlayers",
      "chessComPlayer",
      "publicConsent",
      "events",
    ]);
    await chrome.storage.session.remove("lastImport");
    return;
  }
  const item = records.find((r) => r.id === id);
  if (!item) throw new ExportError("Refresh the library.");
  if (action === "forget" && item.state === "pending") {
    await local.set({ records: records.filter((record) => record !== item) });
  } else if (action === "remove" && item.queued) {
    delete item.queued;
    await local.set({ records });
  }
}
