// Bangladesh administrative location picker: Division → District → Upazila → Union → Ward → Village,
// with a quick search by union name. Value: { division_id, district_id, upazila_id, union_id, ward_no, village_id }.
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useLang } from '../lib/i18n';
import { Field, Select } from './ui';
import Icon from './Icon';

const cache = new Map();
const load = path => { if (!cache.has(path)) cache.set(path, api(path).catch(e => { cache.delete(path); throw e; })); return cache.get(path); };

export default function LocationPicker({ value = {}, onChange, depth = 'village', required = false, errors = {}, showSearch = true, labels = true, allowEmptyUnion = false }) {
  const { t, pick, digits } = useLang();
  const [lists, setLists] = useState({ divisions: [], districts: [], upazilas: [], unions: [], villages: [] });
  const [q, setQ] = useState('');
  const [hits, setHits] = useState([]);
  const v = value || {};
  const set = patch => onChange({ ...v, ...patch });

  // If only a union is known (e.g. editing a profile), fill in its parents once.
  useEffect(() => {
    if (v.union_id && !v.upazila_id) load(`/locations/unions/${v.union_id}`).then(u => onChange({ ...v, division_id: u.division_id, district_id: u.district_id, upazila_id: u.upazila_id })).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.union_id]);
  useEffect(() => { load('/locations/divisions').then(d => setLists(l => ({ ...l, divisions: d }))).catch(() => {}); }, []);
  useEffect(() => { if (v.division_id) load(`/locations/districts?division_id=${v.division_id}`).then(d => setLists(l => ({ ...l, districts: d }))); else setLists(l => ({ ...l, districts: [] })); }, [v.division_id]);
  useEffect(() => { if (v.district_id) load(`/locations/upazilas?district_id=${v.district_id}`).then(d => setLists(l => ({ ...l, upazilas: d }))); else setLists(l => ({ ...l, upazilas: [] })); }, [v.district_id]);
  useEffect(() => { if (v.upazila_id) load(`/locations/unions?upazila_id=${v.upazila_id}`).then(d => setLists(l => ({ ...l, unions: d }))); else setLists(l => ({ ...l, unions: [] })); }, [v.upazila_id]);
  useEffect(() => {
    if (depth === 'village' && v.union_id && v.ward_no) api(`/locations/villages?union_id=${v.union_id}&ward_no=${v.ward_no}`).then(d => setLists(l => ({ ...l, villages: d }))).catch(() => {});
    else setLists(l => ({ ...l, villages: [] }));
  }, [v.union_id, v.ward_no, depth]);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return undefined; }
    const id = setTimeout(() => api(`/locations/search?q=${encodeURIComponent(q.trim())}`).then(setHits).catch(() => {}), 250);
    return () => clearTimeout(id);
  }, [q]);

  const opt = list => list.map(x => ({ value: x.id, label: pick(x.name, x.bn_name) }));
  const union = lists.unions.find(u => u.id === Number(v.union_id));
  const wards = Array.from({ length: (union && union.ward_count) || 9 }, (_, i) => ({ value: i + 1, label: `${t('Ward', 'ওয়ার্ড')} ${digits(i + 1)}` }));
  const num = e => (e.target.value ? Number(e.target.value) : null);
  const L = (en, bn) => (labels ? t(en, bn) : undefined);
  const choose = async h => {
    setQ(''); setHits([]);
    const u = await load(`/locations/unions/${h.id}`);
    onChange({ division_id: u.division_id, district_id: u.district_id, upazila_id: u.upazila_id, union_id: u.union_id, ward_no: null, village_id: null });
  };

  return (
    <div className="location-picker">
      {showSearch && (
        <div className="loc-search">
          <Icon name="search" size={16} />
          <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Quick search: type your Union name (e.g. Pubail)', 'দ্রুত খুঁজুন: ইউনিয়নের নাম লিখুন (যেমন পূবাইল)')} aria-label={t('Search union', 'ইউনিয়ন খুঁজুন')} />
          {hits.length > 0 && (
            <ul className="loc-hits" role="listbox">
              {hits.map(h => <li key={h.id}><button type="button" onClick={() => choose(h)}><b>{pick(h.name, h.bn_name)}</b><span>{pick(h.upazila_name, h.upazila_bn)}, {pick(h.district_name, h.district_bn)}</span></button></li>)}
            </ul>
          )}
        </div>
      )}
      <div className="grid-3">
        <Field label={L('Division', 'বিভাগ')} required={required}><Select value={v.division_id || ''} placeholder={t('Select division', 'বিভাগ নির্বাচন')} options={opt(lists.divisions)} onChange={e => set({ division_id: num(e), district_id: null, upazila_id: null, union_id: null, ward_no: null, village_id: null })} /></Field>
        <Field label={L('District', 'জেলা')} required={required}><Select value={v.district_id || ''} disabled={!v.division_id} placeholder={t('Select district', 'জেলা নির্বাচন')} options={opt(lists.districts)} onChange={e => set({ district_id: num(e), upazila_id: null, union_id: null, ward_no: null, village_id: null })} /></Field>
        <Field label={L('Upazila', 'উপজেলা')} required={required}><Select value={v.upazila_id || ''} disabled={!v.district_id} placeholder={t('Select upazila', 'উপজেলা নির্বাচন')} options={opt(lists.upazilas)} onChange={e => set({ upazila_id: num(e), union_id: null, ward_no: null, village_id: null })} /></Field>
        {depth !== 'upazila' && <Field label={L('Union Parishad', 'ইউনিয়ন পরিষদ')} required={required && !allowEmptyUnion} error={errors.union_id}><Select value={v.union_id || ''} disabled={!v.upazila_id} placeholder={t('Select union', 'ইউনিয়ন নির্বাচন')} options={opt(lists.unions)} onChange={e => set({ union_id: num(e), ward_no: null, village_id: null })} /></Field>}
        {(depth === 'ward' || depth === 'village') && <Field label={L('Ward', 'ওয়ার্ড')} required={required} error={errors.ward_no}><Select value={v.ward_no || ''} disabled={!v.union_id} placeholder={t('Select ward', 'ওয়ার্ড নির্বাচন')} options={wards} onChange={e => set({ ward_no: num(e), village_id: null })} /></Field>}
        {depth === 'village' && (
          <Field label={L('Village', 'গ্রাম')} optional hint={v.ward_no && !lists.villages.length ? t('No villages added for this ward yet — write your address below.', 'এই ওয়ার্ডে এখনো গ্রাম যোগ করা হয়নি — নিচে ঠিকানা লিখুন।') : undefined}>
            <Select value={v.village_id || ''} disabled={!v.ward_no || !lists.villages.length} placeholder={t('Select village', 'গ্রাম নির্বাচন')} options={opt(lists.villages)} onChange={e => set({ village_id: num(e) })} />
          </Field>
        )}
      </div>
    </div>
  );
}

// Human-readable location line from a unionPath object returned by the API.
export function LocationLine({ loc, ward, village, short = false }) {
  const { t, pick, digits } = useLang();
  if (!loc) return <span className="muted">—</span>;
  const parts = [village && pick(village.name, village.bn_name), ward && `${t('Ward', 'ওয়ার্ড')} ${digits(ward)}`, pick(loc.union_name, loc.union_bn) + ' ' + t('Union', 'ইউনিয়ন'), pick(loc.upazila_name, loc.upazila_bn)];
  if (!short) parts.push(pick(loc.district_name, loc.district_bn), pick(loc.division_name, loc.division_bn));
  return <span>{parts.filter(Boolean).join(', ')}</span>;
}
