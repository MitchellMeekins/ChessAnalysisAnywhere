let headersReady;

export function identifyApiRequests() {
  // Chromium drops User-Agent values supplied by fetch. Limit the header
  // rule to this extension's two API requests on already permitted hosts.
  headersReady ??= chrome.declarativeNetRequest
    .updateSessionRules({
      removeRuleIds: [1, 2],
      addRules: [
        apiRule(
          1,
          "|https://lichess.org/api/import|",
          chrome.declarativeNetRequest.RequestMethod.POST,
        ),
        apiRule(
          2,
          "|https://api.chess.com/pub/player/",
          chrome.declarativeNetRequest.RequestMethod.GET,
        ),
      ],
    })
    .catch((error) => {
      headersReady = undefined;
      throw error;
    });
  return headersReady;
}

/** @param {number} id @param {string} urlFilter @param {chrome.declarativeNetRequest.RequestMethod} method @returns {chrome.declarativeNetRequest.Rule} */
function apiRule(id, urlFilter, method) {
  return {
    id,
    condition: {
      urlFilter,
      initiatorDomains: [chrome.runtime.id],
      resourceTypes: [chrome.declarativeNetRequest.ResourceType.XMLHTTPREQUEST],
      requestMethods: [method],
    },
    action: {
      type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
      requestHeaders: [
        {
          header: "user-agent",
          operation: chrome.declarativeNetRequest.HeaderOperation.SET,
          value:
            "ChessAnalysisAnywhere/" +
            chrome.runtime.getManifest().version +
            " (https://github.com/MitchellMeekins/ChessAnalysisAnywhere)",
        },
      ],
    },
  };
}
