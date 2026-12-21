// Replaced by a disabled adapter in the store build.
/** @param {URL|null} url @returns {{platform:"chessgames.com",key:string}|null} */
export function optionalGame(url) {
  if (
    !url ||
    !["www.chessgames.com", "chessgames.com"].includes(url.hostname) ||
    url.pathname !== "/perl/chessgame"
  )
    return null;
  const ids = url.searchParams.getAll("gid");
  if (ids.length !== 1 || !/^[1-9]\d{0,19}$/.test(ids[0])) return null;
  return { platform: "chessgames.com", key: "chessgames.com/" + ids[0] };
}
/** @param {string} key */
export function optionalKey(key) {
  return /^chessgames\.com\/[1-9]\d{0,19}$/.test(key);
}
export const recordMessage = "read-record";
