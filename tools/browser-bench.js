import { chromium } from "@playwright/test";
const root = process.cwd();
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  args: [
    "--disable-extensions-except=" + root,
    "--load-extension=" + root,
    "--host-resolver-rules=MAP * ~NOTFOUND",
  ],
});
try {
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  let posts = 0;
  await context.route(/^https?:/, (route) => {
    if (route.request().url() !== "https://lichess.org/api/import")
      return route.abort();
    posts++;
    return route.fulfill({
      json: { id: "abcdefgh", url: "https://lichess.org/abcdefgh" },
    });
  });
  const page = await context.newPage();
  await page.goto(new URL("/popup/popup.html", worker.url()).href);
  const session = await context.newCDPSession(page);
  async function popupHeap() {
    await session.send("HeapProfiler.collectGarbage");
    return (await session.send("Runtime.getHeapUsage")).usedSize;
  }
  const initialHeap = await popupHeap();
  const durations = await page.evaluate(async () => {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    const samples = [[], []];
    for (let i = 0; i < 25; i++) {
      const pgn =
        '[Round "' +
        String(i).padStart(2, "0") +
        '"]\n1.e4 {[%clk 0:03:00]} e5 (1...c5) 2.Nf3 Nc6 1-0';
      for (const group of samples) {
        const start = performance.now();
        const result = await chrome.runtime.sendMessage({
          type: "manual",
          tabId: tab.id,
          pgn,
        });
        if (!result?.url) throw Error(result?.error);
        if (i >= 5) group.push(performance.now() - start);
        const opened = await chrome.tabs.query({
          url: "https://lichess.org/*",
        });
        for (const item of opened) await chrome.tabs.remove(item.id);
      }
    }
    return samples;
  });
  console.log("Popup JS heap bytes before and after", initialHeap, await popupHeap());
  console.log(context.browser()?.version(), posts, "posts per 50 requests");
  for (const values of durations) {
    values.sort((a, b) => a - b);
    console.log("n", values.length, "p50", values[9], "p95", values[18]);
  }
} finally {
  await context.close();
}
