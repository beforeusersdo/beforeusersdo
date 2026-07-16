# Self Hosting

The self-hosted server is a small Node.js process with no database or third-party service dependency. It stores review sessions as JSON and evidence as local files.

## Start

```sh
npm install
npm run server
```

The server binds to `127.0.0.1:8788` by default.

```sh
node packages/server/bin/beforeusersdo-server.js \
  --host 127.0.0.1 \
  --port 8790 \
  --data-dir ./qa-data
```

Supported settings:

| CLI flag | Environment variable | Purpose |
| --- | --- | --- |
| `--host` | `HOST` | Bind address; defaults to `127.0.0.1` |
| `--port` | `PORT` | HTTP port; defaults to `8788` |
| `--data-dir` | `BEFOREUSERSDO_DATA_DIR` | Session and evidence root |
| `--public-base-url` | `BEFOREUSERSDO_PUBLIC_BASE_URL` | External URL used in generated snippets |
| `--admin-token` | `BEFOREUSERSDO_ADMIN_TOKEN` | Protects review creation and grants admin read access |

When binding to `0.0.0.0` or another network interface, set an admin token, put the server behind HTTPS, and apply your own network access controls.

## Storage

```txt
.beforeusersdo/
  sessions/<session-id>.json
  evidence/<session-id>/<evidence-id>.<extension>
```

Files are written with owner-only permissions where the operating system supports them. Back up the entire data directory to preserve a review. Deleting it deletes the local review data.

## Access Model

Creating a review returns a high-entropy `review_token`. Only its SHA-256 hash is stored in the session file.

Send the token on API requests:

```http
x-beforeusersdo-token: beforeusersdo_review_...
```

The generated widget uses the same header. Report links may carry the token in the query string for convenience, so use HTTPS and avoid request logging for that parameter.

If `BEFOREUSERSDO_ADMIN_TOKEN` is set, creating a review requires either:

```http
Authorization: Bearer <admin-token>
```

or:

```http
x-beforeusersdo-admin-token: <admin-token>
```

The admin token can also access review endpoints without the per-review token.

## API

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/healthz` | Public | Health check |
| `GET` | `/widget.js` | Public | Generic widget source; contains no review secret |
| `GET` | `/example` | Public | Local two-mode demo |
| `POST` | `/api/reviews` | Admin when configured | Create a review |
| `GET` | `/api/reviews/:id` | Review or admin token | Read a review |
| `GET` | `/api/reviews/:id/widget` | Review or admin token | Load widget state and mark it installed |
| `POST` | `/api/reviews/:id/feedback` | Review or admin token | Save immutable tester feedback and update the item |
| `PATCH` | `/api/reviews/:id/items/:itemId` | Review or admin token | Autosave item state or context |
| `POST` | `/api/reviews/:id/items/:itemId/evidence` | Review or admin token | Upload raw evidence bytes |
| `GET` | `/api/reviews/:id/evidence/:evidenceId` | Review or admin token | Download evidence as an attachment |
| `GET` | `/api/reviews/:id/report.md` | Review or admin token | Export a redacted Markdown report |

Evidence uploads accept PNG, JPEG, WebP, WebM, MP4, MOV, MP3, M4A, WAV, and OGG. The default limit is 25 MiB per file. JSON requests default to 2 MiB.

## Reverse Proxy

Set `BEFOREUSERSDO_PUBLIC_BASE_URL` to the externally reachable origin so returned widget snippets use the correct URL. Preserve the `x-beforeusersdo-token` header and allow `GET`, `POST`, `PATCH`, and `OPTIONS`.

The server uses permissive CORS because the widget is meant to run on a different preview origin. Authorization relies on the high-entropy review token, not cookies. Restrict the server at the network or proxy layer when reviews contain private product information.

## Captured Context

The widget records page URL/title, viewport, page visits, console warnings/errors, page errors, and failed network request metadata. It does not capture request or response bodies. Sensitive URL parameters and obvious credentials are redacted on the server and in exports.
