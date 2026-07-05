# Self Hosting

The first self-hosted server stores sessions as JSON files under `.beforeusersdo/sessions`.

Start it with:

```sh
npm run server
```

Use a custom port:

```sh
node packages/server/bin/beforeusersdo-server.js --port 8790
```

Use a custom data directory:

```sh
node packages/server/bin/beforeusersdo-server.js --data-dir ./qa-sessions
```

## API

Create a review:

```http
POST /api/reviews
```

Read a review:

```http
GET /api/reviews/:id
```

Send widget feedback:

```http
POST /api/reviews/:id/feedback
```

Export Markdown:

```http
GET /api/reviews/:id/report.md
```

Load widget:

```http
GET /widget.js?session_id=:id
```

