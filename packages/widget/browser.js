(() => {
  const script = document.currentScript;
  const injected = window.__beforeUsersDoConfig || {};
  const scriptOrigin = (() => {
    try {
      return script?.src ? new URL(script.src, window.location.href).origin : window.location.origin;
    } catch {
      return window.location.origin;
    }
  })();
  const config = {
    sessionId: String(script?.dataset.beforeusersdoSession || injected.sessionId || ""),
    token: String(script?.dataset.beforeusersdoToken || injected.token || ""),
    apiBase: String(script?.dataset.beforeusersdoApi || injected.apiBase || scriptOrigin).replace(/\/$/, "")
  };
  delete window.__beforeUsersDoConfig;

  if (!config.sessionId || !config.token || !config.apiBase || window.__beforeUsersDoWidgetLoaded) return;
  window.__beforeUsersDoWidgetLoaded = true;

  const MAX_EVENTS = 120;
  const MAX_RECORDING_MS = 120000;
  const originalFetch = window.fetch.bind(window);
  const state = {
    session: null,
    selectedItemId: "",
    selectedStatus: "pending",
    pageVisits: [],
    consoleEvents: [],
    networkEvents: [],
    pageErrors: [],
    evidenceEvents: [],
    recording: null,
    recordingTimer: null,
    saving: false,
    pinDraft: null,
    panelWasOpen: false
  };

  const now = () => new Date().toISOString();
  const trim = (value, max = 2000) => String(value ?? "").trim().slice(0, max);
  const pushLimited = (list, value) => {
    list.push(value);
    if (list.length > MAX_EVENTS) list.splice(0, list.length - MAX_EVENTS);
  };
  const isOwnRequest = (value) => {
    try {
      const requestUrl = new URL(String(value || ""), window.location.href);
      const apiUrl = new URL(config.apiBase);
      const apiPath = `${apiUrl.pathname.replace(/\/$/, "")}/api/reviews/`;
      return requestUrl.origin === apiUrl.origin && requestUrl.pathname.startsWith(apiPath);
    } catch {
      return false;
    }
  };

  function recordVisit() {
    const next = { url: window.location.href, title: document.title, at: now() };
    const previous = state.pageVisits[state.pageVisits.length - 1];
    if (!previous || previous.url !== next.url || previous.title !== next.title) pushLimited(state.pageVisits, next);
  }

  recordVisit();
  window.addEventListener("popstate", recordVisit);
  window.addEventListener("hashchange", recordVisit);
  for (const method of ["pushState", "replaceState"]) {
    const original = history[method];
    if (typeof original !== "function") continue;
    history[method] = function beforeUsersDoHistoryProxy(...args) {
      const result = original.apply(this, args);
      queueMicrotask(recordVisit);
      return result;
    };
  }

  for (const level of ["warn", "error"]) {
    const original = console[level];
    if (typeof original !== "function") continue;
    console[level] = function beforeUsersDoConsoleProxy(...args) {
      const message = args
        .map((entry) => {
          if (typeof entry === "string") return entry;
          try {
            return JSON.stringify(entry);
          } catch {
            return String(entry);
          }
        })
        .join(" ");
      pushLimited(state.consoleEvents, { level, message: trim(message), item_id: state.selectedItemId || null, at: now() });
      return original.apply(this, args);
    };
  }

  window.addEventListener("error", (event) => {
    pushLimited(state.pageErrors, {
      type: "error",
      message: trim(event.message || "Page error"),
      url: event.filename || window.location.href,
      item_id: state.selectedItemId || null,
      at: now()
    });
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason?.message || event.reason || "Unhandled promise rejection";
    pushLimited(state.pageErrors, {
      type: "unhandledrejection",
      message: trim(reason),
      url: window.location.href,
      item_id: state.selectedItemId || null,
      at: now()
    });
  });

  window.fetch = async function beforeUsersDoFetchProxy(...args) {
    const started = performance.now();
    const request = args[0];
    const url = typeof request === "string" || request instanceof URL ? String(request) : request?.url;
    const method = args[1]?.method || request?.method || "GET";
    try {
      const response = await originalFetch(...args);
      if (response.status >= 400 && !isOwnRequest(url)) {
        pushLimited(state.networkEvents, {
          method,
          url,
          status: response.status,
          duration_ms: Math.round(performance.now() - started),
          item_id: state.selectedItemId || null,
          at: now()
        });
      }
      return response;
    } catch (error) {
      if (!isOwnRequest(url)) {
        pushLimited(state.networkEvents, {
          method,
          url,
          message: trim(error?.message || error),
          duration_ms: Math.round(performance.now() - started),
          item_id: state.selectedItemId || null,
          at: now()
        });
      }
      throw error;
    }
  };

  if (window.XMLHttpRequest?.prototype) {
    const xhrMeta = new WeakMap();
    const originalOpen = window.XMLHttpRequest.prototype.open;
    const originalSend = window.XMLHttpRequest.prototype.send;
    window.XMLHttpRequest.prototype.open = function beforeUsersDoXhrOpen(method, url, ...rest) {
      xhrMeta.set(this, { method: method || "GET", url: String(url || "") });
      return originalOpen.call(this, method, url, ...rest);
    };
    window.XMLHttpRequest.prototype.send = function beforeUsersDoXhrSend(...args) {
      const meta = xhrMeta.get(this) || { method: "GET", url: "" };
      const started = performance.now();
      this.addEventListener(
        "loadend",
        () => {
          if (this.status >= 400 && !isOwnRequest(meta.url)) {
            pushLimited(state.networkEvents, {
              ...meta,
              status: this.status,
              duration_ms: Math.round(performance.now() - started),
              item_id: state.selectedItemId || null,
              at: now()
            });
          }
        },
        { once: true }
      );
      return originalSend.apply(this, args);
    };
  }

  const host = document.createElement("div");
  host.id = "beforeusersdo-widget-root";
  host.style.position = "absolute";
  host.style.inset = "0 auto auto 0";
  host.style.width = "0";
  host.style.height = "0";
  host.style.zIndex = "2147483647";
  host.style.pointerEvents = "none";
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: "open" });

  root.innerHTML = `
    <style>
      :host {
        all: initial;
        --bud-bg: #17191d;
        --bud-raised: #22252a;
        --bud-hover: #2d3137;
        --bud-line: #3a3f47;
        --bud-text: #f7f7f5;
        --bud-muted: #aeb4bd;
        --bud-faint: #7f8792;
        --bud-accent: #67b0ff;
        --bud-green: #64d394;
        --bud-red: #ff7d86;
        --bud-yellow: #f2c65f;
      }
      * { box-sizing: border-box; letter-spacing: 0; }
      button, textarea, select, input { font: inherit; }
      button { cursor: pointer; }
      .bud-pill, .bud-panel, .bud-toast, .bud-pin-layer, .bud-pin-dialog, .bud-pin {
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      .bud-pill {
        position: fixed;
        right: 16px;
        bottom: 16px;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 42px;
        border: 1px solid var(--bud-line);
        border-radius: 999px;
        background: var(--bud-bg);
        color: var(--bud-text);
        padding: 0 14px;
        box-shadow: 0 12px 30px rgba(0, 0, 0, .28);
        font-size: 13px;
        font-weight: 800;
        pointer-events: auto;
      }
      .bud-pill:hover { background: var(--bud-raised); }
      .bud-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--bud-green); }
      .bud-dot.is-error { background: var(--bud-red); }
      .bud-panel {
        position: fixed;
        right: 16px;
        bottom: 68px;
        width: min(390px, calc(100vw - 24px));
        max-height: min(650px, calc(100vh - 88px));
        display: none;
        flex-direction: column;
        overflow: hidden;
        border: 1px solid var(--bud-line);
        border-radius: 8px;
        background: var(--bud-bg);
        color: var(--bud-text);
        box-shadow: 0 20px 60px rgba(0, 0, 0, .38);
        pointer-events: auto;
      }
      .bud-panel.is-open { display: flex; }
      .bud-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        padding: 13px 14px 12px;
        border-bottom: 1px solid var(--bud-line);
        cursor: grab;
        user-select: none;
      }
      .bud-head:active { cursor: grabbing; }
      .bud-brand { font-size: 13px; font-weight: 850; line-height: 1.2; }
      .bud-review-title { margin-top: 3px; color: var(--bud-muted); font-size: 11px; line-height: 1.3; }
      .bud-close, .bud-nav {
        width: 32px;
        height: 32px;
        flex: 0 0 auto;
        border: 1px solid var(--bud-line);
        border-radius: 6px;
        background: var(--bud-raised);
        color: var(--bud-text);
        font-weight: 900;
      }
      .bud-close:hover, .bud-nav:hover:not(:disabled) { background: var(--bud-hover); }
      .bud-content { min-height: 0; overflow: auto; }
      .bud-progress-wrap { padding: 11px 14px 0; }
      .bud-progress-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .bud-progress-label { color: var(--bud-muted); font-size: 11px; font-weight: 750; }
      .bud-progress-track { height: 4px; margin-top: 8px; overflow: hidden; border-radius: 999px; background: var(--bud-raised); }
      .bud-progress-bar { width: 0; height: 100%; background: var(--bud-green); transition: width 160ms ease; }
      .bud-picker-wrap { padding: 10px 14px 0; }
      .bud-picker {
        width: 100%;
        min-height: 38px;
        border: 1px solid var(--bud-line);
        border-radius: 6px;
        background: var(--bud-raised);
        color: var(--bud-text);
        padding: 0 10px;
        font-size: 12px;
        font-weight: 700;
      }
      .bud-current { padding: 13px 14px 12px; }
      .bud-kicker { color: var(--bud-accent); font-size: 10px; font-weight: 850; text-transform: uppercase; }
      .bud-item-title { margin-top: 5px; font-size: 15px; font-weight: 850; line-height: 1.3; }
      .bud-instructions { margin: 7px 0 0; color: var(--bud-muted); font-size: 12px; line-height: 1.45; white-space: pre-wrap; }
      .bud-expected { margin-top: 8px; color: var(--bud-muted); font-size: 11px; }
      .bud-expected summary { color: var(--bud-faint); cursor: pointer; font-weight: 750; }
      .bud-expected div { margin-top: 5px; line-height: 1.4; }
      .bud-status-label { display: block; margin: 0 0 7px; color: var(--bud-muted); font-size: 11px; font-weight: 750; }
      .bud-statuses { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 5px; padding: 0 14px 12px; }
      .bud-status {
        min-width: 0;
        min-height: 34px;
        overflow: hidden;
        border: 1px solid var(--bud-line);
        border-radius: 6px;
        background: var(--bud-raised);
        color: var(--bud-muted);
        padding: 0 4px;
        font-size: 10px;
        font-weight: 800;
        text-overflow: ellipsis;
      }
      .bud-status:hover { background: var(--bud-hover); color: var(--bud-text); }
      .bud-status[aria-pressed="true"] { border-color: var(--bud-accent); color: var(--bud-text); box-shadow: inset 0 0 0 1px var(--bud-accent); }
      .bud-status[data-status="pass"][aria-pressed="true"] { border-color: var(--bud-green); box-shadow: inset 0 0 0 1px var(--bud-green); }
      .bud-status[data-status="fail"][aria-pressed="true"] { border-color: var(--bud-red); box-shadow: inset 0 0 0 1px var(--bud-red); }
      .bud-status[data-status="confusing"][aria-pressed="true"] { border-color: var(--bud-yellow); box-shadow: inset 0 0 0 1px var(--bud-yellow); }
      .bud-notes-wrap { padding: 0 14px 12px; }
      .bud-notes {
        width: 100%;
        min-height: 106px;
        max-height: 220px;
        resize: vertical;
        border: 1px solid var(--bud-line);
        border-radius: 6px;
        background: #101216;
        color: var(--bud-text);
        padding: 10px;
        font-size: 13px;
        line-height: 1.45;
        outline: none;
      }
      .bud-notes:focus { border-color: var(--bud-accent); box-shadow: 0 0 0 2px rgba(103, 176, 255, .18); }
      .bud-notes::placeholder { color: var(--bud-faint); }
      .bud-tools { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; padding: 0 14px 10px; }
      .bud-tool {
        min-height: 34px;
        border: 1px solid var(--bud-line);
        border-radius: 6px;
        background: var(--bud-raised);
        color: var(--bud-muted);
        padding: 0 5px;
        font-size: 10px;
        font-weight: 800;
      }
      .bud-tool:hover:not(:disabled) { background: var(--bud-hover); color: var(--bud-text); }
      .bud-tool.is-recording { border-color: var(--bud-red); color: var(--bud-red); }
      .bud-tool:disabled { cursor: wait; opacity: .6; }
      .bud-signals { min-height: 18px; padding: 0 14px 8px; color: var(--bud-faint); font-size: 10px; }
      .bud-evidence { display: none; gap: 6px; overflow-x: auto; padding: 0 14px 10px; }
      .bud-evidence.has-items { display: flex; }
      .bud-chip { flex: 0 0 auto; max-width: 190px; overflow: hidden; border: 1px solid var(--bud-line); border-radius: 999px; background: var(--bud-raised); color: var(--bud-muted); padding: 5px 8px; font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
      .bud-footer { display: grid; grid-template-columns: 32px 1fr 32px; gap: 8px; padding: 11px 14px 14px; border-top: 1px solid var(--bud-line); }
      .bud-save { min-height: 38px; border: 0; border-radius: 6px; background: #f4f5f7; color: #17191d; font-size: 12px; font-weight: 850; }
      .bud-save:hover:not(:disabled) { background: #fff; }
      .bud-save:disabled { cursor: wait; opacity: .65; }
      .bud-nav:disabled { cursor: not-allowed; opacity: .45; }
      .bud-toast { position: fixed; left: 50%; bottom: 18px; max-width: min(420px, calc(100vw - 24px)); transform: translate(-50%, 16px); opacity: 0; border: 1px solid var(--bud-line); border-radius: 6px; background: var(--bud-bg); color: var(--bud-text); padding: 9px 12px; box-shadow: 0 12px 30px rgba(0, 0, 0, .3); font-size: 12px; font-weight: 750; pointer-events: none; transition: opacity 140ms ease, transform 140ms ease; }
      .bud-toast.is-visible { opacity: 1; transform: translate(-50%, 0); }
      .bud-pin-layer { position: fixed; inset: 0; display: none; background: rgba(10, 12, 15, .1); cursor: crosshair; pointer-events: auto; }
      .bud-pin-layer.is-active { display: block; }
      .bud-pin-dialog { position: fixed; display: none; width: min(300px, calc(100vw - 20px)); border: 1px solid var(--bud-line); border-radius: 8px; background: var(--bud-bg); color: var(--bud-text); padding: 10px; box-shadow: 0 18px 50px rgba(0, 0, 0, .4); pointer-events: auto; }
      .bud-pin-dialog.is-open { display: block; }
      .bud-pin-text { width: 100%; min-height: 78px; resize: vertical; border: 1px solid var(--bud-line); border-radius: 6px; background: #101216; color: var(--bud-text); padding: 9px; font-size: 12px; outline: none; }
      .bud-pin-actions { display: flex; justify-content: flex-end; gap: 7px; margin-top: 8px; }
      .bud-pin-actions button { min-height: 32px; border: 1px solid var(--bud-line); border-radius: 6px; background: var(--bud-raised); color: var(--bud-text); padding: 0 10px; font-size: 11px; font-weight: 800; }
      .bud-pin-actions .bud-pin-save { border-color: var(--bud-accent); }
      .bud-pins { position: fixed; inset: 0; pointer-events: none; }
      .bud-pin { position: fixed; width: 26px; height: 26px; transform: translate(-50%, -50%); border: 1px solid #fff; border-radius: 50%; background: var(--bud-accent); color: #07121e; box-shadow: 0 5px 16px rgba(0, 0, 0, .3); font-size: 11px; font-weight: 900; pointer-events: auto; }
      .bud-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
      @media (max-width: 520px) {
        .bud-panel { right: 8px; bottom: 60px; width: calc(100vw - 16px); max-height: calc(100vh - 72px); }
        .bud-pill { right: 8px; bottom: 8px; }
        .bud-statuses { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .bud-tools { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media (prefers-reduced-motion: reduce) {
        .bud-progress-bar, .bud-toast { transition: none; }
      }
    </style>
    <button class="bud-pill" type="button" aria-expanded="false" aria-controls="bud-panel">
      <span class="bud-dot"></span>
      <span>QA Review</span>
    </button>
    <section class="bud-panel" id="bud-panel" aria-label="BeforeUsersDo review panel">
      <header class="bud-head">
        <div>
          <div class="bud-brand">BeforeUsersDo</div>
          <div class="bud-review-title">Loading review...</div>
        </div>
        <button class="bud-close" type="button" aria-label="Close review panel" title="Close">x</button>
      </header>
      <div class="bud-content">
        <div class="bud-progress-wrap">
          <div class="bud-progress-row">
            <span class="bud-progress-label">0 of 0 reviewed</span>
            <span class="bud-progress-label bud-status-summary">Ready</span>
          </div>
          <div class="bud-progress-track"><div class="bud-progress-bar"></div></div>
        </div>
        <div class="bud-picker-wrap"><select class="bud-picker" aria-label="Review item"></select></div>
        <div class="bud-current">
          <div class="bud-kicker">Current check</div>
          <div class="bud-item-title">Loading...</div>
          <p class="bud-instructions"></p>
          <details class="bud-expected"><summary>Expected result</summary><div></div></details>
        </div>
        <div class="bud-statuses" role="group" aria-label="Result">
          <button class="bud-status" type="button" data-status="pass" aria-pressed="false">Pass</button>
          <button class="bud-status" type="button" data-status="fail" aria-pressed="false">Issue</button>
          <button class="bud-status" type="button" data-status="confusing" aria-pressed="false">Confusing</button>
          <button class="bud-status" type="button" data-status="blocked" aria-pressed="false">Blocked</button>
          <button class="bud-status" type="button" data-status="skipped" aria-pressed="false">Skip</button>
        </div>
        <div class="bud-notes-wrap">
          <label class="bud-status-label" for="bud-notes">What did you notice?</label>
          <textarea class="bud-notes" id="bud-notes" placeholder="Describe what broke, confused you, or felt risky."></textarea>
        </div>
        <div class="bud-tools" aria-label="Evidence tools">
          <button class="bud-tool bud-screenshot" type="button" title="Capture a screenshot of a shared tab or screen">Screenshot</button>
          <button class="bud-tool bud-record" type="button" title="Record a shared tab or screen">Record</button>
          <button class="bud-tool bud-attach" type="button" title="Attach an image, video, or audio file">Attach</button>
          <button class="bud-tool bud-comment" type="button" title="Place a comment on this page">Pin note</button>
          <input class="bud-file bud-sr" type="file" accept="image/*,video/*,audio/*" />
        </div>
        <div class="bud-signals" aria-live="polite"></div>
        <div class="bud-evidence" aria-label="Saved evidence"></div>
      </div>
      <footer class="bud-footer">
        <button class="bud-nav bud-prev" type="button" aria-label="Previous item" title="Previous item">&lt;</button>
        <button class="bud-save" type="button">Save feedback</button>
        <button class="bud-nav bud-next" type="button" aria-label="Next item" title="Next item">&gt;</button>
      </footer>
    </section>
    <div class="bud-pin-layer" aria-hidden="true"></div>
    <div class="bud-pins" aria-hidden="true"></div>
    <div class="bud-pin-dialog" role="dialog" aria-label="Pinned page comment">
      <textarea class="bud-pin-text" placeholder="What should the developer notice here?"></textarea>
      <div class="bud-pin-actions">
        <button class="bud-pin-cancel" type="button">Cancel</button>
        <button class="bud-pin-save" type="button">Save pin</button>
      </div>
    </div>
    <div class="bud-toast" role="status" aria-live="polite"></div>
  `;

  const $ = (selector) => root.querySelector(selector);
  const panel = $(".bud-panel");
  const pill = $(".bud-pill");
  const dot = $(".bud-dot");
  const close = $(".bud-close");
  const reviewTitle = $(".bud-review-title");
  const progressLabel = $(".bud-progress-label");
  const progressBar = $(".bud-progress-bar");
  const statusSummary = $(".bud-status-summary");
  const pickerWrap = $(".bud-picker-wrap");
  const picker = $(".bud-picker");
  const itemTitle = $(".bud-item-title");
  const instructions = $(".bud-instructions");
  const expected = $(".bud-expected");
  const expectedText = $(".bud-expected div");
  const notes = $(".bud-notes");
  const statusButtons = Array.from(root.querySelectorAll(".bud-status"));
  const save = $(".bud-save");
  const previous = $(".bud-prev");
  const next = $(".bud-next");
  const screenshot = $(".bud-screenshot");
  const record = $(".bud-record");
  const attach = $(".bud-attach");
  const fileInput = $(".bud-file");
  const comment = $(".bud-comment");
  const signals = $(".bud-signals");
  const evidenceList = $(".bud-evidence");
  const toast = $(".bud-toast");
  const pinLayer = $(".bud-pin-layer");
  const pins = $(".bud-pins");
  const pinDialog = $(".bud-pin-dialog");
  const pinText = $(".bud-pin-text");
  const pinSave = $(".bud-pin-save");
  const pinCancel = $(".bud-pin-cancel");
  let toastTimer = null;

  function showToast(message, error = false) {
    toast.textContent = message;
    toast.style.borderColor = error ? "var(--bud-red)" : "var(--bud-line)";
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2600);
  }

  function setOpen(open) {
    panel.classList.toggle("is-open", open);
    pill.setAttribute("aria-expanded", String(open));
  }

  function draftKey(itemId) {
    return `beforeusersdo:draft:${config.sessionId}:${itemId}`;
  }

  function readDraft(item) {
    try {
      const parsed = JSON.parse(localStorage.getItem(draftKey(item.id)) || "null");
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  function writeDraft() {
    const item = selectedItem();
    if (!item) return;
    try {
      localStorage.setItem(draftKey(item.id), JSON.stringify({ status: state.selectedStatus, notes: notes.value }));
    } catch {
      // A blocked localStorage write should not block review submission.
    }
  }

  function clearDraft(itemId) {
    try {
      localStorage.removeItem(draftKey(itemId));
    } catch {
      // Ignore unavailable localStorage.
    }
  }

  function selectedIndex() {
    return Math.max(0, state.session?.items?.findIndex((item) => item.id === state.selectedItemId) ?? 0);
  }

  function selectedItem() {
    return state.session?.items?.find((item) => item.id === state.selectedItemId) || state.session?.items?.[0] || null;
  }

  function statusLabel(value) {
    return ({ pending: "Pending", reviewed: "Reviewed", pass: "Pass", fail: "Issue", confusing: "Confusing", blocked: "Blocked", skipped: "Skipped" })[value] || "Pending";
  }

  function selectItem(itemId) {
    const item = state.session?.items?.find((entry) => entry.id === itemId);
    if (!item) return;
    state.selectedItemId = item.id;
    const draft = readDraft(item);
    state.selectedStatus = draft?.status || item.status || "pending";
    notes.value = draft?.notes ?? item.notes ?? "";
    render();
  }

  function signalCount() {
    return state.consoleEvents.length + state.networkEvents.length + state.pageErrors.length;
  }

  function currentContext() {
    recordVisit();
    const belongsToCurrentItem = (entry) => !entry.item_id || entry.item_id === state.selectedItemId;
    return {
      page_url: window.location.href,
      page_title: document.title,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        device_pixel_ratio: window.devicePixelRatio || 1
      },
      user_agent: navigator.userAgent,
      page_visits: state.pageVisits,
      console_events: state.consoleEvents.filter(belongsToCurrentItem),
      network_events: state.networkEvents.filter(belongsToCurrentItem),
      page_errors: state.pageErrors.filter(belongsToCurrentItem),
      evidence_events: state.evidenceEvents.filter(belongsToCurrentItem)
    };
  }

  function renderPins() {
    pins.replaceChildren();
    const events = (selectedItem()?.context?.evidence_events || []).concat(
      state.evidenceEvents.filter((entry) => !entry.item_id || entry.item_id === state.selectedItemId)
    );
    const seen = new Set();
    const visible = events.filter((entry) => {
      if (entry.type !== "pin_comment" || entry.page_url !== window.location.href) return false;
      const key = entry.id || `${entry.page_x}:${entry.page_y}:${entry.text}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return Number.isFinite(entry.page_x) && Number.isFinite(entry.page_y);
    });
    visible.forEach((entry, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "bud-pin";
      button.textContent = String(index + 1);
      button.title = trim(entry.text || "Pinned note", 300);
      button.style.left = `${entry.page_x * 100}vw`;
      button.style.top = `${entry.page_y * 100}vh`;
      button.addEventListener("click", () => showToast(entry.text || "Pinned note"));
      pins.appendChild(button);
    });
  }

  function renderEvidence(item) {
    evidenceList.replaceChildren();
    for (const entry of item?.evidence || []) {
      const chip = document.createElement("span");
      chip.className = "bud-chip";
      chip.textContent = `${entry.kind}: ${entry.label}`;
      chip.title = entry.label;
      evidenceList.appendChild(chip);
    }
    evidenceList.classList.toggle("has-items", Boolean(item?.evidence?.length));
  }

  function render() {
    const session = state.session;
    const item = selectedItem();
    if (!session || !item) return;
    const items = session.items || [];
    const completed = items.filter((entry) => entry.status !== "pending").length;
    const index = selectedIndex();

    reviewTitle.textContent = session.title || "Manual QA review";
    progressLabel.textContent = `${completed} of ${items.length} reviewed`;
    progressBar.style.width = `${items.length ? (completed / items.length) * 100 : 0}%`;
    statusSummary.textContent = session.status === "completed" ? "Complete" : session.status === "in_progress" ? "In progress" : "Ready";
    pickerWrap.hidden = session.review_type === "freestyle" || items.length < 2;
    picker.replaceChildren();
    items.forEach((entry, itemIndex) => {
      const option = document.createElement("option");
      option.value = entry.id;
      option.textContent = `${itemIndex + 1}. ${statusLabel(entry.status)} - ${entry.title}`;
      option.selected = entry.id === item.id;
      picker.appendChild(option);
    });
    itemTitle.textContent = item.title || `Item ${index + 1}`;
    instructions.textContent = item.instructions || "Explore this part of the product and record what happens.";
    expected.hidden = !item.expected;
    expectedText.textContent = item.expected || "";
    statusButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.status === state.selectedStatus)));
    previous.disabled = index <= 0;
    next.disabled = index >= items.length - 1;
    save.textContent = session.review_type === "freestyle" ? "Save feedback" : "Save item";
    const captured = signalCount();
    signals.textContent = captured ? `${captured} diagnostic signal${captured === 1 ? "" : "s"} captured` : "Page context will be saved with your feedback";
    renderEvidence(item);
    renderPins();
  }

  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set("x-beforeusersdo-token", config.token);
    let body = options.body;
    if (body && !(body instanceof Blob) && !(body instanceof ArrayBuffer) && typeof body !== "string") {
      headers.set("content-type", "application/json");
      body = JSON.stringify(body);
    }
    const response = await originalFetch(`${config.apiBase}${path}`, {
      method: options.method || "GET",
      headers,
      body
    });
    const contentType = response.headers.get("content-type") || "";
    const payload = contentType.includes("application/json") ? await response.json() : await response.text();
    if (!response.ok) throw new Error(payload?.error || payload || `Request failed (${response.status})`);
    return payload;
  }

  async function loadSession() {
    try {
      const payload = await request(`/api/reviews/${encodeURIComponent(config.sessionId)}/widget`);
      state.session = payload.session;
      state.selectedItemId = payload.session.items?.find((item) => item.status === "pending")?.id || payload.session.items?.[0]?.id || "";
      selectItem(state.selectedItemId);
      dot.classList.remove("is-error");
    } catch (error) {
      dot.classList.add("is-error");
      reviewTitle.textContent = "Could not load review";
      showToast(error?.message || "Could not load review", true);
    }
  }

  async function saveFeedback() {
    const item = selectedItem();
    if (!item || state.saving) return;
    if (state.selectedStatus === "pending" && !notes.value.trim()) {
      showToast("Choose a result or add a note.", true);
      notes.focus();
      return;
    }
    state.saving = true;
    save.disabled = true;
    save.textContent = "Saving...";
    try {
      const payload = await request(`/api/reviews/${encodeURIComponent(config.sessionId)}/feedback`, {
        method: "POST",
        body: {
          item_id: item.id,
          status: state.selectedStatus,
          notes: notes.value,
          context: currentContext()
        }
      });
      state.session = payload.session;
      clearDraft(item.id);
      const savedItem = state.session.items.find((entry) => entry.id === item.id);
      state.selectedStatus = savedItem?.status || state.selectedStatus;
      notes.value = savedItem?.notes || "";
      render();
      showToast(state.session.status === "completed" ? "Review complete." : "Feedback saved.");
    } catch (error) {
      showToast(error?.message || "Could not save feedback", true);
    } finally {
      state.saving = false;
      save.disabled = false;
      render();
    }
  }

  function kindFromType(type) {
    if (type.startsWith("image/")) return "screenshot";
    if (type.startsWith("video/")) return "video";
    if (type.startsWith("audio/")) return "audio";
    return "file";
  }

  async function uploadEvidence(blob, kind, label) {
    const item = selectedItem();
    if (!item) return;
    const params = new URLSearchParams({ kind, label });
    const payload = await request(
      `/api/reviews/${encodeURIComponent(config.sessionId)}/items/${encodeURIComponent(item.id)}/evidence?${params}`,
      {
        method: "POST",
        headers: { "content-type": blob.type || "application/octet-stream" },
        body: blob
      }
    );
    state.session = payload.session;
    render();
    showToast(`${label} saved.`);
  }

  async function captureScreenshot() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showToast("Screen capture is not supported in this browser.", true);
      return;
    }
    screenshot.disabled = true;
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, preferCurrentTab: true });
      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      await Promise.race([
        video.play(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Screen capture did not produce a frame")), 5000))
      ]);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare screenshot canvas");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png", 0.92));
      if (!blob) throw new Error("Could not create screenshot");
      await uploadEvidence(blob, "screenshot", `Screenshot ${new Date().toLocaleTimeString()}`);
    } catch (error) {
      if (error?.name !== "NotAllowedError") showToast(error?.message || "Could not capture screenshot", true);
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      screenshot.disabled = false;
    }
  }

  function supportedRecordingType() {
    const candidates = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    return candidates.find((type) => window.MediaRecorder?.isTypeSupported?.(type)) || "";
  }

  async function stopRecording() {
    if (!state.recording) return;
    clearTimeout(state.recordingTimer);
    state.recordingTimer = null;
    const { recorder, stream } = state.recording;
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
  }

  async function toggleRecording() {
    if (state.recording) {
      await stopRecording();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
      showToast("Screen recording is not supported in this browser.", true);
      return;
    }
    record.disabled = true;
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true, preferCurrentTab: true });
      const chunks = [];
      const type = supportedRecordingType();
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      state.recording = { recorder, stream, chunks, type: type || recorder.mimeType || "video/webm" };
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data?.size) chunks.push(event.data);
      });
      recorder.addEventListener(
        "stop",
        async () => {
          const finished = state.recording;
          state.recording = null;
          record.classList.remove("is-recording");
          record.textContent = "Record";
          record.disabled = true;
          try {
            const blob = new Blob(finished?.chunks || chunks, { type: finished?.type || type || "video/webm" });
            if (blob.size) await uploadEvidence(blob, "video", `Screen recording ${new Date().toLocaleTimeString()}`);
          } catch (error) {
            showToast(error?.message || "Could not save recording", true);
          } finally {
            record.disabled = false;
          }
        },
        { once: true }
      );
      stream.getVideoTracks()[0]?.addEventListener("ended", stopRecording, { once: true });
      recorder.start(1000);
      record.textContent = "Stop";
      record.classList.add("is-recording");
      state.recordingTimer = setTimeout(stopRecording, MAX_RECORDING_MS);
      showToast("Recording started.");
    } catch (error) {
      clearTimeout(state.recordingTimer);
      state.recordingTimer = null;
      stream?.getTracks().forEach((track) => track.stop());
      state.recording = null;
      record.classList.remove("is-recording");
      record.textContent = "Record";
      if (error?.name !== "NotAllowedError") showToast(error?.message || "Could not start recording", true);
    } finally {
      record.disabled = false;
    }
  }

  function exitPinMode() {
    pinLayer.classList.remove("is-active");
    pinDialog.classList.remove("is-open");
    pinText.value = "";
    state.pinDraft = null;
    if (state.panelWasOpen) setOpen(true);
  }

  function enterPinMode() {
    state.panelWasOpen = panel.classList.contains("is-open");
    setOpen(false);
    pinLayer.classList.add("is-active");
    showToast("Click the page where the note belongs.");
  }

  async function savePin() {
    const text = pinText.value.trim();
    if (!state.pinDraft || !text) {
      pinText.focus();
      return;
    }
    const event = {
      id: `pin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      type: "pin_comment",
      text,
      item_id: selectedItem()?.id || state.selectedItemId,
      page_url: window.location.href,
      page_x: state.pinDraft.pageX,
      page_y: state.pinDraft.pageY,
      at: now()
    };
    pushLimited(state.evidenceEvents, event);
    exitPinMode();
    renderPins();
    writeDraft();
    try {
      const item = selectedItem();
      const payload = await request(`/api/reviews/${encodeURIComponent(config.sessionId)}/items/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        body: { context: currentContext() }
      });
      state.session = payload.session;
      render();
      showToast("Pinned note saved.");
    } catch (error) {
      showToast("Pin kept in this draft; save feedback to retry.", true);
    }
  }

  pill.addEventListener("click", () => setOpen(!panel.classList.contains("is-open")));
  close.addEventListener("click", () => setOpen(false));
  picker.addEventListener("change", () => selectItem(picker.value));
  notes.addEventListener("input", writeDraft);
  save.addEventListener("click", saveFeedback);
  statusButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedStatus = state.selectedStatus === button.dataset.status ? "pending" : button.dataset.status;
      writeDraft();
      render();
    });
  });
  previous.addEventListener("click", () => {
    const item = state.session?.items?.[selectedIndex() - 1];
    if (item) selectItem(item.id);
  });
  next.addEventListener("click", () => {
    const item = state.session?.items?.[selectedIndex() + 1];
    if (item) selectItem(item.id);
  });
  screenshot.addEventListener("click", captureScreenshot);
  record.addEventListener("click", toggleRecording);
  attach.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    attach.disabled = true;
    try {
      await uploadEvidence(file, kindFromType(file.type), file.name || "Attached evidence");
    } catch (error) {
      showToast(error?.message || "Could not upload file", true);
    } finally {
      attach.disabled = false;
      fileInput.value = "";
    }
  });
  comment.addEventListener("click", enterPinMode);
  pinLayer.addEventListener("click", (event) => {
    state.pinDraft = { pageX: event.clientX / window.innerWidth, pageY: event.clientY / window.innerHeight };
    pinLayer.classList.remove("is-active");
    const width = Math.min(300, window.innerWidth - 20);
    const left = Math.min(window.innerWidth - width - 10, Math.max(10, event.clientX + 10));
    const top = Math.min(window.innerHeight - 150, Math.max(10, event.clientY + 10));
    pinDialog.style.left = `${left}px`;
    pinDialog.style.top = `${top}px`;
    pinDialog.classList.add("is-open");
    pinText.focus();
  });
  pinSave.addEventListener("click", savePin);
  pinCancel.addEventListener("click", exitPinMode);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (pinLayer.classList.contains("is-active") || pinDialog.classList.contains("is-open")) exitPinMode();
    else if (panel.classList.contains("is-open")) setOpen(false);
  });

  let drag = null;
  $(".bud-head").addEventListener("pointerdown", (event) => {
    if (event.target.closest("button") || window.innerWidth < 640) return;
    const bounds = panel.getBoundingClientRect();
    drag = { x: event.clientX, y: event.clientY, left: bounds.left, top: bounds.top };
    panel.style.right = "auto";
    panel.style.bottom = "auto";
    event.currentTarget.setPointerCapture(event.pointerId);
  });
  $(".bud-head").addEventListener("pointermove", (event) => {
    if (!drag) return;
    const left = Math.min(window.innerWidth - panel.offsetWidth - 8, Math.max(8, drag.left + event.clientX - drag.x));
    const top = Math.min(window.innerHeight - panel.offsetHeight - 8, Math.max(8, drag.top + event.clientY - drag.y));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  });
  $(".bud-head").addEventListener("pointerup", () => {
    drag = null;
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth < 640) {
      panel.style.left = "";
      panel.style.top = "";
      panel.style.right = "";
      panel.style.bottom = "";
    }
    renderPins();
  });

  loadSession();
})();
