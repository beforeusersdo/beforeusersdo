import test from "node:test";
import assert from "node:assert/strict";
import {
  addReviewFeedback,
  createReviewSession,
  exportReviewMarkdown,
  normalizeReviewType,
  redactUrl
} from "./index.js";

test("normalizes freestyle aliases", () => {
  assert.equal(normalizeReviewType("free form"), "freestyle");
  assert.equal(normalizeReviewType("checklist"), "checklist");
});

test("creates a freestyle session with one capture item", () => {
  const session = createReviewSession({
    title: "Homepage",
    review_type: "freestyle",
    target_url: "https://example.com/?token=secret"
  });

  assert.equal(session.review_type, "freestyle");
  assert.equal(session.items.length, 1);
  assert.equal(session.items[0].id, "freestyle");
  assert.match(session.target_url, /token=%5Bredacted%5D/);
});

test("creates checklist items and exports markdown", () => {
  const session = createReviewSession({
    title: "Checkout QA",
    review_type: "checklist",
    items: [{ title: "Apply discount" }, { title: "Submit order" }]
  });

  addReviewFeedback(session, {
    item_id: "item-1",
    status: "fail",
    notes: "Submit exposes token=abc123",
    context: {
      page_url: "https://example.com/checkout?access_token=abc123",
      page_title: "Checkout"
    }
  });

  const markdown = exportReviewMarkdown(session);
  assert.match(markdown, /Checkout QA/);
  assert.match(markdown, /Fail: 1/);
  assert.doesNotMatch(markdown, /abc123/);
  assert.match(markdown, /\[redacted\]/);
});

test("redacts sensitive urls", () => {
  assert.equal(redactUrl("https://example.com/path?code=123&ok=yes"), "https://example.com/path?code=%5Bredacted%5D&ok=yes");
});

