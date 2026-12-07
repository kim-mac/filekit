# FileKit launch

Production is [filekit.xyz](https://filekit.xyz). Cloudflare Pages builds the production branch with `npm run build` and serves `out/`. The static export includes the [tool directory](https://filekit.xyz/tools/), [sitemap](https://filekit.xyz/sitemap.xml), [robots.txt](https://filekit.xyz/robots.txt), [llms.txt](https://filekit.xyz/llms.txt), and [extended reference](https://filekit.xyz/llms-full.txt).

The Pages build needs dev dependencies for patch-package, TypeScript, Tailwind CSS, and esbuild. Pages installs npm dependencies before running the build command. Keep dev dependencies enabled in both preview and production. [Cloudflare Pages build image](https://developers.cloudflare.com/pages/configuration/build-image/)

## Cloudflare owner steps

1. In the Pages project, confirm **filekit.xyz** is an active custom domain. Ensure **www.filekit.xyz** is proxied and has a valid certificate.
2. Import [cloudflare-redirects.csv](cloudflare-redirects.csv) into an account-level Bulk Redirect list and enable a Bulk Redirect rule for that list. In the rule expression, append `and http.request.uri.path ne "/sw.js"` to the existing list match so browsers can update older service workers directly on each alias. The list matches the exact production hosts, preserves paths and queries, and leaves branch and deployment preview subdomains available. [Cloudflare Bulk Redirect rule setup](https://developers.cloudflare.com/rules/url-forwarding/bulk-redirects/create-dashboard/)
3. If Bot Preference Sync manages the zone, allow AI Search and AI Agent traffic. The exported robots.txt allows crawling with a wildcard group. Cloudflare can prepend the zone's managed rules. [Cloudflare robots.txt settings](https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/)
4. After deployment, check that `https://www.filekit.xyz/tools/compress-pdf/?source=launch` and `https://filekit-2aj.pages.dev/tools/compress-pdf/?source=launch` return permanent redirects to `https://filekit.xyz/tools/compress-pdf/?source=launch`. Check that both alias hosts serve a direct HTTP 200 with JavaScript for `/sw.js`, and that the PR preview still serves its own build. Check the production robots.txt and sitemap for the canonical hostname.

## Verify the domain in Google Search Console

1. In Google Search Console, add a **Domain** property for `filekit.xyz`.
2. Select **TXT** verification. In the Cloudflare DNS editor for filekit.xyz, add a TXT record at the zone apex (`@`) with the value Google provides.
3. Return to Search Console and select **Verify**. Keep the TXT record in DNS for future ownership checks.
4. After the production deployment, open **Sitemaps** for the property and submit `https://filekit.xyz/sitemap.xml`. Use URL Inspection to check the home page and a tool page such as `https://filekit.xyz/tools/compress-pdf/`.

[Google Search Console ownership verification](https://support.google.com/webmasters/answer/9008080) · [Manage sitemaps](https://support.google.com/webmasters/answer/7451001)

## Usage statistics

Keep the Pages **Web Analytics** toggle off. It injects a JavaScript beacon. The owner can use Cloudflare's zone-level edge traffic analytics for aggregate request and HTML page-view counts on the proxied production domain. Counts describe requests reaching Cloudflare and exclude offline processing. [Pages Web Analytics](https://developers.cloudflare.com/pages/how-to/web-analytics/) · [Cloudflare zone analytics](https://developers.cloudflare.com/analytics/account-and-zone-analytics/zone-analytics/)

## Maintaining the catalog

Register new tools in their category. Run `npm run build:catalog` and commit the generated registry index with the change. Add the page copy in `lib/launch/tool-copy.ts`. The tool directory, individual pages, search, sharing images, sitemap, and both LLM files use that index and the export format definitions.
