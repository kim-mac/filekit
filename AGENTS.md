# Repository rules

Follow these rules for every task in this repository.

1. Run all file processing in the browser. Keep the Next.js App Router build a static export for Cloudflare Pages. Use Web Workers through Comlink for heavy processing.
2. File uploads are prohibited. Keep originals, previews, extracted metadata, edits, and outputs on the user's device. The app has no API routes, accounts, or tracking. Lazy-load each WASM codec on first use from same-origin static assets. Allow same-origin GET requests for bundled JS, WASM, and verified static model assets. Reject requests to external domains, requests with a body, and requests whose URLs contain file names or file data.
3. Prioritize desktop and laptop for the best output quality, largest models, and richest editing experience. Keep mobile reliable with touch-friendly controls, accessible progress and errors, light and dark modes, and save-to-device downloads. Mobile may use lighter models, smaller inference inputs, or a simplified UI. Choose the highest-quality model each device can run, show the active quality mode, and degrade gracefully on constrained devices.
4. Export from the original full-resolution source and replay the non-destructive edits. Use WASM codecs on raw ImageData in the worker for full-resolution processing. Reserve canvas and OffscreenCanvas for previews. For iOS Safari, cap preview canvases at 16,000,000 pixels to stay clear of its approximately 16.7 MP limit. Preserve the dimensions produced by the user's edits on desktop. Document and display any mobile export cap. Strip EXIF by default.
5. Implement tools as plugins that satisfy the shared tool interface and register them in their category registry. Keep category and tool behavior out of the reusable workspace shell.
6. Write or update tests for the task as applicable and follow the testing rules below. A task is only done when all of the PR's GitHub Actions checks are green. Show the actual local test output in the handoff.

7. Follow the [UI guidelines](docs/ui-guidelines.md) for layout, controls, accessibility, and notices.
8. Ship every new option with the shared info tip and keep its text in the category’s `option-tips.ts`. In one or two plain-language sentences, explain what the option does and when to change it or which setting to use.

9. Never open the Cloudflare, GitHub, or any other account dashboard in a browser, and never type, read, copy, or log passwords, tokens, or credentials. If a deploy or check needs a dashboard action, stop and ask the user to do it.

## Testing

- Locally, run only `npm run test:quick` and any focused tests for the files you changed. The quick command runs all unit and golden tests, then desktop Chromium tests for the committed and uncommitted changes relative to `origin/main`. Shared or unrecognized code changes run the full desktop Chromium suite. To focus on one or more areas, use a command such as `npm run test:quick -- pdf audio`.
- Run the full local browser matrix with `npm run test:all` only when specifically asked or when debugging a failure that cannot be reproduced in CI. This Windows ARM machine emulates the browsers, so a full run takes 45 minutes or more.
- GitHub Actions is the source of truth for the full test matrix. Push your changes and wait for all PR checks to turn green. If a check fails, read the CI logs, fix the failure, push again, and wait for the new checks. The CI workflow stages the real background models, runs six Playwright shards, and publishes a merged report under the existing `Tests / test` check.
- Playwright WebKit on Windows skips audible playback and the 24 MP Gaussian stress case. The Windows run still exercises audio editing, PDF previews through the canvas fallback, and full-resolution Gaussian output in the golden suite.
- Wait for observable state in browser tests. Log performance measurements as metrics and use timeouts to bound waits for functional results.

## Environment

- Work in the main checkout only. Do not create or use WSL distributions, extra worktrees, or other copies of the repository for testing.
- On Windows, never run bare `python` or any other interactive command. Give environment checks a hard timeout. Stop any command and its child processes after 10 minutes without output.
- Before finishing a task, delete any temporary logs, test artifacts, screenshots, and build outputs you created outside the repository, including in `%TEMP%`. Never commit those files.
