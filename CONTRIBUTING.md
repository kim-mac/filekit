# Contributing to FileKit

Use a Node.js version supported by [package.json](package.json). On a branch from current `main`, run `npm ci` and `npm run dev`. Use `npm run build` followed by `npm run preview` to serve the static export with production security headers.

Run `npm run test:quick` and focused tests for the changes. See [AGENTS.md](AGENTS.md) for the local test policy. Open a pull request against `main` with a description, test results, and any visible UI changes. Wait for all GitHub checks to pass. Screenshot tests share the Linux baselines.

Files stay on the user's device. Process inputs and outputs in the browser and run heavy work in Comlink workers. Fetch bundled code, WASM, and verified model assets using same-origin GET requests. Keep file contents and names out of requests. Keep the app a static Next.js export for Cloudflare Pages.

When you add a browser dependency or bundled asset, add its attribution, source, and license text to [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the public licenses page. Run `npm run licenses:check` after a build. Follow the [UI guidelines](docs/ui-guidelines.md) for tool and interface changes.
