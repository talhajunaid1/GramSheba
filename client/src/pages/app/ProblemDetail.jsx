// Problem detail with official progress updates (officials) and full update history.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { ProblemCard, QrModal } from '../../components/shared';
import { Badge, Button, Card, ErrorState, Field, PageHeader, Select, Skeleton, StatusBadge, Textarea, useFetch, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useLabels } from '../../lib/config';
import { fmtDateTime } from '../../lib/format';
import { DueText } from './Dashboard';

export default function ProblemDetail() {
  const { id } = useParams();
  const { t, lang, digits } = useLang();
  const L = useLabels();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => api(`/problems/${id}`), [id]);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState(false);
  if (loading && !data) return <Skeleton rows={5} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const { problem: p, updates, can_update } = data;
  const f = form || { status: p.status, progress: p.progress, priority: p.priority, remark: '' };
  const set = patch => setForm({ ...f, ...patch });
  const save = async () => {
    if (f.remark.trim().length < 5) { toast.error(t('Write an official remark (at least 5 characters)', 'দাপ্তরিক মন্তব্য লিখুন (কমপক্ষে ৫ অক্ষর)')); return; }
    setBusy(true);
    try { await api(`/problems/${p.id}/updates`, { method: 'POST', body: { ...f, progress: Number(f.progress) } }); toast.success(t('Update published', 'আপডেট প্রকাশিত হয়েছে')); setForm(null); reload(true); }
    catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader back="/app/problems" icon="megaphone" title={p.tracking_no} subtitle={p.title} actions={<Button variant="outline" icon="qr" onClick={() => setQr(true)}>{t('QR code', 'কিউআর কোড')}</Button>} />
      <div className="cols-main">
        <div className="stack-lg">
          <ProblemCard p={p} />
          <Card title={t('Update history', 'আপডেটের ইতিহাস')} icon="history" subtitle={t('Shown publicly on the tracking page', 'ট্র্যাকিং পেজে প্রকাশ্যে দেখানো হয়')}>
            <ol className="timeline">{updates.map((u, i) => (
              <li key={u.id} className={i === updates.length - 1 ? 'is-last' : ''}><span className="tl-dot"><Icon name="wrench" size={13} /></span>
                <div className="tl-body"><div className="tl-head"><b>{digits(u.progress)}%</b><StatusBadge status={u.status} kind="problem" /></div>
                  <div className="tl-meta"><span><Icon name="clock" size={12} />{fmtDateTime(u.created_at, lang)}</span><span><Icon name="user" size={12} />{u.actor_name}{u.actor_role && !['guest', 'citizen'].includes(u.actor_role) ? ` · ${L.role(u.actor_role)}` : ''}</span></div>
                  <p className="tl-note">{u.remark}</p></div></li>))}</ol>
          </Card>
        </div>
        <aside>
          {can_update && (
            <Card title={t('Post an official update', 'দাপ্তরিক আপডেট দিন')} icon="wrench" className="action-panel">
              <Field label={t('Status', 'অবস্থা')}><Select value={f.status} onChange={e => set({ status: e.target.value, progress: e.target.value === 'resolved' ? 100 : f.progress })} options={L.cfg.problem_statuses.map(s => ({ value: s[0], label: lang === 'bn' ? s[2] : s[1] }))} /></Field>
              <Field label={`${t('Work progress', 'কাজের অগ্রগতি')}: ${digits(f.progress)}%`}>
                <input type="range" min="0" max="100" step="5" value={f.progress} onChange={e => set({ progress: Number(e.target.value) })} style={{ accentColor: 'var(--g-600)' }} aria-label={t('Progress', 'অগ্রগতি')} />
              </Field>
              <div className="row" style={{ marginTop: -8, marginBottom: 14, gap: 6 }}>{[0, 25, 50, 75, 100].map(v => <Button key={v} size="sm" variant={Number(f.progress) === v ? 'soft' : 'outline'} onClick={() => set({ progress: v })}>{digits(v)}%</Button>)}</div>
              <Field label={t('Priority', 'অগ্রাধিকার')} hint={t('Changing priority recalculates the deadline.', 'অগ্রাধিকার পরিবর্তনে সময়সীমা নতুন করে নির্ধারিত হয়।')}><Select value={f.priority} onChange={e => set({ priority: e.target.value })} options={[['urgent', t('Urgent', 'জরুরি')], ['high', t('High', 'উচ্চ')], ['normal', t('Normal', 'সাধারণ')], ['low', t('Low', 'নিম্ন')]].map(([v, l]) => ({ value: v, label: l }))} /></Field>
              <Field label={t('Official remark (public)', 'দাপ্তরিক মন্তব্য (প্রকাশ্য)')} required><Textarea rows={3} value={f.remark} onChange={e => set({ remark: e.target.value })} maxLength={1000} placeholder={t('e.g. Contractor assigned; work starts on Sunday', 'যেমন: ঠিকাদার নিয়োগ হয়েছে; রবিবার কাজ শুরু')} /></Field>
              <Button block icon="send" loading={busy} onClick={save}>{t('Publish update', 'আপডেট প্রকাশ করুন')}</Button>
              <p className="hint" style={{ marginTop: 10 }}>{t('The reporter is notified by SMS/email.', 'রিপোর্টকারীকে এসএমএস/ইমেইলে জানানো হবে।')}</p>
            </Card>
          )}
          <Card title={t('Details', 'বিস্তারিত')} icon="info">
            <dl className="kv" style={{ gridTemplateColumns: '1fr', gap: 3 }}>
              <dt>{t('Reported by', 'রিপোর্টকারী')}</dt><dd>{p.reporter_name} · {p.reporter_phone}{p.reporter_email ? ` · ${p.reporter_email}` : ''}</dd>
              <dt>{t('Reported on', 'রিপোর্টের তারিখ')}</dt><dd>{fmtDateTime(p.created_at, lang)}</dd>
              <dt>{t('Priority', 'অগ্রাধিকার')}</dt><dd><Badge tone={{ urgent: 'red', high: 'orange', normal: 'blue', low: 'gray' }[p.priority]}>{{ urgent: t('Urgent', 'জরুরি'), high: t('High', 'উচ্চ'), normal: t('Normal', 'সাধারণ'), low: t('Low', 'নিম্ন') }[p.priority]}</Badge></dd>
              {p.due_at && <><dt>{t('Deadline', 'সময়সীমা')}</dt><dd><DueText due={p.due_at} overdue={p.overdue} /></dd></>}
              {p.escalated_at && <><dt>{t('Escalated', 'এস্কেলেটেড')}</dt><dd>{fmtDateTime(p.escalated_at, lang)}</dd></>}
              <dt>{t('Supporters', 'সমর্থনকারী')}</dt><dd>{digits(p.upvotes)}</dd>
            </dl>
          </Card>
        </aside>
      </div>
      <QrModal open={qr} code={p.tracking_no} onClose={() => setQr(false)} />
    </>
  );
}
