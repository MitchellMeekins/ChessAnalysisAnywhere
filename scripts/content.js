(() => {
  chrome.runtime.onMessage.addListener((request, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (request?.type === "archive-watch-update" && control.isConnected)
      refreshWatch(location.href);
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
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "chess-analysis-secondary";
  retry.hidden = true;
  control.append(actions, notice, status, retry);
  let saveOnRetry = false;
  let waiting = false;

  /** @param {string} url @param {string} label */
  function showLink(url, label) {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    status.append(link);
  }

  /** @param {ArchiveNotice|undefined} watch */
  function showWatch(watch) {
    if (!watch) {
      if (waiting) {
        status.textContent = "";
        retry.hidden = true;
      }
      waiting = false;
      return;
    }
    waiting = watch.waiting;
    status.textContent = watch.message;
    retry.textContent = "Cancel automatic checks";
    retry.hidden = !waiting;
    if (watch.url) showLink(watch.url, "Open imported game");
  }

  /** @param {string} url */
  async function refreshWatch(url) {
    const state = await chrome.runtime
      .sendMessage({ type: "is-supported-game", pageUrl: url })
      .catch(() => null);
    if (location.href === url) showWatch(state?.watch);
    return state?.supported;
  }

  retry.addEventListener("click", async (event) => {
    if (!event.isTrusted || retry.disabled) return;
    const url = location.href;
    retry.disabled = true;
    try {
      const result = await chrome.runtime.sendMessage({
        type: "export-completed-game",
        pageUrl: url,
        archiveAction: waiting ? "cancel" : "start",
        saveForReview: saveOnRetry,
      });
      if (location.href !== url) return;
      if (result.watch) showWatch(result.watch);
      else if (result.error) status.textContent = result.error;
    } catch {
      status.textContent = "Could not update automatic checks. Try again.";
    } finally {
      retry.disabled = false;
    }
  });

  actions.addEventListener("click", async (event) => {
    if (!event.isTrusted || button.disabled) return;
    if (event.target !== button && event.target !== save) return;
    const saveForReview = event.target === save;
    const url = location.href;
    button.disabled = save.disabled = true;
    status.textContent = "Exporting…";
    try {
      const result = await chrome.runtime.sendMessage({
        type: "export-completed-game",
        pageUrl: url,
        saveForReview,
      });
      if (location.href !== url) {
        if (result.error) status.textContent = result.error;
        return;
      }
      if (result.retryAvailable && !waiting) {
        saveOnRetry = saveForReview;
        retry.textContent = "Try automatically";
        retry.hidden = false;
      } else if (!waiting) {
        retry.hidden = true;
      }
      status.textContent =
        result.error ??
        (saveForReview ? "Saved. Find it in the toolbar's review list." : "");
      if ((result.url && !saveForReview) || result.gameRecordUrl) {
        showLink(
          result.url ?? result.gameRecordUrl,
          result.url ? "Open imported game" : "Open Chess.com game record",
        );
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
      waiting = false;
      retry.hidden = true;
      const supported = await refreshWatch(url);
      if (supported && location.href === url) document.body.append(control);
    }
    updateControl();
    navigation.addEventListener("navigatesuccess", updateControl);
  }
})();
