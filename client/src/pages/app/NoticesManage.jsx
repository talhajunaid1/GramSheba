// Notice management: create, edit, schedule, publish, withdraw and archive. Expiry is automatic.
import { useState } from 'react';
import Icon from '../../components/Icon';
import LocationPicker from '../../components/LocationPicker';
import { Alert, Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, Tabs, Textarea, useConfirm, useFetch, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { fmtDateTime, fromLocalInput, toLocalInput } from '../../lib/format';

const TONE = { draft: 'gray', published: 'green', scheduled: 'blue', expired: 'orange', archived: 'gray' };

export default function NoticesManage() {
  const { t, lang, num, pick } = useLang();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('published');
  const { data, loading, error, reload } = useFetch(() => api(`/notices/manage?status=${tab}`), [tab]);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const label = { draft: t('Draft', 'খসড়া'), published: t('Active', 'সক্রিয়'), scheduled: t('Scheduled', 'নির্ধারিত'), expired: t('Expired', 'মেয়াদোত্তীর্ণ'), archived: t('Archived', 'আর্কাইভ') };
  const blank = () => { const now = new Date(); const end = new Date(Date.now() + 14 * 864e5); return { title: '', body: '', scope: user.role === 'admin' ? 'national' : 'union', publish_at: toLocalInput(now), expires_at: toLocalInput(end), status: 'published' }; };
  const open = n => setEdit(n ? { ...n, publish_at: toLocalInput(n.publish_at), expires_at: toLocalInput(n.expires_at), loc: n.union_id ? { union_id: n.union_id } : {} } : { ...blank(), loc: {} });
  const save = async status => {
    setBusy(true);
    try {
      const body = { title: edit.title, body: edit.body, scope: edit.scope, union_id: edit.loc && edit.loc.union_id, publish_at: fromLocalInput(edit.publish_at), expires_at: fromLocalInput(edit.expires_at) };
      if (edit.id) await api(`/notices/${edit.id}`, { method: 'PUT', body });
      else await api('/notices', { method: 'POST', body: { ...body, status } });
      toast.success(edit.id ? t('Notice updated', 'নোটিশ হালনাগাদ হয়েছে') : status === 'draft' ? t('Draft saved', 'খসড়া সংরক্ষিত') : t('Notice published', 'নোটিশ প্রকাশিত হয়েছে'));
      setEdit(null); reload(true);
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const act = async (n, a) => {
    const msgs = { archive: t('Archived notices are kept as read-only records and leave the public list.', 'আর্কাইভকৃত নোটিশ শুধু পড়ার রেকর্ড হিসেবে থাকে এবং পাবলিক তালিকা থেকে সরে যায়।'), unpublish: t('The notice will be removed from public view and kept as a draft.', 'নোটিশটি পাবলিক তালিকা থেকে সরিয়ে খসড়া হিসেবে রাখা হবে।'), publish: t('The notice will be visible to citizens until its expiration date.', 'মেয়াদ শেষ না হওয়া পর্যন্ত নোটিশটি নাগরিকরা দেখতে পাবেন।') };
    if (!(await confirm({ title: { archive: t('Archive notice?', 'নোটিশ আর্কাইভ করবেন?'), unpublish: t('Withdraw notice?', 'নোটিশ প্রত্যাহার করবেন?'), publish: t('Publish notice?', 'নোটিশ প্রকাশ করবেন?') }[a], message: msgs[a], danger: a !== 'publish' }))) return;
    try { await api(`/notices/${n.id}/${a}`, { method: 'POST' }); toast.success(t('Done', 'সম্পন্ন')); reload(true); } catch (e) { toast.error(e); }
  };
  return (
    <>
      <PageHeader icon="bell" title={t('Notice management', 'নোটিশ ব্যবস্থাপনা')} subtitle={t('Notices expire automatically on their end date and move to the expired section — they are never deleted.', 'নোটিশ শেষ তারিখে স্বয়ংক্রিয়ভাবে মেয়াদোত্তীর্ণ হয়ে আলাদা অংশে চলে যায় — কখনো মুছে ফেলা হয় না।')} actions={<Button icon="plus" onClick={() => open(null)}>{t('New notice', 'নতুন নোটিশ')}</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={['published', 'scheduled', 'draft', 'expired', 'archived'].map(s => ({ value: s, label: label[s], count: data && data.counts ? data.counts[s] : undefined }))} />
      {loading && !data ? <Skeleton rows={4} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.rows.length ? <Card><Empty icon="bell" title={t('No notices in this section', 'এই অংশে কোনো নোটিশ নেই')} /></Card> : (
        <Card pad={false}>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>{t('Notice', 'নোটিশ')}</th><th>{t('Audience', 'যাদের জন্য')}</th><th>{t('Publish', 'প্রকাশ')}</th><th>{t('Expires', 'মেয়াদ শেষ')}</th><th>{t('Status', 'অবস্থা')}</th><th /></tr></thead>
            <tbody>{data.rows.map(n => (
              <tr key={n.id}>
                <td style={{ maxWidth: 420 }}><div className="cell-main"><b>{n.title}</b><small>{n.body.slice(0, 110)}{n.body.length > 110 ? '…' : ''}</small><small>{t('By', 'প্রকাশক')} {n.created_by_name || '—'}</small></div></td>
                <td>{n.scope === 'national' ? <Badge tone="blue" icon="globe">{t('Nationwide', 'জাতীয়')}</Badge> : <Badge tone="green" icon="pin">{pick(n.union_name, n.union_bn)}</Badge>}</td>
                <td className="small nowrap">{fmtDateTime(n.publish_at, lang)}</td>
                <td className="small nowrap">{fmtDateTime(n.expires_at, lang)}{n.expired_at && <div className="faint">{t('expired', 'মেয়াদোত্তীর্ণ')} {fmtDateTime(n.expired_at, lang)}</div>}</td>
                <td><Badge tone={TONE[n.display_status]} dot>{label[n.display_status]}</Badge></td>
                <td className="acts">
                  {n.status !== 'archived' && <Button size="sm" variant="outline" icon="edit" onClick={() => open(n)}>{t('Edit', 'সম্পাদনা')}</Button>}
                  {['draft', 'expired'].includes(n.status) && <Button size="sm" variant="soft" icon="send" onClick={() => act(n, 'publish')}>{t('Publish', 'প্রকাশ')}</Button>}
                  {n.status === 'published' && <Button size="sm" variant="ghost" onClick={() => act(n, 'unpublish')}>{t('Withdraw', 'প্রত্যাহার')}</Button>}
                  {n.status !== 'archived' && <Button size="sm" variant="ghost-danger" icon="inbox" onClick={() => act(n, 'archive')} aria-label={t('Archive', 'আর্কাইভ')} />}
                </td>
              </tr>))}</tbody>
          </table></div>
        </Card>
      )}
      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} title={edit && edit.id ? t('Edit notice', 'নোটিশ সম্পাদনা') : t('New notice', 'নতুন নোটিশ')} icon="bell" size="lg"
        footer={edit && <>{!edit.id && <Button variant="outline" loading={busy} onClick={() => save('draft')}>{t('Save as draft', 'খসড়া সংরক্ষণ')}</Button>}<Button icon={edit.id ? 'check' : 'send'} loading={busy} onClick={() => save('published')}>{edit.id ? t('Save changes', 'পরিবর্তন সংরক্ষণ') : t('Publish', 'প্রকাশ করুন')}</Button></>}>
        {edit && (
          <>
            <Field label={t('Title', 'শিরোনাম')} required><Input value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} maxLength={150} /></Field>
            <Field label={t('Description', 'বিবরণ')} required><Textarea rows={6} value={edit.body} onChange={e => setEdit({ ...edit, body: e.target.value })} maxLength={5000} /></Field>
            <div className="grid-2">
              <Field label={t('Publication date & time', 'প্রকাশের তারিখ ও সময়')} required hint={t('A future time schedules the notice.', 'ভবিষ্যতের সময় দিলে নোটিশ নির্ধারিত সময়ে প্রকাশ হবে।')}><Input type="datetime-local" value={edit.publish_at} onChange={e => setEdit({ ...edit, publish_at: e.target.value })} /></Field>
              <Field label={t('Expiration date & time', 'মেয়াদ শেষের তারিখ ও সময়')} required hint={t('Automatically expires at this time.', 'এই সময়ে স্বয়ংক্রিয়ভাবে মেয়াদ শেষ হবে।')}><Input type="datetime-local" value={edit.expires_at} onChange={e => setEdit({ ...edit, expires_at: e.target.value })} /></Field>
            </div>
            {user.role === 'admin' ? (
              <>
                <Field label={t('Target', 'লক্ষ্য')}><Select value={edit.scope} onChange={e => setEdit({ ...edit, scope: e.target.value })} options={[{ value: 'national', label: t('Nationwide — all citizens', 'জাতীয় — সকল নাগরিক') }, { value: 'union', label: t('One Union Parishad', 'একটি ইউনিয়ন পরিষদ') }]} /></Field>
                {edit.scope === 'union' && <LocationPicker value={edit.loc} onChange={loc => setEdit({ ...edit, loc })} depth="union" required />}
              </>
            ) : <Alert tone="info" icon="pin">{t('This notice is for citizens of your Union Parishad. Citizens with in-app notifications are informed when it goes live.', 'এই নোটিশ আপনার ইউনিয়ন পরিষদের নাগরিকদের জন্য। প্রকাশ হলে নাগরিকদের অ্যাপ নোটিফিকেশনে জানানো হবে।')}</Alert>}
          </>
        )}
      </Modal>
    </>
  );
}
