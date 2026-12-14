// Public Union problem board with location filters, plus the report form.
import { useState } from 'react';
import PublicHero from '../../components/PublicHero';
import LocationPicker from '../../components/LocationPicker';
import ReportProblemForm from '../../components/ReportProblemForm';
import { ProblemCard, QrModal } from '../../components/shared';
import { Empty, ErrorState, Select, SearchBox, Skeleton, useDebounced, useFetch } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useLabels } from '../../lib/config';

export default function Problems() {
  const { t, lang, num } = useLang();
  const L = useLabels();
  const [loc, setLoc] = useState({});
  const [cat, setCat] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [qr, setQr] = useState(null);
  const dq = useDebounced(q);
  const qs = new URLSearchParams();
  ['division_id', 'district_id', 'upazila_id', 'union_id'].forEach(k => loc[k] && qs.set(k, loc[k]));
  if (loc.ward_no) qs.set('ward', loc.ward_no);
  if (cat) qs.set('category', cat);
  if (status) qs.set('status', status);
  if (dq) qs.set('q', dq);
  qs.set('limit', 50);
  const { data, loading, error, reload, setData } = useFetch(() => api(`/problems/public?${qs}`), [qs.toString()]);
  const vote = async p => { const r = await api(`/problems/${p.id}/upvote`, { method: 'POST' }); setData(d => ({ ...d, rows: d.rows.map(x => (x.id === p.id ? { ...x, upvotes: r.upvotes } : x)) })); };
  return (
    <>
      <PublicHero icon="megaphone" title={t('Union problems & grievances', 'এলাকার সমস্যা ও অভিযোগ')} subtitle={t('See what is being fixed in your area, support problems that matter to you, or report a new one.', 'আপনার এলাকায় কী মেরামত হচ্ছে দেখুন, গুরুত্বপূর্ণ সমস্যায় সমর্থন দিন বা নতুন সমস্যা জানান।')} />
      <div className="wrap public-body">
        <div className="cols-main" style={{ gridTemplateColumns: 'minmax(0,1fr) 400px' }}>
          <div>
            <div className="card" style={{ marginBottom: 18 }}><div className="card-body">
              <LocationPicker value={loc} onChange={setLoc} depth="ward" showSearch={false} />
              <div className="row">
                <SearchBox value={q} onChange={setQ} placeholder={t('Search by ID, title or place', 'আইডি, শিরোনাম বা স্থান দিয়ে খুঁজুন')} />
                <Select value={cat} onChange={e => setCat(e.target.value)} placeholder={t('All categories', 'সকল ধরন')} options={L.cfg.problem_categories.map(c => ({ value: c[0], label: lang === 'bn' ? c[2] : c[1] }))} style={{ width: 'auto', minWidth: 170 }} />
                <Select value={status} onChange={e => setStatus(e.target.value)} placeholder={t('All statuses', 'সকল অবস্থা')} options={L.cfg.problem_statuses.map(s => ({ value: s[0], label: lang === 'bn' ? s[2] : s[1] }))} style={{ width: 'auto', minWidth: 150 }} />
              </div>
            </div></div>
            <div className="row-between" style={{ marginBottom: 12 }}><h2 style={{ fontSize: 20 }}>{t('Reported problems', 'রিপোর্টকৃত সমস্যা')}</h2>{data && <span className="muted small">{num(data.total)} {t('results', 'টি ফলাফল')}</span>}</div>
            {loading ? <Skeleton rows={3} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.rows.length ? <div className="card"><Empty icon="search" title={t('No problems found', 'কোনো সমস্যা পাওয়া যায়নি')} text={t('Try a wider area or be the first to report one.', 'বড় এলাকা বেছে দেখুন অথবা প্রথম সমস্যাটি জানান।')} /></div>
              : data.rows.map(p => <ProblemCard key={p.id} p={p} onVote={vote} onQr={x => setQr(x.tracking_no)} />)}
          </div>
          <aside><ReportProblemForm onDone={() => reload(true)} /></aside>
        </div>
      </div>
      <QrModal open={Boolean(qr)} code={qr} onClose={() => setQr(null)} />
    </>
  );
}
