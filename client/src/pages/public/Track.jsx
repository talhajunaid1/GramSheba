// Public tracking for applications (APP-…) and Union problems (PRB-…). No personal data is shown.
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import PublicHero from '../../components/PublicHero';
import { LocationLine } from '../../components/LocationPicker';
import { ProblemCard } from '../../components/shared';
import { Timeline } from '../../components/shared';
import { Alert, Button, Card, Spinner, StatusBadge } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useLabels } from '../../lib/config';
import { fmtDateTime } from '../../lib/format';

export default function Track() {
  const [params] = useSearchParams();
  const { code: pathCode } = useParams();
  const id = (params.get('id') || pathCode || '').toUpperCase();
  const nav = useNavigate();
  const { t, lang, digits } = useLang();
  const L = useLabels();
  const [code, setCode] = useState(id);
  const [state, setState] = useState({ loading: false, data: null, error: null });
  useEffect(() => {
    setCode(id);
    if (!id) { setState({ loading: false, data: null, error: null }); return; }
    setState({ loading: true });
    const path = id.startsWith('PRB') ? `/problems/public/${encodeURIComponent(id)}` : `/track/${encodeURIComponent(id)}`;
    api(path).then(data => setState({ loading: false, data: id.startsWith('PRB') ? { type: 'problem', ...data } : data })).catch(error => setState({ loading: false, error }));
  }, [id]);
  const d = state.data;
  return (
    <>
      <PublicHero icon="search" title={t('Track an application or problem', 'আবেদন বা সমস্যা ট্র্যাক করুন')} subtitle={t('Enter the tracking ID you received by SMS (APP-… for applications, PRB-… for Union problems).', 'এসএমএসে পাওয়া ট্র্যাকিং আইডি লিখুন (আবেদনের জন্য APP-…, এলাকার সমস্যার জন্য PRB-…)।')} />
      <div className="wrap public-body narrow">
        <form className="card" onSubmit={e => { e.preventDefault(); if (code.trim()) nav(`/track?id=${encodeURIComponent(code.trim().toUpperCase())}`); }}>
          <div className="card-body track-form">
            <div className="search-box"><Icon name="search" size={17} /><input className="input mono" value={code} onChange={e => setCode(e.target.value)} placeholder="APP-2026-000002 / PRB-2026-00001" aria-label={t('Tracking ID', 'ট্র্যাকিং আইডি')} /></div>
            <Button type="submit" iconRight="arrowRight">{t('Track', 'ট্র্যাক')}</Button>
          </div>
        </form>
        <div style={{ marginTop: 22 }}>
          {state.loading && <Spinner />}
          {state.error && <Alert tone="error">{state.error.text(lang)}</Alert>}
          {d && d.type === 'problem' && (
            <div className="stack">
              <ProblemCard p={d.problem} />
              <Card title={t('Official updates', 'দাপ্তরিক আপডেট')} icon="history">
                <ol className="timeline">{d.updates.map((u, i) => (
                  <li key={u.id} className={i === d.updates.length - 1 ? 'is-last' : ''}><span className="tl-dot"><Icon name="wrench" size={13} /></span>
                    <div className="tl-body"><div className="tl-head"><b>{digits(u.progress)}%</b><StatusBadge status={u.status} kind="problem" /></div>
                      <div className="tl-meta"><span><Icon name="clock" size={12} />{fmtDateTime(u.created_at, lang)}</span><span><Icon name="user" size={12} />{u.actor_name}{u.actor_role && !['guest', 'citizen'].includes(u.actor_role) ? ` · ${L.role(u.actor_role)}` : ''}</span></div>
                      <p className="tl-note">{u.remark}</p></div></li>))}</ol>
              </Card>
            </div>
          )}
          {d && d.type === 'application' && (
            <Card title={`${L.service(d.application.service)} — ${d.application.tracking_no}`} icon="file" actions={<StatusBadge status={d.application.status} />}>
              <p className="muted small" style={{ marginBottom: 18 }}><Icon name="pin" size={13} /> <LocationLine loc={d.location} short /></p>
              <Timeline events={d.events} publicView />
              <p className="hint" style={{ marginTop: 18 }}>{t('Log in to see full details, documents and remarks.', 'সম্পূর্ণ তথ্য, কাগজপত্র ও মন্তব্য দেখতে লগইন করুন।')}</p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
