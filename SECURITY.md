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

- Widget tokens and session IDs must not be logged in public examples.
- Reports should redact sensitive URL parameters and obvious bearer/token values.
- Self-hosted examples must not send data to BeforeUsersDo Cloud unless the user opts in.
- Browser capture features should make reviewer intent clear.

