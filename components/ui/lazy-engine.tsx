import { Component, lazy, Suspense, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { engineFailure } from '../../lib/core/processing-error';
import { loadPageEngine } from '../../lib/core/page-engine';
import { Notice } from './notice';

class EngineBoundary extends Component<{
  engine: string;
  retry: () => void;
  children: ReactNode;
}, { error?: string }> {
  state: { error?: string } = {};

  componentDidCatch(error: unknown) {
    console.warn('FileKit could not open this tool', error);
    this.setState({ error: engineFailure(error, this.props.engine)?.message ?? 'This tool could not open. Try again.' });
  }

  render() {
    return this.state.error ? <Notice variant="error" onRetry={this.props.retry}>{this.state.error}</Notice> : this.props.children;
  }
}

export function lazyEngine<Props extends object>(name: string, importer: () => Promise<{ default: ComponentType<Props> }>) {
  return function LazyEngine(props: Props) {
    const [attempt, setAttempt] = useState(0);
    const Panel = useMemo(() => lazy(() => loadPageEngine(name, importer)), [attempt]);
    return <EngineBoundary key={attempt} engine={name} retry={() => setAttempt(value => value + 1)}>
      <Suspense fallback={<p role="status">Opening tool…</p>}><Panel {...props} /></Suspense>
    </EngineBoundary>;
  };
}
