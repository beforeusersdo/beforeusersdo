import assert from "node:assert/strict";
import test from "node:test";
import {
  addReviewFeedback,
  appendReviewEvidence,
  createReviewSession,
  exportReviewMarkdown,
  getReviewSummary,
  markReviewOpened,
  normalizeItemStatus,
  normalizeReviewType,
  redactSensitiveText,
  redactUrl,
  toPublicReviewSession,
  updateReviewItem
} from "./index.js";

test("normalizes the public review vocabulary", () => {
  assert.equal(normalizeReviewType("free form"), "freestyle");
  assert.equal(normalizeReviewType("focused itemized"), "checklist");
  assert.equal(normalizeItemStatus("issue"), "fail");
  assert.equal(normalizeItemStatus("skip"), "skipped");
});

test("creates a freestyle session with one capture item", () => {
  const session = createReviewSession({
    title: "Homepage",
    review_type: "freestyle",
    target_url: "https://example.com/?token=secret"
  });

  assert.equal(session.review_type, "freestyle");
  assert.equal(session.status, "ready");
  assert.equal(session.items.length, 1);
  assert.equal(session.items[0].id, "freestyle");
  assert.match(session.target_url, /token=%5Bredacted%5D/);
});

test("keeps string checklist titles and makes duplicate ids unique", () => {
  const session = createReviewSession({
    review_type: "checklist",
    items: ["Open settings", { id: "save", title: "Save once" }, { id: "save", title: "Save twice" }]
  });

  assert.equal(session.items[0].title, "Open settings");
  assert.deepEqual(
    session.items.map((item) => item.id),
    ["item-1", "save", "save-2"]
  );
});

test("merges diagnostic context and marks note-only feedback reviewed", () => {
  const session = createReviewSession({ review_type: "checklist", items: [{ title: "Submit order" }] });
  updateReviewItem(session, "item-1", {
    context: {
      page_visits: [{ url: "https://example.com/start", title: "Start" }],
      page_errors: [{ message: "Bearer super-secret", url: "https://example.com/?code=123" }]
    }
  });
  addReviewFeedback(session, {
    item_id: "item-1",
    status: "pending",
    notes: "The action is unclear",
    context: { page_url: "https://example.com/checkout", page_title: "Checkout" }
  });

  assert.equal(session.items[0].status, "reviewed");
  assert.equal(session.status, "completed");
  assert.equal(session.items[0].context.page_visits.length, 1);
  assert.equal(session.items[0].context.page_errors.length, 1);
  assert.doesNotMatch(session.items[0].context.page_errors[0].message, /super-secret/);
});

test("exports redacted markdown and never exposes evidence storage paths", () => {
  const session = createReviewSession({
    title: "Checkout QA",
    review_type: "checklist",
    items: [{ title: "Apply discount" }, { title: "Submit order" }]
  });
  session.access = { token_hash: "private" };

  addReviewFeedback(session, {
    item_id: "item-1",
    status: "fail",
    notes: "Submit exposes token=abc123 <script>alert(1)</script>",
    context: {
      page_url: "https://example.com/checkout?access_token=abc123",
      page_title: "Checkout",
      network_events: [{ method: "POST", url: "https://example.com/api?api_key=abc123", status: 500 }]
    }
  });
  appendReviewEvidence(session, "item-1", {
    id: "evidence-1",
    kind: "screenshot",
    label: "Checkout failure",
    content_type: "image/png",
    size: 42,
    storage_path: "evidence/private/file.png"
  });

  const publicSession = toPublicReviewSession(session);
  const markdown = exportReviewMarkdown(session);
  assert.equal(publicSession.access, undefined);
  assert.equal(publicSession.items[0].evidence[0].storage_path, undefined);
  assert.match(markdown, /Issues: 1/);
  assert.match(markdown, /Checkout failure/);
  assert.match(markdown, /\n\n## Summary\n\n/);
  assert.doesNotMatch(markdown, /abc123|evidence\/private|token_hash/);
  assert.doesNotMatch(markdown, /<script>/);
  assert.match(markdown, /&lt;script&gt;/);
  assert.match(markdown, /\[redacted\]/);
});

test("marks widget installation and reports progress", () => {
  const session = createReviewSession({ review_type: "checklist", items: ["One", "Two"] });
  markReviewOpened(session);
  updateReviewItem(session, "item-1", { status: "pass" });

  const summary = getReviewSummary(session);
  assert.equal(session.widget.installed, true);
  assert.equal(summary.completed, 1);
  assert.equal(summary.status, "in_progress");
});

test("redacts URLs and common credential text", () => {
  assert.equal(redactUrl("https://example.com/path?code=123&ok=yes"), "https://example.com/path?code=%5Bredacted%5D&ok=yes");
  assert.equal(redactUrl("/path?signature=abc&ok=yes"), "/path?signature=%5Bredacted%5D&ok=yes");
  assert.doesNotMatch(redactUrl("https://example.com/#access_token=fragment-secret"), /fragment-secret/);
  assert.doesNotMatch(redactSensitiveText('{"password":"hunter2"} Bearer abc.def'), /hunter2|abc\.def/);
  assert.equal(redactSensitiveText("client_secret=hidden"), "client_secret=[redacted]");
});
