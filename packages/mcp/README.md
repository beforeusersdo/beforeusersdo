# @beforeusersdo/mcp

Agent-facing workflow and prompt primitives for creating a self-hosted BeforeUsersDo manual review, installing the widget, waiting for tester feedback, and consuming the exported report.

```js
import { buildManualReviewPrompt, manualReviewWorkflow } from "@beforeusersdo/mcp";
```

This package does not run AI QA. Automated QA and QA by real humans are paid BeforeUsersDo services; the open-source MCP primitives coordinate the manual self-hosted flow.
