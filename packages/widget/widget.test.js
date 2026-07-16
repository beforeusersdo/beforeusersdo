import assert from "node:assert/strict";
import test from "node:test";
import { browserSource, buildWidgetScript } from "./index.js";
import { installBeforeUsersDo } from "./loader.js";

test("ships a standalone syntactically valid browser widget", () => {
  assert.doesNotThrow(() => new Function(browserSource));
  assert.match(browserSource, /data-beforeusersdo-session|beforeusersdoSession/);
  assert.match(browserSource, /getDisplayMedia/);
  assert.match(browserSource, /pin_comment/);
  assert.doesNotMatch(browserSource, /Supabase|OPENAI_API_KEY|beforeusersdo_review_[A-Za-z0-9_-]{20}/i);
});

test("browser loader is inert during server rendering", () => {
  assert.equal(installBeforeUsersDo({ apiBase: "http://localhost", sessionId: "one", token: "two" }), null);
});

test("embeds optional configuration without allowing script-tag injection", () => {
  const source = buildWidgetScript({
    sessionId: "session-1</script>",
    token: "review-token",
    apiBase: "http://127.0.0.1:8788/"
  });

  assert.doesNotThrow(() => new Function(source));
  assert.match(source, /session-1\\u003c\/script>/);
  assert.match(source, /http:\/\/127\.0\.0\.1:8788/);
  assert.ok(source.indexOf("window.__beforeUsersDoConfig") < source.indexOf("(() =>"));
});
