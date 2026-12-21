import { ExportError } from "./errors.js";

/** @type {{service:string,ms:number}[]} */
export const requests = [];
/** @param {string} url @param {string} service @param {RequestInit} options */
export async function fetchService(url, service, options = {}) {
  const start = performance.now();
  try {
    return await fetch(url, {
      ...options,
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ExportError(
      service + " did not respond. Check your connection or try again later.",
    );
  } finally {
    requests.push({ service, ms: performance.now() - start });
  }
}

/** @param {Response} response @param {string} service */
export async function readJson(response, service) {
  try {
    const limit = service === "Lichess" ? 65536 : 16777216;
    if (!response.body) throw new Error();
    const reader = response.body.getReader();
    let bytes = 0,
      text = "";
    const decoder = new TextDecoder("utf-8", { fatal: true });
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new Error();
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    throw new ExportError(service + " returned an unexpected response.");
  }
}
