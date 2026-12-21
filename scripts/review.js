/** @param {Record<string,string>} fields @param {string} query */
export function matches(fields, query) {
  const text = Object.values(fields).join(" ").toLowerCase();
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
/** @param {unknown} url @returns {url is string} */
export function safeLink(url) {
  return (
    typeof url === "string" &&
    /^https:\/\/lichess\.org\/(?:game\/)?[a-zA-Z0-9]{8}$/.test(url)
  );
}
