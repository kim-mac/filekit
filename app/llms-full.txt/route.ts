import { llmsText } from '../../lib/launch/discovery';

export const dynamic = 'force-static';

export function GET() {
  return new Response(llmsText(true), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
