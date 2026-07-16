# @beforeusersdo/server

File-backed self-hosted API and CLI for BeforeUsersDo manual QA.

```sh
beforeusersdo-server --host 127.0.0.1 --port 8788
```

The server provides tokenized review sessions, the browser widget, local evidence uploads, a two-mode demo, and redacted Markdown reports. It depends only on `@beforeusersdo/core` and `@beforeusersdo/widget`.

Set `BEFOREUSERSDO_ADMIN_TOKEN` before exposing review creation outside your machine. See the [self-hosting guide](https://github.com/beforeusersdo/beforeusersdo/blob/main/docs/SELF_HOSTING.md) for the full API and security model.
