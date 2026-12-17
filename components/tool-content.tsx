import { toolHref, type TaskPage } from '../lib/launch/catalog';
import dataExamples from '../lib/launch/data-examples.json';
import taskExamples from '../lib/launch/task-examples.json';
import formatExamples from '../lib/launch/format-examples.json';
import { relatedTools } from '../lib/launch/tool-links';
import { ReferenceTable } from './launch-article';
import styles from './tool-content.module.css';

const benefits = ['Free', 'No signup', 'No upload', 'Works offline'] as const;

function MeasuredExample({ slug }: { slug: string }) {
  const examples = slug in dataExamples.results ? dataExamples : slug in taskExamples.results ? taskExamples : formatExamples;
  const result = dataExamples.results[slug as keyof typeof dataExamples.results] ??
    taskExamples.results[slug as keyof typeof taskExamples.results] ??
    formatExamples.results[slug as keyof typeof formatExamples.results];
  if (!result) return null;
  const { sample, durationSeconds, inputBytes, outputBytes, settings, elapsedMs } = result;
  return <section aria-labelledby="example">
    <h2 id="example">Measured example</h2>
    <ReferenceTable caption="One local export" compact>
      <tbody>
        <tr><th scope="row">Sample</th><td>{sample}</td></tr>
        {durationSeconds !== null && <tr><th scope="row">Input duration</th><td>{durationSeconds} s</td></tr>}
        <tr><th scope="row">Input size</th><td>{inputBytes.toLocaleString('en-US')} bytes</td></tr>
        <tr><th scope="row">Output size</th><td>{outputBytes.toLocaleString('en-US')} bytes</td></tr>
        <tr><th scope="row">Settings</th><td>{settings}</td></tr>
        <tr><th scope="row">Export time</th><td>{elapsedMs} ms</td></tr>
      </tbody>
    </ReferenceTable>
    <p className="reference-meta">Measured on {examples.date}, {examples.browser}, {examples.machine}.
      One synthetic sample, timed from Export to the start of the download. File opening and preview time are excluded.</p>
  </section>;
}

export function ToolContent({ page }: { page: TaskPage }) {
  return <>
    <ul className={styles.benefits} aria-label="FileKit benefits" role="list">
      {benefits.map(label => <li key={label}>{label}</li>)}
    </ul>
    <p className={styles.offlineNote}>Offline use is available after the page and any required codec or model have loaded.</p>
    <section aria-labelledby="why-convert">
      <h2 id="why-convert">{page.why}</h2>
      <ul>{page.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
    </section>
    <section aria-labelledby="compare-formats">
      <h2 id="compare-formats">{page.comparisonHeading}</h2>
      <ReferenceTable caption={page.comparisonHeading}>
        <thead><tr><th scope="col">Feature</th>{page.comparison.columns.map((column, index) =>
          <th key={index} scope="col">{column}</th>)}</tr></thead>
        <tbody>{page.comparison.rows.map(([label, source, result]) => <tr key={label}>
          <th scope="row">{label}</th><td>{source}</td><td>{result}</td>
        </tr>)}</tbody>
      </ReferenceTable>
    </section>
    <section aria-labelledby="how-it-works">
      <h2 id="how-it-works">{page.howTo}</h2>
      <ol>{page.steps.map((step, index) => <li id={`step-${index + 1}`} key={step}>{step}</li>)}</ol>
    </section>
    {page.guide && <>
      <section aria-labelledby="settings">
        <h2 id="settings">Recommended settings</h2>
        <ul>{page.guide.settings.map(setting => <li key={setting}>{setting}</li>)}</ul>
      </section>
      <MeasuredExample slug={page.slug} />
      <section aria-labelledby="troubleshooting">
        <h2 id="troubleshooting">Troubleshooting</h2>
        <ul>{page.guide.troubleshooting.map(item => {
          if (typeof item === 'string') return <li key={item}>{item}</li>;
          const [before, slug, link, after] = item;
          return <li key={slug}>{before}<a href={toolHref(slug)}>{link}</a>{after}</li>;
        })}</ul>
      </section>
    </>}
    <section aria-labelledby="questions">
      <h2 id="questions">Frequently asked questions</h2>
      {page.faq.map(({ question, answer }) => <div key={question}><h3>{question}</h3><p>{answer}</p></div>)}
    </section>
    <nav aria-labelledby="related">
      <h2 id="related">Related</h2>
      <ul>{page.workspace.category === 'data' && <>
        <li><a href="/data/">Data workspace</a></li>
        <li><a href="/tools/">Tool directory</a></li>
      </>}{relatedTools(page).map(link => <li key={link.slug}><a href={toolHref(link.slug)}>{link.task}</a></li>)}</ul>
    </nav>
  </>;
}
