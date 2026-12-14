import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon';
import AuthShell from './AuthShell';
import { Button, Field, Input, PasswordInput, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';

export default function Forgot() {
  const { t } = useLang();
  const toast = useToast();
  const nav = useNavigate();
  const [f, setF] = useState({});
  const [demo, setDemo] = useState(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const send = async () => {
    setBusy('otp');
    try { const r = await api('/auth/otp', { method: 'POST', body: { phone: f.phone, purpose: 'reset' } }); setSent(true); setDemo(r.devCode || null); toast.info(t('If this number is registered, a code was sent by SMS.', 'নম্বরটি নিবন্ধিত হলে এসএমএসে কোড পাঠানো হয়েছে।')); }
    catch (e) { toast.error(e); } finally { setBusy(''); }
  };
  const submit = async e => {
    e.preventDefault();
    if (f.password !== f.password2) { toast.error(t('Passwords do not match', 'পাসওয়ার্ড মিলছে না')); return; }
    setBusy('reset');
    try { await api('/auth/reset', { method: 'POST', body: f }); toast.success(t('Password changed. Please log in.', 'পাসওয়ার্ড পরিবর্তন হয়েছে। লগইন করুন।')); nav('/login'); }
    catch (err) { toast.error(err); } finally { setBusy(''); }
  };
  return (
    <AuthShell>
      <h1>{t('Reset your password', 'পাসওয়ার্ড রিসেট করুন')}</h1>
      <p className="muted">{t('We will send a code to your registered mobile number.', 'আপনার নিবন্ধিত মোবাইল নম্বরে একটি কোড পাঠানো হবে।')}</p>
      <form onSubmit={submit}>
        <Field label={t('Mobile number', 'মোবাইল নম্বর')} required>{id => <div className="otp-row"><Input id={id} value={f.phone || ''} onChange={set('phone')} inputMode="tel" placeholder="01XXXXXXXXX" /><Button variant="outline" icon="send" loading={busy === 'otp'} onClick={send}>{sent ? t('Resend', 'আবার পাঠান') : t('Send code', 'কোড পাঠান')}</Button></div>}</Field>
        {demo && <div className="demo-code" style={{ marginBottom: 14 }}><Icon name="info" size={14} /> {t('Demo mode — your code is', 'ডেমো মোড — আপনার কোড')} <b className="mono">{demo}</b></div>}
        <Field label={t('6-digit code', '৬ অঙ্কের কোড')} required><Input value={f.otp || ''} onChange={set('otp')} inputMode="numeric" maxLength={6} autoComplete="one-time-code" /></Field>
        <Field label={t('New password', 'নতুন পাসওয়ার্ড')} required hint={t('8+ characters, letters and numbers', '৮+ অক্ষর, অক্ষর ও সংখ্যা')}><PasswordInput value={f.password || ''} onChange={set('password')} autoComplete="new-password" /></Field>
        <Field label={t('Confirm new password', 'নতুন পাসওয়ার্ড নিশ্চিত করুন')} required><PasswordInput value={f.password2 || ''} onChange={set('password2')} autoComplete="new-password" /></Field>
        <Button type="submit" size="lg" block icon="lock" loading={busy === 'reset'}>{t('Change password', 'পাসওয়ার্ড পরিবর্তন')}</Button>
      </form>
      <p className="auth-alt"><Link to="/login">← {t('Back to login', 'লগইনে ফিরুন')}</Link></p>
    </AuthShell>
  );
}
