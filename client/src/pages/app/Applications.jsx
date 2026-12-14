// Application list with role-aware queues, search, filters and pagination.
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Icon, { SERVICE_ICON } from '../../components/Icon';
import { Button, Card, Empty, ErrorState, LinkButton, OverdueBadge, PageHeader, SearchBox, Select, Skeleton, StatusBadge, Tabs, useDebounced, useFetch } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useLabels } from '../../lib/config';
import { timeAgo } from '../../lib/format';
import { DueText } from './Dashboard';

export default function Applications() {
  const { t, num, digits, lang } = useLang();
  const { user } = useAuth();
  const L = useLabels();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const dq = useDebounced(q);
  const status = params.get('status') || '';
  const overdue = params.get('overdue') === '1';
  const assigned = params.get('assigned') || '';
  const service = params.get('service') || '';
  const offset = Number(params.get('offset') || 0);
  const limit = 25;
  const citizen = user.role === 'citizen';
  const qs = new URLSearchParams({ limit, offset });
  if (status) qs.set('status', status);
  if (overdue) qs.set('overdue', '1');
  if (assigned) qs.set('assigned', assigned);
  if (service) qs.set('service', service);
  if (dq) qs.set('q', dq);
  const { data, loading, error, reload } = useFetch(() => api(`/applications?${qs}`), [qs.toString()]);
  const setFilter = patch => { const p = new URLSearchParams(params); Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k))); p.delete('offset'); setParams(p, { replace: true }); };

  const tabs = citizen ? [
    { value: '', label: t('All', 'সব') },
    { value: 'submitted,pending_verification,under_review,verified,awaiting_chairman', label: t('In process', 'প্রক্রিয়াধীন') },
    { value: 'returned', label: t('Needs correction', 'সংশোধন প্রয়োজন') },
    { value: 'approved,completed', label: t('Certificates', 'সনদ') },
    { value: 'draft', label: t('Drafts', 'খসড়া') }
  ] : [
    { value: '', label: t('All', 'সব') },
    { value: 'submitted', label: L.status('submitted') },
    { value: 'pending_verification', label: L.status('pending_verification') },
    { value: 'under_review', label: L.status('under_review') },
    { value: 'awaiting_chairman', label: t('With Chairman', 'চেয়ারম্যানের কাছে') },
    { value: 'approved', label: t('To issue', 'প্রদানযোগ্য') },
    { value: 'returned', label: L.status('returned') },
    { value: 'completed', label: L.status('completed') },
    { value: 'rejected', label: L.status('rejected') }
  ];
  const currentTab = overdue ? '__overdue' : assigned ? '__mine' : status;
  if (!citizen) tabs.push({ value: '__overdue', label: t('Overdue', 'সময় পেরোনো'), icon: 'alert' });
  if (user.role === 'operator') tabs.push({ value: '__mine', label: t('Assigned to me', 'আমাকে বরাদ্দ'), icon: 'user' });
  const onTab = v => setFilter({ status: v.startsWith('__') ? '' : v, overdue: v === '__overdue' ? '1' : '', assigned: v === '__mine' ? 'me' : '' });
  const title = status === 'awaiting_chairman' && user.role === 'chairman' ? t('Applications awaiting your approval', 'আপনার অনুমোদনের অপেক্ষায় আবেদন') : citizen ? t('My applications', 'আমার আবেদনসমূহ') : t('Applications', 'আবেদনসমূহ');

  return (
    <>
      <PageHeader icon="file" title={title} subtitle={citizen ? t('Track every application and download approved certificates.', 'প্রতিটি আবেদন ট্র্যাক করুন এবং অনুমোদিত সনদ ডাউনলোড করুন।') : t('Applications of your Union Parishad. Overdue items are shown first.', 'আপনার ইউনিয়ন পরিষদের আবেদন। সময় পেরোনো আবেদন আগে দেখানো হয়।')}
        actions={['citizen', 'operator', 'secretary'].includes(user.role) && <LinkButton to="/app/applications/new" icon="plus">{citizen ? t('New application', 'নতুন আবেদন') : t('Prepare application', 'আবেদন প্রস্তুত')}</LinkButton>} />
      <Tabs tabs={tabs} value={currentTab} onChange={onTab} />
      <Card pad={false}>
        <div className="toolbar">
          <SearchBox value={q} onChange={v => { setQ(v); }} placeholder={citizen ? t('Search by tracking ID', 'ট্র্যাকিং আইডি দিয়ে খুঁজুন') : t('Search ID, applicant, phone, certificate no.', 'আইডি, আবেদনকারী, ফোন, সনদ নং খুঁজুন')} />
          <Select value={service} onChange={e => setFilter({ service: e.target.value })} placeholder={t('All services', 'সকল সেবা')} options={L.cfg.services.map(s => ({ value: s.key, label: lang === 'bn' ? s.bn : s.en }))} />
          <Button variant="ghost" icon="refresh" onClick={() => reload()} aria-label={t('Refresh', 'রিফ্রেশ')} />
        </div>
        {loading && !data ? <Skeleton rows={5} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.rows.length ? (
          <Empty icon="inbox" title={t('No applications found', 'কোনো আবেদন পাওয়া যায়নি')} text={citizen ? t('Start a new application — it only takes a few minutes.', 'নতুন আবেদন শুরু করুন — মাত্র কয়েক মিনিট লাগবে।') : t('Try another filter.', 'অন্য ফিল্টার চেষ্টা করুন।')} action={citizen && <LinkButton to="/app/applications/new" icon="plus">{t('New application', 'নতুন আবেদন')}</LinkButton>} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>{t('Tracking ID', 'ট্র্যাকিং আইডি')}</th><th>{t('Service', 'সেবা')}</th>{!citizen && <th>{t('Applicant', 'আবেদনকারী')}</th>}<th>{t('Ward', 'ওয়ার্ড')}</th><th>{t('Status', 'অবস্থা')}</th><th>{t('Deadline', 'সময়সীমা')}</th><th>{t('Updated', 'হালনাগাদ')}</th><th /></tr></thead>
                <tbody>
                  {data.rows.map(a => (
                    <tr key={a.id} className="is-clickable" onClick={() => nav(`/app/applications/${a.id}`)}>
                      <td><span className="code mono">{a.tracking_no}</span></td>
                      <td><div className="cell-icon"><Icon name={SERVICE_ICON[a.service]} size={17} /><div className="cell-main"><b>{L.service(a.service)}</b><small><Icon name="clip" size={11} /> {digits(a.docs)} {t('files', 'ফাইল')}</small></div></div></td>
                      {!citizen && <td><div className="cell-main"><b>{a.applicant_name}</b><small>{a.citizen_phone}{a.assigned_name ? ` · → ${a.assigned_name}` : ''}</small></div></td>}
                      <td className="nowrap">{a.ward_no ? digits(a.ward_no) : '—'}</td>
                      <td><div className="row" style={{ gap: 6 }}><StatusBadge status={a.status} /><OverdueBadge show={a.overdue} /></div></td>
                      <td>{a.due_at ? <DueText due={a.due_at} overdue={a.overdue} /> : <span className="faint">—</span>}</td>
                      <td className="nowrap small faint">{timeAgo(a.updated_at, lang)}</td>
                      <td className="acts"><Icon name="chevronRight" size={16} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span>{t(`Showing ${offset + 1}–${offset + data.rows.length} of ${data.total}`, `${num(data.total)}টির মধ্যে ${num(offset + 1)}–${num(offset + data.rows.length)}`)}</span>
              <span className="row">
                <Button size="sm" variant="outline" icon="arrowLeft" disabled={offset === 0} onClick={() => { const p = new URLSearchParams(params); p.set('offset', Math.max(0, offset - limit)); setParams(p); }}>{t('Previous', 'আগের')}</Button>
                <Button size="sm" variant="outline" iconRight="arrowRight" disabled={offset + limit >= data.total} onClick={() => { const p = new URLSearchParams(params); p.set('offset', offset + limit); setParams(p); }}>{t('Next', 'পরের')}</Button>
              </span>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
