import { test, expect } from "vitest";
import { validMessage } from "../../scripts/messages.js";
test("limits manual and library requests to popup shapes", () => {
  for (const request of [
    { type: "manual", tabId: 1, pgn: "1.e4 1-0" },
    { type: "library", action: "remove", id: "a".repeat(64) },
  ]) {
    expect(validMessage(request, "page")).toBe(false);
    expect(validMessage(request, "popup")).toBe(true);
    expect(
      validMessage({ ...request, url: "https://example.test" }, "popup"),
    ).toBe(false);
  }
});
test("rejects malformed identifiers and oversized inputs", () => {
  for (const request of [
    { type: "manual", tabId: -1, pgn: "" },
    { type: "manual", tabId: 1, pgn: "a".repeat(250001) },
    {
      type: "export-completed-game",
      key: "chess.com/live/3",
      tabId: 1,
      player: "../",
    },
    { type: "library", id: "x", action: "next" },
  ])
    expect(validMessage(request, "popup")).toBe(false);
});

test("limits clearing local data to settings", () => {
  const clear = { type: "library", action: "clear" };
  expect(validMessage(clear, "settings")).toBe(true);
  expect(validMessage(clear, "popup")).toBe(false);
  expect(validMessage(clear, "page")).toBe(false);
  expect(validMessage({ ...clear, id: "a".repeat(64) }, "settings")).toBe(
    false,
  );
  expect(
    validMessage({ type: "manual", tabId: 1, pgn: "1.e4 1-0" }, "settings"),
  ).toBe(false);
});

test("only allows a boolean import intent and restricts forgetting attempts to Settings", () => {
  const request = {
    type: "export-completed-game",
    pageUrl: "https://www.chess.com/game/live/42",
    saveForReview: true,
  };
  expect(validMessage(request, "page")).toBe(true);
  expect(validMessage({ ...request, saveForReview: "true" }, "page")).toBe(
    false,
  );
  const forget = { type: "library", action: "forget", id: "a".repeat(64) };
  expect(validMessage(forget, "settings")).toBe(true);
  expect(validMessage(forget, "popup")).toBe(false);
});

test("limits automatic archive checks to game export messages", () => {
  const page = {
    type: "export-completed-game",
    pageUrl: "https://www.chess.com/game/live/42",
  };
  const popup = {
    type: "export-completed-game",
    tabId: 1,
    key: "chess.com/live/42",
  };
  for (const [request, view] of [
    [page, "page"],
    [popup, "popup"],
  ]) {
    expect(validMessage({ ...request, archiveAction: "start" }, view)).toBe(
      true,
    );
    expect(validMessage({ ...request, archiveAction: "cancel" }, view)).toBe(
      true,
    );
    expect(validMessage({ ...request, archiveAction: "publish" }, view)).toBe(
      false,
    );
  }
  expect(
    validMessage(
      { type: "manual", tabId: 1, pgn: "1.e4 1-0", archiveAction: "start" },
      "popup",
    ),
  ).toBe(false);
});
