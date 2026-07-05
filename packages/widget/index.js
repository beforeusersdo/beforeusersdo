export function buildWidgetScript(options = {}) {
  const config = {
    apiBase: String(options.apiBase || "").replace(/\/$/, ""),
    sessionId: String(options.sessionId || ""),
    itemId: String(options.itemId || "freestyle")
  };

  return `(() => {
  const CONFIG = ${JSON.stringify(config)};
  if (!CONFIG.sessionId || document.querySelector("#beforeusersdo-widget-root")) return;

  const root = document.createElement("div");
  root.id = "beforeusersdo-widget-root";
  root.innerHTML = \`
    <style>
      #beforeusersdo-widget-root {
        position: fixed;
        right: 18px;
        bottom: 18px;
        z-index: 2147483647;
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        color: #111827;
      }
      .bud-button {
        border: 0;
        border-radius: 999px;
        background: #111827;
        color: #fff;
        font-weight: 800;
        padding: 12px 16px;
        box-shadow: 0 14px 35px rgba(17, 24, 39, 0.24);
        cursor: pointer;
      }
      .bud-panel {
        display: none;
        width: min(360px, calc(100vw - 32px));
        margin-bottom: 10px;
        border: 1px solid #d1d5db;
        border-radius: 12px;
        background: #fff;
        box-shadow: 0 22px 55px rgba(17, 24, 39, 0.2);
        overflow: hidden;
      }
      .bud-panel[data-open="true"] {
        display: block;
      }
      .bud-head {
        padding: 14px 14px 10px;
        border-bottom: 1px solid #e5e7eb;
      }
      .bud-title {
        font-size: 14px;
        font-weight: 850;
      }
      .bud-subtitle {
        margin-top: 3px;
        font-size: 12px;
        color: #6b7280;
      }
      .bud-body {
        padding: 12px 14px 14px;
      }
      .bud-statuses {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        margin-bottom: 10px;
      }
      .bud-status {
        border: 1px solid #d1d5db;
        border-radius: 8px;
        background: #f9fafb;
        color: #111827;
        font-size: 12px;
        font-weight: 750;
        padding: 8px;
        cursor: pointer;
      }
      .bud-status[data-active="true"] {
        border-color: #111827;
        background: #111827;
        color: #fff;
      }
      .bud-notes {
        width: 100%;
        min-height: 112px;
        box-sizing: border-box;
        resize: vertical;
        border: 1px solid #d1d5db;
        border-radius: 8px;
        padding: 10px;
        font: inherit;
        font-size: 13px;
      }
      .bud-actions {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        margin-top: 10px;
      }
      .bud-send {
        border: 0;
        border-radius: 8px;
        background: #2563eb;
        color: #fff;
        font-weight: 800;
        padding: 9px 12px;
        cursor: pointer;
      }
      .bud-message {
        min-height: 18px;
        font-size: 12px;
        color: #6b7280;
      }
    </style>
    <section class="bud-panel" aria-label="BeforeUsersDo review">
      <div class="bud-head">
        <div class="bud-title">BeforeUsersDo</div>
        <div class="bud-subtitle">Record what users would notice first.</div>
      </div>
      <div class="bud-body">
        <div class="bud-statuses">
          <button class="bud-status" type="button" data-status="pass">Pass</button>
          <button class="bud-status" type="button" data-status="fail">Fail</button>
          <button class="bud-status" type="button" data-status="confusing">Confusing</button>
          <button class="bud-status" type="button" data-status="blocked">Blocked</button>
        </div>
        <textarea class="bud-notes" placeholder="What broke, confused you, or felt risky?"></textarea>
        <div class="bud-actions">
          <div class="bud-message"></div>
          <button class="bud-send" type="button">Send</button>
        </div>
      </div>
    </section>
    <button class="bud-button" type="button">QA Review</button>
  \`;

  document.documentElement.appendChild(root);

  const panel = root.querySelector(".bud-panel");
  const toggle = root.querySelector(".bud-button");
  const notes = root.querySelector(".bud-notes");
  const message = root.querySelector(".bud-message");
  const send = root.querySelector(".bud-send");
  const statusButtons = Array.from(root.querySelectorAll(".bud-status"));
  let status = "confusing";

  function setStatus(next) {
    status = next;
    statusButtons.forEach((button) => {
      button.dataset.active = button.dataset.status === status ? "true" : "false";
    });
  }

  function context() {
    return {
      page_url: window.location.href,
      page_title: document.title,
      user_agent: navigator.userAgent,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight
      }
    };
  }

  toggle.addEventListener("click", () => {
    panel.dataset.open = panel.dataset.open === "true" ? "false" : "true";
  });

  statusButtons.forEach((button) => {
    button.addEventListener("click", () => setStatus(button.dataset.status || "confusing"));
  });

  send.addEventListener("click", async () => {
    message.textContent = "Sending...";
    send.disabled = true;
    try {
      const response = await fetch(CONFIG.apiBase + "/api/reviews/" + encodeURIComponent(CONFIG.sessionId) + "/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          item_id: CONFIG.itemId,
          status,
          notes: notes.value,
          context: context()
        })
      });
      if (!response.ok) throw new Error("Feedback failed");
      message.textContent = "Sent";
      notes.value = "";
    } catch (error) {
      message.textContent = error && error.message ? error.message : "Could not send";
    } finally {
      send.disabled = false;
    }
  });

  setStatus(status);
  window.__beforeUsersDoWidgetLoaded = true;
})();`;
}

