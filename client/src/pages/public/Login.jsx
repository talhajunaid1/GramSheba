import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import AuthShell from './AuthShell';
import { Button, Field, Input, PasswordInput, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useConfig } from '../../lib/config';

const DEMO = [['citizen', '01700000003', 'Citizen@1234', 'user', 'blue'], ['operator', '01700000005', 'Operator@1234', 'edit', 'amber'], ['secretary', '01700000002', 'Secretary@1234', 'file', 'green'], ['chairman', '01700000004', 'Chairman@1234', 'landmark', 'violet'], ['admin', '01700000001', 'Admin@1234', 'settings', 'dark']];

export default function Login() {
  const { t } = useLang();
  const { user, login } = useAuth();
  const cfg = useConfig();
  const toast = useToast();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const next = params.get('next') && params.get('next').startsWith('/') ? params.get('next') : '/app';
  if (user) return <Navigate to={next} replace />;
  const roleName = { citizen: t('Citizen', 'নাগরিক'), operator: t('Data Entry Operator', 'ডাটা এন্ট্রি অপারেটর'), secretary: t('UP Secretary', 'ইউপি সচিব'), chairman: t('UP Chairman', 'ইউপি চেয়ারম্যান'), admin: t('Administrator', 'অ্যাডমিন') };
  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api('/auth/login', { method: 'POST', body: { phone, password } });
      login(r.token, r.user);
      toast.success(t(`Welcome, ${r.user.name}`, `স্বাগতম, ${r.user.name}`));
      nav(next, { replace: true });
    } catch (err) { toast.error(err); } finally { setBusy(false); }
  };
  return (
    <AuthShell>
      <h1>{t('Log in to GramSheba', 'গ্রামসেবায় লগইন')}</h1>
      <p className="muted">{t('Citizens and Union Parishad officials use the same login.', 'নাগরিক ও ইউনিয়ন পরিষদের কর্মকর্তারা একই লগইন ব্যবহার করেন।')}</p>
      {cfg.demo_mode && (
        <div className="demo-box">
          <small><Icon name="sparkle" size={14} />{t('Demo accounts — click to fill', 'ডেমো অ্যাকাউন্ট — ক্লিক করলে পূরণ হবে')}</small>
          <div className="demo-grid">
            {DEMO.map(([role, p, pw, icon, tone]) => (
              <button key={role} type="button" className="demo-pill" onClick={() => { setPhone(p); setPassword(pw); }}>
                <span className={`kpi-icon tone-${tone}`}><Icon name={icon} size={15} /></span><span><b>{roleName[role]}</b><small>{p}</small></span>
              </button>
            ))}
          </div>
        </div>
      )}
      <form onSubmit={submit}>
        <Field label={t('Mobile number', 'মোবাইল নম্বর')} required><Input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" autoComplete="username" placeholder="01XXXXXXXXX" required /></Field>
        <Field label={t('Password', 'পাসওয়ার্ড')} required><PasswordInput value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
        <div style={{ textAlign: 'right', margin: '-6px 0 18px' }}><Link to="/forgot" className="small" style={{ fontWeight: 600 }}>{t('Forgot password?', 'পাসওয়ার্ড ভুলে গেছেন?')}</Link></div>
        <Button type="submit" size="lg" block icon="login" loading={busy}>{t('Log in', 'লগইন')}</Button>
      </form>
      <p className="auth-alt">{t('New to GramSheba?', 'গ্রামসেবায় নতুন?')} <Link to="/register">{t('Create a citizen account', 'নাগরিক অ্যাকাউন্ট খুলুন')}</Link></p>
    </AuthShell>
  );
}
