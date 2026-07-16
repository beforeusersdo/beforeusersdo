# Vite Integration

Run BeforeUsersDo separately from the Vite development server:

```sh
npm run server
```

Create a review whose `target_url` points to Vite, usually `http://localhost:5173`. Put the returned values in a local file that is not committed:

```env
VITE_BEFOREUSERSDO_API=http://127.0.0.1:8788
VITE_BEFOREUSERSDO_SESSION=bud_...
VITE_BEFOREUSERSDO_TOKEN=beforeusersdo_review_...
```

Install the widget package from this workspace (or npm after the first release), then call its browser-safe loader from `src/main.js` during development:

```js
import { installBeforeUsersDo } from "@beforeusersdo/widget/loader";

if (import.meta.env.DEV) {
  installBeforeUsersDo({
    apiBase: import.meta.env.VITE_BEFOREUSERSDO_API,
    sessionId: import.meta.env.VITE_BEFOREUSERSDO_SESSION,
    token: import.meta.env.VITE_BEFOREUSERSDO_TOKEN
  });
}
```

Never place these values in a production build.
