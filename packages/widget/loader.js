export function installBeforeUsersDo({ apiBase, sessionId, token }) {
  if (typeof document === "undefined" || !apiBase || !sessionId || !token) return null;
  if (document.querySelector("#beforeusersdo-widget-root, script[data-beforeusersdo-session]")) return null;

  const normalizedApiBase = String(apiBase).replace(/\/$/, "");
  const script = document.createElement("script");
  script.async = true;
  script.src = `${normalizedApiBase}/widget.js`;
  script.dataset.beforeusersdoApi = normalizedApiBase;
  script.dataset.beforeusersdoSession = String(sessionId);
  script.dataset.beforeusersdoToken = String(token);
  document.body.appendChild(script);
  return script;
}
