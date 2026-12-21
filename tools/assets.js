import { chromium } from "@playwright/test";
const root = process.cwd();
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  args: ["--disable-extensions-except=" + root, "--load-extension=" + root],
  viewport: { width: 1280, height: 800 },
  colorScheme: "light",
});
try {
  await context.route(/^https?:/, (route) => route.abort());
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  const page = await context.newPage();
  const mark =
    '<svg width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#124438"/><path d="M26 97h76v10H26zM33 90l6-35h50l6 35zM30 48V22h15v12h12V22h14v12h12V22h15v26z" fill="#e4f9db"/><path d="M54 62l21 10-21 11z" fill="#124438"/></svg>';
  await page.setContent("<style>body{margin:0}</style>" + mark);
  await page
    .locator("svg")
    .screenshot({ path: "images/icon.png", omitBackground: true });
  await page.setContent(
    '<main style="background:#124438;color:#e4f9db;display:flex;align-items:center;width:440px;height:280px;font:700 30px system-ui">' +
      mark +
      '<div>Chess Analysis<br>Anywhere<div style="font:16px system-ui;margin-top:14px">Review completed games<br>on Lichess</div></div></main>',
  );
  await page.locator("main").screenshot({ path: "docs/promo.png" });
  await worker.evaluate(() =>
    chrome.storage.local.set({
      records: [
        {
          id: "a".repeat(64),
          key: "manual",
          url: "https://lichess.org/abcdefgh",
          metadata: {
            White: "Jun",
            Black: "Lee",
            Opening: "Sicilian Defense",
            Result: "1-0",
            Date: "2026.09.01",
          },
          queued: 1,
        },
      ],
    }),
  );
  // The standalone capture has no toolbar activeTab grant.
  await page.addInitScript(() => {
    if (location.protocol === "chrome-extension:") {
      chrome.tabs.query = async () => [
        { id: 1, url: "https://www.chess.com/game/live/123" },
      ];
    }
  });
  await page.goto(new URL("/popup/popup.html", worker.url()).href);
  await page.locator("#library > summary").click();
  await page.locator("article").waitFor();
  await page.locator("main").screenshot({ path: "docs/extension-popup.png" });
  await page.evaluate(() => {
    document.body.style.margin = "44px auto";
    document.documentElement.style.background = "#dbe9e1";
  });
  await page.screenshot({ path: "docs/store-review.png" });
} finally {
  await context.close();
}
