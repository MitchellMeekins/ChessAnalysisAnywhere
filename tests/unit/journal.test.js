import { beforeEach, afterEach, expect, test, vi } from "vitest";
let data, transfer, manage, source;
beforeEach(async () => {
  vi.resetModules();
  data = {};
  const local = {
    get: async () => structuredClone(data),
    set: async (patch) => Object.assign(data, structuredClone(patch)),
  };
  vi.stubGlobal("chrome", {
    storage: { local, session: { get: async () => ({}) } },
    tabs: { create: vi.fn(async () => {}) },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ id: "abcdefgh", url: "https://lichess.org/abcdefgh" }),
    ),
  );
  ({ transfer, manage } = await import("../../scripts/journal.js"));
  source = {
    key: "chess.com/live/42",
    read: vi.fn(async () => ({ pgn: "1.e4 1-0" })),
    verify: async () => {},
  };
});
afterEach(() => vi.unstubAllGlobals());
test("revalidates an expired source without reposting", async () => {
  await transfer(source, {});
  await transfer(source, {});
  expect(source.read).toHaveBeenCalledTimes(1);
  data.records[0].created = 0;
  await transfer(source, {});
  expect(source.read).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledTimes(1);
  source.read.mockResolvedValue({ pgn: "1.d4 1-0" });
  await expect(transfer(source, {})).rejects.toThrow(/changed/);
  expect(fetch).toHaveBeenCalledTimes(1);
});
test("keeps pending state when committing the result fails", async () => {
  const local = chrome.storage.local,
    write = local.set;
  local.set = async (patch) => {
    if (patch.records[0].state === "saved") throw Error();
    await write(patch);
  };
  await expect(transfer(source, {})).rejects.toThrow(/unknown/);
  expect(data.records[0].state).toBe("pending");
  await expect(transfer(source, {})).rejects.toThrow(/unknown/);
  expect(fetch).toHaveBeenCalledTimes(1);
});
test("refuses conflicting metadata and a mismatched game link", async () => {
  for (const tag of [
    '[White "Other"]',
    '[Link "https://www.chess.com/game/live/43"]',
  ]) {
    source.read.mockResolvedValue({
      pgn: tag + " 1.e4 1-0",
      players: { White: "Jun" },
    });
    await expect(transfer(source, {})).rejects.toThrow(/conflict/);
  }
  expect(fetch).not.toHaveBeenCalled();
});
test("manual and archive adapters share a digest without retaining moves", async () => {
  await transfer(source, {});
  await transfer({ ...source, key: undefined }, {});
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(data)).not.toContain("1.e4");
});

test("respects existing session receipts and cooldowns after upgrade", async () => {
  const url = "https://lichess.org/abcdefgh";
  chrome.storage.session.get = async () => ({
    lastImport: { key: source.key, url },
    lichessCooldown: Date.now() + 60000,
  });
  expect(await transfer(source, {})).toBe(url);
  await expect(
    transfer({ ...source, key: "chess.com/live/43" }, {}),
  ).rejects.toThrow(/cooldown/);
  expect(source.read).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  "https://www.chess.com/a/example",
  "https://www.chess.com/analysis/game/live/42/analysis?move=0",
])("imports a verified archive entry with PGN Link %s", async (link) => {
  const pgn = '[Link "' + link + '"] 1.e4 1-0';
  source.read.mockResolvedValue({ pgn });
  await expect(transfer(source, {})).resolves.toBe(
    "https://lichess.org/abcdefgh",
  );
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][1].body.get("pgn")).toBe(pgn);
});

test("saves only on request, keeps order when saved twice, and preserves duplicate protection on removal", async () => {
  await transfer(source, {});
  expect(data.records[0].queued).toBeUndefined();
  await transfer(source, {}, true);
  const time = data.records[0].queued;
  expect(time).toBeGreaterThan(0);
  await transfer(source, {}, true);
  expect(data.records[0].queued).toBe(time);
  expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
  await manage({ action: "remove", id: data.records[0].id });
  expect(data.records[0].queued).toBeUndefined();
  await transfer(source, {});
  expect(fetch).toHaveBeenCalledTimes(1);
});
test("an uncertain save attempt is excluded from the review list and can be forgotten", async () => {
  fetch.mockRejectedValueOnce(new Error("Connection lost"));
  await expect(transfer(source, {}, true)).rejects.toThrow(/unknown/);
  expect(data.records[0].queued).toBeUndefined();
  expect(data.records[0].state).toBe("pending");
  await manage({ action: "forget", id: data.records[0].id });
  expect(data.records).toEqual([]);
});

test("a full review list still allows an ordinary import and preserves unresolved receipts", async () => {
  data.records = Array.from({ length: 200 }, (_, index) => ({
    id: String(index),
    key: "manual",
    state: index === 199 ? "pending" : "saved",
    queued: index < 100 ? index + 1 : undefined,
    created: 200 - index,
    url: index === 199 ? undefined : "https://lichess.org/abcdefgh",
  }));
  await expect(transfer(source, {}, true)).rejects.toThrow(/make room/);
  expect(fetch).not.toHaveBeenCalled();
  await expect(transfer(source, {})).resolves.toBe(
    "https://lichess.org/abcdefgh",
  );
  expect(data.records).toHaveLength(200);
  expect(data.records.filter((record) => record.queued)).toHaveLength(100);
  expect(data.records.find((record) => record.id === "199")?.state).toBe(
    "pending",
  );
  expect(data.records.find((record) => record.id === "198")).toBeUndefined();
});
