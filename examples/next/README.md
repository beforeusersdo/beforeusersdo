# Next.js Example

This placeholder documents the intended Next.js integration path.

For app-router projects, inject the BeforeUsersDo widget script in a development-only client component after creating a review session.

The self-hosted server must be running:

```sh
npm run server
```

Create a review:

```sh
curl -s http://localhost:8788/api/reviews \
  -H "content-type: application/json" \
  -d '{"title":"Next preview QA","target_url":"http://localhost:3000","review_type":"checklist","items":[{"title":"Sign up"},{"title":"Open dashboard"}]}'
```

Use the returned `widget_script` only in preview or development builds.

