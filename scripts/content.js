(() => {
  const chessCom = location.hostname === "www.chess.com" || location.hostname === "chess.com";

  chrome.runtime.onMessage.addListener((request, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (chessCom && request?.type === "check-export-page") {
      respond({ url: location.href, title: document.title });
    }
    if (!chessCom && request?.type === "read-chessgames-pgn") {
      respond({ url: location.href, pgn: document.querySelector("#olga-data")?.getAttribute("pgn") });
    }
  });

  const control = document.createElement("div");
  control.className = "chess-analysis-anywhere";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = chessCom ? "Import to Lichess" : "Lichess Analysis";
  button.title = "Import this game publicly on Lichess";
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  control.append(button, status);

  button.addEventListener("click", async event => {
    if (!event.isTrusted || button.disabled) return;
    button.disabled = true;
    status.textContent = "Exporting…";
    try {
      const result = await chrome.runtime.sendMessage({ type: "export-completed-game", pageUrl: location.href });
      status.textContent = result.error ?? "";
      if (result.url || result.gameRecordUrl) {
        const link = document.createElement("a");
        link.href = result.url ?? result.gameRecordUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = result.url ? "Open imported game" : "Open Chess.com game record";
        status.append(link);
      }
    } catch {
      status.textContent = "Reload the page and try again.";
    } finally {
      button.disabled = false;
    }
  });

  if (chessCom) {
    async function updateControl() {
      const url = location.href;
      control.remove();
      status.textContent = "";
      const supported = await chrome.runtime.sendMessage({ type: "is-chess-com-game", pageUrl: url }).catch(() => false);
      if (supported && location.href === url) document.body.append(control);
    }
    updateControl();
    navigation.addEventListener("navigatesuccess", updateControl);
  } else if (location.pathname === "/perl/chessgame" &&
      /^[1-9]\d*$/.test(new URL(location.href).searchParams.get("gid") ?? "") &&
      document.querySelector("#olga-data[pgn]")) {
    document.body.append(control);
  }
})();
