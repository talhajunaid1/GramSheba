// Administrator: user & role management (create officials, assign unions, suspend, reset passwords).
import { useState } from 'react';
import LocationPicker from '../../components/LocationPicker';
import { Alert, Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, SearchBox, Select, Skeleton, useConfirm, useDebounced, useFetch, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useLabels } from '../../lib/config';
import { fmtDateTime } from '../../lib/format';

export default function Users() {
  const { t, lang, num, pick } = useLang();
  const { user: me } = useAuth();
  const L = useLabels();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useFetch(() => api(`/users?limit=200${dq ? `&q=${encodeURIComponent(dq)}` : ''}${role ? `&role=${role}` : ''}${status ? `&status=${status}` : ''}`), [dq, role, status]);
  const [create, setCreate] = useState(null);
  const [assign, setAssign] = useState(null);
  const [temp, setTemp] = useState(null);
  const roles = L.cfg.roles.map(r => ({ value: r[0], label: lang === 'bn' ? r[2] : r[1] }));
  const [nidFor, setNidFor] = useState(null);
  const [nidForm, setNidForm] = useState({ nid: '', reason: '' });
  const saveNid = async () => {
    try { await api(`/users/${nidFor.id}`, { method: 'PATCH', body: { nid: nidForm.nid.trim(), nid_reason: nidForm.reason } }); toast.success(t('NID corrected. The citizen must verify again.', 'এনআইডি সংশোধিত। নাগরিককে আবার যাচাই করতে হবে।')); setNidFor(null); reload(true); }
    catch (e) { toast.error(e); }
  };
  const update = async (u, body, msg) => { try { await api(`/users/${u.id}`, { method: 'PATCH', body }); toast.success(msg || t('Updated', 'হালনাগাদ হয়েছে')); reload(true); } catch (e) { toast.error(e); reload(true); } };
  const changeRole = async (u, r) => {
    if (['operator', 'secretary', 'chairman'].includes(r) && !u.union_id) { setAssign({ user: u, role: r, loc: {} }); return; }
    if (await confirm({ title: t('Change role?', 'ভূমিকা পরিবর্তন করবেন?'), message: `${u.name}: ${L.role(u.role)} → ${L.role(r)}` })) update(u, { role: r });
    else reload(true);
  };
  const toggle = async u => {
    const suspend = u.status === 'active';
    if (await confirm({ title: suspend ? t('Suspend account?', 'অ্যাকাউন্ট স্থগিত করবেন?') : t('Reactivate account?', 'অ্যাকাউন্ট পুনরায় সক্রিয় করবেন?'), danger: suspend, message: suspend ? t('The user will not be able to log in. Records are kept.', 'ব্যবহারকারী লগইন করতে পারবেন না। রেকর্ড সংরক্ষিত থাকবে।') : u.name })) update(u, { status: suspend ? 'suspended' : 'active' });
  };
  const resetPw = async u => {
    if (!(await confirm({ title: t('Reset password?', 'পাসওয়ার্ড রিসেট করবেন?'), message: t('A temporary password will be generated. The user must change it after logging in.', 'একটি অস্থায়ী পাসওয়ার্ড তৈরি হবে। লগইনের পর ব্যবহারকারীকে পরিবর্তন করতে হবে।') }))) return;
    try { const r = await api(`/users/${u.id}/reset-password`, { method: 'POST' }); setTemp({ user: u, password: r.temporary_password }); } catch (e) { toast.error(e); }
  };
  const saveCreate = async () => {
    try { const r = await api('/users', { method: 'POST', body: { ...create, union_id: create.loc && create.loc.union_id } }); setCreate(null); setTemp({ user: r.user, password: r.temporary_password }); reload(true); } catch (e) { toast.error(e); }
  };
  const saveAssign = async () => {
    if (!assign.loc.union_id) { toast.error(t('Select a Union Parishad', 'ইউনিয়ন পরিষদ নির্বাচন করুন')); return; }
    await update(assign.user, { union_id: assign.loc.union_id, ...(assign.role ? { role: assign.role } : {}) }); setAssign(null);
  };
  return (
    <>
      <PageHeader icon="users" title={t('Users & roles', 'ব্যবহারকারী ও ভূমিকা')} subtitle={t('Create official accounts, assign them to a Union Parishad and control access.', 'কর্মকর্তার অ্যাকাউন্ট তৈরি করুন, ইউনিয়ন পরিষদে যুক্ত করুন এবং প্রবেশাধিকার নিয়ন্ত্রণ করুন।')} actions={<Button icon="plus" onClick={() => setCreate({ role: 'secretary', loc: {} })}>{t('Create official', 'কর্মকর্তা তৈরি')}</Button>} />
      <Card pad={false}>
        <div className="toolbar">
          <SearchBox value={q} onChange={setQ} placeholder={t('Name, phone, NID, email', 'নাম, ফোন, এনআইডি, ইমেইল')} />
          <Select value={role} onChange={e => setRole(e.target.value)} placeholder={t('All roles', 'সকল ভূমিকা')} options={roles} />
          <Select value={status} onChange={e => setStatus(e.target.value)} placeholder={t('Any status', 'যেকোনো অবস্থা')} options={[{ value: 'active', label: t('Active', 'সক্রিয়') }, { value: 'suspended', label: t('Suspended', 'স্থগিত') }]} />
          {data && <span className="small faint">{num(data.total)}</span>}
        </div>
        {loading && !data ? <Skeleton rows={6} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.rows.length ? <Empty icon="users" title={t('No users found', 'কোনো ব্যবহারকারী পাওয়া যায়নি')} /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>{t('User', 'ব্যবহারকারী')}</th><th>{t('Role', 'ভূমিকা')}</th><th>{t('Union Parishad', 'ইউনিয়ন পরিষদ')}</th><th>{t('Status', 'অবস্থা')}</th><th>{t('Last login', 'সর্বশেষ লগইন')}</th><th /></tr></thead>
            <tbody>{data.rows.map(u => (
              <tr key={u.id}>
                <td><div className="cell-main"><b>{u.name}{u.id === me.id && <Badge tone="blue">{t('You', 'আপনি')}</Badge>}</b><small>{u.phone}{u.email ? ` · ${u.email}` : ''}</small></div></td>
                <td><Select value={u.role} onChange={e => changeRole(u, e.target.value)} options={roles} disabled={u.id === me.id} style={{ minHeight: 34, padding: '4px 30px 4px 10px', fontSize: 13 }} aria-label={t('Role', 'ভূমিকা')} /></td>
                <td>{u.location ? <button type="button" className="link small" onClick={() => setAssign({ user: u, loc: { union_id: u.union_id } })}>{pick(u.location.union_name, u.location.union_bn)}, {pick(u.location.upazila_name, u.location.upazila_bn)}</button> : u.role === 'admin' ? <span className="faint small">{t('Nationwide', 'সারা দেশ')}</span> : <Button size="sm" variant="soft" onClick={() => setAssign({ user: u, loc: {} })}>{t('Assign', 'যুক্ত করুন')}</Button>}</td>
                <td><Badge tone={u.status === 'active' ? 'green' : 'red'} dot>{u.status === 'active' ? t('Active', 'সক্রিয়') : t('Suspended', 'স্থগিত')}</Badge></td>
                <td className="small faint nowrap">{u.last_login_at ? fmtDateTime(u.last_login_at, lang) : '—'}</td>
                <td className="acts">{u.id !== me.id && <>{u.role === 'citizen' && <Button size="sm" variant="ghost" onClick={() => { setNidFor(u); setNidForm({ nid: u.nid || '', reason: '' }); }}>{t('Correct NID', 'এনআইডি সংশোধন')}</Button>}<Button size="sm" variant="ghost" onClick={() => resetPw(u)}>{t('Reset password', 'পাসওয়ার্ড রিসেট')}</Button><Button size="sm" variant={u.status === 'active' ? 'ghost-danger' : 'soft'} onClick={() => toggle(u)}>{u.status === 'active' ? t('Suspend', 'স্থগিত') : t('Activate', 'সক্রিয়')}</Button></>}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Card>
      <Modal open={Boolean(create)} onClose={() => setCreate(null)} title={t('Create an official account', 'কর্মকর্তার অ্যাকাউন্ট তৈরি')} icon="user" size="lg" footer={<><Button variant="ghost" onClick={() => setCreate(null)}>{t('Cancel', 'বাতিল')}</Button><Button icon="check" onClick={saveCreate}>{t('Create', 'তৈরি')}</Button></>}>
        {create && (
          <>
            <div className="grid-2">
              <Field label={t('Role', 'ভূমিকা')} required><Select value={create.role} onChange={e => setCreate({ ...create, role: e.target.value })} options={roles.filter(r => r.value !== 'citizen')} /></Field>
              <Field label={t('Full name', 'পূর্ণ নাম')} required><Input value={create.name || ''} onChange={e => setCreate({ ...create, name: e.target.value })} /></Field>
              <Field label={t('Mobile number (login)', 'মোবাইল নম্বর (লগইন)')} required><Input value={create.phone || ''} onChange={e => setCreate({ ...create, phone: e.target.value })} placeholder="01XXXXXXXXX" /></Field>
              <Field label={t('Email', 'ইমেইল')} optional hint={t('Needed for email alerts (e.g. Chairman approvals)', 'ইমেইল সতর্কতার জন্য প্রয়োজন (যেমন চেয়ারম্যানের অনুমোদন)')}><Input type="email" value={create.email || ''} onChange={e => setCreate({ ...create, email: e.target.value })} /></Field>
            </div>
            {create.role !== 'admin' && <><h4 style={{ margin: '4px 0 12px' }}>{t('Union Parishad (jurisdiction)', 'ইউনিয়ন পরিষদ (কর্মএলাকা)')}</h4><LocationPicker value={create.loc} onChange={loc => setCreate({ ...create, loc })} depth="union" required /></>}
            <Alert tone="info">{t('A temporary password is generated and shown once. Citizens register themselves or through the Citizen records page.', 'একটি অস্থায়ী পাসওয়ার্ড তৈরি হয়ে একবার দেখানো হবে। নাগরিকরা নিজে বা নাগরিক তথ্য পেজ থেকে নিবন্ধিত হন।')}</Alert>
          </>
        )}
      </Modal>
      <Modal open={Boolean(assign)} onClose={() => { setAssign(null); reload(true); }} title={t('Assign Union Parishad', 'ইউনিয়ন পরিষদে যুক্ত করুন')} icon="map" footer={<Button icon="check" onClick={saveAssign}>{t('Save', 'সংরক্ষণ')}</Button>}>
        {assign && <><p className="muted small" style={{ marginBottom: 14 }}>{assign.user.name}{assign.role ? ` → ${L.role(assign.role)}` : ''}</p><LocationPicker value={assign.loc} onChange={loc => setAssign({ ...assign, loc })} depth="union" required /></>}
      </Modal>
      <Modal open={Boolean(nidFor)} onClose={() => setNidFor(null)} title={t('Correct NID number', 'এনআইডি নম্বর সংশোধন')} icon="idcard" footer={<Button icon="check" onClick={saveNid} disabled={nidForm.reason.trim().length < 5}>{t('Save correction', 'সংশোধন সংরক্ষণ')}</Button>}>
        {nidFor && <>
          <p className="muted small" style={{ marginBottom: 14 }}>{nidFor.name} · {nidFor.phone}</p>
          <Alert tone="warning">{t('Only correct an NID when the citizen shows the original card. The change is recorded in the audit log, the citizen is notified, and their identity must be verified again.', 'নাগরিক মূল কার্ড দেখালে তবেই এনআইডি সংশোধন করুন। পরিবর্তনটি অডিট লগে থাকবে, নাগরিককে জানানো হবে এবং তার পরিচয় আবার যাচাই করতে হবে।')}</Alert>
          <div className="stack" style={{ marginTop: 14 }}>
            <Field label={t('Correct NID number', 'সঠিক এনআইডি নম্বর')} hint={t('10, 13 or 17 digits', '১০, ১৩ বা ১৭ অঙ্ক')} required><Input value={nidForm.nid} inputMode="numeric" onChange={e => setNidForm({ ...nidForm, nid: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label={t('Reason', 'কারণ')} required><Input value={nidForm.reason} onChange={e => setNidForm({ ...nidForm, reason: e.target.value })} placeholder={t('e.g. one digit was typed wrongly at registration', 'যেমন: নিবন্ধনের সময় একটি অঙ্ক ভুল লেখা হয়েছিল')} /></Field>
          </div>
        </>}
      </Modal>
      <Modal open={Boolean(temp)} onClose={() => setTemp(null)} title={t('Temporary password', 'অস্থায়ী পাসওয়ার্ড')} icon="lock" size="sm" footer={<Button onClick={() => setTemp(null)}>{t('Done', 'সম্পন্ন')}</Button>}>
        {temp && <><p className="muted small">{temp.user.name} · {temp.user.phone}</p><p className="mono" style={{ fontSize: 22, fontWeight: 700, margin: '12px 0' }}>{temp.password}</p><Alert tone="warning">{t('Share it securely. It will not be shown again.', 'নিরাপদে শেয়ার করুন। এটি আর দেখানো হবে না।')}</Alert></>}
      </Modal>
    </>
  );
}
