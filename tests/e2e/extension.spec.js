import { test as base, expect, chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";

const root =
  process.env.EXTENSION_ROOT ||
  fileURLToPath(new URL("../..", import.meta.url));
const endpoint = "https://lichess.org/api/import";
const lichessGame = "https://lichess.org/game/abcdefgh";
const chessgames = "https://www.chessgames.com/perl/chessgame?gid=1609913";
const pgn = "1. e4 e5 2. Nf3 Nc6 1-0";
const chessCom = "https://www.chess.com/game/live/123?username=player-two";
const archives = "https://api.chess.com/pub/player/player-two/games/";
const archive =
  archives + new Date().toISOString().slice(0, 7).replace("-", "/");

const test = base.extend({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      args: [
        "--no-proxy-server",
        "--host-resolver-rules=MAP * ~NOTFOUND",
        `--disable-extensions-except=${root}`,
        `--load-extension=${root}`,
      ],
    });
    try {
      await context.route(/^https?:/, (route) => route.abort());
      await use(context);
    } finally {
      await context.close();
    }
  },
  worker: async ({ context }, use) => {
    await use(
      context.serviceWorkers()[0] ??
        (await context.waitForEvent("serviceworker")),
    );
  },
});

async function openPopup(context, worker, gamePage) {
  await gamePage.bringToFront();
  const game = await worker.evaluate(
    async ({ url, title }) => {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      // Chromium's toolbar action grants activeTab. A directly navigated popup
      // in automation needs that one tab URL supplied to both extension contexts.
      const getTab = chrome.tabs.get.bind(chrome.tabs);
      chrome.tabs.get = async (id) => {
        const current = await getTab(id);
        return id === tab.id ? { ...current, url, title } : current;
      };
      return { id: tab.id, url, title };
    },
    { url: gamePage.url(), title: await gamePage.title() },
  );
  const popup = await context.newPage();
  await popup.addInitScript((tab) => {
    if (location.protocol === "chrome-extension:")
      chrome.tabs.query = async () => [tab];
  }, game);
  await popup.goto(new URL("/popup/popup.html", worker.url()).href);
  return popup;
}

async function mockLichess(context, fulfillImport) {
  const posts = [];
  await context.route(endpoint, async (route) => {
    posts.push(route.request().postDataJSON());
    if (fulfillImport) await fulfillImport(route);
    else await route.fulfill({ json: { id: "abcdefgh", url: lichessGame } });
  });
  return posts;
}

test("shows supported game types on an unsupported website", async ({
  context,
  worker,
  page,
}) => {
  const url = "https://example.test/";
  await context.route(url, (route) => route.fulfill({ body: "Unsupported" }));
  await page.goto(url);
  const popup = await openPopup(context, worker, page);
  await expect(popup.locator("#import-help")).toContainText(
    "Open a completed Chess.com",
  );
  await expect(
    popup.getByRole("button", { name: "Import to Lichess" }),
  ).toBeHidden();
});

test("imports the exact archived game from one in-page click and deduplicates requests", async ({
  context,
  worker,
  page,
}) => {
  let finishImport;
  const pending = new Promise((resolve) => {
    finishImport = resolve;
  });
  const posts = await mockLichess(context, async (route) => {
    await pending;
    await route.fulfill({ json: { id: "abcdefgh", url: lichessGame } });
  });
  await context.route(chessCom, (route) =>
    route.fulfill({ body: "Completed game" }),
  );
  await context.route(archive, (route) =>
    route.fulfill({
      json: {
        games: [
          {
            url: "https://www.chess.com/game/live/124",
            end_time: 1735689600,
            pgn: "1. d4 0-1",
          },
          { url: chessCom, end_time: 1735689600, pgn },
        ],
      },
    }),
  );
  await page.goto(chessCom);
  const popup = await openPopup(context, worker, page);
  const button = page.getByRole("button", { name: "Import to Lichess" });
  try {
    await button.click();
    await expect.poll(() => posts.length).toBe(1);
    await expect(button).toBeDisabled();
    const duplicate = await popup.evaluate(async () => {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      return chrome.runtime.sendMessage({
        type: "export-completed-game",
        key: "chess.com/live/123",
        tabId: tab.id,
      });
    });
    expect(duplicate.error).toContain("already in progress");
  } finally {
    finishImport();
  }
  await expect(
    page.getByRole("link", { name: "Open imported game" }),
  ).toHaveAttribute("href", lichessGame);
  await button.click();
  await expect(
    page.getByRole("link", { name: "Open imported game" }),
  ).toBeVisible();
  expect(posts).toEqual([{ pgn }]);
});

for (const pageState of ["ongoing", "recently completed"]) {
  test(
    "blocks export for a " + pageState + " game missing from the archive",
    async ({ context, page }) => {
      const posts = await mockLichess(context);
      await context.route(chessCom, (route) =>
        route.fulfill({ body: pageState }),
      );
      await context.route(archives + "**", (route) =>
        route.fulfill({ json: { games: [] } }),
      );
      await page.goto(chessCom);
      await page.getByRole("button", { name: "Import to Lichess" }).click();
      await expect(page.getByRole("status")).toContainText(
        "If it just ended, it may take a few minutes",
      );
      await expect(
        page.getByRole("button", { name: "Try automatically" }),
      ).toBeVisible();
      expect(posts).toEqual([]);
    },
  );
}

for (const path of [
  "/game/123",
  "/game/live/123?move=0",
  "/live/game/123?move=0",
  "/analysis/game/live/123/review",
]) {
  test(
    "exports " +
      path +
      " from the popup and page button without typing a username",
    async ({ context, worker, page }) => {
      const posts = await mockLichess(context);
      const url = "https://www.chess.com" + path;
      const nextGame = url.replace("/123", "/124");
      const archivedPgn = '[Link "https://www.chess.com/a/example"]\n' + pgn;
      await context.route(url, (route) =>
        route.fulfill({
          contentType: "text/html",
          body: "<title>Chess: Player-two vs Opponent - 123 - Chess.com</title><p>Completed game</p>",
        }),
      );
      await context.route(nextGame, (route) =>
        route.fulfill({ body: "Another completed game" }),
      );
      await context.route(
        "https://api.chess.com/pub/player/opponent/games/**",
        (route) => route.fulfill({ json: { games: [] } }),
      );
      await context.route(archive, (route) =>
        route.fulfill({
          json: {
            games: [
              {
                url: chessCom,
                end_time: 1735689600,
                pgn: archivedPgn,
                white: { username: "Opponent" },
                black: { username: "Player-two" },
              },
              {
                url: chessCom.replace("/123?", "/124?"),
                end_time: 1735689600,
                pgn: "1. d4 d5 0-1",
              },
            ],
          },
        }),
      );
      await page.goto(url);
      const button = page.getByRole("button", { name: "Import to Lichess" });
      await expect(button).toHaveAccessibleDescription(
        "Imports are public on Lichess",
      );
      const popup = await openPopup(context, worker, page);
      await expect(popup.getByRole("textbox")).toHaveCount(0);
      await popup.getByRole("button", { name: "Import to Lichess" }).click();
      await expect(
        popup.getByRole("link", { name: "Open imported game" }),
      ).toHaveAttribute("href", lichessGame);
      expect(
        await worker.evaluate(() =>
          chrome.storage.local.get("lastChessComPlayers"),
        ),
      ).toEqual({ lastChessComPlayers: ["opponent", "player-two"] });
      await page.goto(nextGame);
      await button.click();
      await expect(
        page.getByRole("link", { name: "Open imported game" }),
      ).toHaveAttribute("href", lichessGame);
      expect(posts).toEqual([{ pgn: archivedPgn }, { pgn: "1. d4 d5 0-1" }]);
    },
  );
}

test("offers a username fallback only when there is no public lookup hint", async ({
  context,
  worker,
  page,
}) => {
  const posts = await mockLichess(context);
  const url = "https://www.chess.com/game/123";
  let archiveRequests = 0;
  await context.route("https://api.chess.com/**", (route) => {
    archiveRequests++;
    return route.abort();
  });
  await context.route(url, (route) =>
    route.fulfill({ body: "Generic Chess.com game" }),
  );
  await page.goto(url);
  await page.getByRole("button", { name: "Import to Lichess" }).click();
  await expect(
    page.getByRole("link", { name: "Open Chess.com game record" }),
  ).toHaveAttribute("href", "https://www.chess.com/game/live/123");
  const popup = await openPopup(context, worker, page);
  await popup.getByRole("button", { name: "Import to Lichess" }).click();
  await expect(
    popup.getByRole("link", { name: "Open Chess.com game record" }),
  ).toHaveAttribute("href", "https://www.chess.com/game/live/123");
  expect(posts).toEqual([]);
  expect(archiveRequests).toBe(0);
  await context.route(archive, (route) =>
    route.fulfill({
      json: { games: [{ url: chessCom, end_time: 1735689600, pgn }] },
    }),
  );
  await popup.getByLabel("Username of either player").fill("player-two");
  await popup.getByRole("button", { name: "Import to Lichess" }).click();
  await expect(
    popup.getByRole("link", { name: "Open imported game" }),
  ).toHaveAttribute("href", lichessGame);
  expect(posts).toEqual([{ pgn }]);
});

test("does not POST the old game after the game tab navigates during lookup", async ({
  context,
  page,
}) => {
  const posts = await mockLichess(context);
  const nextGame = chessCom.replace("/123?", "/124?");
  let finishLookup;
  const lookup = new Promise((resolve) => {
    finishLookup = resolve;
  });
  await context.route(archive, async (route) => {
    await lookup;
    await route.fulfill({
      json: { games: [{ url: chessCom, end_time: 1735689600, pgn }] },
    });
  });
  await context.route(chessCom, (route) =>
    route.fulfill({ body: "Completed game" }),
  );
  await page.goto(chessCom);
  const button = page.getByRole("button", { name: "Import to Lichess" });
  try {
    await button.click();
    await expect(button).toBeDisabled();
    await page.evaluate((url) => history.pushState({}, "", url), nextGame);
  } finally {
    finishLookup();
  }
  await expect(page.getByRole("status")).toContainText(
    "game page changed before export",
  );
  expect(posts).toEqual([]);
});

test("exports a game after Chess.com navigates from the play page", async ({
  context,
  page,
}) => {
  const posts = await mockLichess(context);
  const playUrl = "https://www.chess.com/play/online";
  await context.route(playUrl, (route) => route.fulfill({ body: "Play" }));
  await context.route(archive, (route) =>
    route.fulfill({
      json: { games: [{ url: chessCom, end_time: 1735689600, pgn }] },
    }),
  );
  await page.goto(playUrl);
  const button = page.getByRole("button", { name: "Import to Lichess" });
  await expect(button).toBeHidden();
  await page.evaluate(() => {
    history.pushState({}, "", "/game/123");
    document.title = "Chess: Player-two vs Opponent - 123 - Chess.com";
  });
  await expect(button).toBeVisible();
  await button.click();
  await expect(
    page.getByRole("link", { name: "Open imported game" }),
  ).toBeVisible();
  expect(posts).toEqual([{ pgn }]);
  await page.evaluate((url) => history.pushState({}, "", url), playUrl);
  await expect(button).toBeHidden();
});

async function manualPopup(context, worker, page) {
  const manualUrl = process.env.EXTENSION_ROOT
    ? chessgames
    : "https://example.test/";
  await context.route(manualUrl, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<div id="olga-data" pgn="1.e4 1-0"></div>',
    }),
  );
  await page.goto(manualUrl);
  await expect(page.locator(".chess-analysis-anywhere")).toHaveCount(0);
  const popup = await openPopup(context, worker, page);
  await popup.locator("#manual summary").click();
  await popup.locator("textarea").fill(pgn);
  return popup;
}

test("review list is opt-in and saving an import reuses the existing link", async ({
  context,
  worker,
  page,
}) => {
  await worker.evaluate(() =>
    chrome.storage.local.set({ publicConsent: false }),
  );
  const posts = await mockLichess(context);
  const popup = await manualPopup(context, worker, page);
  const annotated =
    '[White "Jun"]\n[Black "Lee"]\n[Opening "Sicilian Defense"]\n\n1.e4 {[%clk 0:05:00]} c5 (1...e5) 1-0';
  await popup.locator("textarea").fill(annotated);
  await expect(popup.locator("#manual-notice")).toContainText(
    "Anyone can view",
  );
  await expect(popup.getByRole("checkbox")).toHaveCount(0);
  expect(posts).toHaveLength(0);
  await popup.locator("#send").click();
  await expect(popup.locator("#game-link")).toBeVisible();
  await popup.locator("#library > summary").click();
  await expect(popup.locator("article")).toHaveCount(0);
  const tabs = context.pages().length;
  await popup
    .getByRole("button", { name: "Import & save", exact: true })
    .click();
  await expect(popup.getByRole("link", { name: "Jun vs Lee" })).toBeVisible();
  expect(context.pages()).toHaveLength(tabs);
  await popup.reload();
  await popup.locator("#library > summary").click();
  await expect(popup.getByRole("link", { name: "Jun vs Lee" })).toHaveAttribute(
    "href",
    lichessGame,
  );
  await popup
    .getByRole("button", { name: "Remove Jun vs Lee from review list" })
    .click();
  await expect(popup.locator("article")).toHaveCount(0);
  await popup.locator("#manual summary").click();
  await popup.locator("textarea").fill(annotated);
  await popup.locator("#send").click();
  await expect(popup.locator("#game-link")).toBeVisible();
  await expect(popup.locator("article")).toHaveCount(0);
  expect(posts).toEqual([{ pgn: annotated }]);
});

for (const code of [429, 503, 400]) {
  test(
    "manual import handles HTTP " + code,
    async ({ context, worker, page }) => {
      const posts = await mockLichess(context, (route) =>
        route.fulfill({ status: code }),
      );
      const popup = await manualPopup(context, worker, page);
      const message =
        code === 429 ? "limiting" : code === 400 ? "invalid" : "unknown";
      for (let attempt = 0; attempt < 2; attempt++) {
        await popup.locator("#send").click();
        await expect(popup.locator("#status")).toContainText(message);
      }
      expect(posts.length).toBe(code === 400 ? 2 : 1);
    },
  );
}

test("interrupted write survives a worker restart", async ({
  context,
  worker,
  page,
}) => {
  const posts = await mockLichess(context, (route) => route.abort());
  const popup = await manualPopup(context, worker, page);
  await popup.locator("#send").click();
  await expect(popup.locator("#status")).toContainText("unknown");
  const session = await context.newCDPSession(page);
  const { targetInfos } = await session.send("Target.getTargets");
  const target = targetInfos.find(
    (t) => t.type === "service_worker" && t.url === worker.url(),
  );
  await session.send("Target.closeTarget", { targetId: target.targetId });
  await popup.locator("#send").click();
  await expect(popup.locator("#status")).toContainText("unknown");
  expect(posts.length).toBe(1);
  const settings = await context.newPage();
  await settings.goto(new URL("/popup/settings.html", worker.url()).href);
  await expect(
    settings.getByRole("heading", { name: "Unconfirmed imports" }),
  ).toBeVisible();
  settings.once("dialog", (dialog) => dialog.accept());
  await settings.getByRole("button", { name: "Forget attempt" }).click();
  await expect(
    settings.getByRole("heading", { name: "Unconfirmed imports" }),
  ).toBeHidden();
  expect(posts).toHaveLength(1);
});

if (!process.env.EXTENSION_ROOT) {
  for (const mode of ["page", "popup", "unfinished", "ambiguous"]) {
    test(
      "Chessgames local adapter " + mode,
      async ({ context, worker, page }) => {
        const posts = await mockLichess(context);
        const record =
          '<div id="olga-data" pgn="' +
          (mode === "unfinished" ? "1.e4 *" : pgn) +
          '"></div>';
        await context.route(chessgames, (r) =>
          r.fulfill({
            contentType: "text/html",
            body: record.repeat(mode === "ambiguous" ? 2 : 1),
          }),
        );
        await page.goto(chessgames);
        const view =
          mode === "popup" ? await openPopup(context, worker, page) : page;
        const button = view.getByRole("button", { name: "Import to Lichess" });
        await button.click();
        if (mode === "unfinished" || mode === "ambiguous") {
          await expect(
            view.locator(
              mode === "popup"
                ? "#status"
                : ".chess-analysis-anywhere [role=status]",
            ),
          ).toContainText(mode === "unfinished" ? "completed" : "single PGN");
          expect(posts).toHaveLength(0);
          return;
        }
        await expect(view.getByText("Open imported game")).toBeVisible();
        await button.click();
        await expect(button).toBeEnabled();
        expect(posts).toEqual([{ pgn }]);
      },
    );
  }
}

test("restores queued receipts across Chromium restarts without network writes", async ({}, info) => {
  const profile = info.outputPath("synthetic-profile");
  const open = async () => {
    const context = await chromium.launchPersistentContext(profile, {
      channel: "chromium",
      headless: true,
      args: [
        "--host-resolver-rules=MAP * ~NOTFOUND",
        "--disable-extensions-except=" + root,
        "--load-extension=" + root,
      ],
    });
    await context.route(/^https?:/, (r) => r.abort());
    return context;
  };
  let context = await open();
  try {
    const sw =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    await sw.evaluate(() =>
      chrome.storage.local.set({
        chessComPlayer: "legacy",
        records: [
          {
            id: "a".repeat(64),
            key: "manual",
            metadata: { White: "Jun", Result: "1-0" },
            url: "https://lichess.org/abcdefgh",
            queued: 1,
            state: "saved",
            created: 1,
          },
        ],
      }),
    );
    const url = new URL("/popup/popup.html", sw.url()).href;
    await context.close();
    context = await open();
    await context.route("https://lichess.org/abcdefgh", (route) =>
      route.fulfill({ body: "Imported game" }),
    );
    const posts = await mockLichess(context);
    const popup = await context.newPage();
    await popup.goto(url);
    await popup.locator("#library > summary").click();
    const saved = popup.getByRole("link", { name: "Jun vs Black" });
    const reviewed = context.waitForEvent("page");
    await saved.click();
    await expect(await reviewed).toHaveURL("https://lichess.org/abcdefgh");
    await expect(saved).toBeVisible();
    expect(
      await popup.evaluate(
        async () =>
          (await chrome.storage.local.get("chessComPlayer")).chessComPlayer,
      ),
    ).toBe("legacy");
    expect(posts).toEqual([]);
  } finally {
    await context.close();
  }
});

test("finds saved games by plain text and keeps local data controls in Settings", async ({
  context,
  worker,
  page,
}) => {
  await worker.evaluate(() =>
    chrome.storage.local.set({
      events: [{ phase: "saved" }],
      records: [
        {
          id: "a".repeat(64),
          key: "manual",
          metadata: {
            White: "Ada",
            Opening: "Sicilian Defense",
            Result: "1-0",
          },
          url: "https://lichess.org/abcdefgh",
          queued: 1,
        },
        {
          id: "b".repeat(64),
          key: "manual",
          metadata: { White: "Lee", Opening: "French Defense", Result: "0-1" },
          url: "https://lichess.org/abcdefgi",
          queued: 2,
        },
      ],
    }),
  );
  const popup = await openPopup(context, worker, page);
  await popup.getByText("Review list (2)", { exact: true }).click();
  await expect(popup.getByText("Local diagnostics")).toHaveCount(0);
  await expect(
    popup.getByRole("button", { name: "Clear local data" }),
  ).toHaveCount(0);
  await popup
    .getByRole("searchbox", { name: "Find a game" })
    .fill("ada sicilian");
  await expect(popup.locator("article")).toHaveCount(1);
  await expect(popup.getByRole("link", { name: "Ada vs Black" })).toBeVisible();

  const settingsOpened = context.waitForEvent("page");
  await popup.getByRole("link", { name: "Settings" }).click();
  const settings = await settingsOpened;
  await settings.getByText("Local diagnostics", { exact: true }).click();
  await expect(settings.locator("pre")).toContainText("saved");
  settings.once("dialog", (dialog) => dialog.accept());
  await settings.getByRole("button", { name: "Clear local data" }).click();
  await expect(settings.getByRole("status")).toHaveText("Local data cleared.");
  await expect(settings.locator("pre")).toHaveText(
    "No import activity recorded.",
  );
  await expect(popup.locator("article")).toHaveCount(0);
});

test("in-page Import & save verifies the game without opening a new tab", async ({
  context,
  worker,
  page,
}) => {
  const posts = await mockLichess(context);
  await context.route(chessCom, (route) =>
    route.fulfill({ body: "Completed game" }),
  );
  await context.route(archive, (route) =>
    route.fulfill({
      json: { games: [{ url: chessCom, end_time: 1735689600, pgn }] },
    }),
  );
  await page.goto(chessCom);
  const open = page.getByRole("button", {
    name: "Import to Lichess",
    exact: true,
  });
  const save = page.getByRole("button", { name: "Import & save", exact: true });
  await expect(save).toBeVisible();
  const first = await open.boundingBox();
  const second = await save.boundingBox();
  expect(first?.y).toBe(second?.y);
  expect(first?.height).toBe(second?.height);
  const tabs = context.pages().length;
  await save.click();
  await expect(page.getByRole("status")).toContainText("review list");
  expect(context.pages()).toHaveLength(tabs);
  const popup = await openPopup(context, worker, page);
  await popup.locator("#library > summary").click();
  await expect(
    popup.getByRole("link", { name: "Chess.com game" }),
  ).toHaveAttribute("href", lichessGame);
  expect(posts).toEqual([{ pgn }]);
});

// Chromium permits short alarms for unpacked extensions. Exercise the actual
// listener without making tests wait for production's minute-long interval.
async function triggerArchiveCheck(worker) {
  await worker.evaluate(() =>
    chrome.alarms.create("chess-com-archive", { when: Date.now() + 100 }),
  );
}

test("automatic archive checks open the exact completed game after a worker restart", async ({
  context,
  worker,
  page,
}) => {
  const posts = await mockLichess(context);
  let ready = false;
  let lookups = 0;
  await context.route(chessCom, (route) =>
    route.fulfill({ body: "Recently completed game" }),
  );
  await context.route(archives + "**", (route) => {
    lookups++;
    const games = [
      { url: chessCom.replace("/123?", "/999?"), end_time: 1735689600, pgn },
    ];
    if (ready) games.push({ url: chessCom, end_time: 1735689600, pgn });
    return route.fulfill({ json: { games } });
  });
  await context.route(lichessGame, (route) =>
    route.fulfill({ body: "Imported game" }),
  );
  await page.goto(chessCom);
  const popup = await openPopup(context, worker, page);
  await popup.getByRole("button", { name: "Import to Lichess" }).click();
  await popup.getByRole("button", { name: "Try automatically" }).click();
  await expect(popup.locator("#status")).toContainText("15 minutes");
  await popup.close();

  const initialLookups = lookups;
  const session = await context.newCDPSession(page);
  const { targetInfos } = await session.send("Target.getTargets");
  const target = targetInfos.find(
    (entry) => entry.type === "service_worker" && entry.url === worker.url(),
  );
  await session.send("Target.closeTarget", { targetId: target.targetId });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Cancel automatic checks" }),
  ).toBeVisible();
  const priorEvents = await worker.evaluate(
    async () => (await chrome.storage.local.get("events")).events.length,
  );

  await triggerArchiveCheck(worker);
  await expect.poll(() => lookups).toBe(initialLookups + 2);
  await expect
    .poll(() =>
      worker.evaluate(
        async () => (await chrome.storage.local.get("events")).events.length,
      ),
    )
    .toBeGreaterThan(priorEvents);
  expect(posts).toEqual([]);
  await expect(
    page.getByRole("button", { name: "Cancel automatic checks" }),
  ).toBeVisible();

  ready = true;
  const opened = context.waitForEvent("page");
  await triggerArchiveCheck(worker);
  await expect(await opened).toHaveURL(lichessGame);
  await expect(
    page.getByRole("link", { name: "Open imported game" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Cancel automatic checks" }),
  ).toBeHidden();
  await triggerArchiveCheck(worker);
  await expect
    .poll(() =>
      worker.evaluate(() =>
        chrome.alarms.get("chess-com-archive").then(Boolean),
      ),
    )
    .toBe(false);
  expect(posts).toEqual([{ pgn }]);
});

for (const ending of ["cancel", "navigate", "save", "expire"]) {
  test(
    "automatic archive checks handle " + ending,
    async ({ context, page, worker }) => {
      const posts = await mockLichess(context);
      let ready = false;
      await context.route(chessCom, (route) =>
        route.fulfill({ body: "Recently completed game" }),
      );
      await context.route(archives + "**", (route) =>
        route.fulfill({
          json: {
            games: ready ? [{ url: chessCom, end_time: 1735689600, pgn }] : [],
          },
        }),
      );
      await page.goto(chessCom);
      await page
        .getByRole("button", {
          name: ending === "save" ? "Import & save" : "Import to Lichess",
          exact: true,
        })
        .click();
      await page.getByRole("button", { name: "Try automatically" }).click();
      await expect(page.getByRole("status")).toContainText("15 minutes");
      if (ending === "cancel") {
        await page
          .getByRole("button", { name: "Cancel automatic checks" })
          .click();
        await expect(page.getByRole("status")).toContainText("canceled");
      } else if (ending === "navigate") {
        await page.evaluate(() =>
          history.pushState({}, "", "/game/live/124?username=player-two"),
        );
        await expect(
          page.getByRole("button", { name: "Cancel automatic checks" }),
        ).toBeHidden();
      } else if (ending === "expire") {
        await worker.evaluate(async () => {
          const { archiveWatch } =
            await chrome.storage.session.get("archiveWatch");
          await chrome.storage.session.set({
            archiveWatch: { ...archiveWatch, expiresAt: Date.now() - 1 },
          });
        });
      }
      ready = true;
      await triggerArchiveCheck(worker);
      await expect
        .poll(async () =>
          worker.evaluate(async () =>
            Boolean(
              (await chrome.storage.session.get("archiveWatch")).archiveWatch,
            ),
          ),
        )
        .toBe(false);
      const { archiveNotice } = await worker.evaluate(() =>
        chrome.storage.session.get("archiveNotice"),
      );
      if (ending === "save") {
        await expect(page.getByRole("status")).toContainText(
          "Added to your review list",
        );
        const popup = await openPopup(context, worker, page);
        await popup.getByText("Review list (1)").click();
        await expect(
          popup.getByRole("link", { name: "Chess.com game" }),
        ).toHaveAttribute("href", lichessGame);
        expect(posts).toEqual([{ pgn }]);
        expect(context.pages().some((tab) => tab.url() === lichessGame)).toBe(
          false,
        );
      } else {
        expect(posts).toEqual([]);
        if (ending === "navigate")
          expect(archiveNotice.message).toContain("closed or changed");
        if (ending === "expire")
          expect(archiveNotice.message).toContain(
            "Try importing it again later",
          );
      }
    },
  );
}

test("canceling a check while the archive is loading prevents the upload", async ({
  context,
  page,
  worker,
}) => {
  const posts = await mockLichess(context);
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  let checking = false;
  let held = false;
  await context.route(chessCom, (route) =>
    route.fulfill({ body: "Recently completed game" }),
  );
  await context.route(archives + "**", async (route) => {
    if (checking) {
      held = true;
      await pending;
    }
    await route.fulfill({
      json: {
        games: checking ? [{ url: chessCom, end_time: 1735689600, pgn }] : [],
      },
    });
  });
  await page.goto(chessCom);
  await page.getByRole("button", { name: "Import to Lichess" }).click();
  await page.getByRole("button", { name: "Try automatically" }).click();
  await expect(page.getByRole("status")).toContainText("15 minutes");
  checking = true;
  try {
    await triggerArchiveCheck(worker);
    await expect.poll(() => held).toBe(true);
    await page.getByRole("button", { name: "Cancel automatic checks" }).click();
    await expect(page.getByRole("status")).toContainText("canceled");
  } finally {
    release();
  }
  await expect
    .poll(() =>
      worker.evaluate(async () => {
        const { events } = await chrome.storage.local.get("events");
        return events?.[0]?.requests?.length ?? 0;
      }),
    )
    .toBe(1);
  expect(posts).toEqual([]);
});
