import { matches, safeLink } from "../scripts/review.js";
import { identifyGame } from "../scripts/platforms/game-url.js";

/** @template {HTMLElement} T @param {string} selector @param {{new():T}} [ctor] @returns {T} */
function select(selector, ctor) {
  const node = document.querySelector(selector);
  if (!(node instanceof (ctor ?? HTMLElement)))
    throw Error("Missing control " + selector);
  return /** @type {T} */ (node);
}
const gameForm = select("#game-form", HTMLFormElement);
const manualForm = select("#manual-form", HTMLFormElement);
const playerSetting = select("#player-setting");
const player = select("#player", HTMLInputElement);
const status = select("#status");
const gameLink = select("#game-link", HTMLAnchorElement);
const local = chrome.storage.local;
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const game = identifyGame(tab?.url);
const retryButton = select("#archive-retry", HTMLButtonElement);
/** @type {object|undefined} */
let retryRequest;
/** @type {ArchiveNotice|undefined} */
let archiveWatch;

/** @param {ArchiveNotice|undefined} watch */
function showWatch(watch) {
  if (!watch || watch.tabId !== tab?.id || watch.key !== game?.key) return;
  archiveWatch = watch;
  retryRequest = undefined;
  status.textContent = watch.message;
  retryButton.hidden = !watch.waiting;
  retryButton.textContent = "Cancel automatic checks";
  gameLink.hidden = !safeLink(watch.url);
  if (safeLink(watch.url)) {
    gameLink.href = watch.url;
    gameLink.textContent = "Open imported game";
  }
}

retryButton.onclick = async () => {
  retryButton.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage(
      archiveWatch?.waiting
        ? {
            type: "export-completed-game",
            tabId: tab?.id,
            key: game?.key,
            archiveAction: "cancel",
          }
        : { ...retryRequest, archiveAction: "start" },
    );
    if (result.watch) showWatch(result.watch);
    else if (result.error) status.textContent = result.error;
  } catch {
    status.textContent = "Could not update automatic checks. Try again.";
  } finally {
    retryButton.disabled = false;
  }
};
if (game?.platform === "chess.com") {
  chrome.storage.session.onChanged.addListener((changes) => {
    if (!changes.archiveNotice) return;
    const watch = /** @type {ArchiveNotice|undefined} */ (
      changes.archiveNotice.newValue
    );
    if (watch) showWatch(watch);
    else if (archiveWatch?.waiting) {
      archiveWatch = undefined;
      retryButton.hidden = true;
      status.textContent = "";
    }
  });
  const { archiveNotice } = await chrome.storage.session.get("archiveNotice");
  showWatch(/** @type {ArchiveNotice|undefined} */ (archiveNotice));
}

gameForm.hidden = !game;
select("#manual").hidden = !!game;
select("#import-help").hidden = !!game;

/** @param {HTMLFormElement} form @param {() => object} request */
function handleImport(form, request) {
  const buttons = Array.from(form.querySelectorAll("button"));
  let importing = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (importing) return;
    importing = true;
    for (const button of buttons) button.disabled = true;
    const saveForReview =
      event.submitter instanceof HTMLButtonElement &&
      event.submitter.value === "save";
    gameLink.hidden = true;
    status.textContent = "Checking game…";
    try {
      const message = { ...request(), saveForReview };
      const result = await chrome.runtime.sendMessage(message);
      if (result.retryAvailable && !archiveWatch?.waiting) {
        retryRequest = message;
        retryButton.hidden = false;
        retryButton.textContent = "Try automatically";
      } else if (!archiveWatch?.waiting) {
        retryButton.hidden = true;
      }
      status.textContent =
        result.error ??
        (saveForReview
          ? "Added to your review list."
          : "Game ready on Lichess.");
      if (result.url && saveForReview)
        select("#library", HTMLDetailsElement).open = true;
      if (result.allowUsername && playerSetting.hidden) {
        playerSetting.hidden = false;
        player.required = true;
        player.focus();
      }
      if ((result.url && !saveForReview) || result.gameRecordUrl) {
        gameLink.href = result.url ?? result.gameRecordUrl;
        gameLink.textContent = result.url
          ? "Open imported game"
          : "Open Chess.com game record";
        gameLink.hidden = false;
      }
    } catch {
      status.textContent =
        "Could not finish. Check your open tabs before trying again.";
    } finally {
      importing = false;
      for (const button of buttons) button.disabled = false;
    }
  });
}

if (game)
  handleImport(gameForm, () => ({
    type: "export-completed-game",
    tabId: tab.id,
    key: game.key,
    player: playerSetting.hidden ? undefined : player.value,
  }));
handleImport(manualForm, () => ({
  type: "manual",
  tabId: tab?.id,
  pgn: select("textarea", HTMLTextAreaElement).value,
}));

const search = select("#search", HTMLInputElement);
const results = select("#results");
const libraryStatus = select("#library-status");

/** @param {string} id */
async function removeFromReview(id) {
  libraryStatus.textContent = "";
  try {
    const result = await chrome.runtime.sendMessage({
      type: "library",
      action: "remove",
      id,
    });
    if (result.error) libraryStatus.textContent = result.error;
  } catch {
    libraryStatus.textContent = "Could not update the review list. Try again.";
  }
}

/** @template {keyof HTMLElementTagNameMap} K @param {K} type @param {string} text */
function element(type, text) {
  const node = document.createElement(type);
  node.textContent = text;
  return node;
}

/** @type {Receipt[]} */
let records = [];
function render() {
  select("#search-label").hidden = records.length < 2 && !search.value;
  select("#library summary").textContent =
    "Review list" + (records.length ? " (" + records.length + ")" : "");
  results.replaceChildren();
  for (const { id, key, metadata, url } of records) {
    const source = key.startsWith("chess.com/")
      ? "Chess.com"
      : key === "manual"
        ? "PGN"
        : "Game record";
    if (!matches({ ...metadata, source }, search.value)) continue;
    const row = element("article", "");
    if (!safeLink(url)) continue;
    const title =
      metadata.White || metadata.Black
        ? (metadata.White ?? "White") + " vs " + (metadata.Black ?? "Black")
        : source + " game";
    const link = element("a", title);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const details = element("div", "");
    details.append(link);
    details.append(
      element(
        "small",
        [metadata.Result, metadata.Opening, metadata.Date, source]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    const remove = element("button", "Remove");
    remove.className = "secondary";
    remove.setAttribute("aria-label", "Remove " + title + " from review list");
    remove.onclick = () => removeFromReview(id);
    row.append(details, remove);
    results.append(row);
  }
  if (!results.childElementCount)
    results.append(
      element(
        "p",
        records.length
          ? "No games match this search."
          : "Choose Import & save to add a game here.",
      ),
    );
}

async function refresh() {
  /** @type {Library} */
  const saved = await local.get("records");
  records = (saved.records ?? [])
    .filter((record) => record.queued && safeLink(record.url))
    .sort((a, b) => (a.queued ?? 0) - (b.queued ?? 0));
  render();
}
search.oninput = render;
local.onChanged.addListener((changes) => {
  if (changes.records) refresh();
});
await refresh();
