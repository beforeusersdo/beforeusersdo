import assert from "node:assert/strict";
import test from "node:test";
import { buildManualReviewPrompt, manualReviewWorkflow } from "./index.js";

test("manual workflow keeps the open-source boundary explicit", () => {
  assert.match(manualReviewWorkflow.description, /manual review/i);
  assert.match(manualReviewWorkflow.steps.join(" "), /token private/i);
  assert.doesNotMatch(manualReviewWorkflow.steps.join(" "), /AI QA|human QAer/i);
});

test("manual prompt normalizes mode and redacts target credentials", () => {
  const prompt = buildManualReviewPrompt({
    review_type: "focused itemized",
    target_url: "https://example.com/preview?access_token=secret"
  });

  assert.match(prompt, /Review type: checklist/);
  assert.match(prompt, /access_token=%5Bredacted%5D/);
  assert.doesNotMatch(prompt, /secret/);
});
