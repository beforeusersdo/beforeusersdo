# @beforeusersdo/widget

Standalone shadow-DOM review widget for self-hosted BeforeUsersDo manual QA.

For Vite and other browser builds, use the browser-safe loader:

```js
import { installBeforeUsersDo } from "@beforeusersdo/widget/loader";

installBeforeUsersDo({
  apiBase: "http://127.0.0.1:8788",
  sessionId: "bud_...",
  token: "beforeusersdo_review_..."
});
```

Server integrations can import `buildWidgetScript` from the package root. The generic browser source is also exported as `@beforeusersdo/widget/browser.js`.

Use review credentials only in trusted development or preview builds. See the [BeforeUsersDo repository](https://github.com/beforeusersdo/beforeusersdo) for the complete self-hosted flow.
