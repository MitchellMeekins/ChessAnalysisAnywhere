(() => {
  chrome.runtime.onMessage.addListener((request, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (request?.type === "check-export-page") {
      respond({ url: location.href, title: document.title });
    }
  });

  const control = document.createElement("div");
  control.className = "chess-analysis-anywhere";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Import to Lichess";
  button.setAttribute("aria-describedby", "chess-analysis-public");
  const save = document.createElement("button");
  save.type = "button";
  save.className = "chess-analysis-secondary";
  save.textContent = "Import & save";
  save.setAttribute("aria-describedby", "chess-analysis-public");
  const actions = document.createElement("div");
  actions.className = "chess-analysis-actions";
  actions.append(button, save);
  const notice = document.createElement("small");
  notice.id = "chess-analysis-public";
  notice.className = "chess-analysis-public";
  notice.textContent = "Imports are public on Lichess";
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  control.append(actions, notice, status);

  actions.addEventListener("click", async (event) => {
    if (!event.isTrusted || button.disabled) return;
    if (event.target !== button && event.target !== save) return;
    const saveForReview = event.target === save;
    button.disabled = save.disabled = true;
    status.textContent = "Exporting…";
    try {
      const result = await chrome.runtime.sendMessage({
        type: "export-completed-game",
        pageUrl: location.href,
        saveForReview,
      });
      status.textContent =
        result.error ??
        (saveForReview ? "Saved. Find it in the toolbar's review list." : "");
      if ((result.url && !saveForReview) || result.gameRecordUrl) {
        const link = document.createElement("a");
        link.href = result.url ?? result.gameRecordUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = result.url
          ? "Open imported game"
          : "Open Chess.com game record";
        status.append(link);
      }
    } catch {
      status.textContent = "Reload the page and try again.";
    } finally {
      button.disabled = save.disabled = false;
    }
  });

  {
    async function updateControl() {
      const url = location.href;
      control.remove();
      status.textContent = "";
      const supported = await chrome.runtime
        .sendMessage({ type: "is-supported-game", pageUrl: url })
        .catch(() => false);
      if (supported && location.href === url) document.body.append(control);
    }
    updateControl();
    navigation.addEventListener("navigatesuccess", updateControl);
  }
})();
