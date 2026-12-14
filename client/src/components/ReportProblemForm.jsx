// Report a Union problem (guests and signed-in citizens). Shows the tracking ID and QR code on success.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon';
import LocationPicker from './LocationPicker';
import { FileDrop } from './shared';
import { Alert, Button, Field, Input, Select, Textarea, useToast } from './ui';
import { api } from '../lib/api';
import { useLang } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { useLabels } from '../lib/config';

export default function ReportProblemForm({ onDone }) {
  const { t, lang } = useLang();
  const { user } = useAuth();
  const L = useLabels();
  const toast = useToast();
  const [loc, setLoc] = useState(user && user.union_id ? { union_id: user.union_id, ward_no: user.ward_no, village_id: user.village_id } : {});
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [errors, setErrors] = useState({});

  const submit = async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const errs = {};
    if (!loc.union_id) errs.union_id = t('Select the Union Parishad', 'ইউনিয়ন পরিষদ নির্বাচন করুন');
    if (!loc.ward_no) errs.ward_no = t('Select the ward', 'ওয়ার্ড নির্বাচন করুন');
    setErrors(errs);
    if (Object.keys(errs).length) return;
    fd.append('union_id', loc.union_id); fd.append('ward_no', loc.ward_no);
    if (loc.village_id) fd.append('village_id', loc.village_id);
    if (files[0]) fd.append('photo', files[0]);
    setBusy(true);
    try {
      const r = await api('/problems', { method: 'POST', form: fd });
      setDone(r); form.reset(); setFiles([]);
      toast.success(t(`Problem reported: ${r.tracking_no}`, `সমস্যা রিপোর্ট হয়েছে: ${r.tracking_no}`));
      onDone && onDone(r);
    } catch (err) { toast.error(err); } finally { setBusy(false); }
  };

  if (done) {
    return (
      <div className="card"><div className="card-body">
        <div className="qr-box">
          <span className="kpi-icon tone-green" style={{ width: 56, height: 56, borderRadius: '50%' }}><Icon name="checkCircle" size={28} /></span>
          <h3>{t('Thank you! Your problem was reported.', 'ধন্যবাদ! আপনার সমস্যা রিপোর্ট হয়েছে।')}</h3>
          <b className="mono code" style={{ fontSize: 15 }}>{done.tracking_no}</b>
          <p className="muted small">{done.chairman_notified ? t('The UP Chairman has been notified.', 'ইউপি চেয়ারম্যানকে জানানো হয়েছে।') : t('The Union Parishad will see it on their dashboard.', 'ইউনিয়ন পরিষদ তাদের ড্যাশবোর্ডে এটি দেখতে পাবে।')}</p>
          <img src={done.qr} alt={`QR ${done.tracking_no}`} />
          <small className="mono">{done.track_url}</small>
          <div className="row" style={{ justifyContent: 'center' }}>
            <a className="btn btn-primary btn-sm" href={done.qr} download={`${done.tracking_no}-QR.png`}><Icon name="download" size={15} /><span>{t('Download QR', 'কিউআর ডাউনলোড')}</span></a>
            <Link className="btn btn-outline btn-sm" to={`/track?id=${done.tracking_no}`}><span>{t('Track it', 'ট্র্যাক করুন')}</span></Link>
            <Button size="sm" variant="ghost" onClick={() => setDone(null)}>{t('Report another', 'আরেকটি রিপোর্ট')}</Button>
          </div>
        </div>
      </div></div>
    );
  }
  return (
    <form className="card" onSubmit={submit} noValidate>
      <header className="card-head"><span className="icon-chip"><Icon name="megaphone" size={17} /></span><div className="card-titles"><h3>{t('Report a problem', 'সমস্যা রিপোর্ট করুন')}</h3><p>{t('The UP Chairman receives it immediately.', 'ইউপি চেয়ারম্যান সাথে সাথে এটি পাবেন।')}</p></div></header>
      <div className="card-body">
        {!user ? (
          <div className="grid-2">
            <Field label={t('Your name', 'আপনার নাম')} required><Input name="reporter_name" autoComplete="name" required minLength={3} /></Field>
            <Field label={t('Mobile number', 'মোবাইল নম্বর')} required><Input name="reporter_phone" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" required /></Field>
            <Field label={t('Email', 'ইমেইল')} optional className="span-2" hint={t('Get updates by email', 'ইমেইলে আপডেট পান')}><Input name="reporter_email" type="email" autoComplete="email" /></Field>
          </div>
        ) : <Alert tone="success" icon="user">{t('Reporting as', 'রিপোর্টকারী')}: <b style={{ display: 'inline' }}>{user.name}</b> · {user.phone}</Alert>}
        <div style={{ marginTop: user ? 16 : 0 }}><LocationPicker value={loc} onChange={setLoc} depth="village" required errors={errors} showSearch={!user} /></div>
        <Field label={t('Category', 'সমস্যার ধরন')} required><Select name="category" required options={L.cfg.problem_categories.map(c => ({ value: c[0], label: lang === 'bn' ? c[2] : c[1] }))} /></Field>
        <Field label={t('Exact place', 'নির্দিষ্ট স্থান')} optional><Input name="location_text" maxLength={160} placeholder={t('e.g. near the primary school gate', 'যেমন: প্রাইমারি স্কুলের গেটের পাশে')} /></Field>
        <Field label={t('Short title', 'সংক্ষিপ্ত শিরোনাম')} required><Input name="title" required minLength={5} maxLength={140} placeholder={t('e.g. Broken culvert on the canal road', 'যেমন: খাল রোডের কালভার্ট ভাঙা')} /></Field>
        <Field label={t('Describe the problem', 'সমস্যার বিবরণ')} required hint={t('At least 15 characters. Who is affected and since when?', 'কমপক্ষে ১৫ অক্ষর। কারা ক্ষতিগ্রস্ত এবং কবে থেকে?')}><Textarea name="description" required minLength={15} maxLength={2000} /></Field>
        <Field label={t('Photo', 'ছবি')} optional><FileDrop multiple={false} accept=".jpg,.jpeg,.png" files={files} onFiles={setFiles} /></Field>
        <Button type="submit" size="lg" block icon="send" loading={busy}>{t('Submit report', 'রিপোর্ট জমা দিন')}</Button>
      </div>
    </form>
  );
}
