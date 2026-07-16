# @beforeusersdo/core

Session, redaction, evidence metadata, state update, and Markdown export primitives for self-hosted BeforeUsersDo manual QA.

```js
import { addReviewFeedback, createReviewSession, exportReviewMarkdown } from "@beforeusersdo/core";

const session = createReviewSession({
  title: "Checkout QA",
  target_url: "http://localhost:3000/checkout",
  review_type: "freestyle"
});

addReviewFeedback(session, {
  item_id: "freestyle",
  status: "confusing",
  notes: "The next action is unclear."
});

console.log(exportReviewMarkdown(session));
```

The package uses Node.js 20 or newer. See the [BeforeUsersDo repository](https://github.com/beforeusersdo/beforeusersdo) for the server and browser widget.
