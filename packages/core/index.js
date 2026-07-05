import { randomUUID } from "node:crypto";

const REVIEW_TYPES = new Set(["freestyle", "checklist"]);
const ITEM_STATUSES = new Set(["pending", "pass", "fail", "confusing", "blocked", "skipped"]);

const SENSITIVE_QUERY_KEYS = new Set([
  "access_token",
  "api_key",
  "auth",
  "code",
  "key",
  "password",
  "secret",
  "session",
  "token"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function sanitizeString(value, maxLength = 4000) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\u0000/g, "").trim().slice(0, maxLength);
}

export function normalizeReviewType(value) {
  const raw = sanitizeString(value, 40).toLowerCase().replace(/[_\s-]+/g, "_");
  if (["freeform", "free_form", "free_style", "recording"].includes(raw)) return "freestyle";
  if (REVIEW_TYPES.has(raw)) return raw;
  return "freestyle";
}

export function normalizeItemStatus(value) {
  const raw = sanitizeString(value, 40).toLowerCase().replace(/[_\s-]+/g, "_");
  return ITEM_STATUSES.has(raw) ? raw : "pending";
}

export function redactSensitiveText(value) {
  const text = sanitizeString(value, 200000);
  if (!text) return "";

  return text
    .replace(/\b(bearer\s+)[a-z0-9._~+/=-]+/gi, "$1[redacted]")
    .replace(/\b(token|secret|password|api[_-]?key)=([a-z0-9._~+/=-]+)/gi, "$1=[redacted]")
    .replace(/\b(beforeusersdo_widget_)[a-z0-9._-]+/gi, "$1[redacted]");
}

export function redactUrl(value) {
  const raw = sanitizeString(value, 4096);
  if (!raw) return "";

  try {
    const parsed = new URL(raw);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase()) || /token|secret|password|key|auth|code/i.test(key)) {
        parsed.searchParams.set(key, "[redacted]");
      }
    }
    parsed.username = parsed.username ? "[redacted]" : "";
    parsed.password = parsed.password ? "[redacted]" : "";
    return parsed.toString();
  } catch {
    return redactSensitiveText(raw);
  }
}

function normalizeContext(value) {
  if (!isPlainObject(value)) return {};
  return {
    page_url: redactUrl(value.page_url || value.pageUrl || ""),
    page_title: sanitizeString(value.page_title || value.pageTitle || "", 300),
    viewport: isPlainObject(value.viewport)
      ? {
          width: Number(value.viewport.width) || null,
          height: Number(value.viewport.height) || null
        }
      : {},
    user_agent: sanitizeString(value.user_agent || value.userAgent || "", 500)
  };
}

function normalizeChecklistItem(item, index) {
  const source = isPlainObject(item) ? item : { title: item };
  const id =
    sanitizeString(source.id || source.item_id || source.itemId, 80).replace(/[^a-z0-9_-]+/gi, "-") ||
    `item-${index + 1}`;

  return {
    id,
    title: sanitizeString(source.title || source.label || `Item ${index + 1}`, 180),
    instructions: sanitizeString(source.instructions || source.prompt || "", 1600),
    start_url: redactUrl(source.start_url || source.startUrl || source.url || ""),
    status: normalizeItemStatus(source.status),
    notes: redactSensitiveText(source.notes || ""),
    context: normalizeContext(source.context),
    updated_at: null
  };
}

function buildItems(input, reviewType) {
  if (reviewType === "freestyle") {
    return [
      normalizeChecklistItem(
        {
          id: "freestyle",
          title: sanitizeString(input.freestyle_title || input.freestyleTitle || input.title, 180) || "Freestyle review",
          instructions:
            sanitizeString(input.freestyle_prompt || input.freestylePrompt || input.instructions, 1600) ||
            "Explore the product and record what feels broken, confusing, risky, or unfinished.",
          start_url: input.target_url || input.targetUrl || ""
        },
        0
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

  if (!rawItems.length) {
    return [
      normalizeChecklistItem(
        {
          id: "main-flow",
          title: "Main flow",
          instructions: "Try the primary user flow and mark what happens.",
          start_url: input.target_url || input.targetUrl || ""
        },
        0
      )
    ];
  }

  return rawItems.map((item, index) => normalizeChecklistItem(item, index));
}

export function createReviewSession(input = {}) {
  const reviewType = normalizeReviewType(input.review_type || input.reviewType);
  const now = new Date().toISOString();
  const sessionId =
    sanitizeString(input.session_id || input.sessionId, 120).replace(/[^a-z0-9_-]+/gi, "-") ||
    `bud_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;

  return {
    id: sessionId,
    session_id: sessionId,
    title: sanitizeString(input.title, 180) || "BeforeUsersDo review",
    review_type: reviewType,
    runner: sanitizeString(input.runner, 80) || "team",
    target_url: redactUrl(input.target_url || input.targetUrl || ""),
    created_at: now,
    updated_at: now,
    items: buildItems(input, reviewType),
    feedback: []
  };
}

export function updateReviewItem(session, itemId, patch = {}) {
  const id = sanitizeString(itemId, 120);
  const item = session?.items?.find((entry) => entry.id === id);
  if (!item) {
    throw new Error(`Review item not found: ${id}`);
  }

  item.status = patch.status !== undefined ? normalizeItemStatus(patch.status) : item.status;
  item.notes = patch.notes !== undefined ? redactSensitiveText(patch.notes) : item.notes;
  item.context = patch.context !== undefined ? normalizeContext(patch.context) : item.context;
  item.updated_at = new Date().toISOString();
  session.updated_at = item.updated_at;
  return session;
}

export function addReviewFeedback(session, input = {}) {
  const now = new Date().toISOString();
  const itemId = sanitizeString(input.item_id || input.itemId || "freestyle", 120);
  const status = input.status ? normalizeItemStatus(input.status) : null;
  const notes = redactSensitiveText(input.notes || input.comment || input.feedback || "");
  const context = normalizeContext(input.context);

  if (status || notes) {
    const existing = session.items.find((item) => item.id === itemId) || session.items[0];
    updateReviewItem(session, existing.id, {
      status: status || existing.status,
      notes: notes || existing.notes,
      context
    });
  }

  session.feedback.push({
    id: `feedback-${session.feedback.length + 1}`,
    item_id: itemId,
    status,
    notes,
    context,
    created_at: now
  });
  session.updated_at = now;
  return session;
}

function markdownEscape(value) {
  return redactSensitiveText(value).replace(/\r\n/g, "\n");
}

export function exportReviewMarkdown(session) {
  const lines = [
    "# BeforeUsersDo QA Report",
    "",
    `- Title: ${markdownEscape(session.title || "BeforeUsersDo review")}`,
    `- Review type: ${markdownEscape(session.review_type || "freestyle")}`,
    `- Runner: ${markdownEscape(session.runner || "team")}`,
    `- Target: ${redactUrl(session.target_url || "") || "not set"}`,
    `- Created: ${markdownEscape(session.created_at || "")}`,
    `- Updated: ${markdownEscape(session.updated_at || "")}`,
    "",
    "## Summary",
    ""
  ];

  const counts = new Map();
  for (const item of session.items || []) {
    counts.set(item.status || "pending", (counts.get(item.status || "pending") || 0) + 1);
  }

  lines.push(
    `- Items: ${(session.items || []).length}`,
    `- Pass: ${counts.get("pass") || 0}`,
    `- Fail: ${counts.get("fail") || 0}`,
    `- Confusing: ${counts.get("confusing") || 0}`,
    `- Blocked: ${counts.get("blocked") || 0}`,
    `- Pending: ${counts.get("pending") || 0}`,
    "",
    session.review_type === "checklist" ? "## Checklist" : "## Freestyle Review",
    ""
  );

  for (const item of session.items || []) {
    lines.push(
      `### ${markdownEscape(item.title || item.id)}`,
      "",
      `- Status: ${markdownEscape(item.status || "pending")}`,
      item.start_url ? `- Start URL: ${redactUrl(item.start_url)}` : "",
      item.context?.page_url ? `- Page at capture: ${redactUrl(item.context.page_url)}` : "",
      item.context?.page_title ? `- Page title: ${markdownEscape(item.context.page_title)}` : "",
      "",
      item.instructions ? `**Instructions:** ${markdownEscape(item.instructions)}` : "",
      item.notes ? `**Notes:** ${markdownEscape(item.notes)}` : "**Notes:** No notes recorded.",
      ""
    );
  }

  if (session.feedback?.length) {
    lines.push("## Feedback Events", "");
    for (const entry of session.feedback) {
      lines.push(
        `- ${markdownEscape(entry.created_at)} | ${markdownEscape(entry.item_id)} | ${markdownEscape(entry.status || "note")}: ${markdownEscape(entry.notes || "")}`
      );
    }
    lines.push("");
  }

  lines.push("## Next Step", "", "- Create a fresh BeforeUsersDo review for the fixed version so old evidence does not carry over.", "");

  return lines.filter((line) => line !== null && line !== undefined).join("\n");
}
