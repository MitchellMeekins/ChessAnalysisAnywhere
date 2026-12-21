import { ExportError } from "./errors.js";
import { fetchService, readJson } from "./http.js";

const lichessOrigin = "https://lichess.org";
const lichessImportUrl = lichessOrigin + "/api/import";

/** @param {string} pgn @param {(until:number)=>Promise<void>} recordCooldown */
export async function importGame(pgn, recordCooldown) {
  const response = await fetchService(lichessImportUrl, "Lichess", {
    method: "POST",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({ pgn }),
  });

  if (response.status === 429) {
    const retryAfter = response.headers.get("Retry-After");
    const delay = /^\d+$/.test(retryAfter ?? "")
      ? Number(retryAfter) * 1000
      : Date.parse(retryAfter ?? "") - Date.now();
    await recordCooldown(
      Date.now() + Math.max(60_000, Number.isFinite(delay) ? delay : 0),
    );
    throw new ExportError(
      "Lichess is limiting imports. Wait at least one minute before trying again.",
    );
  }
  if ([400, 413, 422].includes(response.status)) {
    throw Object.assign(
      new ExportError(
        "Lichess could not import this PGN. It may be invalid or unsupported.",
      ),
      { rejected: true },
    );
  }
  if (!response.ok)
    throw new ExportError(
      "Lichess could not import the game. Try again later.",
    );

  const data = await readJson(response, "Lichess");
  if (typeof data?.id !== "string" || !/^[a-zA-Z0-9]{8}$/.test(data.id)) {
    throw new ExportError("Lichess returned an unexpected game link.");
  }
  // Lichess has returned both the short game URL and the documented /game/ URL.
  const gameUrls = [
    lichessOrigin + "/" + data.id,
    lichessOrigin + "/game/" + data.id,
  ];
  if (!gameUrls.includes(data.url)) {
    throw new ExportError("Lichess returned an unexpected game link.");
  }
  return data.url;
}
