import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { LocationLine } from '../../components/LocationPicker';
import { DocumentList } from '../../components/shared';
import { Alert, Badge, Button, Card, ErrorState, Field, PageHeader, Skeleton, Textarea, useConfirm, useFetch, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { fmtDate, fmtDateTime } from '../../lib/format';

export default function VerificationDetail() {
  const { id } = useParams();
  const { t, lang } = useLang();
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  const { data, loading, error, reload } = useFetch(() => api(`/verifications/${id}`), [id]);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState('');
  if (loading && !data) return <Skeleton rows={5} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const { request: r, citizen: c, history, duplicates, can_decide } = data;
  const decide = async decision => {
    if (decision === 'rejected' && remarks.trim().length < 5) { toast.error(t('Explain why it is rejected (at least 5 characters)', 'প্রত্যাখ্যানের কারণ লিখুন (কমপক্ষে ৫ অক্ষর)')); return; }
    if (!(await confirm({ title: decision === 'verified' ? t('Mark identity as verified?', 'পরিচয় যাচাইকৃত চিহ্নিত করবেন?') : t('Reject verification?', 'যাচাই প্রত্যাখ্যান করবেন?'), danger: decision === 'rejected', message: decision === 'verified' ? t('Confirm that the NID copy clearly matches the name, NID number, date of birth and parents’ names. Your name is recorded with this decision.', 'নিশ্চিত করুন যে এনআইডি কপির সাথে নাম, এনআইডি নম্বর, জন্ম তারিখ ও পিতা-মাতার নাম স্পষ্টভাবে মিলে যায়। এই সিদ্ধান্তে আপনার নাম সংরক্ষিত হবে।') : remarks }))) return;
    setBusy(decision);
    try { await api(`/verifications/${r.id}/decision`, { method: 'POST', body: { decision, remarks } }); toast.success(t('Decision saved and citizen notified', 'সিদ্ধান্ত সংরক্ষিত ও নাগরিককে জানানো হয়েছে')); nav('/app/verifications'); }
    catch (e) { toast.error(e); } finally { setBusy(''); }
  };
  return (
    <>
      <PageHeader back="/app/verifications" icon="idcard" title={`${t('Verify', 'যাচাই')}: ${c.name}`} subtitle={t(`Request submitted ${fmtDateTime(r.created_at, 'en')}`, `আবেদন জমা ${fmtDateTime(r.created_at, 'bn')}`)} />
      {duplicates.length > 0 && <div style={{ marginBottom: 18 }}><Alert tone="error" title={t('Duplicate NID detected', 'ডুপ্লিকেট এনআইডি পাওয়া গেছে')}>{t('This NID is also used by:', 'এই এনআইডি আরও ব্যবহার করছেন:')} {duplicates.map(d => `${d.name} (${d.phone})`).join(', ')}</Alert></div>}
      <div className="cols-2">
        <Card title={t('Details entered by the citizen', 'নাগরিকের দেওয়া তথ্য')} icon="user">
          <dl className="kv">
            <dt>{t('Name', 'নাম')}</dt><dd>{c.name}{c.name_bn ? ` / ${c.name_bn}` : ''}</dd>
            <dt>{t('NID number', 'এনআইডি নম্বর')}</dt><dd className="mono" style={{ fontSize: 16 }}>{r.nid}</dd>
            <dt>{t('Date of birth', 'জন্ম তারিখ')}</dt><dd>{fmtDate(c.dob, lang)}</dd>
            <dt>{t("Father's name", 'পিতার নাম')}</dt><dd>{c.father_name || '—'}</dd>
            <dt>{t("Mother's name", 'মাতার নাম')}</dt><dd>{c.mother_name || '—'}</dd>
            <dt>{t('Mobile', 'মোবাইল')}</dt><dd>{c.phone}</dd>
            <dt>{t('Address', 'ঠিকানা')}</dt><dd><LocationLine loc={c.location} ward={c.ward_no} village={c.village} /></dd>
            {r.citizen_note && <><dt>{t('Citizen note', 'নাগরিকের নোট')}</dt><dd>{r.citizen_note}</dd></>}
          </dl>
        </Card>
        <div className="stack-lg">
          <Card title={t('Uploaded documents', 'আপলোড করা কাগজ')} icon="clip"><DocumentList docs={r.documents} /></Card>
          {can_decide ? (
            <Card title={t('Decision', 'সিদ্ধান্ত')} icon="shield" className="action-panel">
              <Field label={t('Remarks', 'মন্তব্য')} hint={t('Required when rejecting — the citizen will see it.', 'প্রত্যাখ্যানের জন্য আবশ্যক — নাগরিক দেখতে পাবেন।')}><Textarea rows={3} value={remarks} onChange={e => setRemarks(e.target.value)} maxLength={500} /></Field>
              <div className="row"><Button icon="checkCircle" loading={busy === 'verified'} onClick={() => decide('verified')}>{t('Verify identity', 'পরিচয় যাচাই করুন')}</Button><Button variant="danger-soft" icon="xCircle" loading={busy === 'rejected'} onClick={() => decide('rejected')}>{t('Reject', 'প্রত্যাখ্যান')}</Button></div>
            </Card>
          ) : <Alert tone={r.status === 'verified' ? 'success' : r.status === 'rejected' ? 'error' : 'info'}>{r.status === 'pending' ? t('Only the UP Secretary or an administrator can decide.', 'শুধু ইউপি সচিব বা অ্যাডমিন সিদ্ধান্ত দিতে পারেন।') : `${r.status === 'verified' ? t('Verified', 'যাচাইকৃত') : t('Rejected', 'প্রত্যাখ্যাত')} · ${fmtDateTime(r.reviewed_at, lang)}${r.remarks ? ` — ${r.remarks}` : ''}`}</Alert>}
          <Card title={t('Verification history', 'যাচাইয়ের ইতিহাস')} icon="history">
            <ul className="stack" style={{ gap: 8 }}>{history.map(h => <li key={h.id} className="row small"><Badge tone={h.status === 'verified' ? 'green' : h.status === 'rejected' ? 'red' : 'amber'} dot>{h.status}</Badge><span>{fmtDateTime(h.created_at, lang)}</span>{h.reviewer_name && <span className="faint">· {h.reviewer_name}</span>}{h.remarks && <span className="faint">— {h.remarks}</span>}</li>)}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
