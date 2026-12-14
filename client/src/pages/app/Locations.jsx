// Administrative areas. Admins browse all 4,540 unions, edit ward counts and import data;
// Union officials manage the wards & villages of their own Union.
import { useState } from 'react';
import Icon from '../../components/Icon';
import LocationPicker from '../../components/LocationPicker';
import { Alert, Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, Tabs, Textarea, useConfirm, useFetch, useToast } from '../../components/ui';
import { api, getToken } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';

function Villages({ unionId, wardCount = 9 }) {
  const { t, digits, pick } = useLang();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, reload } = useFetch(() => api(`/locations/villages?union_id=${unionId}`), [unionId]);
  const [f, setF] = useState({ ward_no: 1 });
  const [editing, setEditing] = useState(null);
  const add = async () => { try { await api('/admin/locations/villages', { method: 'POST', body: { ...f, union_id: unionId } }); toast.success(t('Village added', 'গ্রাম যোগ হয়েছে')); setF({ ward_no: f.ward_no }); reload(true); } catch (e) { toast.error(e); } };
  const save = async () => { try { await api(`/admin/locations/villages/${editing.id}`, { method: 'PATCH', body: editing }); setEditing(null); reload(true); } catch (e) { toast.error(e); } };
  const del = async v => { if (!(await confirm({ title: t('Delete village?', 'গ্রাম মুছবেন?'), message: v.name, danger: true }))) return; try { await api(`/admin/locations/villages/${v.id}`, { method: 'DELETE' }); reload(true); } catch (e) { toast.error(e); } };
  const byWard = Array.from({ length: wardCount }, (_, i) => ({ ward: i + 1, list: (data || []).filter(v => v.ward_no === i + 1) }));
  return (
    <div className="stack-lg">
      <Card title={t('Add a village', 'গ্রাম যোগ করুন')} icon="plus">
        <div className="grid-4" style={{ alignItems: 'end' }}>
          <Field label={t('Ward', 'ওয়ার্ড')}><Select value={f.ward_no} onChange={e => setF({ ...f, ward_no: Number(e.target.value) })} options={Array.from({ length: wardCount }, (_, i) => ({ value: i + 1, label: `${t('Ward', 'ওয়ার্ড')} ${digits(i + 1)}` }))} /></Field>
          <Field label={t('Village name (English)', 'গ্রামের নাম (ইংরেজি)')} required><Input value={f.name || ''} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
          <Field label={t('Village name (Bangla)', 'গ্রামের নাম (বাংলা)')}><Input value={f.bn_name || ''} onChange={e => setF({ ...f, bn_name: e.target.value })} /></Field>
          <Field label=" "><Button icon="plus" onClick={add}>{t('Add', 'যোগ')}</Button></Field>
        </div>
      </Card>
      {loading && !data ? <Skeleton rows={3} /> : (
        <div className="cols-2">{byWard.map(w => (
          <Card key={w.ward} title={`${t('Ward', 'ওয়ার্ড')} ${digits(w.ward)}`} icon="map" actions={<Badge>{digits(w.list.length)} {t('villages', 'টি গ্রাম')}</Badge>}>
            {!w.list.length ? <p className="muted small">{t('No villages yet.', 'এখনো কোনো গ্রাম নেই।')}</p> : <ul className="stack" style={{ gap: 6 }}>{w.list.map(v => <li key={v.id} className="row-between"><span>{v.name}{v.bn_name ? <span className="faint"> · {v.bn_name}</span> : null}</span><span className="row" style={{ gap: 4 }}><Button size="sm" variant="ghost" icon="edit" onClick={() => setEditing({ ...v })} aria-label={t('Edit', 'সম্পাদনা')} />{['secretary', 'admin'].includes(user.role) && <Button size="sm" variant="ghost-danger" icon="trash" onClick={() => del(v)} aria-label={t('Delete', 'মুছুন')} />}</span></li>)}</ul>}
          </Card>))}</div>
      )}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={t('Edit village', 'গ্রাম সম্পাদনা')} icon="edit" size="sm" footer={<Button icon="check" onClick={save}>{t('Save', 'সংরক্ষণ')}</Button>}>
        {editing && <><Field label={t('English name', 'ইংরেজি নাম')}><Input value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></Field><Field label={t('Bangla name', 'বাংলা নাম')}><Input value={editing.bn_name || ''} onChange={e => setEditing({ ...editing, bn_name: e.target.value })} /></Field></>}
      </Modal>
    </div>
  );
}

function ImportPanel() {
  const { t } = useLang();
  const toast = useToast();
  const [csv, setCsv] = useState('');
  const [out, setOut] = useState(null);
  const importCsv = async () => {
    try { const res = await fetch('/api/admin/locations/villages/import', { method: 'POST', headers: { 'Content-Type': 'text/csv', Authorization: `Bearer ${getToken()}` }, body: csv }); const j = await res.json(); if (!res.ok) throw Object.assign(new Error(j.error), { text: l => (l === 'bn' ? j.error_bn : j.error) }); setOut(j); toast.success(t(`${j.added} villages added`, `${j.added}টি গ্রাম যোগ হয়েছে`)); }
    catch (e) { toast.error(e); }
  };
  const importJson = async file => {
    if (!file) return;
    try { const fd = new FormData(); fd.append('file', file); const r = await api('/admin/locations/import', { method: 'POST', form: fd }); toast.success(t(`Imported: ${Object.entries(r).map(([k, v]) => `${v} ${k}`).join(', ')}`, `ইমপোর্ট হয়েছে: ${Object.entries(r).map(([k, v]) => `${v} ${k}`).join(', ')}`)); }
    catch (e) { toast.error(e); }
  };
  return (
    <div className="cols-2">
      <Card title={t('Import villages (CSV)', 'গ্রাম ইমপোর্ট (CSV)')} icon="upload" subtitle={t('One village per line: union (ID or BBS code), ward, English name, Bangla name', 'প্রতি লাইনে একটি গ্রাম: ইউনিয়ন (আইডি বা BBS কোড), ওয়ার্ড, ইংরেজি নাম, বাংলা নাম')}>
        <Textarea rows={8} className="input mono" value={csv} onChange={e => setCsv(e.target.value)} placeholder={'union,ward,name,bn_name\n2876,4,Notun Para,নতুন পাড়া'} />
        <div className="form-actions"><Button icon="upload" onClick={importCsv} disabled={!csv.trim()}>{t('Import CSV', 'CSV ইমপোর্ট')}</Button></div>
        {out && <Alert tone={out.errors.length ? 'warning' : 'success'}>{t(`Added ${out.added}, skipped ${out.skipped} (already existed).`, `যোগ হয়েছে ${out.added}, বাদ ${out.skipped} (আগেই ছিল)।`)} {out.errors.slice(0, 5).map((e, i) => <div key={i} className="small">{e}</div>)}</Alert>}
      </Card>
      <Card title={t('Update administrative data (JSON)', 'প্রশাসনিক তথ্য হালনাগাদ (JSON)')} icon="database" subtitle={t('Upload a newer bangladesh-geocode export (divisions, districts, upazilas, unions). Existing records are updated by ID; nothing is deleted.', 'নতুন bangladesh-geocode এক্সপোর্ট (বিভাগ, জেলা, উপজেলা, ইউনিয়ন) আপলোড করুন। আইডি অনুযায়ী রেকর্ড হালনাগাদ হবে; কিছু মুছে যাবে না।')}>
        <Alert tone="info">{t('Bundled data: Bangladesh Bureau of Statistics geocodes via bangladesh-geocode (MIT). Only import data from a verified source.', 'সংযুক্ত তথ্য: বাংলাদেশ পরিসংখ্যান ব্যুরোর জিওকোড (bangladesh-geocode, MIT)। শুধু যাচাইকৃত উৎসের তথ্য ইমপোর্ট করুন।')}</Alert>
        <label className="btn btn-outline" style={{ marginTop: 14 }}><Icon name="upload" size={17} /><span>{t('Choose JSON file', 'JSON ফাইল নির্বাচন')}</span><input type="file" accept=".json,application/json" hidden onChange={e => importJson(e.target.files[0])} /></label>
      </Card>
    </div>
  );
}

function AdminAreas() {
  const { t, num, digits, pick } = useLang();
  const toast = useToast();
  const [loc, setLoc] = useState({});
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(null);
  const qs = loc.upazila_id ? `upazila_id=${loc.upazila_id}` : q.length >= 2 ? `q=${encodeURIComponent(q)}` : '';
  const { data, loading, reload } = useFetch(() => (qs ? api(`/admin/locations/unions?${qs}`) : Promise.resolve(null)), [qs]);
  const stats = useFetch(() => api('/stats'), []);
  const patch = async (u, body) => { try { await api(`/admin/locations/unions/${u.id}`, { method: 'PATCH', body }); toast.success(t('Saved', 'সংরক্ষিত')); reload(true); } catch (e) { toast.error(e); } };
  return (
    <div className="stack-lg">
      {stats.data && <div className="kpis">{[['map', t('Divisions', 'বিভাগ'), stats.data.divisions], ['map', t('Districts', 'জেলা'), stats.data.districts], ['map', t('Upazilas', 'উপজেলা'), stats.data.upazilas], ['landmark', t('Union Parishads', 'ইউনিয়ন পরিষদ'), stats.data.unions_total]].map(([i, l, v]) => <div key={l} className="kpi"><span className="kpi-icon tone-green"><Icon name={i} size={20} /></span><span className="kpi-text"><span className="kpi-label">{l}</span><span className="kpi-value">{num(v)}</span></span></div>)}</div>}
      <Card title={t('Find a Union Parishad', 'ইউনিয়ন পরিষদ খুঁজুন')} icon="search">
        <LocationPicker value={loc} onChange={setLoc} depth="upazila" showSearch={false} />
        <Field label={t('…or search by name / BBS code', '…অথবা নাম / BBS কোড দিয়ে খুঁজুন')}><Input value={q} onChange={e => { setQ(e.target.value); setLoc({}); }} placeholder="Pubail / BD3033..." /></Field>
      </Card>
      {loading && !data ? <Skeleton rows={3} /> : data && (
        <Card pad={false}>
          {!data.length ? <Empty icon="search" title={t('No unions found', 'কোনো ইউনিয়ন পাওয়া যায়নি')} /> : (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>{t('Union', 'ইউনিয়ন')}</th><th>BBS</th><th>{t('Wards', 'ওয়ার্ড')}</th><th>{t('Villages', 'গ্রাম')}</th><th>{t('Citizens', 'নাগরিক')}</th><th>{t('Officials', 'কর্মকর্তা')}</th><th>{t('Status', 'অবস্থা')}</th><th /></tr></thead>
              <tbody>{data.map(u => (
                <tr key={u.id}><td><div className="cell-main"><b>{pick(u.name, u.bn_name)}</b><small>{pick(u.upazila_name, u.upazila_bn)}, {pick(u.district_name, u.district_bn)}</small></div></td><td className="mono small">{u.bbs_code || '—'}</td>
                  <td><Select value={u.ward_count} onChange={e => patch(u, { ward_count: Number(e.target.value) })} options={Array.from({ length: 15 }, (_, i) => ({ value: i + 1, label: digits(i + 1) }))} style={{ minHeight: 34, width: 80, padding: '4px 28px 4px 10px' }} aria-label={t('Wards', 'ওয়ার্ড')} /></td>
                  <td>{digits(u.villages)}</td><td>{digits(u.citizens)}</td><td>{digits(u.officials)}</td>
                  <td><Badge tone={u.active ? 'green' : 'gray'} dot>{u.active ? t('Active', 'সক্রিয়') : t('Hidden', 'লুকানো')}</Badge></td>
                  <td className="acts"><Button size="sm" variant="outline" onClick={() => setSel(u)}>{t('Villages', 'গ্রাম')}</Button><Button size="sm" variant="ghost" onClick={() => patch(u, { active: !u.active })}>{u.active ? t('Hide', 'লুকান') : t('Show', 'দেখান')}</Button></td></tr>))}</tbody>
            </table></div>
          )}
        </Card>
      )}
      <Modal open={Boolean(sel)} onClose={() => setSel(null)} title={sel ? `${pick(sel.name, sel.bn_name)} — ${t('wards & villages', 'ওয়ার্ড ও গ্রাম')}` : ''} icon="map" size="lg">{sel && <Villages unionId={sel.id} wardCount={sel.ward_count} />}</Modal>
    </div>
  );
}

export default function Locations() {
  const { t, pick } = useLang();
  const { user } = useAuth();
  const [tab, setTab] = useState('areas');
  if (user.role !== 'admin') {
    return (
      <>
        <PageHeader icon="map" title={t('Wards & villages', 'ওয়ার্ড ও গ্রাম')} subtitle={user.location ? `${pick(user.location.union_name, user.location.union_bn)} ${t('Union Parishad', 'ইউনিয়ন পরিষদ')} — ${t('add the villages of each ward so citizens can pick them.', 'প্রতিটি ওয়ার্ডের গ্রাম যোগ করুন যাতে নাগরিকরা বেছে নিতে পারেন।')}` : ''} />
        <Villages unionId={user.union_id} wardCount={(user.location && user.location.ward_count) || 9} />
      </>
    );
  }
  return (
    <>
      <PageHeader icon="map" title={t('Administrative areas', 'প্রশাসনিক এলাকা')} subtitle={t('Division → District → Upazila → Union → Ward → Village', 'বিভাগ → জেলা → উপজেলা → ইউনিয়ন → ওয়ার্ড → গ্রাম')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'areas', label: t('Union Parishads', 'ইউনিয়ন পরিষদ'), icon: 'landmark' }, { value: 'import', label: t('Import & update', 'ইমপোর্ট ও হালনাগাদ'), icon: 'upload' }]} />
      {tab === 'areas' ? <AdminAreas /> : <ImportPanel />}
    </>
  );
}
