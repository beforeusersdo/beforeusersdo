# BeforeUsersDo

Open-source manual QA for apps before users find the bugs.

BeforeUsersDo adds a review widget to any development or preview app. A tester can explore freely or work through a checklist, record notes and outcomes, attach local evidence, capture page diagnostics, and export a redacted Markdown report.

The open-source project is the complete **manual, self-hosted** workflow. BeforeUsersDo Cloud is the paid execution layer for teams that want AI agents or real human QAers to run reviews for them.

## What Is Included

| Capability | Open source | BeforeUsersDo Cloud |
| --- | --- | --- |
| Freestyle manual review | Yes | Yes |
| Focused checklist review | Yes | Yes |
| Run it yourself or share with your team | Yes | Yes |
| Notes, outcomes, page pins, and browser diagnostics | Yes | Yes |
| Screenshots, recordings, and file evidence | Local storage | Hosted retention and sharing |
| Markdown and JSON reports | Yes | Yes |
| AI-run QA | No | Paid |
| QA by a real human | No | Paid |
| Reviewer assignment, scheduling, and team workflows | No | Paid |

## Try It Locally

Requires Node.js 20 or newer.

```sh
git clone https://github.com/beforeusersdo/beforeusersdo.git
cd beforeusersdo
npm install
npm run server
```

Open [http://127.0.0.1:8788/example](http://127.0.0.1:8788/example), choose **Freestyle** or **Checklist**, and start the review. The demo creates a local session and injects the real widget.

Review data is written under `.beforeusersdo/`. Nothing is sent to BeforeUsersDo Cloud.

## Add It To A Preview

Create a review:

```sh
curl http://127.0.0.1:8788/api/reviews \
  --request POST \
  --header "content-type: application/json" \
  --data '{
    "title": "Checkout release QA",
    "target_url": "http://localhost:3000/checkout",
    "review_type": "checklist",
    "items": [
      { "title": "Apply a discount", "expected": "The total updates once." },
      { "title": "Submit the order", "expected": "A confirmation is shown." }
    ]
  }'
```

The response includes:

- `widget_script`: add this to the preview page
- `review_token`: grants access to this review; treat it as a secret
- `review_url`: the target page to share after installing the widget
- `example_url`: the same review running against the bundled demo
- `report_url`: authenticated Markdown export

The script uses `data-*` attributes, so the review token does not appear in the script URL:

```html
<script
  async
  src="http://127.0.0.1:8788/widget.js"
  data-beforeusersdo-session="SESSION_ID"
  data-beforeusersdo-token="REVIEW_TOKEN"
  data-beforeusersdo-api="http://127.0.0.1:8788"
></script>
```

Only inject review credentials into development or preview builds. Do not ship them in a public production bundle.

## Manual Modes

**Freestyle** gives a tester one open review surface for exploratory QA, first-use walkthroughs, and broad UX feedback.

**Checklist** gives a tester focused items with instructions, expected results, pass/issue/confusing/blocked/skipped outcomes, and completion progress.

Both modes support notes, pinned comments, screenshots, recordings, attachments, failed-network capture, console warnings/errors, page errors, page history, and redacted reports.

## Packages

```txt
@beforeusersdo/core     Manual session model, redaction, state updates, reports.
@beforeusersdo/widget   Standalone shadow-DOM review widget.
@beforeusersdo/server   File-backed self-hosted API and CLI.
@beforeusersdo/mcp      Agent-facing manual-review workflow primitives.
```

The packages are versioned at `0.1.0` and prepared for the first npm release. Until that release is published, run them from this repository.

## Project Boundary

The repository stays useful without an account, network call, analytics SDK, or hosted dependency. Paid services integrate through documented APIs; AI execution, human reviewer operations, hosted auth, scheduling, assignment, and long-term evidence infrastructure do not live in this repository.

Read [Modes](docs/MODES.md), [Self Hosting](docs/SELF_HOSTING.md), [Cloud Boundary](docs/CLOUD.md), and [Security](SECURITY.md) before exposing a server outside your machine.

## Development

```sh
npm test
npm run server
```

The test suite covers session state, secret redaction, token authorization, concurrent file writes, evidence storage, report export, and browser-widget syntax. UI flows are also verified against the bundled demo in desktop and mobile Chromium.

## License

Code is licensed under Apache-2.0. The BeforeUsersDo name and marks are covered by [TRADEMARK.md](TRADEMARK.md).
