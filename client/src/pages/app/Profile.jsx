// Profile: personal information, address, identity (NID) verification, notifications, security, activity.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { Avatar } from '../../components/Layouts';
import LocationPicker, { LocationLine } from '../../components/LocationPicker';
import { DocumentList, FileDrop } from '../../components/shared';
import { Alert, Badge, Button, Card, Check, Field, Input, PageHeader, PasswordInput, Select, Tabs, Textarea, useFetch, useToast, Skeleton } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useLabels } from '../../lib/config';
import { fmtDate, fmtDateTime } from '../../lib/format';

function VerificationPanel() {
  const { t, lang } = useLang();
  const { user, refresh } = useAuth();
  const toast = useToast();
  const { data, reload } = useFetch(() => api('/me/verification'), []);
  const [files, setFiles] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const st = user.verification_status;
  const submit = async () => {
    if (!files.length) { toast.error(t('Attach your NID copy (front and back)', 'এনআইডির কপি সংযুক্ত করুন (সামনে ও পেছনে)')); return; }
    setBusy(true);
    try { const fd = new FormData(); files.forEach(f => fd.append('files', f)); fd.append('note', note); await api('/me/verification', { method: 'POST', form: fd }); toast.success(t('Submitted for verification', 'যাচাইয়ের জন্য জমা হয়েছে')); setFiles([]); setNote(''); refresh(); reload(true); }
    catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const text = {
    verified: [t('Identity verified', 'পরিচয় যাচাইকৃত'), t(`Verified on ${fmtDate(user.verified_at, 'en')} by the Union Parishad after checking your NID copy (manual verification).`, `আপনার এনআইডি কপি যাচাই করে ${fmtDate(user.verified_at, 'bn')} তারিখে ইউনিয়ন পরিষদ যাচাই করেছে (ম্যানুয়াল যাচাই)।`), 'shield'],
    pending: [t('Verification in progress', 'যাচাই চলছে'), t('A Union Parishad official is checking your documents. You will be notified.', 'ইউনিয়ন পরিষদের একজন কর্মকর্তা আপনার কাগজ যাচাই করছেন। আপনাকে জানানো হবে।'), 'clock'],
    unverified: [t('Not verified yet', 'এখনো যাচাই হয়নি'), t('Upload a clear photo or scan of your NID card. You need a verified identity to submit applications.', 'আপনার এনআইডি কার্ডের স্পষ্ট ছবি বা স্ক্যান আপলোড করুন। আবেদন জমা দিতে যাচাইকৃত পরিচয় প্রয়োজন।'), 'idcard'],
    rejected: [t('Verification not accepted', 'যাচাই গ্রহণ হয়নি'), t('Please read the remark below, correct your details if needed and submit again.', 'নিচের মন্তব্য পড়ুন, প্রয়োজনে তথ্য সংশোধন করে আবার জমা দিন।'), 'xCircle']
  }[st];
  return (
    <div className="stack-lg">
      <div className={`verify-state ${st}`}>
        <span className={`kpi-icon tone-${st === 'verified' ? 'green' : st === 'pending' ? 'amber' : 'red'}`}><Icon name={text[2]} size={20} /></span>
        <div><b>{text[0]}</b><p className="small muted" style={{ marginTop: 2 }}>{text[1]}</p></div>
      </div>
      <Alert tone="info" title={t('About manual verification', 'ম্যানুয়াল যাচাই সম্পর্কে')}>{t('GramSheba is not connected to the Election Commission NID database. An official compares your uploaded NID copy with the details you entered. The system is ready for an authorised NID API in future.', 'গ্রামসেবা নির্বাচন কমিশনের এনআইডি ডাটাবেসের সাথে যুক্ত নয়। একজন কর্মকর্তা আপলোড করা এনআইডি কপির সাথে আপনার দেওয়া তথ্য মিলিয়ে দেখেন। ভবিষ্যতে অনুমোদিত এনআইডি এপিআই যুক্ত করার জন্য সিস্টেম প্রস্তুত।')}</Alert>
      {(st === 'unverified' || st === 'rejected') && user.role === 'citizen' && (
        <Card title={t('Submit for verification', 'যাচাইয়ের জন্য জমা দিন')} icon="upload">
          {!user.nid || !user.union_id ? <Alert tone="warning">{t('Add your NID number and Union Parishad address in the Personal and Address tabs first.', 'প্রথমে ব্যক্তিগত ও ঠিকানা ট্যাবে এনআইডি নম্বর ও ইউনিয়ন পরিষদের ঠিকানা যোগ করুন।')}</Alert> : (
            <>
              <p className="small muted" style={{ marginBottom: 12 }}>{t('NID number on file:', 'সংরক্ষিত এনআইডি নম্বর:')} <b className="mono">{user.nid}</b></p>
              <FileDrop files={files} onFiles={setFiles} />
              <Field label={t('Note for the official', 'কর্মকর্তার জন্য নোট')} optional><Textarea rows={2} value={note} onChange={e => setNote(e.target.value)} maxLength={500} /></Field>
              <Button icon="send" loading={busy} onClick={submit}>{t('Submit documents', 'কাগজ জমা দিন')}</Button>
            </>
          )}
        </Card>
      )}
      <Card title={t('Verification history', 'যাচাইয়ের ইতিহাস')} icon="history">
        {!data ? <Skeleton rows={1} /> : !data.length ? <p className="muted small">{t('No verification requests yet.', 'এখনো কোনো যাচাই আবেদন নেই।')}</p> : (
          <ol className="timeline">{data.map((v, i) => (
            <li key={v.id} className={`${i === 0 ? 'is-last' : ''} ${v.status === 'rejected' ? 'tl-reject' : ''}`}>
              <span className="tl-dot"><Icon name={v.status === 'verified' ? 'check' : v.status === 'rejected' ? 'x' : 'clock'} size={13} /></span>
              <div className="tl-body">
                <div className="tl-head"><b>{{ pending: t('Submitted — pending', 'জমা — অপেক্ষমাণ'), verified: t('Verified', 'যাচাইকৃত'), rejected: t('Not accepted', 'গ্রহণ হয়নি') }[v.status]}</b><Badge tone="gray">{t('Manual (document)', 'ম্যানুয়াল (কাগজ)')}</Badge></div>
                <div className="tl-meta"><span><Icon name="clock" size={12} />{fmtDateTime(v.created_at, lang)}</span>{v.reviewed_at && <span><Icon name="user" size={12} />{v.reviewer_name} · {fmtDateTime(v.reviewed_at, lang)}</span>}</div>
                {v.remarks && <p className="tl-note">{v.remarks}</p>}
                <div style={{ marginTop: 8 }}><DocumentList docs={v.documents} /></div>
              </div>
            </li>))}</ol>
        )}
      </Card>
    </div>
  );
}

export default function Profile() {
  const { t, lang, setLang, pick } = useLang();
  const { user, setUser, refresh } = useAuth();
  const L = useLabels();
  const toast = useToast();
  const loc = useLocation();
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') || (loc.hash === '#verification' ? 'verification' : 'personal'));
  const [f, setF] = useState(user);
  const [addr, setAddr] = useState({ union_id: user.union_id, ward_no: user.ward_no, village_id: user.village_id });
  const [pw, setPw] = useState({});
  const [busy, setBusy] = useState('');
  const photoRef = useRef(null);
  const activity = useFetch(() => (tab === 'activity' ? api('/me/activity') : Promise.resolve(null)), [tab]);
  useEffect(() => { setF(user); }, [user]);
  const locked = ['verified', 'pending'].includes(user.verification_status);
  const set = k => e => setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const patch = async (body, msg) => {
    setBusy('save');
    try { const r = await api('/me', { method: 'PATCH', body }); setUser(r.user); toast.success(msg || t('Saved', 'সংরক্ষিত হয়েছে')); }
    catch (e) { toast.error(e); } finally { setBusy(''); }
  };
  const savePersonal = () => {
    const body = { email: f.email || '', name_bn: f.name_bn || '' };
    if (!locked) Object.assign(body, { name: f.name, nid: f.nid || '', dob: f.dob || '', gender: f.gender || 'male', father_name: f.father_name || '', mother_name: f.mother_name || '' });
    patch(body);
  };
  const uploadPhoto = async file => {
    if (!file) return;
    setBusy('photo');
    try { const fd = new FormData(); fd.append('photo', file); const r = await api('/me/photo', { method: 'POST', form: fd }); setUser(r.user); toast.success(t('Photo updated', 'ছবি হালনাগাদ হয়েছে')); }
    catch (e) { toast.error(e); } finally { setBusy(''); }
  };
  const changePw = async () => {
    if (pw.next !== pw.next2) { toast.error(t('New passwords do not match', 'নতুন পাসওয়ার্ড মিলছে না')); return; }
    setBusy('pw');
    try { await api('/me/password', { method: 'POST', body: pw }); setPw({}); toast.success(t('Password changed', 'পাসওয়ার্ড পরিবর্তন হয়েছে')); refresh(); }
    catch (e) { toast.error(e); } finally { setBusy(''); }
  };
  const vBadge = { verified: ['green', t('NID verified', 'এনআইডি যাচাইকৃত')], pending: ['amber', t('Verification pending', 'যাচাই অপেক্ষমাণ')], unverified: ['red', t('Not verified', 'যাচাই হয়নি')], rejected: ['red', t('Verification rejected', 'যাচাই প্রত্যাখ্যাত')] }[user.verification_status];
  const tabs = [
    { value: 'personal', label: t('Personal', 'ব্যক্তিগত'), icon: 'user' }, { value: 'address', label: t('Address', 'ঠিকানা'), icon: 'pin' },
    ...(user.role === 'citizen' ? [{ value: 'verification', label: t('Identity (NID)', 'পরিচয় (এনআইডি)'), icon: 'idcard' }] : []),
    { value: 'notifications', label: t('Notifications', 'নোটিফিকেশন'), icon: 'bell' }, { value: 'security', label: t('Security', 'নিরাপত্তা'), icon: 'lock' }, { value: 'activity', label: t('Activity', 'কার্যক্রম'), icon: 'activity' }
  ];
  return (
    <>
      <PageHeader icon="user" title={t('My profile', 'আমার প্রোফাইল')} subtitle={t('Manage your personal information, address and account security.', 'ব্যক্তিগত তথ্য, ঠিকানা ও অ্যাকাউন্টের নিরাপত্তা পরিচালনা করুন।')} />
      <Card>
        <div className="profile-head">
          <div className="photo-edit">
            <Avatar user={user} size={88} />
            <label title={t('Change photo', 'ছবি পরিবর্তন')}><Icon name={busy === 'photo' ? 'refresh' : 'image'} size={15} /><input ref={photoRef} type="file" accept=".jpg,.jpeg,.png" hidden onChange={e => uploadPhoto(e.target.files[0])} /></label>
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h2 style={{ fontSize: 22 }}>{user.name}{user.name_bn ? <span className="muted" style={{ fontWeight: 500, fontSize: 17 }}> · {user.name_bn}</span> : null}</h2>
            <div className="row" style={{ marginTop: 6, gap: 8 }}><Badge tone="blue" icon="user">{L.role(user.role)}</Badge>{user.role === 'citizen' && <Badge tone={vBadge[0]} icon="shield">{vBadge[1]}</Badge>}<Badge tone={user.status === 'active' ? 'green' : 'red'} dot>{user.status === 'active' ? t('Account active', 'অ্যাকাউন্ট সক্রিয়') : t('Suspended', 'স্থগিত')}</Badge></div>
            <p className="small muted" style={{ marginTop: 8 }}><Icon name="phone" size={13} /> {user.phone} {user.email && <> · <Icon name="mail" size={13} /> {user.email}</>} · {t('Member since', 'সদস্য')} {fmtDate(user.created_at, lang)}</p>
          </div>
        </div>
      </Card>
      <div style={{ marginTop: 22 }}><Tabs tabs={tabs} value={tab} onChange={setTab} /></div>

      {tab === 'personal' && (
        <Card title={t('Personal information', 'ব্যক্তিগত তথ্য')} icon="user">
          {locked && user.role === 'citizen' && <div style={{ marginBottom: 16 }}><Alert tone="info" icon="lock">{t('Your name, NID, date of birth and parents’ names are locked because your identity is verified (or being verified). Contact your Union Parishad to correct them.', 'আপনার পরিচয় যাচাইকৃত (বা যাচাই চলছে) হওয়ায় নাম, এনআইডি, জন্ম তারিখ ও পিতা-মাতার নাম লক করা আছে। সংশোধনের জন্য ইউনিয়ন পরিষদে যোগাযোগ করুন।')}</Alert></div>}
          <div className="grid-2">
            <Field label={t('Full name (English)', 'পূর্ণ নাম (ইংরেজি)')} required><Input value={f.name || ''} onChange={set('name')} disabled={locked} /></Field>
            <Field label={t('Name in Bangla', 'বাংলায় নাম')}><Input value={f.name_bn || ''} onChange={set('name_bn')} /></Field>
            <Field label={t('NID number', 'এনআইডি নম্বর')} required={user.role === 'citizen'}><Input value={f.nid || ''} onChange={set('nid')} disabled={locked} inputMode="numeric" maxLength={17} /></Field>
            <Field label={t('Date of birth', 'জন্ম তারিখ')}><Input type="date" value={f.dob || ''} onChange={set('dob')} disabled={locked} /></Field>
            <Field label={t('Gender', 'লিঙ্গ')}><Select value={f.gender || ''} onChange={set('gender')} disabled={locked} placeholder="—" options={[{ value: 'male', label: t('Male', 'পুরুষ') }, { value: 'female', label: t('Female', 'নারী') }, { value: 'other', label: t('Other', 'অন্যান্য') }]} /></Field>
            <Field label={t('Email', 'ইমেইল')} hint={t('Used for email notifications', 'ইমেইল নোটিফিকেশনের জন্য')}><Input type="email" value={f.email || ''} onChange={set('email')} /></Field>
            <Field label={t("Father's name", 'পিতার নাম')}><Input value={f.father_name || ''} onChange={set('father_name')} disabled={locked} /></Field>
            <Field label={t("Mother's name", 'মাতার নাম')}><Input value={f.mother_name || ''} onChange={set('mother_name')} disabled={locked} /></Field>
            <Field label={t('Mobile number', 'মোবাইল নম্বর')} hint={t('Your login. Contact the administrator to change it.', 'এটি আপনার লগইন। পরিবর্তনের জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।')}><Input value={user.phone} disabled /></Field>
          </div>
          <Button icon="check" loading={busy === 'save'} onClick={savePersonal}>{t('Save changes', 'পরিবর্তন সংরক্ষণ')}</Button>
        </Card>
      )}

      {tab === 'address' && (
        <Card title={t('Administrative address', 'প্রশাসনিক ঠিকানা')} icon="pin" subtitle={user.location ? <LocationLine loc={user.location} ward={user.ward_no} village={user.village} /> : undefined}>
          {user.role === 'citizen' ? (
            <>
              <LocationPicker value={addr} onChange={setAddr} depth="village" required />
              <Field label={t('House / road / para', 'বাড়ি / রাস্তা / পাড়া')} optional><Textarea rows={2} value={f.address_line || ''} onChange={set('address_line')} maxLength={200} /></Field>
              <Button icon="check" loading={busy === 'save'} onClick={() => patch({ ...addr, address_line: f.address_line || '' }, t('Address saved', 'ঠিকানা সংরক্ষিত'))}>{t('Save address', 'ঠিকানা সংরক্ষণ')}</Button>
            </>
          ) : <Alert tone="info">{user.role === 'admin' ? t('Administrators work nationwide.', 'অ্যাডমিন সারা দেশের জন্য কাজ করেন।') : t('Your official jurisdiction is set by the administrator.', 'আপনার দাপ্তরিক এলাকা অ্যাডমিন নির্ধারণ করেন।')} {user.location && <><br /><b><LocationLine loc={user.location} /></b></>}</Alert>}
        </Card>
      )}

      {tab === 'verification' && <VerificationPanel />}

      {tab === 'notifications' && (
        <Card title={t('Notification preferences', 'নোটিফিকেশন পছন্দ')} icon="bell">
          <Check label={t('In-app notifications', 'অ্যাপের ভেতরে নোটিফিকেশন')} checked={Boolean(f.notify_inapp)} onChange={set('notify_inapp')} />
          <Check label={t('SMS for important updates (submission, approval, correction requests)', 'গুরুত্বপূর্ণ আপডেটে এসএমএস (জমা, অনুমোদন, সংশোধনের অনুরোধ)')} checked={Boolean(f.notify_sms)} onChange={set('notify_sms')} />
          <Check label={t('Email notifications', 'ইমেইল নোটিফিকেশন')} checked={Boolean(f.notify_email)} onChange={set('notify_email')} />
          {user.role !== 'citizen' && <p className="hint" style={{ margin: '6px 0 12px' }}>{t('Official work items always appear on your dashboard and in-app, even if you switch notifications off.', 'নোটিফিকেশন বন্ধ করলেও দাপ্তরিক কাজ সবসময় ড্যাশবোর্ড ও অ্যাপে দেখা যাবে।')}</p>}
          <Field label={t('Language for SMS and email', 'এসএমএস ও ইমেইলের ভাষা')}><Select value={f.lang || 'bn'} onChange={set('lang')} options={[{ value: 'bn', label: 'বাংলা' }, { value: 'en', label: 'English' }]} style={{ maxWidth: 240 }} /></Field>
          <Button icon="check" loading={busy === 'save'} onClick={() => { patch({ notify_inapp: f.notify_inapp, notify_sms: f.notify_sms, notify_email: f.notify_email, lang: f.lang }); setLang(f.lang || lang); }}>{t('Save preferences', 'পছন্দ সংরক্ষণ')}</Button>
        </Card>
      )}

      {tab === 'security' && (
        <Card title={t('Change password', 'পাসওয়ার্ড পরিবর্তন')} icon="lock">
          <div style={{ maxWidth: 440 }}>
            <Field label={t('Current password', 'বর্তমান পাসওয়ার্ড')} required><PasswordInput value={pw.current || ''} onChange={e => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></Field>
            <Field label={t('New password', 'নতুন পাসওয়ার্ড')} required hint={t('8+ characters, letters and numbers', '৮+ অক্ষর, অক্ষর ও সংখ্যা')}><PasswordInput value={pw.next || ''} onChange={e => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></Field>
            <Field label={t('Confirm new password', 'নতুন পাসওয়ার্ড নিশ্চিত করুন')} required><PasswordInput value={pw.next2 || ''} onChange={e => setPw({ ...pw, next2: e.target.value })} autoComplete="new-password" /></Field>
            <Button icon="lock" loading={busy === 'pw'} onClick={changePw}>{t('Change password', 'পাসওয়ার্ড পরিবর্তন')}</Button>
          </div>
        </Card>
      )}

      {tab === 'activity' && (
        <Card title={t('Account activity', 'অ্যাকাউন্ট কার্যক্রম')} icon="activity" pad={false} subtitle={t('Your last 100 actions, including sign-ins', 'সাইন-ইনসহ আপনার শেষ ১০০টি কার্যক্রম')}>
          {!activity.data ? <Skeleton rows={4} /> : (
            <div className="table-wrap"><table className="table"><thead><tr><th>{t('Time', 'সময়')}</th><th>{t('Action', 'কার্যক্রম')}</th><th>{t('Record', 'রেকর্ড')}</th><th>{t('IP address', 'আইপি')}</th></tr></thead>
              <tbody>{activity.data.map(a => <tr key={a.id}><td className="nowrap small">{fmtDateTime(a.created_at, lang)}</td><td>{a.action.replace(/[._]/g, ' ')}</td><td className="mono small">{a.entity_id || '—'}</td><td className="mono small faint">{a.ip || '—'}</td></tr>)}</tbody></table></div>
          )}
        </Card>
      )}
    </>
  );
}
