// Union problems inside the app: citizens see their own reports; officials manage their Union's queue.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ReportProblemForm from '../../components/ReportProblemForm';
import { ProblemCard, QrModal } from '../../components/shared';
import { Button, Card, Empty, ErrorState, Modal, PageHeader, SearchBox, Select, Skeleton, Tabs, useDebounced, useFetch } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useLabels } from '../../lib/config';

export default function Problems() {
  const { t, lang, num, digits } = useLang();
  const { user } = useAuth();
  const L = useLabels();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [qr, setQr] = useState(null);
  const [report, setReport] = useState(false);
  const dq = useDebounced(q);
  const citizen = user.role === 'citizen';
  const tab = params.get('overdue') === '1' ? 'overdue' : params.get('open') === '1' ? 'open' : params.get('status') || 'all';
  const qs = new URLSearchParams({ limit: 100 });
  ['open', 'overdue', 'status', 'category', 'priority', 'ward'].forEach(k => params.get(k) && qs.set(k, params.get(k)));
  if (dq) qs.set('q', dq);
  const { data, loading, error, reload } = useFetch(() => api(`/problems?${qs}`), [qs.toString()]);
  const set = patch => { const p = new URLSearchParams(params); Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k))); setParams(p, { replace: true }); };
  const onTab = v => set({ open: v === 'open' ? '1' : '', overdue: v === 'overdue' ? '1' : '', status: ['resolved', 'rejected'].includes(v) ? v : '' });
  return (
    <>
      <PageHeader icon="megaphone" title={citizen ? t('My reported problems', 'আমার রিপোর্টকৃত সমস্যা') : t('Union problems & grievances', 'এলাকার সমস্যা ও অভিযোগ')}
        subtitle={citizen ? t('Follow the progress of problems you reported.', 'আপনার রিপোর্ট করা সমস্যার অগ্রগতি দেখুন।') : t('Prioritise, update progress and keep citizens informed. Every update is public and recorded.', 'অগ্রাধিকার দিন, অগ্রগতি হালনাগাদ করুন এবং নাগরিকদের জানান। প্রতিটি আপডেট প্রকাশ্য ও সংরক্ষিত।')}
        actions={<Button icon="plus" onClick={() => setReport(true)}>{t('Report a problem', 'সমস্যা জানান')}</Button>} />
      {!citizen && <Tabs value={tab} onChange={onTab} tabs={[{ value: 'all', label: t('All', 'সব') }, { value: 'open', label: t('Open', 'চলমান') }, { value: 'overdue', label: t('Overdue', 'সময় পেরোনো'), icon: 'alert' }, { value: 'resolved', label: t('Resolved', 'সমাধানকৃত') }, { value: 'rejected', label: t('Not actionable', 'গ্রহণযোগ্য নয়') }]} />}
      {!citizen && (
        <Card pad={false}>
          <div className="toolbar" style={{ borderBottom: 0 }}>
            <SearchBox value={q} onChange={setQ} placeholder={t('Search ID, title, place', 'আইডি, শিরোনাম, স্থান খুঁজুন')} />
            <Select value={params.get('category') || ''} onChange={e => set({ category: e.target.value })} placeholder={t('All categories', 'সকল ধরন')} options={L.cfg.problem_categories.map(c => ({ value: c[0], label: lang === 'bn' ? c[2] : c[1] }))} />
            <Select value={params.get('priority') || ''} onChange={e => set({ priority: e.target.value })} placeholder={t('Any priority', 'যেকোনো অগ্রাধিকার')} options={[['urgent', t('Urgent', 'জরুরি')], ['high', t('High', 'উচ্চ')], ['normal', t('Normal', 'সাধারণ')], ['low', t('Low', 'নিম্ন')]].map(([v, l]) => ({ value: v, label: l }))} />
            <Select value={params.get('ward') || ''} onChange={e => set({ ward: e.target.value })} placeholder={t('All wards', 'সকল ওয়ার্ড')} options={Array.from({ length: 9 }, (_, i) => ({ value: i + 1, label: `${t('Ward', 'ওয়ার্ড')} ${digits(i + 1)}` }))} />
          </div>
        </Card>
      )}
      <div style={{ marginTop: 18 }}>
        {data && <p className="muted small" style={{ marginBottom: 10 }}>{num(data.total)} {t('problems', 'টি সমস্যা')}</p>}
        {loading && !data ? <Skeleton rows={3} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.rows.length ? (
          <Card><Empty icon="megaphone" title={t('No problems here', 'এখানে কোনো সমস্যা নেই')} text={citizen ? t('Problems you report while logged in appear here.', 'লগইন অবস্থায় রিপোর্ট করা সমস্যা এখানে দেখা যাবে।') : undefined} action={<Button variant="outline" icon="plus" onClick={() => setReport(true)}>{t('Report a problem', 'সমস্যা জানান')}</Button>} /></Card>
        ) : data.rows.map(p => <ProblemCard key={p.id} p={p} to={`/app/problems/${p.id}`} onQr={x => setQr(x.tracking_no)} />)}
      </div>
      <QrModal open={Boolean(qr)} code={qr} onClose={() => setQr(null)} />
      <Modal open={report} onClose={() => setReport(false)} title={t('Report a Union problem', 'এলাকার সমস্যা জানান')} icon="megaphone" size="lg">
        <ReportProblemForm onDone={() => reload(true)} />
      </Modal>
    </>
  );
}
