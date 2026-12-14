// Public notices: active notices of the selected Union plus nationwide notices; expired/archived records.
import { useState } from 'react';
import Icon from '../../components/Icon';
import PublicHero from '../../components/PublicHero';
import LocationPicker from '../../components/LocationPicker';
import { Badge, Empty, Skeleton, Tabs, ErrorState, SearchBox, useFetch, useDebounced } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { fmtDate } from '../../lib/format';

export function NoticeCard({ n }) {
  const { t, lang, pick } = useLang();
  const d = new Date(n.publish_at);
  const expired = ['expired', 'archived'].includes(n.status);
  return (
    <article className={`notice-card ${expired ? 'is-expired' : ''}`}>
      <div className="date-box"><b>{d.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric' })}</b><small>{d.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { month: 'short' })}</small></div>
      <div style={{ minWidth: 0 }}>
        <h3>{n.title}</h3>
        <p>{n.body}</p>
        <div className="notice-meta">
          {n.scope === 'national' ? <Badge tone="blue" icon="globe">{t('Nationwide', 'জাতীয়')}</Badge> : <Badge tone="green" icon="pin">{pick(n.union_name, n.union_bn)} {t('Union', 'ইউনিয়ন')}{n.upazila_name ? `, ${pick(n.upazila_name, n.upazila_bn)}` : ''}</Badge>}
          {expired ? <Badge tone="gray">{n.status === 'archived' ? t('Archived', 'আর্কাইভকৃত') : t(`Expired ${fmtDate(n.expired_at || n.expires_at, lang)}`, `মেয়াদ শেষ ${fmtDate(n.expired_at || n.expires_at, lang)}`)}</Badge>
            : <span><Icon name="clock" size={12} /> {t('Valid until', 'মেয়াদ')} {fmtDate(n.expires_at, lang)}</span>}
        </div>
      </div>
    </article>
  );
}

export default function Notices() {
  const { t } = useLang();
  const { user } = useAuth();
  const [tab, setTab] = useState('active');
  const [loc, setLoc] = useState(user && user.union_id ? { union_id: user.union_id } : {});
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useFetch(() => api(`/notices?tab=${tab}&limit=60${loc.union_id ? `&union_id=${loc.union_id}` : ''}${dq ? `&q=${encodeURIComponent(dq)}` : ''}`), [tab, loc.union_id, dq]);
  return (
    <>
      <PublicHero icon="bell" title={t('Public notices', 'পাবলিক নোটিশ')} subtitle={t('Notices from your Union Parishad and nationwide announcements. Expired notices move to the archive automatically.', 'আপনার ইউনিয়ন পরিষদের নোটিশ ও জাতীয় ঘোষণা। মেয়াদ শেষ হলে নোটিশ স্বয়ংক্রিয়ভাবে আর্কাইভে চলে যায়।')} />
      <div className="wrap public-body">
        <div className="card" style={{ marginBottom: 22 }}><div className="card-body">
          <LocationPicker value={loc} onChange={setLoc} depth="union" showSearch />
          <SearchBox value={q} onChange={setQ} placeholder={t('Search notices', 'নোটিশ খুঁজুন')} />
          <p className="hint" style={{ marginTop: 10 }}>{loc.union_id ? t('Showing notices of the selected Union and nationwide notices.', 'নির্বাচিত ইউনিয়নের নোটিশ ও জাতীয় নোটিশ দেখানো হচ্ছে।') : t('Select your Union to see its notices. Showing all notices.', 'আপনার ইউনিয়নের নোটিশ দেখতে ইউনিয়ন নির্বাচন করুন। সব নোটিশ দেখানো হচ্ছে।')}</p>
        </div></div>
        <Tabs value={tab} onChange={setTab} tabs={[{ value: 'active', label: t('Active notices', 'সক্রিয় নোটিশ'), icon: 'bell' }, { value: 'archive', label: t('Expired & archived', 'মেয়াদোত্তীর্ণ ও আর্কাইভ'), icon: 'history' }]} />
        {loading ? <Skeleton rows={4} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.rows.length ? <Empty icon="bell" title={t('No notices here', 'এখানে কোনো নোটিশ নেই')} /> : (
          <div className="cols-2">{data.rows.map(n => <NoticeCard key={n.id} n={n} />)}</div>
        )}
      </div>
    </>
  );
}
