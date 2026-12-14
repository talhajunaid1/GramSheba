// New application: choose service → fill form → attach documents → save draft or submit.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Icon, { SERVICE_ICON } from '../../components/Icon';
import { FileDrop } from '../../components/shared';
import { Alert, Button, Card, Field, Input, PageHeader, Select, Textarea, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useLabels } from '../../lib/config';

const NID_RX = /^(\d{10}|\d{13}|\d{17})$/;

// Renders the fields of a service definition (shared/services.json).
export function ServiceFields({ def, values, onChange, errors = {} }) {
  const { lang } = useLang();
  const label = f => (lang === 'bn' ? f.bn : f.en);
  return (
    <div className="grid-2">
      {def.fields.map(f => {
        const common = { value: values[f.key] ?? '', onChange: e => onChange({ ...values, [f.key]: e.target.value }) };
        let input;
        if (f.type === 'select') input = <Select {...common} placeholder="—" options={f.options.map(o => ({ value: o[0], label: lang === 'bn' ? o[2] : o[1] }))} />;
        else if (f.type === 'textarea') input = <Textarea {...common} rows={3} maxLength={1000} />;
        else if (f.type === 'date') input = <Input type="date" {...common} max={f.past ? new Date().toISOString().slice(0, 10) : undefined} />;
        else if (f.type === 'number') input = <Input type="number" {...common} min={f.min} max={f.max} />;
        else if (f.type === 'nid') input = <Input {...common} inputMode="numeric" maxLength={17} />;
        else input = <Input {...common} maxLength={120} />;
        return <Field key={f.key} label={label(f)} required={f.required} optional={!f.required} error={errors[f.key]} className={f.type === 'textarea' ? 'span-2' : ''}>{input}</Field>;
      })}
    </div>
  );
}
export function validateService(def, values, t) {
  const e = {};
  def.fields.forEach(f => {
    const v = String(values[f.key] ?? '').trim();
    if (f.required && !v) e[f.key] = t('Required', 'আবশ্যক');
    else if (v && f.type === 'nid' && !NID_RX.test(v)) e[f.key] = t('10, 13 or 17 digits', '১০, ১৩ বা ১৭ অঙ্ক');
    else if (v && f.type === 'date' && f.past && new Date(v) > new Date()) e[f.key] = t('Cannot be in the future', 'ভবিষ্যতের হতে পারে না');
  });
  return e;
}

export default function ApplicationNew() {
  const { t, lang } = useLang();
  const { user } = useAuth();
  const L = useLabels();
  const toast = useToast();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [service, setService] = useState(params.get('service') || '');
  const [values, setValues] = useState({});
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState('');
  const [citizenId, setCitizenId] = useState(params.get('citizen') || '');
  const [citizens, setCitizens] = useState([]);
  const [cq, setCq] = useState('');
  const official = user.role !== 'citizen';
  const def = service && L.serviceDef(service);

  useEffect(() => {
    if (!official) return;
    api(`/users?limit=50&verification=verified${cq ? `&q=${encodeURIComponent(cq)}` : ''}`).then(r => setCitizens(r.rows)).catch(() => {});
  }, [official, cq]);

  const save = async submit => {
    const e = validateService(def, values, t);
    if (official && !citizenId) e.citizen = t('Select the citizen', 'নাগরিক নির্বাচন করুন');
    if (submit && !files.length) e.files = t('Attach at least one document', 'অন্তত একটি কাগজ সংযুক্ত করুন');
    setErrors(e);
    if (Object.keys(e).length) { toast.error(t('Please fix the highlighted fields', 'চিহ্নিত ঘরগুলো ঠিক করুন')); return; }
    setBusy(submit ? 'submit' : 'draft');
    let app;
    try {
      app = await api('/applications', { method: 'POST', body: { service, data: values, citizen_id: official ? Number(citizenId) : undefined } });
      if (files.length) { const fd = new FormData(); files.forEach(f => fd.append('files', f)); await api(`/applications/${app.id}/documents`, { method: 'POST', form: fd }); }
      if (submit) await api(`/applications/${app.id}/action`, { method: 'POST', body: { action: 'submit' } });
      toast.success(submit ? t(`Submitted! Tracking ID: ${app.tracking_no}`, `জমা হয়েছে! ট্র্যাকিং আইডি: ${app.tracking_no}`) : t('Draft saved', 'খসড়া সংরক্ষিত হয়েছে'));
      nav(`/app/applications/${app.id}`, { replace: true });
    } catch (err) {
      toast.error(err);
      if (app) nav(`/app/applications/${app.id}`, { replace: true }); // the draft exists — continue there
    } finally { setBusy(''); }
  };

  const unverified = !official && user.verification_status !== 'verified';
  return (
    <>
      <PageHeader back="/app/applications" icon="plus" title={official ? t('Prepare an application for a citizen', 'নাগরিকের জন্য আবেদন প্রস্তুত') : t('New application', 'নতুন আবেদন')} subtitle={t('Fill in the form, attach documents and submit. You can also save a draft and finish later.', 'ফর্ম পূরণ করুন, কাগজ সংযুক্ত করুন এবং জমা দিন। খসড়া সংরক্ষণ করে পরে শেষ করতে পারেন।')} />
      {unverified && <div style={{ marginBottom: 18 }}><Alert tone="warning" title={t('Identity verification required before submitting', 'জমা দেওয়ার আগে পরিচয় যাচাই প্রয়োজন')}>{t('You can prepare and save a draft now. To submit, ', 'এখন খসড়া প্রস্তুত ও সংরক্ষণ করতে পারবেন। জমা দিতে ')}<Link to="/app/profile#verification">{t('verify your NID from your profile', 'প্রোফাইল থেকে এনআইডি যাচাই করুন')}</Link>{user.verification_status === 'pending' ? t(' (your request is under review).', ' (আপনার আবেদন পর্যালোচনাধীন)।') : '.'}</Alert></div>}
      <div className="cols-main">
        <div className="stack-lg">
          <Card title={t('1. Choose a service', '১. সেবা নির্বাচন করুন')} icon="layers">
            <div className="choice-grid" role="radiogroup">
              {L.cfg.services.map(s => (
                <label key={s.key} className={`choice ${service === s.key ? 'is-on' : ''}`}>
                  <input type="radio" name="service" value={s.key} checked={service === s.key} onChange={() => { setService(s.key); setValues({}); setErrors({}); }} />
                  <span className="kpi-icon tone-green" style={{ width: 36, height: 36 }}><Icon name={SERVICE_ICON[s.key]} size={18} /></span>
                  <span>{lang === 'bn' ? s.bn : s.en}</span>
                </label>
              ))}
            </div>
          </Card>
          {def && (
            <>
              {official && (
                <Card title={t('Citizen', 'নাগরিক')} icon="user" subtitle={t('Only identity-verified citizens of your Union are listed.', 'শুধু আপনার ইউনিয়নের পরিচয়-যাচাইকৃত নাগরিকদের তালিকা দেখানো হয়।')}>
                  <div className="grid-2">
                    <Field label={t('Search citizen', 'নাগরিক খুঁজুন')}><Input value={cq} onChange={e => setCq(e.target.value)} placeholder={t('Name, phone or NID', 'নাম, ফোন বা এনআইডি')} /></Field>
                    <Field label={t('Select citizen', 'নাগরিক নির্বাচন')} required error={errors.citizen}><Select value={citizenId} onChange={e => setCitizenId(e.target.value)} placeholder="—" options={citizens.map(c => ({ value: c.id, label: `${c.name} · ${c.phone}` }))} /></Field>
                  </div>
                  <p className="hint">{t('Citizen not registered yet?', 'নাগরিক এখনো নিবন্ধিত নন?')} <Link to="/app/citizens?new=1">{t('Register them first', 'আগে নিবন্ধন করুন')}</Link></p>
                </Card>
              )}
              <Card title={t('2. Application details', '২. আবেদনের তথ্য')} icon="edit" subtitle={lang === 'bn' ? def.desc_bn : def.desc_en}>
                <ServiceFields def={def} values={values} onChange={setValues} errors={errors} />
              </Card>
              <Card title={t('3. Supporting documents', '৩. প্রয়োজনীয় কাগজপত্র')} icon="clip" subtitle={lang === 'bn' ? def.docs_bn : def.docs_en}>
                <FileDrop files={files} onFiles={setFiles} />
                {errors.files && <p className="field-error"><Icon name="alert" size={13} />{errors.files}</p>}
              </Card>
            </>
          )}
        </div>
        <aside>
          <Card title={t('Summary', 'সারসংক্ষেপ')} icon="file">
            {!def ? <p className="muted small">{t('Choose a service to begin.', 'শুরু করতে একটি সেবা নির্বাচন করুন।')}</p> : (
              <>
                <dl className="kv" style={{ gridTemplateColumns: '1fr', gap: 4 }}>
                  <dt>{t('Service', 'সেবা')}</dt><dd>{lang === 'bn' ? def.bn : def.en}</dd>
                  <dt>{t('Applicant', 'আবেদনকারী')}</dt><dd>{official ? (citizens.find(c => String(c.id) === String(citizenId)) || {}).name || '—' : user.name}</dd>
                  <dt>{t('Documents', 'কাগজপত্র')}</dt><dd>{files.length}</dd>
                </dl>
                <hr />
                <ol className="small muted" style={{ display: 'grid', gap: 6, marginBottom: 16 }}>
                  <li>1. {t('UP office checks your documents', 'ইউপি অফিস কাগজ যাচাই করে')}</li>
                  <li>2. {t('UP Secretary verifies', 'ইউপি সচিব যাচাই করেন')}</li>
                  <li>3. {t('UP Chairman approves', 'ইউপি চেয়ারম্যান অনুমোদন দেন')}</li>
                  <li>4. {t('You download the QR certificate', 'আপনি কিউআর সনদ ডাউনলোড করেন')}</li>
                </ol>
                <div className="stack" style={{ gap: 10 }}>
                  <Button block size="lg" icon="send" loading={busy === 'submit'} disabled={Boolean(busy) || unverified} onClick={() => save(true)}>{t('Submit application', 'আবেদন জমা দিন')}</Button>
                  <Button block variant="outline" icon="file" loading={busy === 'draft'} disabled={Boolean(busy)} onClick={() => save(false)}>{t('Save as draft', 'খসড়া সংরক্ষণ')}</Button>
                </div>
              </>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}
