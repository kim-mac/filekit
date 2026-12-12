import { LaunchArticle } from '../components/launch-article';

export default function NotFound() {
  return <LaunchArticle astra={false} title="Page not found"><p>Browse the <a href="/tools/">FileKit tools</a> or return to the <a href="/">home page</a>.</p></LaunchArticle>;
}
