import { normalizeReviewType, redactUrl } from "@beforeusersdo/core";

export const manualReviewWorkflow = {
  name: "beforeusersdo_manual_review",
  description: "Create a BeforeUsersDo manual review, inject the widget, verify it loaded, then wait for tester feedback.",
  required_context: [
    "target_url",
    "work_summary",
    "changed_files",
    "acceptance_criteria",
    "review_type"
  ],
  steps: [
    "Create a review session with review_type set to freestyle or checklist.",
    "Keep the returned review token private and inject the widget script into the preview app.",
    "Open the preview and verify window.__beforeUsersDoWidgetLoaded === true.",
    "Send the review URL to the tester or team.",
    "Export the Markdown report after feedback is submitted."
  ]
};

export function buildManualReviewPrompt(input = {}) {
  const reviewType = normalizeReviewType(input.review_type || input.reviewType || "freestyle");
  const targetUrl = redactUrl(input.target_url || input.targetUrl || "") || "<target_url>";
  return [
    "Use BeforeUsersDo to run manual QA before marking the work done.",
    "",
    `Review type: ${reviewType}`,
    `Target URL: ${targetUrl}`,
    "",
    "Required flow:",
    "1. Create a BeforeUsersDo review session.",
    "2. Keep the review token private and inject the widget script into the preview app.",
    "3. Verify the widget loaded in the browser.",
    "4. Share the review URL with the tester.",
    "5. Use the exported Markdown report as implementation feedback."
  ].join("\n");
}
