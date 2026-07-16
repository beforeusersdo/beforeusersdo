# Security Policy

BeforeUsersDo can collect QA notes, page URLs, browser context, and evidence from preview apps. Treat review data as sensitive.

## Supported Versions

Security fixes are accepted for the latest public release and the `main` branch.

## Reporting a Vulnerability

Please do not open a public issue for vulnerabilities.

Report security issues to:

```txt
security@beforeusersdo.com
```

Include:

- affected package or endpoint
- reproduction steps
- expected impact
- whether credentials, tokens, or private review data are exposed

## Security Expectations

- Review tokens are bearer credentials. Do not commit them, expose them in production bundles, or log them in shared systems.
- Set `BEFOREUSERSDO_ADMIN_TOKEN` before allowing network access to review creation.
- Keep the default `127.0.0.1` binding unless a reverse proxy, HTTPS, and network controls are configured.
- Reports should redact sensitive URL parameters and obvious bearer/token values.
- Self-hosted examples must not send data to BeforeUsersDo Cloud unless the user opts in.
- Browser capture features should make reviewer intent clear.
- Evidence files may contain private screens or audio. Protect and expire the data directory according to your own policy.

## Capture Behavior

The widget observes console warnings/errors, page errors, page visits, and failed request metadata while it is loaded. It does not collect request bodies, response bodies, cookies, local storage, or successful network traffic. Screenshot and recording tools always use the browser's native permission prompt.

The server redacts obvious secrets before persistence and export, but redaction is a defense in depth measure, not a guarantee. Do not use preview URLs containing production credentials.
