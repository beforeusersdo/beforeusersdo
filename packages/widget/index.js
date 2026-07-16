import { readFileSync } from "node:fs";

const browserSource = readFileSync(new URL("./browser.js", import.meta.url), "utf8");

function json(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function buildWidgetScript(options = {}) {
  const hasConfig = options.sessionId || options.session_id || options.token || options.apiBase || options.apiBaseUrl;
  if (!hasConfig) return browserSource;

  const config = {
    sessionId: String(options.sessionId || options.session_id || ""),
    token: String(options.token || ""),
    apiBase: String(options.apiBase || options.apiBaseUrl || "").replace(/\/$/, "")
  };
  return `window.__beforeUsersDoConfig = ${json(config)};\n${browserSource}`;
}

export { browserSource };
