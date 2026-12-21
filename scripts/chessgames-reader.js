// Local only. Read one record after an explicit import request.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.type !== "read-record")
    return;
  const nodes = document.querySelectorAll("#olga-data[pgn]");
  const pgn = nodes.length === 1 ? nodes[0].getAttribute("pgn") : null;
  respond({
    url: location.href,
    pgn: pgn && pgn.length <= 250000 ? pgn : null,
  });
});
