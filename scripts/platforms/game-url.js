function httpsPage(value, hosts) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && !url.password &&
      hosts.includes(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

export function identifyGame(value) {
  const chessCom = httpsPage(value, ["www.chess.com", "chess.com"]);
  const path = chessCom?.pathname;
  const match = path?.match(/^\/(?:game\/(?:(live|daily)\/)?|live\/game\/)([1-9]\d*)\/?$/)
    ?? path?.match(/^\/analysis\/game\/(live|daily)\/([1-9]\d*)(?:\/(?:review|analysis))?\/?$/);
  if (match) {
    // Both live-board aliases share the archive's /game/live/<id> identity.
    const [, type = "live", id] = match;
    const hint = chessCom.searchParams.get("username") ?? "";
    return {
      platform: "chess.com",
      key: "chess.com/" + type + "/" + id,
      id,
      recordUrl: "https://www.chess.com/game/" + type + "/" + id,
      player: validPlayer(hint) ? hint : "",
    };
  }

  const chessgames = httpsPage(value, ["www.chessgames.com", "chessgames.com"]);
  const id = chessgames?.searchParams.get("gid");
  if (chessgames?.pathname === "/perl/chessgame" && /^[1-9]\d*$/.test(id ?? "")) {
    return { platform: "chessgames.com", key: 'chessgames.com/' + id };
  }
  return null;
}

export function validPlayer(value) {
  return typeof value === "string" && /^[a-z0-9_-]{1,50}$/i.test(value);
}

export function identifyReportedGame(pageUrl, senderUrl) {
  if (typeof pageUrl !== "string" || typeof senderUrl !== "string") return null;
  try {
    if (new URL(pageUrl).origin === new URL(senderUrl).origin) return identifyGame(pageUrl);
  } catch {
    return null;
  }
  return null;
}
