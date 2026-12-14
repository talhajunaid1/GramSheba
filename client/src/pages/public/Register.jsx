// Citizen registration in three steps: personal details → address → mobile verification (OTP) & password.
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon';
import AuthShell from './AuthShell';
import LocationPicker from '../../components/LocationPicker';
import { Alert, Button, Field, Input, PasswordInput, Select, Textarea, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';

const NID_RX = /^(\d{10}|\d{13}|\d{17})$/;
const PHONE_RX = /^01[3-9]\d{8}$/;

export default function Register() {
  const { t, lang } = useLang();
  const { user, login } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ gender: 'male' });
  const [loc, setLoc] = useState({});
  const [errors, setErrors] = useState({});
  const [otp, setOtp] = useState({ sent: false, demo: null, busy: false });
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/app" replace />;
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));

  const validate = s => {
    const e = {};
    if (s === 0) {
      if (!f.name || f.name.trim().length < 3) e.name = t('Enter your full name (as on NID)', 'পূর্ণ নাম লিখুন (এনআইডি অনুযায়ী)');
      if (!NID_RX.test(String(f.nid || '').trim())) e.nid = t('NID must be 10, 13 or 17 digits', 'এনআইডি ১০, ১৩ বা ১৭ অঙ্কের হতে হবে');
      if (!f.dob) e.dob = t('Enter your date of birth', 'জন্ম তারিখ দিন');
      else if (new Date(f.dob) > new Date()) e.dob = t('Date of birth cannot be in the future', 'জন্ম তারিখ ভবিষ্যতের হতে পারে না');
      if (!f.father_name || f.father_name.trim().length < 3) e.father_name = t("Enter your father's name", 'পিতার নাম লিখুন');
      if (!f.mother_name || f.mother_name.trim().length < 3) e.mother_name = t("Enter your mother's name", 'মাতার নাম লিখুন');
      if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) e.email = t('Enter a valid email', 'সঠিক ইমেইল দিন');
    }
    if (s === 1) {
      if (!loc.union_id) e.union_id = t('Select your Union Parishad', 'আপনার ইউনিয়ন পরিষদ নির্বাচন করুন');
      if (!loc.ward_no) e.ward_no = t('Select your ward', 'আপনার ওয়ার্ড নির্বাচন করুন');
    }
    if (s === 2) {
      if (!PHONE_RX.test(String(f.phone || '').trim())) e.phone = t('Enter a valid mobile number (01XXXXXXXXX)', 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)');
      if (!/^\d{6}$/.test(String(f.otp || ''))) e.otp = t('Enter the 6-digit code', '৬ অঙ্কের কোড দিন');
      if (!f.password || f.password.length < 8 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) e.password = t('8+ characters with letters and numbers', 'কমপক্ষে ৮ অক্ষর, অক্ষর ও সংখ্যা মিশ্রিত');
      if (f.password !== f.password2) e.password2 = t('Passwords do not match', 'পাসওয়ার্ড মিলছে না');
    }
    setErrors(e);
    return !Object.keys(e).length;
  };
  const sendOtp = async () => {
    if (!PHONE_RX.test(String(f.phone || '').trim())) { setErrors(x => ({ ...x, phone: t('Enter a valid mobile number (01XXXXXXXXX)', 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)') })); return; }
    setOtp(o => ({ ...o, busy: true }));
    try {
      const r = await api('/auth/otp', { method: 'POST', body: { phone: f.phone.trim(), purpose: 'register' } });
      setOtp({ sent: true, demo: r.devCode || null, busy: false });
      toast.info(t('A 6-digit code was sent by SMS (valid 5 minutes).', '৬ অঙ্কের কোড এসএমএসে পাঠানো হয়েছে (৫ মিনিট বৈধ)।'));
    } catch (e) { setOtp(o => ({ ...o, busy: false })); toast.error(e); }
  };
  const submit = async e => {
    e.preventDefault();
    if (step < 2) { if (validate(step)) setStep(step + 1); return; }
    if (!validate(2)) return;
    setBusy(true);
    try {
      const r = await api('/auth/register', { method: 'POST', body: { ...f, ...loc, lang } });
      login(r.token, r.user);
      toast.success(t('Account created! Next, verify your NID from your profile.', 'অ্যাকাউন্ট তৈরি হয়েছে! এখন প্রোফাইল থেকে এনআইডি যাচাই করুন।'));
      nav('/app/profile#verification', { replace: true });
    } catch (err) {
      toast.error(err);
      if (err.status === 409 && /NID/.test(err.message)) { setStep(0); setErrors({ nid: err.text(lang) }); }
    } finally { setBusy(false); }
  };
  const steps = [t('Personal details', 'ব্যক্তিগত তথ্য'), t('Address', 'ঠিকানা'), t('Verify mobile', 'মোবাইল যাচাই')];
  return (
    <AuthShell wide>
      <h1>{t('Create a citizen account', 'নাগরিক অ্যাকাউন্ট খুলুন')}</h1>
      <p className="muted">{t('It takes about two minutes. Keep your NID card nearby.', 'প্রায় দুই মিনিট লাগবে। এনআইডি কার্ড হাতের কাছে রাখুন।')}</p>
      <div className="steps-bar">{steps.map((s, i) => <div key={s} className={i < step ? 'is-done' : i === step ? 'is-current' : ''}><span /><small>{s}</small></div>)}</div>
      <form onSubmit={submit} noValidate>
        {step === 0 && (
          <div className="grid-2">
            <Field label={t('Full name (English, as on NID)', 'পূর্ণ নাম (ইংরেজি, এনআইডি অনুযায়ী)')} required error={errors.name} className="span-2"><Input value={f.name || ''} onChange={set('name')} autoComplete="name" /></Field>
            <Field label={t('Name in Bangla', 'বাংলায় নাম')} optional><Input value={f.name_bn || ''} onChange={set('name_bn')} /></Field>
            <Field label={t('NID number', 'এনআইডি নম্বর')} required error={errors.nid} hint={t('10, 13 or 17 digits', '১০, ১৩ বা ১৭ অঙ্ক')}><Input value={f.nid || ''} onChange={set('nid')} inputMode="numeric" maxLength={17} /></Field>
            <Field label={t('Date of birth', 'জন্ম তারিখ')} required error={errors.dob}><Input type="date" value={f.dob || ''} onChange={set('dob')} max={new Date().toISOString().slice(0, 10)} /></Field>
            <Field label={t('Gender', 'লিঙ্গ')} required><Select value={f.gender} onChange={set('gender')} options={[{ value: 'male', label: t('Male', 'পুরুষ') }, { value: 'female', label: t('Female', 'নারী') }, { value: 'other', label: t('Other', 'অন্যান্য') }]} /></Field>
            <Field label={t("Father's name", 'পিতার নাম')} required error={errors.father_name}><Input value={f.father_name || ''} onChange={set('father_name')} /></Field>
            <Field label={t("Mother's name", 'মাতার নাম')} required error={errors.mother_name}><Input value={f.mother_name || ''} onChange={set('mother_name')} /></Field>
            <Field label={t('Email', 'ইমেইল')} optional error={errors.email} className="span-2"><Input type="email" value={f.email || ''} onChange={set('email')} autoComplete="email" /></Field>
          </div>
        )}
        {step === 1 && (
          <>
            <LocationPicker value={loc} onChange={setLoc} depth="village" required errors={errors} />
            <Field label={t('House / road / para', 'বাড়ি / রাস্তা / পাড়া')} optional><Textarea rows={2} value={f.address_line || ''} onChange={set('address_line')} maxLength={200} /></Field>
            <Alert tone="info" icon="pin">{t('You will see notices and services of this Union Parishad. You can change it later from your profile.', 'আপনি এই ইউনিয়ন পরিষদের নোটিশ ও সেবা দেখবেন। পরে প্রোফাইল থেকে পরিবর্তন করতে পারবেন।')}</Alert>
          </>
        )}
        {step === 2 && (
          <>
            <Field label={t('Mobile number', 'মোবাইল নম্বর')} required error={errors.phone}>
              {id => <div className="otp-row"><Input id={id} value={f.phone || ''} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" /><Button variant="outline" icon="send" loading={otp.busy} onClick={sendOtp}>{otp.sent ? t('Resend', 'আবার পাঠান') : t('Send code', 'কোড পাঠান')}</Button></div>}
            </Field>
            {otp.demo && <div className="demo-code"><Icon name="info" size={14} /> {t('Demo mode (no SMS gateway configured) — your code is', 'ডেমো মোড (এসএমএস গেটওয়ে কনফিগার করা নেই) — আপনার কোড')} <b className="mono">{otp.demo}</b></div>}
            <Field label={t('6-digit code', '৬ অঙ্কের কোড')} required error={errors.otp}><Input value={f.otp || ''} onChange={set('otp')} inputMode="numeric" maxLength={6} autoComplete="one-time-code" placeholder="••••••" /></Field>
            <div className="grid-2">
              <Field label={t('Password', 'পাসওয়ার্ড')} required error={errors.password} hint={t('8+ characters, letters and numbers', '৮+ অক্ষর, অক্ষর ও সংখ্যা')}><PasswordInput value={f.password || ''} onChange={set('password')} autoComplete="new-password" /></Field>
              <Field label={t('Confirm password', 'পাসওয়ার্ড নিশ্চিত করুন')} required error={errors.password2}><PasswordInput value={f.password2 || ''} onChange={set('password2')} autoComplete="new-password" /></Field>
            </div>
          </>
        )}
        <div className="form-actions" style={{ marginTop: 18 }}>
          {step > 0 && <Button variant="outline" icon="arrowLeft" onClick={() => setStep(step - 1)}>{t('Back', 'পেছনে')}</Button>}
          <span className="spacer" />
          <Button type="submit" size="lg" iconRight={step < 2 ? 'arrowRight' : 'check'} loading={busy}>{step < 2 ? t('Continue', 'পরবর্তী') : t('Create account', 'অ্যাকাউন্ট তৈরি করুন')}</Button>
        </div>
      </form>
      <p className="auth-alt">{t('Already registered?', 'ইতিমধ্যে নিবন্ধিত?')} <Link to="/login">{t('Log in', 'লগইন')}</Link></p>
    </AuthShell>
  );
}
