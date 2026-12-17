/**
 * ComingSoon.jsx
 *
 * Stand-in page for menu entries whose screens are not built yet. Shows the
 * page title and a short list of what the finished page will contain.
 */
import { Construction } from 'lucide-react';
import { PageLayout } from '../components/UI';
import { useTr } from '../components/shell/shellUtils';

export default function ComingSoon({ titleKey, title, points = [] }) {
  const tr = useTr();
  return (
    <PageLayout title={tr(titleKey, title)}>
      <div className="flex-1 flex items-center justify-center py-16">
        <div className="max-w-md w-full rounded-xl bg-kronos-surface ring-1 ring-inset ring-kronos-border p-6 text-center">
          <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-kronos-accent/15 ring-1 ring-inset ring-kronos-accent/40 flex items-center justify-center text-kronos-accent">
            <Construction size={22} />
          </div>
          <p className="text-lg font-semibold text-kronos-text">{tr('coming_soon.title', 'Coming soon')}</p>
          <p className="text-sm text-kronos-dim mt-1">{tr('coming_soon.body', 'This page is planned and its menu entry is ready. It will show:')}</p>
          {points.length > 0 &&
            <ul className="mt-4 space-y-1.5 text-left">
              {points.map((p) =>
                <li key={p} className="flex items-start gap-2 text-sm text-kronos-text">
                  <span className="mt-2 w-1.5 h-1.5 rounded-full bg-kronos-accent flex-shrink-0" />
                  {p}
                </li>
              )}
            </ul>
          }
        </div>
      </div>
    </PageLayout>
  );
}
