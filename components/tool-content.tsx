import { toolHref, type TaskPage } from '../lib/launch/catalog';
import { relatedTools } from '../lib/launch/tool-links';
import { ReferenceTable } from './launch-article';
import styles from './tool-content.module.css';

const benefits = ['Free', 'No signup', 'No upload', 'Works offline'] as const;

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
    <section aria-labelledby="questions">
      <h2 id="questions">Frequently asked questions</h2>
      {page.faq.map(({ question, answer }) => <div key={question}><h3>{question}</h3><p>{answer}</p></div>)}
    </section>
    <nav aria-labelledby="related">
      <h2 id="related">Related</h2>
      <ul>{relatedTools(page).map(link => <li key={link.slug}><a href={toolHref(link.slug)}>{link.task}</a></li>)}</ul>
    </nav>
  </>;
}
