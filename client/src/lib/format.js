// Date, money and file-size formatting in the user's language.
const parse = d => (d ? new Date(d) : null);
const locale = lang => (lang === 'bn' ? 'bn-BD' : 'en-GB');
export const fmtDate = (d, lang) => { const x = parse(d); return x && !isNaN(x) ? x.toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
export const fmtDateTime = (d, lang) => { const x = parse(d); return x && !isNaN(x) ? x.toLocaleString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'; };
export const fmtMoney = (n, lang) => '৳' + Number(n || 0).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-IN', { maximumFractionDigits: 2 });
export const fmtSize = b => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
export function timeAgo(d, lang) {
  const x = parse(d); if (!x) return '';
  const s = Math.round((Date.now() - x.getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale(lang), { numeric: 'auto' });
  const abs = Math.abs(s);
  if (abs < 60) return rtf.format(-s, 'second');
  if (abs < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (abs < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(-Math.round(s / 86400), 'day');
  return fmtDate(d, lang);
}
// For <input type="datetime-local"> values (local time) ↔ ISO strings.
export const toLocalInput = d => { const x = d ? new Date(d) : new Date(); const p = n => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`; };
export const fromLocalInput = s => (s ? new Date(s).toISOString() : '');
