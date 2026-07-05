# Vite Example

This placeholder documents the intended Vite integration path.

For the first public commit, run the static example:

```sh
npm run server
```

Then create a review:

```sh
curl -s http://localhost:8788/api/reviews \
  -H "content-type: application/json" \
  -d '{"title":"Vite preview QA","target_url":"http://localhost:5173","review_type":"freestyle"}'
```

Inject the returned `widget_script` into your Vite app during development.

