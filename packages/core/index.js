import { randomUUID } from "node:crypto";

export const REVIEW_SCHEMA_VERSION = "beforeusersdo.manual.v1";

const REVIEW_TYPES = new Set(["freestyle", "checklist"]);
const ITEM_STATUSES = new Set(["pending", "reviewed", "pass", "fail", "confusing", "blocked", "skipped"]);
const MAX_CHECKLIST_ITEMS = 50;
const MAX_CONTEXT_EVENTS = 120;
const MAX_EVIDENCE_ITEMS = 40;
const MAX_FEEDBACK_EVENTS = 500;

const SENSITIVE_QUERY_KEYS = new Set([
  "access_token",
  "api_key",
  "apikey",
  "auth",
  "authorization",
  "code",
  "id_token",
  "key",
  "password",
  "refresh_token",
  "secret",
  "session",
  "signature",
  "token"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function clampNumber(value, min, max, fallback = null) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function sanitizeId(value, fallback = "") {
  return sanitizeString(value, 120).replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || fallback;
}

function sanitizeTimestamp(value) {
  const text = sanitizeString(value, 128);
  return text || null;
}

export function sanitizeString(value, maxLength = 4000) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\u0000/g, "").trim().slice(0, maxLength);
}

export function normalizeReviewType(value) {
  const raw = sanitizeString(value, 40).toLowerCase().replace(/[_\s-]+/g, "_");
  if (["freeform", "free_form", "free_style", "recording"].includes(raw)) return "freestyle";
  if (["focused", "itemized", "focused_itemized", "test_plan"].includes(raw)) return "checklist";
  return REVIEW_TYPES.has(raw) ? raw : "freestyle";
}

export function normalizeItemStatus(value) {
  const raw = sanitizeString(value, 40).toLowerCase().replace(/[_\s-]+/g, "_");
  if (["issue", "failed", "failure", "broken"].includes(raw)) return "fail";
  if (["skip", "not_applicable", "n_a"].includes(raw)) return "skipped";
  if (["done", "complete", "completed", "noted"].includes(raw)) return "reviewed";
  return ITEM_STATUSES.has(raw) ? raw : "pending";
}

export function redactSensitiveText(value) {
  const text = sanitizeString(value, 200000);
  if (!text) return "";

  return text
    .replace(/\b(bearer\s+)[a-z0-9._~+/=-]+/gi, "$1[redacted]")
    .replace(/\b(access[_-]?token|refresh[_-]?token|id[_-]?token|token|client[_-]?secret|secret|password|api[_-]?key|authorization)=([a-z0-9._~+/=-]+)/gi, "$1=[redacted]")
    .replace(/(["'](?:access[_-]?token|refresh[_-]?token|id[_-]?token|token|client[_-]?secret|secret|password|api[_-]?key|authorization)["']\s*:\s*["'])[^"']+(["'])/gi, "$1[redacted]$2")
    .replace(/\b(beforeusersdo_(?:widget|review)_)[a-z0-9._-]+/gi, "$1[redacted]");
}

export function redactUrl(value) {
  const raw = sanitizeString(value, 4096);
  if (!raw) return "";

  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  try {
    const parsed = new URL(raw, "https://beforeusersdo.invalid");
    if (absolute && !["http:", "https:"].includes(parsed.protocol)) return redactSensitiveText(raw);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase()) || /token|secret|password|key|auth|code|signature/i.test(key)) {
        parsed.searchParams.set(key, "[redacted]");
      }
    }
    parsed.username = parsed.username ? "[redacted]" : "";
    parsed.password = parsed.password ? "[redacted]" : "";
    parsed.hash = parsed.hash ? redactSensitiveText(parsed.hash) : "";
    if (!absolute) return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    return parsed.toString();
  } catch {
    return redactSensitiveText(raw);
  }
}

function normalizePageVisit(value) {
  if (!isPlainObject(value)) return null;
  const url = redactUrl(value.url || value.page_url || value.pageUrl || "");
  if (!url) return null;
  return {
    url,
    title: redactSensitiveText(value.title || value.page_title || value.pageTitle).slice(0, 300) || null,
    at: sanitizeTimestamp(value.at || value.created_at || value.createdAt)
  };
}

function normalizeConsoleEvent(value) {
  if (!isPlainObject(value)) return null;
  const message = redactSensitiveText(value.message || value.text || "").slice(0, 2000);
  if (!message) return null;
  const rawLevel = sanitizeString(value.level || value.type, 20).toLowerCase();
  return {
    level: ["warn", "warning", "error"].includes(rawLevel) ? (rawLevel === "warning" ? "warn" : rawLevel) : "log",
    message,
    at: sanitizeTimestamp(value.at || value.created_at || value.createdAt)
  };
}

function normalizeNetworkEvent(value) {
  if (!isPlainObject(value)) return null;
  const url = redactUrl(value.url || "");
  const message = redactSensitiveText(value.message || value.error || "").slice(0, 1200);
  if (!url && !message) return null;
  return {
    method: sanitizeString(value.method, 16).toUpperCase() || "GET",
    url: url || null,
    status: clampNumber(value.status, 0, 999, null),
    duration_ms: clampNumber(value.duration_ms ?? value.durationMs, 0, 3_600_000, null),
    message: message || null,
    at: sanitizeTimestamp(value.at || value.created_at || value.createdAt)
  };
}

function normalizePageError(value) {
  if (!isPlainObject(value)) return null;
  const message = redactSensitiveText(value.message || value.error || "").slice(0, 2000);
  if (!message) return null;
  return {
    type: sanitizeString(value.type, 40) || "error",
    message,
    url: redactUrl(value.url || value.page_url || value.pageUrl || "") || null,
    at: sanitizeTimestamp(value.at || value.created_at || value.createdAt)
  };
}

function normalizeEvidenceEvent(value) {
  if (!isPlainObject(value)) return null;
  const type = sanitizeString(value.type || value.kind, 60) || "note";
  const text = redactSensitiveText(value.text || value.note || value.comment || "").slice(0, 4000);
  return {
    id: sanitizeId(value.id || value.event_id || value.eventId, `event-${randomUUID().slice(0, 8)}`),
    type,
    text: text || null,
    label: redactSensitiveText(value.label).slice(0, 240) || null,
    page_url: redactUrl(value.page_url || value.pageUrl || "") || null,
    page_x: clampNumber(value.page_x ?? value.pageX, 0, 1, null),
    page_y: clampNumber(value.page_y ?? value.pageY, 0, 1, null),
    at: sanitizeTimestamp(value.at || value.created_at || value.createdAt)
  };
}

function normalizeEventList(value, normalizer) {
  if (!Array.isArray(value)) return [];
  return value.map(normalizer).filter(Boolean).slice(-MAX_CONTEXT_EVENTS);
}

export function normalizeReviewContext(value, previous = {}) {
  const source = isPlainObject(value) ? value : {};
  const fallback = isPlainObject(previous) ? previous : {};
  const viewportSource = isPlainObject(source.viewport) ? source.viewport : fallback.viewport;
  const chooseList = (snake, camel, normalizer) => {
    if (Object.prototype.hasOwnProperty.call(source, snake) || Object.prototype.hasOwnProperty.call(source, camel)) {
      return normalizeEventList(source[snake] ?? source[camel], normalizer);
    }
    return normalizeEventList(fallback[snake], normalizer);
  };

  return {
    page_url: redactUrl(source.page_url ?? source.pageUrl ?? fallback.page_url ?? ""),
    page_title: redactSensitiveText(source.page_title ?? source.pageTitle ?? fallback.page_title ?? "").slice(0, 300),
    viewport: isPlainObject(viewportSource)
      ? {
          width: clampNumber(viewportSource.width, 0, 100_000, null),
          height: clampNumber(viewportSource.height, 0, 100_000, null),
          device_pixel_ratio: clampNumber(viewportSource.device_pixel_ratio ?? viewportSource.devicePixelRatio, 0, 20, null)
        }
      : {},
    user_agent: sanitizeString(source.user_agent ?? source.userAgent ?? fallback.user_agent ?? "", 500),
    page_visits: chooseList("page_visits", "pageVisits", normalizePageVisit),
    console_events: chooseList("console_events", "consoleEvents", normalizeConsoleEvent),
    network_events: chooseList("network_events", "networkEvents", normalizeNetworkEvent),
    page_errors: chooseList("page_errors", "pageErrors", normalizePageError),
    evidence_events: chooseList("evidence_events", "evidenceEvents", normalizeEvidenceEvent)
  };
}

function normalizeEvidence(value) {
  if (!isPlainObject(value)) return null;
  const kind = sanitizeString(value.kind || value.type, 40).toLowerCase();
  if (!["screenshot", "video", "audio", "file"].includes(kind)) return null;
  return {
    id: sanitizeId(value.id || value.evidence_id || value.evidenceId, `evidence-${randomUUID().slice(0, 8)}`),
    kind,
    label: redactSensitiveText(value.label || value.filename || value.fileName).slice(0, 240) || `${kind} evidence`,
    content_type: sanitizeString(value.content_type || value.contentType, 120) || "application/octet-stream",
    size: clampNumber(value.size, 0, Number.MAX_SAFE_INTEGER, 0),
    storage_path: sanitizeString(value.storage_path || value.storagePath, 1000) || null,
    created_at: sanitizeTimestamp(value.created_at || value.createdAt) || new Date().toISOString()
  };
}

function normalizeChecklistItem(item, index, usedIds) {
  const source = isPlainObject(item) ? item : { title: item };
  const fallbackId = `item-${index + 1}`;
  const baseId = sanitizeId(source.id || source.item_id || source.itemId, fallbackId);
  let id = baseId;
  let suffix = 2;
  while (usedIds.has(id)) id = `${baseId}-${suffix++}`;
  usedIds.add(id);

  return {
    id,
    title: redactSensitiveText(source.title || source.label || `Item ${index + 1}`).slice(0, 180),
    instructions: redactSensitiveText(source.instructions || source.prompt || source.description || "").slice(0, 2400),
    expected: redactSensitiveText(source.expected || source.expected_success || source.expectedSuccess || "").slice(0, 1600),
    start_url: redactUrl(source.start_url || source.startUrl || source.url || ""),
    status: normalizeItemStatus(source.status),
    notes: redactSensitiveText(source.notes || source.note || "").slice(0, 20_000),
    context: normalizeReviewContext(source.context || source.widget_context || source.widgetContext),
    evidence: (Array.isArray(source.evidence) ? source.evidence : []).map(normalizeEvidence).filter(Boolean).slice(-MAX_EVIDENCE_ITEMS),
    created_at: sanitizeTimestamp(source.created_at || source.createdAt),
    updated_at: sanitizeTimestamp(source.updated_at || source.updatedAt),
    reviewed_at: sanitizeTimestamp(source.reviewed_at || source.reviewedAt)
  };
}

function buildItems(input, reviewType, now) {
  const usedIds = new Set();
  if (reviewType === "freestyle") {
    return [
      normalizeChecklistItem(
        {
          id: "freestyle",
          title: sanitizeString(input.freestyle_title || input.freestyleTitle || input.title, 180) || "Freestyle review",
          instructions:
            sanitizeString(input.freestyle_prompt || input.freestylePrompt || input.instructions, 2400) ||
            "Explore freely and record anything broken, confusing, risky, or unfinished.",
          expected: input.expected || input.expected_success || input.expectedSuccess,
          start_url: input.target_url || input.targetUrl || "",
          created_at: now
        },
        0,
        usedIds
      )
    ];
  }

  const rawItems = Array.isArray(input.items)
    ? input.items
    : Array.isArray(input.checklist)
      ? input.checklist
      : Array.isArray(input.test_plan)
        ? input.test_plan
        : [];

  const items = rawItems.length
    ? rawItems.slice(0, MAX_CHECKLIST_ITEMS)
    : [
        {
          id: "main-flow",
          title: "Main flow",
          instructions: "Try the primary user flow and mark what happens.",
          start_url: input.target_url || input.targetUrl || ""
        }
      ];

  return items.map((item, index) =>
    normalizeChecklistItem(
      isPlainObject(item) ? { ...item, created_at: now } : { title: item, created_at: now },
      index,
      usedIds
    )
  );
}

export function getReviewSummary(session) {
  const counts = {
    pending: 0,
    reviewed: 0,
    pass: 0,
    fail: 0,
    confusing: 0,
    blocked: 0,
    skipped: 0
  };
  for (const item of session?.items || []) {
    counts[normalizeItemStatus(item?.status)] += 1;
  }
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const completed = total - counts.pending;
  return {
    total,
    completed,
    counts,
    status: total > 0 && counts.pending === 0 ? "completed" : completed > 0 ? "in_progress" : "ready"
  };
}

function syncReviewSummary(session, now = new Date().toISOString()) {
  const summary = getReviewSummary(session);
  session.status = summary.status;
  session.counts = summary.counts;
  session.updated_at = now;
  session.completed_at = summary.status === "completed" ? session.completed_at || now : null;
  return session;
}

export function createReviewSession(input = {}) {
  const reviewType = normalizeReviewType(input.review_type || input.reviewType || input.review_mode || input.reviewMode);
  const now = new Date().toISOString();
  const sessionId =
    sanitizeId(input.session_id || input.sessionId, "") ||
    `bud_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;

  const session = {
    schema_version: REVIEW_SCHEMA_VERSION,
    id: sessionId,
    session_id: sessionId,
    title: redactSensitiveText(input.title || input.feature_name || input.featureName).slice(0, 180) || "BeforeUsersDo review",
    review_type: reviewType,
    runner: sanitizeString(input.runner, 80) || "team",
    target_url: redactUrl(input.target_url || input.targetUrl || input.url || ""),
    status: "ready",
    counts: {},
    created_at: now,
    updated_at: now,
    completed_at: null,
    widget: {
      installed: false,
      installed_at: null,
      last_seen_at: null
    },
    items: buildItems(input, reviewType, now),
    feedback: []
  };

  return syncReviewSummary(session, now);
}

export function markReviewOpened(session) {
  const now = new Date().toISOString();
  session.widget = {
    ...(isPlainObject(session.widget) ? session.widget : {}),
    installed: true,
    installed_at: session.widget?.installed_at || now,
    last_seen_at: now
  };
  session.updated_at = now;
  return session;
}

export function updateReviewItem(session, itemId, patch = {}) {
  const id = sanitizeId(itemId);
  const item = session?.items?.find((entry) => entry.id === id);
  if (!item) throw new Error(`Review item not found: ${id}`);

  const now = new Date().toISOString();
  if (patch.status !== undefined) item.status = normalizeItemStatus(patch.status);
  if (patch.notes !== undefined || patch.note !== undefined) {
    item.notes = redactSensitiveText(patch.notes ?? patch.note ?? "").slice(0, 20_000);
  }
  if (patch.context !== undefined || patch.widget_context !== undefined || patch.widgetContext !== undefined) {
    item.context = normalizeReviewContext(patch.context ?? patch.widget_context ?? patch.widgetContext, item.context);
  }
  item.updated_at = now;
  item.reviewed_at = item.status !== "pending" ? item.reviewed_at || now : null;
  return syncReviewSummary(session, now);
}

export function addReviewFeedback(session, input = {}) {
  const now = new Date().toISOString();
  const requestedItemId = sanitizeId(input.item_id || input.itemId || "freestyle");
  const existing = session?.items?.find((item) => item.id === requestedItemId) || session?.items?.[0];
  if (!existing) throw new Error("Review session has no items");

  const notes = redactSensitiveText(input.notes ?? input.note ?? input.comment ?? input.feedback ?? "").slice(0, 20_000);
  const requestedStatus = sanitizeString(input.status, 40);
  const normalizedStatus = requestedStatus ? normalizeItemStatus(requestedStatus) : existing.status;
  const nextStatus = normalizedStatus === "pending" && notes ? "reviewed" : normalizedStatus;
  const context = normalizeReviewContext(input.context, existing.context);
  updateReviewItem(session, existing.id, { status: nextStatus, notes, context });

  session.feedback = Array.isArray(session.feedback) ? session.feedback : [];
  session.feedback.push({
    id: sanitizeId(input.id || input.feedback_id || input.feedbackId, `feedback-${randomUUID().slice(0, 10)}`),
    item_id: existing.id,
    status: nextStatus,
    notes,
    context,
    created_at: now
  });
  session.feedback = session.feedback.slice(-MAX_FEEDBACK_EVENTS);
  return syncReviewSummary(session, now);
}

export function appendReviewEvidence(session, itemId, input = {}) {
  const id = sanitizeId(itemId);
  const item = session?.items?.find((entry) => entry.id === id);
  if (!item) throw new Error(`Review item not found: ${id}`);
  const evidence = normalizeEvidence(input);
  if (!evidence) throw new Error("Evidence kind must be screenshot, video, audio, or file");
  item.evidence = Array.isArray(item.evidence) ? item.evidence : [];
  item.evidence = [...item.evidence.filter((entry) => entry.id !== evidence.id), evidence].slice(-MAX_EVIDENCE_ITEMS);
  item.updated_at = evidence.created_at;
  syncReviewSummary(session, evidence.created_at);
  return evidence;
}

export function toPublicReviewSession(session) {
  const clone = JSON.parse(JSON.stringify(session || {}));
  delete clone.access;
  for (const item of clone.items || []) {
    for (const evidence of item.evidence || []) delete evidence.storage_path;
  }
  return clone;
}

function markdownText(value) {
  return redactSensitiveText(value).replace(/\r\n/g, "\n").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function diagnosticLines(context = {}) {
  const lines = [];
  const errors = Array.isArray(context.page_errors) ? context.page_errors : [];
  const consoleEvents = Array.isArray(context.console_events) ? context.console_events : [];
  const networkEvents = Array.isArray(context.network_events) ? context.network_events : [];
  const visits = Array.isArray(context.page_visits) ? context.page_visits : [];
  if (errors.length) lines.push(`- Page errors: ${errors.length}`);
  if (consoleEvents.length) lines.push(`- Console warnings/errors: ${consoleEvents.length}`);
  if (networkEvents.length) lines.push(`- Failed network requests: ${networkEvents.length}`);
  if (visits.length) lines.push(`- Pages visited: ${visits.length}`);
  return lines;
}

export function exportReviewMarkdown(session) {
  const safe = toPublicReviewSession(session);
  const summary = getReviewSummary(safe);
  const lines = [
    "# BeforeUsersDo QA Report",
    "",
    `- Title: ${markdownText(safe.title || "BeforeUsersDo review")}`,
    `- Review type: ${markdownText(safe.review_type || "freestyle")}`,
    `- Runner: ${markdownText(safe.runner || "team")}`,
    `- Target: ${redactUrl(safe.target_url || "") || "not set"}`,
    `- Status: ${summary.status}`,
    `- Created: ${markdownText(safe.created_at || "")}`,
    `- Updated: ${markdownText(safe.updated_at || "")}`,
    "",
    "## Summary",
    "",
    `- Items: ${summary.total}`,
    `- Pass: ${summary.counts.pass}`,
    `- Issues: ${summary.counts.fail}`,
    `- Confusing: ${summary.counts.confusing}`,
    `- Blocked: ${summary.counts.blocked}`,
    `- Reviewed without verdict: ${summary.counts.reviewed}`,
    `- Skipped: ${summary.counts.skipped}`,
    `- Pending: ${summary.counts.pending}`,
    "",
    safe.review_type === "checklist" ? "## Checklist" : "## Freestyle Review",
    ""
  ];

  for (const [index, item] of (safe.items || []).entries()) {
    lines.push(
      `### ${index + 1}. ${markdownText(item.title || item.id)}`,
      "",
      `- Status: ${markdownText(item.status || "pending")}`,
      item.start_url ? `- Start URL: ${redactUrl(item.start_url)}` : "",
      item.context?.page_url ? `- Page at capture: ${redactUrl(item.context.page_url)}` : "",
      item.context?.page_title ? `- Page title: ${markdownText(item.context.page_title)}` : "",
      ...diagnosticLines(item.context),
      "",
      item.instructions ? `**Instructions:** ${markdownText(item.instructions)}` : "",
      item.expected ? `**Expected:** ${markdownText(item.expected)}` : "",
      item.notes ? `**Tester notes:** ${markdownText(item.notes)}` : "**Tester notes:** No notes recorded.",
      ""
    );
    if (item.evidence?.length) {
      lines.push("**Evidence:**", "");
      for (const evidence of item.evidence) {
        lines.push(`- ${markdownText(evidence.label)} (${markdownText(evidence.kind)}, ${evidence.size || 0} bytes)`);
      }
      lines.push("");
    }
  }

  lines.push(
    "## Next Step",
    "",
    "- Fix the reported issues, then create a fresh review for the changed version so old evidence does not carry over.",
    "",
    "_Sensitive URL parameters, obvious credentials, access tokens, and local evidence paths are redacted._",
    ""
  );

  return lines.filter((line) => line !== null && line !== undefined).join("\n").replace(/\n{3,}/g, "\n\n");
}
