import { ExportError } from "./errors.js";

export async function fetchService(url, service, options = {}) {
  try {
    return await fetch(url, {
      ...options,
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ExportError(service + " did not respond. Check your connection or try again later.");
  }
}

export async function readJson(response, service) {
  try {
    return await response.json();
  } catch {
    throw new ExportError(service + " returned an unexpected response.");
  }
}
