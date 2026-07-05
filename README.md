# BeforeUsersDo

Open-source QA review for apps before users find the bugs.

BeforeUsersDo lets you add a review widget to any preview app, run freestyle or checklist QA, collect notes and context, and export a clean Markdown report.

Use it self-hosted with your own team, or use BeforeUsersDo Cloud for hosted review links, AI QA, real human QAers, evidence storage, and team workflows.

## Modes

BeforeUsersDo has two review types:

- **Freestyle Review**: a tester explores the product and records what feels broken, confusing, or risky.
- **Checklist Review**: a tester checks specific tasks and marks each item pass, fail, confusing, blocked, or skipped.

BeforeUsersDo also separates who runs the review:

- **Me or my team**: open-source, self-hosted.
- **AI bot**: paid BeforeUsersDo Cloud.
- **Real human QAer**: paid BeforeUsersDo Cloud.

## Packages

```txt
packages/core      Session model, redaction, item updates, Markdown export.
packages/widget    Embeddable browser widget.
packages/server    Small self-hosted API server.
packages/mcp       Agent-facing manual-review workflow primitives.
examples/static    Minimal browser example.
examples/vite      Framework example placeholder.
examples/next      Framework example placeholder.
```

## Quick Start

Start the local server:

```sh
npm run server
```

Create a freestyle review:

```sh
curl -s http://localhost:8788/api/reviews \
  -H "content-type: application/json" \
  -d '{"title":"Homepage QA","target_url":"http://localhost:8788/example","review_type":"freestyle"}'
```

Copy the returned `widget_script` into the page you want reviewed, or use the static example:

```txt
http://localhost:8788/example?session_id=<SESSION_ID>
```

Export the report:

```sh
curl http://localhost:8788/api/reviews/<SESSION_ID>/report.md
```

## Hosted Upgrade

The open-source project is for self-hosted manual QA with your own team.

BeforeUsersDo Cloud adds:

- hosted review links
- AI QA runs
- real human QAers
- hybrid AI plus human review
- evidence storage and share links
- team workflows
- scheduled checks
- auth, OTP, and session handling

## Status

This repository is the public open-source foundation. The first release focuses on the manual review layer. Production Cloud, AI QA, and human QA services are commercial extensions.

## License

Code is licensed under Apache-2.0. The BeforeUsersDo name and marks are covered by the trademark policy in `TRADEMARK.md`.

