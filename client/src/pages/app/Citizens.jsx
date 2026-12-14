// Citizen records of the Union, with assisted registration for citizens who visit the UP office.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import LocationPicker, { LocationLine } from '../../components/LocationPicker';
import { Alert, Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, SearchBox, Select, Skeleton, StatusBadge, useDebounced, useFetch, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useLabels } from '../../lib/config';
import { fmtDate } from '../../lib/format';

const VB = { verified: 'green', pending: 'amber', unverified: 'gray', rejected: 'red' };

function CitizenModal({ id, onClose }) {
  const { t, lang } = useLang();
  const L = useLabels();
  const { user } = useAuth();
  const { data, loading, error } = useFetch(() => api(`/users/${id}`), [id]);
  return (
    <Modal open onClose={onClose} title={data ? data.user.name : t('Citizen', 'নাগরিক')} icon="user" size="lg">
      {loading ? <Skeleton rows={3} /> : error ? <ErrorState error={error} /> : (
        <div className="stack-lg">
          <dl className="kv">
            <dt>{t('Mobile', 'মোবাইল')}</dt><dd>{data.user.phone}</dd>
            <dt>{t('NID', 'এনআইডি')}</dt><dd className="mono">{data.user.nid || '—'} <Badge tone={VB[data.user.verification_status]} dot>{data.user.verification_status}</Badge></dd>
            <dt>{t('Date of birth', 'জন্ম তারিখ')}</dt><dd>{fmtDate(data.user.dob, lang)}</dd>
            <dt>{t("Father / mother", 'পিতা / মাতা')}</dt><dd>{data.user.father_name || '—'} / {data.user.mother_name || '—'}</dd>
            <dt>{t('Address', 'ঠিকানা')}</dt><dd><LocationLine loc={data.user.location} ward={data.user.ward_no} village={data.user.village} /></dd>
            <dt>{t('Registered', 'নিবন্ধন')}</dt><dd>{fmtDate(data.user.created_at, lang)}</dd>
          </dl>
          <div>
            <div className="row-between" style={{ marginBottom: 8 }}><h4>{t('Applications', 'আবেদন')}</h4>{['operator', 'secretary'].includes(user.role) && data.user.verification_status === 'verified' && <Link className="btn btn-sm btn-soft" to={`/app/applications/new?citizen=${data.user.id}`}><Icon name="plus" size={14} /><span>{t('Prepare application', 'আবেদন প্রস্তুত')}</span></Link>}</div>
            {!data.applications.length ? <p className="muted small">{t('No applications.', 'কোনো আবেদন নেই।')}</p> : <ul className="stack" style={{ gap: 6 }}>{data.applications.map(a => <li key={a.id} className="row small"><Link className="code mono" to={`/app/applications/${a.id}`}>{a.tracking_no}</Link>{L.service(a.service)}<StatusBadge status={a.status} /></li>)}</ul>}
          </div>
          <div><h4 style={{ marginBottom: 8 }}>{t('Holdings', 'হোল্ডিং')}</h4>{!data.holdings.length ? <p className="muted small">—</p> : data.holdings.map(h => <Badge key={h.id} icon="home">{h.holding_no}</Badge>)}</div>
          {data.verifications.some(v => v.status === 'pending') && <Link className="btn btn-primary" to={`/app/verifications/${data.verifications.find(v => v.status === 'pending').id}`}><Icon name="idcard" /><span>{t('Review pending NID verification', 'অপেক্ষমাণ এনআইডি যাচাই দেখুন')}</span></Link>}
        </div>
      )}
    </Modal>
  );
}

function RegisterCitizen({ onClose, onDone }) {
  const { t } = useLang();
  const { user } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ gender: 'male' });
  const [loc, setLoc] = useState({ union_id: user.union_id });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setBusy(true);
    try { const r = await api('/users', { method: 'POST', body: { ...f, ...loc, role: 'citizen' } }); setDone(r); onDone(); toast.success(t('Citizen registered', 'নাগরিক নিবন্ধিত হয়েছে')); }
    catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={t('Register a citizen (assisted)', 'নাগরিক নিবন্ধন (সহায়তায়)')} icon="user" size="lg"
      footer={!done && <><Button variant="ghost" onClick={onClose}>{t('Cancel', 'বাতিল')}</Button><Button icon="check" loading={busy} onClick={save}>{t('Register', 'নিবন্ধন')}</Button></>}>
      {done ? (
        <div className="stack">
          <Alert tone="success" title={t('Account created', 'অ্যাকাউন্ট তৈরি হয়েছে')}>{t('Give these login details to the citizen. They must change the password at first login.', 'এই লগইন তথ্য নাগরিককে দিন। প্রথম লগইনে পাসওয়ার্ড পরিবর্তন করতে হবে।')}</Alert>
          <dl className="kv"><dt>{t('Login (mobile)', 'লগইন (মোবাইল)')}</dt><dd className="mono">{done.user.phone}</dd><dt>{t('Temporary password', 'অস্থায়ী পাসওয়ার্ড')}</dt><dd className="mono" style={{ fontSize: 18 }}>{done.temporary_password}</dd></dl>
          <p className="hint">{t('It was also sent by SMS if a gateway is configured. Next: upload their NID copy from the verification screen or ask them to do it.', 'গেটওয়ে কনফিগার করা থাকলে এসএমএসেও পাঠানো হয়েছে। পরবর্তী ধাপ: তাদের এনআইডি কপি যাচাইয়ের জন্য আপলোড করুন।')}</p>
          <Button onClick={onClose}>{t('Close', 'বন্ধ করুন')}</Button>
        </div>
      ) : (
        <>
          <div className="grid-2">
            <Field label={t('Full name (as on NID)', 'পূর্ণ নাম (এনআইডি অনুযায়ী)')} required><Input value={f.name || ''} onChange={set('name')} /></Field>
            <Field label={t('Mobile number', 'মোবাইল নম্বর')} required><Input value={f.phone || ''} onChange={set('phone')} inputMode="tel" placeholder="01XXXXXXXXX" /></Field>
            <Field label={t('NID number', 'এনআইডি নম্বর')} required><Input value={f.nid || ''} onChange={set('nid')} inputMode="numeric" maxLength={17} /></Field>
            <Field label={t('Date of birth', 'জন্ম তারিখ')} required><Input type="date" value={f.dob || ''} onChange={set('dob')} /></Field>
            <Field label={t("Father's name", 'পিতার নাম')} required><Input value={f.father_name || ''} onChange={set('father_name')} /></Field>
            <Field label={t("Mother's name", 'মাতার নাম')} required><Input value={f.mother_name || ''} onChange={set('mother_name')} /></Field>
            <Field label={t('Gender', 'লিঙ্গ')}><Select value={f.gender} onChange={set('gender')} options={[{ value: 'male', label: t('Male', 'পুরুষ') }, { value: 'female', label: t('Female', 'নারী') }, { value: 'other', label: t('Other', 'অন্যান্য') }]} /></Field>
            <Field label={t('Email', 'ইমেইল')} optional><Input type="email" value={f.email || ''} onChange={set('email')} /></Field>
          </div>
          {user.role === 'admin' ? <LocationPicker value={loc} onChange={setLoc} depth="village" required /> : <LocationPicker value={loc} onChange={l => setLoc({ ...l, union_id: user.union_id })} depth="village" required showSearch={false} />}
          <Field label={t('House / road / para', 'বাড়ি / রাস্তা / পাড়া')} optional><Input value={f.address_line || ''} onChange={set('address_line')} /></Field>
        </>
      )}
    </Modal>
  );
}

export default function Citizens() {
  const { t, num, lang, digits } = useLang();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [vs, setVs] = useState('');
  const [reg, setReg] = useState(params.get('new') === '1');
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useFetch(() => api(`/users?role=citizen&limit=100${dq ? `&q=${encodeURIComponent(dq)}` : ''}${vs ? `&verification=${vs}` : ''}`), [dq, vs]);
  const openId = params.get('id');
  const canRegister = ['operator', 'secretary', 'admin'].includes(user.role);
  useEffect(() => { if (params.get('new') === '1') setReg(true); }, [params]);
  return (
    <>
      <PageHeader icon="users" title={t('Citizen records', 'নাগরিক তথ্য')} subtitle={user.role === 'admin' ? t('All registered citizens.', 'সকল নিবন্ধিত নাগরিক।') : t('Citizens registered in your Union Parishad.', 'আপনার ইউনিয়ন পরিষদে নিবন্ধিত নাগরিক।')} actions={canRegister && <Button icon="plus" onClick={() => setReg(true)}>{t('Register citizen', 'নাগরিক নিবন্ধন')}</Button>} />
      <Card pad={false}>
        <div className="toolbar">
          <SearchBox value={q} onChange={setQ} placeholder={t('Name, phone, NID or email', 'নাম, ফোন, এনআইডি বা ইমেইল')} />
          <Select value={vs} onChange={e => setVs(e.target.value)} placeholder={t('Any verification status', 'যেকোনো যাচাই অবস্থা')} options={[['verified', t('Verified', 'যাচাইকৃত')], ['pending', t('Pending', 'অপেক্ষমাণ')], ['unverified', t('Not verified', 'যাচাই হয়নি')], ['rejected', t('Rejected', 'প্রত্যাখ্যাত')]].map(([v, l]) => ({ value: v, label: l }))} />
          {data && <span className="small faint">{num(data.total)} {t('citizens', 'জন নাগরিক')}</span>}
        </div>
        {loading && !data ? <Skeleton rows={5} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.rows.length ? <Empty icon="users" title={t('No citizens found', 'কোনো নাগরিক পাওয়া যায়নি')} /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>{t('Name', 'নাম')}</th><th>{t('NID', 'এনআইডি')}</th><th>{t('Ward', 'ওয়ার্ড')}</th><th>{t('Verification', 'যাচাই')}</th><th>{t('Registered', 'নিবন্ধন')}</th><th /></tr></thead>
            <tbody>{data.rows.map(u => (
              <tr key={u.id} className="is-clickable" onClick={() => setParams({ id: u.id })}>
                <td><div className="cell-main"><b>{u.name}</b><small>{u.phone}</small></div></td><td className="mono small">{u.nid || '—'}</td><td>{u.ward_no ? digits(u.ward_no) : '—'}</td>
                <td><Badge tone={VB[u.verification_status]} dot>{{ verified: t('Verified', 'যাচাইকৃত'), pending: t('Pending', 'অপেক্ষমাণ'), unverified: t('Not verified', 'যাচাই হয়নি'), rejected: t('Rejected', 'প্রত্যাখ্যাত') }[u.verification_status]}</Badge></td>
                <td className="small faint">{fmtDate(u.created_at, lang)}</td><td className="acts"><Icon name="chevronRight" size={16} /></td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Card>
      {openId && <CitizenModal id={openId} onClose={() => setParams({})} />}
      {reg && <RegisterCitizen onClose={() => { setReg(false); if (params.get('new')) setParams({}); }} onDone={() => reload(true)} />}
    </>
  );
}
