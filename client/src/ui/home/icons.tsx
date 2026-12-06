import type { ReactNode } from 'react';

/** Stroke icons for the home screen. Drawn on a 24 by 24 grid. */
const PATHS: Record<string, ReactNode> = {
  bot: <><rect x="5" y="8" width="14" height="10" rx="2" /><path d="M12 4v4M9.5 13h0M14.5 13h0M2 12v3M22 12v3" /></>,
  create: <><path d="M12 7v10M7 12h10" /><path d="M4 3h16l1 1v16l-1 1H4l-1-1V4z" /></>,
  join: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" /></>,
  watch: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></>,
  manual: <><path d="M4 4h7a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z" /><path d="M20 4h-5a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h5z" /></>,
  armory: <><path d="M3 15h12l3-3h3" /><path d="M5 15v-3h8l2-3h3" /><circle cx="6" cy="18" r="2" /><circle cx="12" cy="18" r="2" /></>,
  record: <><path d="M8 3h8v6l-4 3-4-3z" /><circle cx="12" cy="16" r="5" /><path d="M12 14v4M10 16h4" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
  go: <path d="m9 5 7 7-7 7" />,
};

export function HomeIcon({ name, className }: { name: string; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true">{PATHS[name]}</svg>;
}
