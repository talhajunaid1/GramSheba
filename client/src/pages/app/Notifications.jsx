import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon';
import { Badge, Button, Card, Empty, ErrorState, PageHeader, Skeleton, Tabs, useFetch, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { fmtDateTime, timeAgo } from '../../lib/format';

const ICON = { task: 'checkCircle', reminder: 'clock', escalation: 'alert', application: 'file', problem: 'megaphone', verification: 'idcard', tax: 'receipt', notice: 'bell', welcome: 'sparkle', security: 'lock' };
export default function Notifications() {
  const { t, lang, num } = useLang();
  const { setUnread } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [tab, setTab] = useState('all');
  const { data, loading, error, reload } = useFetch(() => api(`/notifications?limit=200${tab === 'unread' ? '&unread=1' : ''}`), [tab]);
  const readAll = async () => { const r = await api('/notifications/read', { method: 'POST', body: {} }); setUnread(r.unread); toast.success(t('All marked as read', 'সব পড়া হয়েছে')); reload(true); };
  const open = async n => {
    if (!n.read_at) { const r = await api('/notifications/read', { method: 'POST', body: { ids: [n.id] } }); setUnread(r.unread); }
    if (n.link) nav(n.link); else reload(true);
  };
  return (
    <>
      <PageHeader icon="bell" title={t('Notifications', 'নোটিফিকেশন')} subtitle={t('Your complete notification history. Pending official work also stays on your dashboard.', 'আপনার সম্পূর্ণ নোটিফিকেশন ইতিহাস। অপেক্ষমাণ দাপ্তরিক কাজ ড্যাশবোর্ডেও থাকে।')} actions={data && data.unread > 0 && <Button variant="outline" icon="check" onClick={readAll}>{t('Mark all as read', 'সব পড়া হয়েছে')}</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'all', label: t('All', 'সব') }, { value: 'unread', label: t('Unread', 'অপঠিত'), count: data ? data.unread : undefined, hot: data && data.unread > 0 }]} />
      <Card pad={false}>
        {loading && !data ? <Skeleton rows={5} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.rows.length ? <Empty icon="bell" title={t('No notifications', 'কোনো নোটিফিকেশন নেই')} /> : (
          <div className="task-list">{data.rows.map(n => (
            <button key={n.id} type="button" className="task" style={{ border: 0, borderBottom: '1px solid var(--line)', background: n.read_at ? 'transparent' : 'var(--g-50)', textAlign: 'left', width: '100%', cursor: 'pointer' }} onClick={() => open(n)}>
              <span className={`kpi-icon tone-${n.priority === 'high' ? 'red' : 'green'}`}><Icon name={ICON[n.type] || 'bell'} size={17} /></span>
              <span className="task-body"><b style={{ whiteSpace: 'normal', fontWeight: n.read_at ? 500 : 700 }}>{n.title}</b>{n.body && <small style={{ whiteSpace: 'normal' }}>{n.body}</small>}</span>
              <span className="task-right"><span className="small faint" title={fmtDateTime(n.created_at, lang)}>{timeAgo(n.created_at, lang)}</span>{!n.read_at && <Badge tone="green" dot>{t('New', 'নতুন')}</Badge>}</span>
            </button>))}</div>
        )}
      </Card>
    </>
  );
}
