// Application detail: data, documents, full history and the workflow actions allowed for the current user.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon, { SERVICE_ICON } from '../../components/Icon';
import { LocationLine } from '../../components/LocationPicker';
import { DocumentList, FileDrop, Timeline } from '../../components/shared';
import { Alert, Badge, Button, Card, ErrorState, Field, OverdueBadge, Select, Skeleton, StatusBadge, Textarea, useConfirm, useFetch, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useLabels } from '../../lib/config';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { ServiceFields, validateService } from './ApplicationNew';
import { DueText } from './Dashboard';

const FLOW = ['submitted', 'pending_verification', 'under_review', 'awaiting_chairman', 'approved', 'completed'];

function StepsTrack({ status }) {
  const { t } = useLang();
  const labels = [t('Submitted', 'জমা'), t('Documents checked', 'কাগজ যাচাই'), t('Secretary review', 'সচিবের পর্যালোচনা'), t('Chairman', 'চেয়ারম্যান'), t('Approved', 'অনুমোদিত'), t('Issued', 'প্রদান')];
  const bad = status === 'rejected';
  const idx = status === 'verified' ? 3 : status === 'rejected' ? 3 : status === 'returned' || status === 'draft' ? -1 : FLOW.indexOf(status);
  return (
    <div className="steps-track" aria-label={t('Progress', 'অগ্রগতি')}>
      {labels.map((l, i) => {
        const cls = bad && i === idx ? 'is-bad' : i < idx || (status === 'completed' && i === idx) ? 'is-done' : i === idx ? 'is-current' : '';
        return <div key={l} className={cls}><i>{cls === 'is-done' ? <Icon name="check" size={12} /> : cls === 'is-bad' ? <Icon name="x" size={12} /> : i + 1}</i><span>{l}</span></div>;
      })}
    </div>
  );
}

const ACTION_UI = {
  submit: ['send', 'primary'], resubmit: ['send', 'primary'], check: ['clip', 'primary'], review: ['search', 'primary'],
  verify: ['checkCircle', 'primary'], approve: ['award', 'primary'], complete: ['check', 'primary'], return: ['refresh', 'outline'], reject: ['xCircle', 'danger-soft']
};

export default function ApplicationDetail() {
  const { id } = useParams();
  const { t, lang, pick, digits } = useLang();
  const { user } = useAuth();
  const L = useLabels();
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  const { data, loading, error, reload } = useFetch(() => api(`/applications/${id}`), [id]);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({});
  const [files, setFiles] = useState([]);

  if (loading && !data) return <Skeleton rows={6} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const { application: a, citizen, location, events, documents, actions, editable, can_upload, operators, assigned } = data;
  const def = L.serviceDef(a.service);
  const label = { submit: t('Submit application', 'আবেদন জমা দিন'), resubmit: t('Resubmit after correction', 'সংশোধনের পর পুনরায় জমা'), check: t('Documents OK — send for verification', 'কাগজ ঠিক আছে — যাচাইয়ে পাঠান'), review: t('Start review', 'পর্যালোচনা শুরু'), verify: t('Verify & forward to Chairman', 'যাচাই করে চেয়ারম্যানের কাছে পাঠান'), approve: t('Approve & issue certificate', 'অনুমোদন ও সনদ ইস্যু'), complete: t('Mark certificate as issued', 'সনদ প্রদান সম্পন্ন'), return: t('Return for correction', 'সংশোধনের জন্য ফেরত'), reject: t('Reject application', 'আবেদন প্রত্যাখ্যান') };

  const doAction = async act => {
    if (act.remarks && remarks.trim().length < 5) { toast.error(t('Please write a clear remark (at least 5 characters) explaining why.', 'অনুগ্রহ করে কারণ ব্যাখ্যা করে স্পষ্ট মন্তব্য লিখুন (কমপক্ষে ৫ অক্ষর)।')); return; }
    const danger = ['reject', 'return'].includes(act.action);
    const ok = await confirm({
      title: label[act.action], danger, confirmText: label[act.action],
      message: act.action === 'approve' ? t('A certificate with a QR code will be generated and the citizen will be notified. This decision is recorded under your name.', 'কিউআর কোডসহ সনদ তৈরি হবে এবং নাগরিককে জানানো হবে। এই সিদ্ধান্ত আপনার নামে সংরক্ষিত হবে।')
        : danger ? t(`The citizen will be notified with your remark: “${remarks.trim()}”`, `আপনার মন্তব্যসহ নাগরিককে জানানো হবে: “${remarks.trim()}”`)
          : t('This status change will be recorded with your name and the current time.', 'এই পরিবর্তন আপনার নাম ও বর্তমান সময়সহ সংরক্ষিত হবে।')
    });
    if (!ok) return;
    setBusy(act.action);
    try {
      await api(`/applications/${a.id}/action`, { method: 'POST', body: { action: act.action, remarks: remarks.trim() || undefined } });
      setRemarks('');
      toast.success(t('Done — status updated.', 'সম্পন্ন — অবস্থা হালনাগাদ হয়েছে।'));
      await reload(true);
    } catch (e) { toast.error(e); } finally { setBusy(''); }
  };
  const saveEdit = async () => {
    const e = validateService(def, values, t); setErrors(e);
    if (Object.keys(e).length) return;
    setBusy('edit');
    try { await api(`/applications/${a.id}`, { method: 'PUT', body: { data: values } }); setEditing(false); toast.success(t('Changes saved', 'পরিবর্তন সংরক্ষিত')); reload(true); }
    catch (err) { toast.error(err); } finally { setBusy(''); }
  };
  const upload = async () => {
    if (!files.length) return;
    setBusy('upload');
    try { const fd = new FormData(); files.forEach(f => fd.append('files', f)); await api(`/applications/${a.id}/documents`, { method: 'POST', form: fd }); setFiles([]); toast.success(t('Documents uploaded', 'কাগজ আপলোড হয়েছে')); reload(true); }
    catch (err) { toast.error(err); } finally { setBusy(''); }
  };
  const delDoc = async d => {
    if (!(await confirm({ title: t('Remove document?', 'কাগজটি সরাবেন?'), message: d.original_name, danger: true, confirmText: t('Remove', 'সরান') }))) return;
    try { await api(`/applications/${a.id}/documents/${d.id}`, { method: 'DELETE' }); toast.success(t('Removed', 'সরানো হয়েছে')); reload(true); } catch (e) { toast.error(e); }
  };
  const delDraft = async () => {
    if (!(await confirm({ title: t('Delete this draft?', 'এই খসড়া মুছবেন?'), message: t('The draft and its documents will be removed permanently.', 'খসড়া ও এর কাগজপত্র স্থায়ীভাবে মুছে যাবে।'), danger: true, confirmText: t('Delete', 'মুছুন') }))) return;
    try { await api(`/applications/${a.id}`, { method: 'DELETE' }); toast.success(t('Draft deleted', 'খসড়া মুছে ফেলা হয়েছে')); nav('/app/applications'); } catch (e) { toast.error(e); }
  };
  const assign = async userId => {
    try { await api(`/applications/${a.id}/assign`, { method: 'POST', body: { user_id: userId ? Number(userId) : null } }); toast.success(t('Assignment updated', 'বরাদ্দ হালনাগাদ হয়েছে')); reload(true); } catch (e) { toast.error(e); }
  };
  const needsRemarks = actions.some(x => x.remarks);
  const lastReturn = [...events].reverse().find(e => e.action === 'return' || e.action === 'reject');

  return (
    <>
      <div className="detail-hero">
        <Link to="/app/applications" className="back-link" aria-label={t('Back', 'পেছনে')}><Icon name="arrowLeft" size={16} /></Link>
        <span className="kpi-icon tone-green"><Icon name={SERVICE_ICON[a.service]} size={26} /></span>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div className="row" style={{ gap: 8 }}><span className="code mono">{a.tracking_no}</span><StatusBadge status={a.status} /><OverdueBadge show={a.overdue} />{a.escalated_at && <Badge tone="red" icon="alert">{t('Escalated', 'এস্কেলেটেড')}</Badge>}</div>
          <h1 style={{ marginTop: 6 }}>{L.service(a.service)} — {a.applicant_name}</h1>
          <div className="meta">
            <span><Icon name="calendar" size={13} />{t('Created', 'তৈরি')} {fmtDate(a.created_at, lang)}</span>
            {a.submitted_at && <span><Icon name="send" size={13} />{t('Submitted', 'জমা')} {fmtDate(a.submitted_at, lang)}</span>}
            <span><Icon name="pin" size={13} /><LocationLine loc={location} ward={a.ward_no} short /></span>
            {a.due_at && <span><DueText due={a.due_at} overdue={a.overdue} /></span>}
          </div>
        </div>
        {['approved', 'completed'].includes(a.status) && <Link className="btn btn-primary" to={`/app/applications/${a.id}/certificate`}><Icon name="award" /><span>{t('View certificate', 'সনদ দেখুন')}</span></Link>}
      </div>
      <Card pad className="" ><StepsTrack status={a.status} /></Card>
      {a.status === 'returned' && lastReturn && <div style={{ marginTop: 18 }}><Alert tone="warning" title={t('Correction requested', 'সংশোধন চাওয়া হয়েছে')}>{lastReturn.remarks} {editable && t('— edit the details or add documents below, then resubmit.', '— নিচে তথ্য সংশোধন বা কাগজ যোগ করে পুনরায় জমা দিন।')}</Alert></div>}
      {a.status === 'rejected' && lastReturn && <div style={{ marginTop: 18 }}><Alert tone="error" title={t('Application rejected', 'আবেদন প্রত্যাখ্যাত')}>{lastReturn.remarks}</Alert></div>}

      <div className="cols-main" style={{ marginTop: 22 }}>
        <div className="stack-lg">
          <Card title={t('Application details', 'আবেদনের তথ্য')} icon="file" actions={editable && !editing && <Button size="sm" variant="outline" icon="edit" onClick={() => { setValues(a.data); setEditing(true); }}>{t('Edit', 'সম্পাদনা')}</Button>}>
            {editing ? (
              <>
                <ServiceFields def={def} values={values} onChange={setValues} errors={errors} />
                <div className="form-actions"><Button icon="check" loading={busy === 'edit'} onClick={saveEdit}>{t('Save changes', 'পরিবর্তন সংরক্ষণ')}</Button><Button variant="ghost" onClick={() => setEditing(false)}>{t('Cancel', 'বাতিল')}</Button></div>
              </>
            ) : (
              <dl className="kv">
                {def.fields.map(f => {
                  let v = a.data[f.key];
                  if (f.type === 'select' && v) { const o = f.options.find(x => x[0] === v); v = o ? (lang === 'bn' ? o[2] : o[1]) : v; }
                  if (f.type === 'date' && v) v = fmtDate(v, lang);
                  return [<dt key={f.key + 'k'}>{lang === 'bn' ? f.bn : f.en}</dt>, <dd key={f.key + 'v'}>{v === null || v === undefined || v === '' ? <span className="faint">—</span> : String(v)}</dd>];
                })}
              </dl>
            )}
          </Card>
          <Card title={t('Documents', 'কাগজপত্র')} icon="clip" subtitle={lang === 'bn' ? def.docs_bn : def.docs_en}>
            <DocumentList docs={documents} onDelete={editable ? delDoc : null} />
            {can_upload && (
              <div style={{ marginTop: 16 }}>
                <FileDrop files={files} onFiles={setFiles} />
                {files.length > 0 && <Button icon="upload" loading={busy === 'upload'} onClick={upload}>{t(`Upload ${files.length} file(s)`, `${digits(files.length)}টি ফাইল আপলোড`)}</Button>}
              </div>
            )}
          </Card>
          <Card title={t('History', 'ইতিহাস')} icon="history" subtitle={t('Every status change with the responsible person and time', 'প্রতিটি পরিবর্তন দায়িত্বপ্রাপ্ত ব্যক্তি ও সময়সহ')}>
            <Timeline events={events} />
          </Card>
        </div>
        <aside>
          {(actions.length > 0 || (a.status === 'draft' && editable)) && (
            <Card title={t('Your action', 'আপনার পদক্ষেপ')} icon="checkCircle" className="action-panel">
              {needsRemarks && (
                <Field label={t('Official remark', 'দাপ্তরিক মন্তব্য')} hint={t('Required to return or reject. The citizen will see it.', 'ফেরত বা প্রত্যাখ্যানের জন্য আবশ্যক। নাগরিক এটি দেখতে পাবেন।')}>
                  <Textarea rows={3} value={remarks} onChange={e => setRemarks(e.target.value)} maxLength={1000} placeholder={t('e.g. Please upload a clearer copy of the hospital record', 'যেমন: হাসপাতালের রেকর্ডের আরও স্পষ্ট কপি আপলোড করুন')} />
                </Field>
              )}
              <div className="stack" style={{ gap: 10 }}>
                {actions.map(act => { const [icon, variant] = ACTION_UI[act.action] || ['check', 'primary']; return <Button key={act.action} block icon={icon} variant={variant} loading={busy === act.action} disabled={Boolean(busy)} onClick={() => doAction(act)}>{label[act.action]}</Button>; })}
                {a.status === 'draft' && editable && <Button block variant="ghost-danger" icon="trash" onClick={delDraft}>{t('Delete draft', 'খসড়া মুছুন')}</Button>}
              </div>
              {['submit', 'resubmit'].some(x => actions.find(y => y.action === x)) && citizen.verification_status !== 'verified' && <p className="hint" style={{ marginTop: 10 }}><Icon name="alert" size={12} /> {t('The applicant’s NID must be verified before submitting.', 'জমা দেওয়ার আগে আবেদনকারীর এনআইডি যাচাই হতে হবে।')} {user.role === 'citizen' && <Link to="/app/profile#verification">{t('Verify now', 'এখনই যাচাই করুন')}</Link>}</p>}
            </Card>
          )}
          <Card title={t('Applicant', 'আবেদনকারী')} icon="user">
            <dl className="kv" style={{ gridTemplateColumns: '1fr', gap: 3 }}>
              <dt>{t('Name', 'নাম')}</dt><dd>{citizen.name}{citizen.name_bn ? ` (${citizen.name_bn})` : ''}</dd>
              <dt>{t('Mobile', 'মোবাইল')}</dt><dd>{citizen.phone}</dd>
              <dt>{t('NID', 'এনআইডি')}</dt><dd className="mono">{citizen.nid || '—'} {citizen.verification_status === 'verified' ? <Badge tone="green" icon="shield">{t('Verified (manual)', 'যাচাইকৃত (ম্যানুয়াল)')}</Badge> : <Badge tone="amber">{t('Not verified', 'যাচাই হয়নি')}</Badge>}</dd>
              <dt>{t("Father's name", 'পিতার নাম')}</dt><dd>{citizen.father_name || '—'}</dd>
              <dt>{t('Address', 'ঠিকানা')}</dt><dd>{[citizen.address_line, citizen.village && pick(citizen.village.name, citizen.village.bn_name)].filter(Boolean).join(', ') || '—'}</dd>
            </dl>
            {user.role !== 'citizen' && <Link className="small" to={`/app/citizens?id=${citizen.id}`} style={{ display: 'inline-block', marginTop: 10 }}>{t('Open citizen record', 'নাগরিকের রেকর্ড দেখুন')} →</Link>}
          </Card>
          {user.role === 'secretary' && !['rejected', 'completed'].includes(a.status) && (
            <Card title={t('Assign to operator', 'অপারেটরকে বরাদ্দ')} icon="users">
              <Select value={assigned ? assigned.id : ''} onChange={e => assign(e.target.value)} placeholder={t('Not assigned', 'বরাদ্দ নেই')} options={operators.map(o => ({ value: o.id, label: o.name }))} />
              {!operators.length && <p className="hint" style={{ marginTop: 8 }}>{t('No Data Entry Operators in this Union yet.', 'এই ইউনিয়নে এখনো কোনো ডাটা এন্ট্রি অপারেটর নেই।')}</p>}
            </Card>
          )}
          {assigned && user.role !== 'secretary' && <Card><p className="small"><Icon name="user" size={13} /> {t('Assigned to', 'বরাদ্দ')}: <b>{assigned.name}</b></p></Card>}
          {a.certificate_no && (
            <Card title={t('Certificate', 'সনদ')} icon="award">
              <dl className="kv" style={{ gridTemplateColumns: '1fr', gap: 3 }}>
                <dt>{t('Certificate no.', 'সনদ নং')}</dt><dd className="mono">{a.certificate_no}</dd>
                <dt>{t('Verification code', 'যাচাই কোড')}</dt><dd className="mono">{a.verify_code}</dd>
                <dt>{t('Approved on', 'অনুমোদনের তারিখ')}</dt><dd>{fmtDateTime(a.decided_at, lang)}</dd>
              </dl>
              <Link className="btn btn-primary btn-block" style={{ marginTop: 14 }} to={`/app/applications/${a.id}/certificate`}><Icon name="printer" /><span>{t('Open / print certificate', 'সনদ খুলুন / প্রিন্ট')}</span></Link>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
