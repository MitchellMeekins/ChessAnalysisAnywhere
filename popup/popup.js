import { identifyGame } from "../scripts/platforms/game-url.js";

const form = document.querySelector("form");
const playerSetting = document.querySelector("#player-setting");
const player = document.querySelector("#player");
const button = document.querySelector("#export");
const status = document.querySelector("#status");
const gameLink = document.querySelector("#game-link");

function showStatus(message, state) {
  status.dataset.state = state;
  status.textContent = message;
}

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const game = identifyGame(tab?.url);

if (game) {
  form.hidden = false;
} else {
  showStatus("Open a Chess.com live or daily game, or a Chessgames.com game record.", "info");
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (!game || button.disabled) return;
  button.disabled = true;
  gameLink.hidden = true;
  showStatus("Importing game…", "info");
  try {
    const result = await chrome.runtime.sendMessage({
      type: "export-completed-game",
      tabId: tab.id,
      key: game.key,
      player: playerSetting.hidden ? undefined : player.value,
    });
    showStatus(result.error ?? "Game imported.", result.error ? "error" : "success");
    if (result.allowUsername && playerSetting.hidden) {
      playerSetting.hidden = false;
      player.required = true;
      player.focus();
    }
    if (result.url || result.gameRecordUrl) {
      gameLink.href = result.url ?? result.gameRecordUrl;
      gameLink.textContent = result.url ? "Open imported game" : "Open Chess.com game record";
      gameLink.hidden = false;
    }
  } catch {
    showStatus("Close the popup and try again.", "error");
  } finally {
    button.disabled = false;
  }
});
