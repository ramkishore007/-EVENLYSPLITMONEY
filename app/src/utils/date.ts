const DAY = 24 * 60 * 60 * 1000;

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const toISODate = (d: string | number | Date) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

/** "07 Dec 2026" */
export const fmtDate = (d: string | number | Date) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
/** "07 Dec" */
export const fmtShort = (d: string | number | Date) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
export const fmtTime = (d: string | number | Date) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/** Group heading like the prototype: "Today · 07 Dec 2026" */
export function dayLabel(d: string | number | Date): string {
  const x = new Date(d);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const diff = Math.floor((start.getTime() - new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()) / DAY);
  if (diff === 0) return `Today · ${fmtDate(x)}`;
  if (diff === 1) return `Yesterday · ${fmtDate(x)}`;
  return `Earlier · ${fmtDate(x)}`;
}

export function timeAgo(d: string | number | Date): string {
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return fmtShort(d);
}
