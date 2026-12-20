import { test as base, expect, chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const endpoint = "https://lichess.org/api/import";
const lichessGame = "https://lichess.org/game/abcdefgh";
const chessgames = "https://www.chessgames.com/perl/chessgame?gid=1609913";
const pgn = "1. e4 e5 2. Nf3 Nc6 1-0";
const chessgamesFixture = `<main>
  <div id="board" style="width: 300px; height: 300px"></div>
  <div id="game-controls" style="display: flex">
    <button id="prevB">Back</button><button id="nextB">Next</button>
  </div>
  <div id="olga-data" pgn="${pgn}"></div>
</main>`;
const chessCom = "https://www.chess.com/game/live/123?username=player-two";
const archives = "https://api.chess.com/pub/player/player-two/games/";
const archive = archives + new Date().toISOString().slice(0, 7).replace("-", "/");

const test = base.extend({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      args: ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND", `--disable-extensions-except=${root}`, `--load-extension=${root}`],
    });
    try {
      await context.route(/^https?:/, route => route.abort());
      await use(context);
    } finally {
      await context.close();
    }
  },
  worker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker"));
  },
});

async function openPopup(context, worker, gamePage) {
  await gamePage.bringToFront();
  const game = await worker.evaluate(async ({ url, title }) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    // Chromium's toolbar action grants activeTab. A directly navigated popup
    // in automation needs that one tab URL supplied to both extension contexts.
    const getTab = chrome.tabs.get.bind(chrome.tabs);
    chrome.tabs.get = async id => {
      const current = await getTab(id);
      return id === tab.id ? { ...current, url, title } : current;
    };
    return { id: tab.id, url, title };
  }, { url: gamePage.url(), title: await gamePage.title() });
  const popup = await context.newPage();
  await popup.addInitScript(tab => {
    if (location.protocol === "chrome-extension:") chrome.tabs.query = async () => [tab];
  }, game);
  await popup.goto(new URL("/popup/popup.html", worker.url()).href);
  return popup;
}

async function mockLichess(context, fulfillImport) {
  const posts = [];
  await context.route(endpoint, async route => {
    posts.push(route.request().postDataJSON());
    if (fulfillImport) await fulfillImport(route);
    else await route.fulfill({ json: { id: "abcdefgh", url: lichessGame } });
  });
  return posts;
}

test("shows supported game types on an unsupported website", async ({ context, worker, page }) => {
  const url = "https://example.test/";
  await context.route(url, route => route.fulfill({ body: "Unsupported" }));
  await page.goto(url);
  const popup = await openPopup(context, worker, page);
  await expect(popup.getByRole("status")).toContainText("Open a Chess.com");
  await expect(popup.getByRole("button", { name: "Import to Lichess" })).toBeHidden();
});

test("exports from the Chessgames page without moving the board or controls", async ({ context, worker, page }) => {
  await worker.evaluate(() => {
    const createTab = chrome.tabs.create.bind(chrome.tabs);
    chrome.tabs.create = async options => {
      globalThis.openedGameUrl = options.url;
      return createTab({ url: "about:blank" });
    };
  });
  const posts = await mockLichess(context);
  await context.route(chessgames, route => route.fulfill({
    contentType: "text/html",
    body: chessgamesFixture,
  }));
  await page.goto(chessgames);
  const button = page.getByRole("button", { name: "Lichess Analysis" });
  await expect(button).toBeVisible();
  const widget = page.locator(".chess-analysis-anywhere");
  await expect(widget).toHaveCSS("position", "fixed");
  const layout = await widget.evaluate(control => {
    const siteLayout = () => ["#board", "#game-controls", "#prevB", "#nextB"]
      .map(selector => document.querySelector(selector).getBoundingClientRect().toJSON());
    const visible = siteLayout();
    control.style.display = "none";
    const hidden = siteLayout();
    control.style.removeProperty("display");
    return { visible, hidden };
  });
  expect(layout.visible).toEqual(layout.hidden);
  const originalButtonBox = await button.boundingBox();
  const openGame = context.waitForEvent("page");
  await button.click();
  await openGame;
  expect(await worker.evaluate(() => globalThis.openedGameUrl)).toBe(lichessGame);
  await expect(page.getByRole("link", { name: "Open imported game" })).toHaveAttribute("href", lichessGame);
  expect(await button.boundingBox()).toEqual(originalButtonBox);
  await button.click();
  await expect(page.getByRole("link", { name: "Open imported game" })).toBeVisible();
  expect(posts).toEqual([{ pgn }]);
});

test("imports a Chessgames game from the popup using the documented Lichess game URL", async ({ context, worker, page }) => {
  const posts = await mockLichess(context);
  await context.route(chessgames, route => route.fulfill({ contentType: "text/html", body: chessgamesFixture }));
  await page.goto(chessgames);
  const popup = await openPopup(context, worker, page);
  await expect(popup.getByLabel("Chess.com username")).toBeHidden();
  await popup.getByRole("button", { name: "Import to Lichess" }).click();
  await expect(popup.getByRole("status")).toHaveText("Game imported.");
  await expect(popup.getByRole("link", { name: "Open imported game" })).toHaveAttribute("href", lichessGame);
  expect(posts).toEqual([{ pgn }]);
});

test("imports the exact archived game from one in-page click and deduplicates requests", async ({ context, worker, page }) => {
  let finishImport;
  const pending = new Promise(resolve => { finishImport = resolve; });
  const posts = await mockLichess(context, async route => {
    await pending;
    await route.fulfill({ json: { id: "abcdefgh", url: lichessGame } });
  });
  await context.route(chessCom, route => route.fulfill({ body: "Completed game" }));
  await context.route(archive, route => route.fulfill({
    json: { games: [
      { url: "https://www.chess.com/game/live/124", end_time: 1735689600, pgn: "1. d4 0-1" },
      { url: chessCom, end_time: 1735689600, pgn },
    ] },
  }));
  await page.goto(chessCom);
  const popup = await openPopup(context, worker, page);
  const button = page.getByRole("button", { name: "Import to Lichess" });
  try {
    await button.click();
    await expect.poll(() => posts.length).toBe(1);
    await expect(button).toBeDisabled();
    const duplicate = await popup.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      return chrome.runtime.sendMessage({ type: "export-completed-game", key: "chess.com/live/123", tabId: tab.id });
    });
    expect(duplicate.error).toContain("already in progress");
  } finally {
    finishImport();
  }
  await expect(page.getByRole("link", { name: "Open imported game" })).toHaveAttribute("href", lichessGame);
  await button.click();
  await expect(page.getByRole("link", { name: "Open imported game" })).toBeVisible();
  expect(posts).toEqual([{ pgn }]);
});

for (const pageState of ["ongoing", "recently completed"]) {
  test("blocks export for a " + pageState + " game missing from the archive", async ({ context, page }) => {
    const posts = await mockLichess(context);
    await context.route(chessCom, route => route.fulfill({ body: pageState }));
    await context.route(archives + "**", route => route.fulfill({ json: { games: [] } }));
    await page.goto(chessCom);
    await page.getByRole("button", { name: "Import to Lichess" }).click();
    await expect(page.getByRole("status")).toContainText("has not confirmed this game");
    expect(posts).toEqual([]);
  });
}

test("reports a Lichess rate limit and blocks immediate resubmission", async ({ context, page }) => {
  const posts = await mockLichess(context, route => route.fulfill({ status: 429 }));
  await context.route(chessgames, route => route.fulfill({
    contentType: "text/html",
    body: '<button id="prevB">Back</button><div id="olga-data" pgn="' + pgn + '"></div>',
  }));
  await page.goto(chessgames);
  const button = page.getByRole("button", { name: "Lichess Analysis" });
  await button.click();
  await expect(page.getByRole("status")).toContainText("Wait at least one minute");
  await button.click();
  await expect(page.getByRole("status")).toContainText("after the cooldown");
  expect(posts).toEqual([{ pgn }]);
});

test("rejects a Chessgames record with malformed PGN before submitting", async ({ context, page }) => {
  const posts = await mockLichess(context);
  await context.route(chessgames, route => route.fulfill({
    contentType: "text/html",
    body: '<button id="prevB">Back</button><div id="olga-data" pgn="1. invalid 1-0"></div>',
  }));
  await page.goto(chessgames);
  await page.getByRole("button", { name: "Lichess Analysis" }).click();
  await expect(page.getByRole("status")).toContainText("valid single-game PGN");
  expect(posts).toEqual([]);
});

for (const path of ["/game/123", "/live/game/123?move=0", "/analysis/game/live/123/review"]) {
  test("exports " + path + " from the popup and page button without typing a username", async ({ context, worker, page }) => {
    const posts = await mockLichess(context);
    const url = "https://www.chess.com" + path;
    const nextGame = url.replace("/123", "/124");
    await context.route(url, route => route.fulfill({
      contentType: "text/html",
      body: "<title>Chess: Player-two vs Opponent - 123 - Chess.com</title><p>Completed game</p>",
    }));
    await context.route(nextGame, route => route.fulfill({ body: "Another completed game" }));
    await context.route("https://api.chess.com/pub/player/opponent/games/**", route => route.fulfill({ json: { games: [] } }));
    await context.route(archive, route => route.fulfill({
      json: { games: [
        { url: chessCom, end_time: 1735689600, pgn, white: { username: "Opponent" }, black: { username: "Player-two" } },
        { url: chessCom.replace("/123?", "/124?"), end_time: 1735689600, pgn: "1. d4 d5 0-1" },
      ] },
    }));
    await page.goto(url);
    const button = page.getByRole("button", { name: "Import to Lichess" });
    await expect(button).toBeVisible();
    const popup = await openPopup(context, worker, page);
    await expect(popup.getByRole("textbox")).toHaveCount(0);
    await popup.getByRole("button", { name: "Import to Lichess" }).click();
    await expect(popup.getByRole("link", { name: "Open imported game" })).toHaveAttribute("href", lichessGame);
    expect(await worker.evaluate(() => chrome.storage.local.get("lastChessComPlayers")))
      .toEqual({ lastChessComPlayers: ["opponent", "player-two"] });
    await page.goto(nextGame);
    await button.click();
    await expect(page.getByRole("link", { name: "Open imported game" })).toHaveAttribute("href", lichessGame);
    expect(posts).toEqual([{ pgn }, { pgn: "1. d4 d5 0-1" }]);
  });
}

test("offers a username fallback only when there is no public lookup hint", async ({ context, worker, page }) => {
  const posts = await mockLichess(context);
  const url = "https://www.chess.com/game/123";
  let archiveRequests = 0;
  await context.route("https://api.chess.com/**", route => {
    archiveRequests++;
    return route.abort();
  });
  await context.route(url, route => route.fulfill({ body: "Generic Chess.com game" }));
  await page.goto(url);
  await page.getByRole("button", { name: "Import to Lichess" }).click();
  await expect(page.getByRole("link", { name: "Open Chess.com game record" }))
    .toHaveAttribute("href", "https://www.chess.com/game/live/123");
  const popup = await openPopup(context, worker, page);
  await popup.getByRole("button", { name: "Import to Lichess" }).click();
  await expect(popup.getByRole("link", { name: "Open Chess.com game record" }))
    .toHaveAttribute("href", "https://www.chess.com/game/live/123");
  expect(posts).toEqual([]);
  expect(archiveRequests).toBe(0);
  await context.route(archive, route => route.fulfill({
    json: { games: [{ url: chessCom, end_time: 1735689600, pgn }] },
  }));
  await popup.getByLabel("Chess.com username").fill("player-two");
  await popup.getByRole("button", { name: "Import to Lichess" }).click();
  await expect(popup.getByRole("link", { name: "Open imported game" })).toHaveAttribute("href", lichessGame);
  expect(posts).toEqual([{ pgn }]);
});

test("does not POST the old game after the game tab navigates during lookup", async ({ context, page }) => {
  const posts = await mockLichess(context);
  const nextGame = chessCom.replace("/123?", "/124?");
  let finishLookup;
  const lookup = new Promise(resolve => { finishLookup = resolve; });
  await context.route(archive, async route => {
    await lookup;
    await route.fulfill({ json: { games: [{ url: chessCom, end_time: 1735689600, pgn }] } });
  });
  await context.route(chessCom, route => route.fulfill({ body: "Completed game" }));
  await page.goto(chessCom);
  const button = page.getByRole("button", { name: "Import to Lichess" });
  try {
    await button.click();
    await expect(button).toBeDisabled();
    await page.evaluate(url => history.pushState({}, "", url), nextGame);
  } finally {
    finishLookup();
  }
  await expect(page.getByRole("status")).toContainText("game page changed before export");
  expect(posts).toEqual([]);
});

test("exports a game after Chess.com navigates from the play page", async ({ context, page }) => {
  const posts = await mockLichess(context);
  const playUrl = "https://www.chess.com/play/online";
  await context.route(playUrl, route => route.fulfill({ body: "Play" }));
  await context.route(archive, route => route.fulfill({
    json: { games: [{ url: chessCom, end_time: 1735689600, pgn }] },
  }));
  await page.goto(playUrl);
  const button = page.getByRole("button", { name: "Import to Lichess" });
  await expect(button).toBeHidden();
  await page.evaluate(() => {
    history.pushState({}, "", "/game/123");
    document.title = "Chess: Player-two vs Opponent - 123 - Chess.com";
  });
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.getByRole("link", { name: "Open imported game" })).toBeVisible();
  expect(posts).toEqual([{ pgn }]);
  await page.evaluate(url => history.pushState({}, "", url), playUrl);
  await expect(button).toBeHidden();
});
