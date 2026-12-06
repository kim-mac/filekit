import { readFileSync } from 'node:fs';

for (const report of process.argv.slice(2)) {
  const { categories, finalDisplayedUrl, runtimeError } = JSON.parse(readFileSync(report, 'utf8'));
  const performance = categories?.performance?.score;
  const seo = categories?.seo?.score;
  console.log(finalDisplayedUrl, { performance, seo, runtimeError: runtimeError?.message });
  if (runtimeError || (performance ?? 0) < .90 || seo !== 1) process.exitCode = 1;
}
