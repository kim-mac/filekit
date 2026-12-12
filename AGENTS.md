# Repository rules

Follow these rules for every task in this repository.

1. Run all file processing in the browser. Keep the Next.js App Router build a static export for Cloudflare Pages. Use Web Workers through Comlink for heavy processing.
2. File uploads are prohibited. Keep originals, previews, extracted metadata, edits, and outputs on the user's device. The app has no API routes, accounts, or tracking. Lazy-load each WASM codec on first use from same-origin static assets. Allow same-origin GET requests for bundled JS, WASM, and verified static model assets. Reject requests to external domains, requests with a body, and requests whose URLs contain file names or file data.
3. Prioritize desktop and laptop for the best output quality, largest models, and richest editing experience. Keep mobile reliable with touch-friendly controls, accessible progress and errors, light and dark modes, and save-to-device downloads. Mobile may use lighter models, smaller inference inputs, or a simplified UI. Choose the highest-quality model each device can run, show the active quality mode, and degrade gracefully on constrained devices.
4. Export from the original full-resolution source and replay the non-destructive edits. Use WASM codecs on raw ImageData in the worker for full-resolution processing. Reserve canvas and OffscreenCanvas for previews. For iOS Safari, cap preview canvases at 16,000,000 pixels to stay clear of its approximately 16.7 MP limit. Preserve the dimensions produced by the user's edits on desktop. Document and display any mobile export cap. Strip EXIF by default.
5. Implement tools as plugins that satisfy the shared tool interface and register them in their category registry. Keep category and tool behavior out of the reusable workspace shell.
6. Write or update tests for the task as applicable and follow the workflow below. Show the actual local test output in the handoff.

7. Follow the [UI guidelines](docs/ui-guidelines.md) for layout, controls, accessibility, and notices.
8. Ship every new option with the shared info tip and keep its text in the category’s `option-tips.ts`. In one or two plain-language sentences, explain what the option does and when to change it or which setting to use.

9. Never open the Cloudflare, GitHub, or any other account dashboard in a browser, and never type, read, copy, or log passwords, tokens, or credentials. If a deploy or check needs a dashboard action, stop and ask the user to do it.

## Workflow

- Change only the category or screen the task names. Change other workspaces or app-wide behavior only when the task explicitly calls for it. If you must edit a shared component, scope the new behavior to the named category with a prop or variant unless the task says otherwise.
- Ask before implementing if any task requirement is ambiguous.
- UI consistency: new or changed UI must reuse the existing layout components, card sizes, spacing and controls of the closest existing workspace/page. Don't introduce new wrappers, floating elements or one-off styles. Before stopping on any UI task, take screenshots of the changed page AND the closest existing equivalent (e.g. Images workspace) at 1440×900 and 390×844, compare them, and fix any misalignment, size mismatch or text wrapping. Include both screenshots in the PR description. Screenshots go in the PR description, never committed to the repo.
- Run unit and golden tests and only the e2e specs for the files you touched. Use `npm run test:quick` for automatic desktop Chromium selection or run focused specs directly. Never run the full browser suite or capture screenshot baselines locally.
- To refresh visual baselines, apply the `update-snapshots` label to a PR from a branch in this repository. Linux CI generates the six baselines and commits changes together. Remove and reapply the label for a later refresh.
- Batch fixes into as few pushes as possible. After pushing, wait only for `unit`, `build`, `e2e-affected`, and the Cloudflare preview. If a required check exposes a real bug, fix it and push once more. Ignore informational checks unless the user asks you to address them.
- Post the preview URL for the changed screen and the required check results, then stop.

## Testing

- GitHub Actions runs the full browser matrix, visual screenshots, and Lighthouse as informational checks. The desktop Chromium check runs smoke and the affected specs for the changed categories. For a shared-only change, it runs smoke.
- Playwright WebKit on Windows skips audible playback and the 24 MP Gaussian stress case. The Windows run still exercises audio editing, PDF previews through the canvas fallback, and full-resolution Gaussian output in the golden suite.
- Wait for observable state in browser tests. Log performance measurements as metrics and use timeouts to bound waits for functional results.

## Environment

- Work in the main checkout only. Do not create or use WSL distributions, extra worktrees, or other copies of the repository for testing.
- On Windows, never run bare `python` or any other interactive command. Give environment checks a hard timeout. Stop any command and its child processes after 10 minutes without output.
- Before finishing a task, delete any temporary logs, test artifacts, screenshots, and build outputs you created outside the repository, including in `%TEMP%`. Never commit those files.
