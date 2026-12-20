let headersReady;

export function identifyApiRequests() {
  // Chromium drops User-Agent values supplied by fetch. Limit the header
  // rule to this extension's two API requests on already permitted hosts.
  headersReady ??= chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [1, 2],
    addRules: [
      apiRule(1, "|https://lichess.org/api/import|", "post"),
      apiRule(2, "|https://api.chess.com/pub/player/", "get"),
    ],
  }).catch(error => {
    headersReady = undefined;
    throw error;
  });
  return headersReady;
}

function apiRule(id, urlFilter, method) {
  return {
    id,
    condition: {
      urlFilter,
      initiatorDomains: [chrome.runtime.id],
      resourceTypes: ["xmlhttprequest"],
      requestMethods: [method],
    },
    action: {
      type: "modifyHeaders",
      requestHeaders: [{
        header: "user-agent",
        operation: "set",
        value: "ChessAnalysisAnywhere/" + chrome.runtime.getManifest().version +
          " (https://github.com/MitchellMeekins/ChessAnalysisAnywhere)",
      }],
    },
  };
}
