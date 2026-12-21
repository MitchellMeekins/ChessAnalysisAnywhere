export {};

const clear = document.querySelector("#clear");
const status = document.querySelector("#status");
const events = document.querySelector("#events");
const unconfirmed = document.querySelector("#unconfirmed");
const attempts = document.querySelector("#attempts");
if (
  !(clear instanceof HTMLButtonElement) ||
  !status ||
  !events ||
  !(unconfirmed instanceof HTMLElement) ||
  !attempts
)
  throw new Error("Missing settings controls");

async function render() {
  if (!events || !attempts || !(unconfirmed instanceof HTMLElement)) return;
  /** @type {Library} */
  const { events: history, records = [] } = await chrome.storage.local.get([
    "events",
    "records",
  ]);
  const pending = records.filter((record) => record.state === "pending");
  unconfirmed.hidden = !pending.length;
  attempts.replaceChildren();
  for (const record of pending) {
    const row = document.createElement("article");
    const label = document.createElement("span");
    label.textContent =
      [record.metadata.White, record.metadata.Black]
        .filter(Boolean)
        .join(" vs ") || new Date(record.created).toLocaleString();
    const button = document.createElement("button");
    button.className = "secondary";
    button.textContent = "Forget attempt";
    button.onclick = () => {
      if (
        confirm(
          "Forget this import attempt? A retry could publish a duplicate.",
        )
      ) {
        update(
          { type: "library", action: "forget", id: record.id },
          "Import attempt forgotten.",
        );
      }
    };
    row.append(label, button);
    attempts.append(row);
  }
  events.textContent =
    Array.isArray(history) && history.length
      ? JSON.stringify(history, null, 2)
      : "No import activity recorded.";
}

clear.onclick = async () => {
  if (!confirm("Clear local data? Public games will remain on Lichess."))
    return;
  await update({ type: "library", action: "clear" }, "Local data cleared.");
};

/** @param {object} request @param {string} success */
async function update(request, success) {
  if (!(clear instanceof HTMLButtonElement) || !status || clear.disabled)
    return;
  clear.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage(request);
    status.textContent = result.error ?? success;
  } catch {
    status.textContent = "Could not clear local data. Try again.";
  } finally {
    clear.disabled = false;
  }
}
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.events || changes.records) render();
});
await render();
