import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createBeforeUsersDoServer } from "./index.js";

async function startServer(t, options = {}) {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "beforeusersdo-test-"));
  const server = createBeforeUsersDoServer({ dataDir, ...options });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dataDir, { recursive: true, force: true });
  });
  return { baseUrl, dataDir };
}

async function createReview(baseUrl, body, headers = {}) {
  const response = await fetch(`${baseUrl}/api/reviews`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body)
  });
  const payload = await response.json();
  return { response, payload };
}

test("runs the tokenized manual review and local evidence lifecycle", async (t) => {
  const { baseUrl, dataDir } = await startServer(t);
  const created = await createReview(baseUrl, {
    title: "Checkout review",
    review_type: "checklist",
    target_url: "https://example.com/checkout?token=private-target-token",
    items: [{ title: "Apply discount" }, { title: "Submit order" }]
  });

  assert.equal(created.response.status, 201);
  const sessionId = created.payload.session.session_id;
  const token = created.payload.review_token;
  assert.match(token, /^beforeusersdo_review_/);
  assert.equal(created.payload.session.access, undefined);
  assert.doesNotMatch(created.payload.widget_script, /widget\.js\?/);
  assert.match(created.payload.widget_script, /data-beforeusersdo-token/);
  assert.doesNotMatch(JSON.stringify(created.payload.session), /private-target-token/);

  const stored = await readFile(path.join(dataDir, "sessions", `${sessionId}.json`), "utf8");
  assert.match(stored, /token_hash/);
  assert.doesNotMatch(stored, new RegExp(token));

  const unauthenticated = await fetch(`${baseUrl}/api/reviews/${sessionId}`);
  assert.equal(unauthenticated.status, 401);

  const authHeaders = { "x-beforeusersdo-token": token };
  const opened = await fetch(`${baseUrl}/api/reviews/${sessionId}/widget`, { headers: authHeaders });
  assert.equal(opened.status, 200);
  assert.equal((await opened.json()).session.widget.installed, true);

  const feedback = await fetch(`${baseUrl}/api/reviews/${sessionId}/feedback`, {
    method: "POST",
    headers: { ...authHeaders, "content-type": "application/json" },
    body: JSON.stringify({
      item_id: "item-1",
      status: "pending",
      notes: "The discount result is unclear; token=should-not-leak",
      context: {
        page_url: "https://example.com/checkout?access_token=secret",
        page_errors: [{ message: "Bearer hidden-secret", url: "https://example.com/app" }],
        network_events: [{ method: "POST", url: "https://example.com/api?api_key=secret", status: 500 }]
      }
    })
  });
  assert.equal(feedback.status, 200);
  const feedbackPayload = await feedback.json();
  assert.equal(feedbackPayload.session.items[0].status, "reviewed");
  assert.doesNotMatch(JSON.stringify(feedbackPayload), /should-not-leak|hidden-secret/);

  const evidenceBytes = Buffer.from("not-a-real-png-but-valid-test-bytes");
  const evidenceResponse = await fetch(
    `${baseUrl}/api/reviews/${sessionId}/items/item-1/evidence?kind=screenshot&label=Checkout%20failure`,
    {
      method: "POST",
      headers: { ...authHeaders, "content-type": "image/png" },
      body: evidenceBytes
    }
  );
  assert.equal(evidenceResponse.status, 201);
  const evidencePayload = await evidenceResponse.json();
  assert.equal(evidencePayload.evidence.kind, "screenshot");
  assert.equal(evidencePayload.evidence.storage_path, undefined);
  const evidenceId = evidencePayload.evidence.id;

  const downloaded = await fetch(`${baseUrl}/api/reviews/${sessionId}/evidence/${evidenceId}`, { headers: authHeaders });
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), evidenceBytes);

  const completed = await fetch(`${baseUrl}/api/reviews/${sessionId}/items/item-2`, {
    method: "PATCH",
    headers: { ...authHeaders, "content-type": "application/json" },
    body: JSON.stringify({ status: "pass", notes: "Order submitted" })
  });
  assert.equal(completed.status, 200);
  assert.equal((await completed.json()).session.status, "completed");

  const report = await fetch(`${baseUrl}/api/reviews/${sessionId}/report.md?token=${encodeURIComponent(token)}`);
  assert.equal(report.status, 200);
  const markdown = await report.text();
  assert.match(markdown, /Checkout failure/);
  assert.match(markdown, /Failed network requests: 1/);
  assert.doesNotMatch(markdown, /should-not-leak|hidden-secret|storage_path|token_hash/);
});

test("serializes concurrent item updates without dropping either change", async (t) => {
  const { baseUrl } = await startServer(t);
  const created = await createReview(baseUrl, {
    review_type: "checklist",
    target_url: "https://example.com",
    items: ["One", "Two"]
  });
  const sessionId = created.payload.session.session_id;
  const headers = {
    "x-beforeusersdo-token": created.payload.review_token,
    "content-type": "application/json"
  };

  const [first, second] = await Promise.all([
    fetch(`${baseUrl}/api/reviews/${sessionId}/items/item-1`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "pass" })
    }),
    fetch(`${baseUrl}/api/reviews/${sessionId}/items/item-2`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "fail" })
    })
  ]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);

  const loaded = await fetch(`${baseUrl}/api/reviews/${sessionId}`, { headers });
  const session = (await loaded.json()).session;
  assert.deepEqual(session.items.map((item) => item.status), ["pass", "fail"]);
  assert.equal(session.status, "completed");
});

test("protects creation with an optional admin token", async (t) => {
  const { baseUrl } = await startServer(t, { adminToken: "admin-secret" });
  const body = { target_url: "https://example.com", review_type: "freestyle" };

  const denied = await createReview(baseUrl, body);
  assert.equal(denied.response.status, 401);

  const allowed = await createReview(baseUrl, body, { authorization: "Bearer admin-secret" });
  assert.equal(allowed.response.status, 201);
});

test("returns useful client errors and serves a parseable generic widget", async (t) => {
  const { baseUrl } = await startServer(t, { maxJsonBytes: 128 });

  const invalidTarget = await createReview(baseUrl, { target_url: "javascript:alert(1)" });
  assert.equal(invalidTarget.response.status, 400);

  const invalidJson = await fetch(`${baseUrl}/api/reviews`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not-json"
  });
  assert.equal(invalidJson.status, 400);

  const tooLarge = await createReview(baseUrl, { target_url: "https://example.com", title: "x".repeat(500) });
  assert.equal(tooLarge.response.status, 413);

  const widget = await fetch(`${baseUrl}/widget.js`);
  const source = await widget.text();
  assert.equal(widget.status, 200);
  assert.equal(widget.headers.get("access-control-allow-origin"), "*");
  assert.doesNotThrow(() => new Function(source));
});
