// NID verification queue (manual, document-based).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon';
import { Alert, Card, Empty, ErrorState, PageHeader, SearchBox, Skeleton, Tabs, useDebounced, useFetch, Badge } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { fmtDateTime, timeAgo } from '../../lib/format';

export default function Verifications() {
  const { t, lang, digits } = useLang();
  const nav = useNavigate();
  const [tab, setTab] = useState('pending');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useFetch(() => api(`/verifications?status=${tab}${dq ? `&q=${encodeURIComponent(dq)}` : ''}`), [tab, dq]);
  return (
    <>
      <PageHeader icon="idcard" title={t('Citizen identity verification', 'নাগরিক পরিচয় যাচাই')} subtitle={t('Compare each uploaded NID copy with the details the citizen entered.', 'প্রতিটি আপলোড করা এনআইডি কপি নাগরিকের দেওয়া তথ্যের সাথে মিলিয়ে দেখুন।')} />
      <div style={{ marginBottom: 18 }}><Alert tone="info" title={t('Manual verification', 'ম্যানুয়াল যাচাই')}>{t('GramSheba has no access to the Election Commission NID server. Decisions here are manual, recorded with your name, and shown to citizens as “manual verification”.', 'গ্রামসেবা নির্বাচন কমিশনের এনআইডি সার্ভারে প্রবেশ করতে পারে না। এখানের সিদ্ধান্ত ম্যানুয়াল, আপনার নামে সংরক্ষিত এবং নাগরিকদের কাছে “ম্যানুয়াল যাচাই” হিসেবে দেখানো হয়।')}</Alert></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'pending', label: t('Pending', 'অপেক্ষমাণ'), icon: 'clock' }, { value: 'verified', label: t('Verified', 'যাচাইকৃত'), icon: 'checkCircle' }, { value: 'rejected', label: t('Rejected', 'প্রত্যাখ্যাত'), icon: 'xCircle' }]} />
      <Card pad={false}>
        <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder={t('Name, phone or NID', 'নাম, ফোন বা এনআইডি')} /></div>
        {loading && !data ? <Skeleton rows={4} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.length ? <Empty icon="checkCircle" title={tab === 'pending' ? t('No pending verifications', 'কোনো যাচাই অপেক্ষমাণ নেই') : t('Nothing here', 'এখানে কিছু নেই')} /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>{t('Citizen', 'নাগরিক')}</th><th>{t('NID', 'এনআইডি')}</th><th>{t('Ward', 'ওয়ার্ড')}</th><th>{t('Files', 'ফাইল')}</th><th>{tab === 'pending' ? t('Submitted', 'জমা') : t('Decided', 'সিদ্ধান্ত')}</th><th /></tr></thead>
            <tbody>{data.map(v => (
              <tr key={v.id} className="is-clickable" onClick={() => nav(`/app/verifications/${v.id}`)}>
                <td><div className="cell-main"><b>{v.name}</b><small>{v.phone}</small></div></td>
                <td className="mono">{v.nid}</td><td>{digits(v.ward_no || '—')}</td><td><Badge icon="clip">{digits(v.docs)}</Badge></td>
                <td className="small">{tab === 'pending' ? timeAgo(v.created_at, lang) : <>{fmtDateTime(v.reviewed_at, lang)}<div className="faint">{v.reviewer_name}</div></>}</td>
                <td className="acts"><Icon name="chevronRight" size={16} /></td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}
