# Contributing

Thanks for helping improve BeforeUsersDo.

## Local Development

```sh
npm install
npm test
npm run server
```

The first open-source release is intentionally small. Keep changes focused on the manual review layer unless an issue explicitly scopes a Cloud, AI QA, or human QA integration point.

## Contribution Guidelines

- Keep the self-hosted path usable without a BeforeUsersDo Cloud account.
- Do not add analytics, tracking, hosted service calls, or telemetry without clear opt-in.
- Redact secrets in reports and test fixtures.
- Prefer plain JavaScript and small dependencies until the package boundaries settle.
- Keep paid Cloud hooks optional.

## Pull Requests

Good pull requests include:

- a short description of the user-facing behavior
- tests for core session/report behavior when applicable
- desktop and mobile screenshots or a short recording for widget UI changes
- notes about browser support if capture behavior changes

Widget changes should be checked against both freestyle and checklist sessions. Do not add request-body capture, successful-request capture, analytics, or remote storage without a separate security and product decision.
