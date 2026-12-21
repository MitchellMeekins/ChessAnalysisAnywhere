import { optionalKey } from "./platforms/optional.js";
/** @param {unknown} value @returns {value is number} */
function tabId(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
/** Check the wire shape before consulting storage or browser APIs.
 * @param {unknown} value
 * @param {"page"|"popup"|"settings"} view
 */
export function validMessage(value, view) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const request = /** @type {Record<string,unknown>} */ (value);
  const only = (/** @type {string[]} */ keys) =>
    Object.keys(request).every((key) => key === "type" || keys.includes(key));
  const id =
    typeof request.id === "string" && /^[a-f0-9]{64}$/.test(request.id);
  const importIntent =
    request.saveForReview === undefined ||
    typeof request.saveForReview === "boolean";
  const archiveAction =
    request.archiveAction === undefined ||
    request.archiveAction === "start" ||
    request.archiveAction === "cancel";
  if (view === "settings")
    return (
      request.type === "library" &&
      ((request.action === "clear" && only(["action"])) ||
        (request.action === "forget" && id && only(["action", "id"])))
    );
  if (view === "page")
    return (
      (request.type === "is-supported-game" ||
        request.type === "export-completed-game") &&
      only(
        request.type === "is-supported-game"
          ? ["pageUrl"]
          : ["pageUrl", "saveForReview", "archiveAction"],
      ) &&
      importIntent &&
      archiveAction &&
      typeof request.pageUrl === "string" &&
      request.pageUrl.length <= 8192
    );
  switch (request.type) {
    case "manual":
      return (
        only(["tabId", "pgn", "saveForReview"]) &&
        importIntent &&
        tabId(request.tabId) &&
        typeof request.pgn === "string" &&
        request.pgn.length <= 250000
      );
    case "library":
      return only(["action", "id"]) && id && request.action === "remove";
    case "export-completed-game":
      return (
        only(["tabId", "key", "player", "saveForReview", "archiveAction"]) &&
        archiveAction &&
        importIntent &&
        tabId(request.tabId) &&
        typeof request.key === "string" &&
        (/^chess\.com\/(daily|live)\/[1-9]\d{0,19}$/.test(request.key) ||
          optionalKey(request.key)) &&
        (request.player === undefined ||
          (typeof request.player === "string" &&
            /^[a-z0-9_-]{1,50}$/i.test(request.player)))
      );
    default:
      return false;
  }
}
