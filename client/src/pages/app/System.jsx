// System administration: settings, email & SMS logs with retry, audit log, backup/restore, monitoring.
import { useState } from 'react';
import Icon from '../../components/Icon';
import { Alert, Badge, Button, Card, Empty, ErrorState, Field, Input, Kpi, Modal, PageHeader, SearchBox, Select, Skeleton, Tabs, useConfirm, useDebounced, useFetch, useToast } from '../../components/ui';
import { api, downloadFile } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { fmtDateTime, fmtSize, timeAgo } from '../../lib/format';
import { isDesktop, openDataFolder } from '../../lib/desktop';

const MAIL = { sent: ['green', 'Accepted by SMTP server', 'SMTP সার্ভার গ্রহণ করেছে'], failed: ['red', 'Failed', 'ব্যর্থ'], logged: ['gray', 'Not sent — no SMTP', 'পাঠানো হয়নি — SMTP নেই'], queued: ['blue', 'Queued', 'অপেক্ষমাণ'] };
const SMS = { sent: ['green', 'Sent to gateway', 'গেটওয়েতে পাঠানো'], failed: ['red', 'Failed', 'ব্যর্থ'], not_configured: ['gray', 'Not sent — no gateway', 'পাঠানো হয়নি — গেটওয়ে নেই'], queued: ['blue', 'Queued', 'অপেক্ষমাণ'] };

function Settings() {
  const { t } = useLang();
  const toast = useToast();
  const { data, loading, reload } = useFetch(() => api('/admin/settings'), []);
  const [s, setS] = useState(null);
  const [testTo, setTestTo] = useState('');
  const cur = s || (data && data.settings);
  if (loading || !cur) return <Skeleton rows={4} />;
  const set = k => e => setS({ ...cur, [k]: e.target.value });
  const save = async () => { try { await api('/admin/settings', { method: 'PUT', body: cur }); toast.success(t('Settings saved', 'সেটিংস সংরক্ষিত')); setS(null); reload(true); } catch (e) { toast.error(e); } };
  const test = async () => { try { const r = await api('/admin/email/test', { method: 'POST', body: { to: testTo } }); r.status === 'sent' ? toast.success(t('Test email accepted by the SMTP server', 'টেস্ট ইমেইল SMTP সার্ভার গ্রহণ করেছে')) : toast.info(`${r.status}: ${r.error || ''}`); } catch (e) { toast.error(e); } };
  const H = (k, en, bn) => <Field label={t(en, bn)} hint={t('hours', 'ঘণ্টা')}><Input type="number" min="1" value={cur[k]} onChange={set(k)} /></Field>;
  return (
    <div className="stack-lg">
      <Card title={t('Deadlines (SLA) for each stage', 'প্রতিটি ধাপের সময়সীমা (SLA)')} icon="clock" subtitle={t('Late tasks get reminders every reminder interval and are escalated after one further SLA period.', 'দেরি হওয়া কাজে নির্দিষ্ট বিরতিতে রিমাইন্ডার যায় এবং আরও এক SLA সময় পর এস্কেলেট হয়।')}>
        <div className="grid-4">{H('sla_operator_hours', 'Document check / issue', 'কাগজ যাচাই / প্রদান')}{H('sla_secretary_hours', 'Secretary review', 'সচিবের পর্যালোচনা')}{H('sla_chairman_hours', 'Chairman approval', 'চেয়ারম্যানের অনুমোদন')}{H('reminder_interval_hours', 'Reminder interval', 'রিমাইন্ডারের বিরতি')}</div>
        <div className="grid-4">{H('sla_problem_urgent_hours', 'Problem — urgent', 'সমস্যা — জরুরি')}{H('sla_problem_high_hours', 'Problem — high', 'সমস্যা — উচ্চ')}{H('sla_problem_normal_hours', 'Problem — normal', 'সমস্যা — সাধারণ')}{H('sla_problem_low_hours', 'Problem — low', 'সমস্যা — নিম্ন')}</div>
      </Card>
      <Card title={t('Escalation & email', 'এস্কেলেশন ও ইমেইল')} icon="mail">
        <div className="grid-3">
          <Field label={t('Escalation email (e.g. Upazila office)', 'এস্কেলেশন ইমেইল (যেমন উপজেলা অফিস)')} optional><Input type="email" value={cur.escalation_email || ''} onChange={set('escalation_email')} /></Field>
          <Field label={t('Automatic email retries', 'স্বয়ংক্রিয় ইমেইল পুনঃচেষ্টা')}><Input type="number" min="1" max="20" value={cur.email_max_attempts} onChange={set('email_max_attempts')} /></Field>
          <Field label={t('Site name', 'সাইটের নাম')}><Input value={cur.site_name} onChange={set('site_name')} /></Field>
        </div>
        <Button icon="check" onClick={save}>{t('Save settings', 'সেটিংস সংরক্ষণ')}</Button>
      </Card>
      <Card title={t('Outgoing email (SMTP)', 'বহির্গামী ইমেইল (SMTP)')} icon="send">
        {data.smtp_configured ? <Alert tone="success">{t(`SMTP is configured. Sender: ${data.smtp_from}`, `SMTP কনফিগার করা আছে। প্রেরক: ${data.smtp_from}`)}</Alert> : <Alert tone="warning" title={t('SMTP is not configured', 'SMTP কনফিগার করা নেই')}>{t('Emails are saved to the outbox but not sent. Set SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM in the .env file and restart.', 'ইমেইল আউটবক্সে সংরক্ষিত হয় কিন্তু পাঠানো হয় না। .env ফাইলে SMTP_HOST, SMTP_USER, SMTP_PASS ও MAIL_FROM দিয়ে রিস্টার্ট করুন।')}</Alert>}
        <div className="row" style={{ marginTop: 14 }}><Input type="email" value={testTo} onChange={e => setTestTo(e.target.value)} placeholder="you@example.com" style={{ maxWidth: 300 }} aria-label="Test email" /><Button variant="outline" icon="send" onClick={test}>{t('Send test email', 'টেস্ট ইমেইল পাঠান')}</Button></div>
        <p className="hint" style={{ marginTop: 10 }}>{t('“Sent” means the SMTP server accepted the email. GramSheba cannot know whether it reached the inbox or was opened.', '“পাঠানো” মানে SMTP সার্ভার ইমেইল গ্রহণ করেছে। ইনবক্সে পৌঁছেছে বা খোলা হয়েছে কিনা গ্রামসেবা জানতে পারে না।')}</p>
      </Card>
    </div>
  );
}

function EmailLog() {
  const { t, lang, num } = useLang();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useFetch(() => api(`/admin/email-log?limit=200${status ? `&status=${status}` : ''}${dq ? `&q=${encodeURIComponent(dq)}` : ''}`), [status, dq]);
  const [view, setView] = useState(null);
  const retryAll = async () => { try { const r = await api('/admin/email/retry', { method: 'POST' }); toast.info(t(`Retried ${r.tried}, sent ${r.sent}`, `${num(r.tried)}টি পুনঃচেষ্টা, ${num(r.sent)}টি পাঠানো`)); reload(true); } catch (e) { toast.error(e); } };
  const retry = async m => { try { const r = await api(`/admin/email/${m.id}/retry`, { method: 'POST' }); toast.info(`${r.status}${r.error ? ': ' + r.error : ''}`); reload(true); } catch (e) { toast.error(e); } };
  return (
    <Card pad={false}>
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder={t('Recipient or subject', 'প্রাপক বা বিষয়')} />
        <Select value={status} onChange={e => setStatus(e.target.value)} placeholder={t('All statuses', 'সকল অবস্থা')} options={Object.entries(MAIL).map(([k, v]) => ({ value: k, label: lang === 'bn' ? v[2] : v[1] }))} />
        <Button variant="outline" icon="refresh" onClick={retryAll}>{t('Retry failed', 'ব্যর্থগুলো আবার পাঠান')}</Button>
      </div>
      {data && <div className="toolbar" style={{ gap: 8 }}>{Object.entries(data.counts).map(([k, n]) => <Badge key={k} tone={MAIL[k][0]} dot>{lang === 'bn' ? MAIL[k][2] : MAIL[k][1]}: {num(n)}</Badge>)}</div>}
      {loading && !data ? <Skeleton rows={5} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.rows.length ? <Empty icon="mail" title={t('No emails', 'কোনো ইমেইল নেই')} /> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>{t('Time', 'সময়')}</th><th>{t('To', 'প্রাপক')}</th><th>{t('Subject', 'বিষয়')}</th><th>{t('Status', 'অবস্থা')}</th><th>{t('Attempts', 'চেষ্টা')}</th><th /></tr></thead>
          <tbody>{data.rows.map(m => (
            <tr key={m.id}><td className="small nowrap">{fmtDateTime(m.created_at, lang)}</td><td className="small">{m.to_email}</td><td style={{ maxWidth: 360 }}>{m.subject}{m.error && <div className="small" style={{ color: 'var(--red)' }}>{m.error}</div>}</td>
              <td><Badge tone={MAIL[m.status][0]} dot>{lang === 'bn' ? MAIL[m.status][2] : MAIL[m.status][1]}</Badge></td><td>{num(m.attempts)}</td>
              <td className="acts"><Button size="sm" variant="ghost" icon="eye" onClick={() => setView(m)} aria-label={t('View', 'দেখুন')} />{m.status !== 'sent' && <Button size="sm" variant="outline" icon="refresh" onClick={() => retry(m)}>{t('Retry', 'আবার')}</Button>}</td></tr>))}</tbody>
        </table></div>
      )}
      <Modal open={Boolean(view)} onClose={() => setView(null)} title={view && view.subject} icon="mail" size="lg">
        {view && <><p className="small muted" style={{ marginBottom: 12 }}>{view.to_email} · {fmtDateTime(view.created_at, lang)} {view.message_id && <span className="mono">· {view.message_id}</span>}</p><pre style={{ whiteSpace: 'pre-wrap', background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 12, padding: 16, fontSize: 13.5, fontFamily: 'var(--mono)' }}>{view.body_text}</pre></>}
      </Modal>
    </Card>
  );
}

function SmsLog() {
  const { t, lang, num } = useLang();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => api('/admin/sms-log?limit=200'), []);
  const retry = async () => { try { const r = await api('/admin/sms/retry', { method: 'POST' }); toast.info(r.note || t(`Retried ${r.tried}, sent ${r.sent}`, `${num(r.tried)}টি পুনঃচেষ্টা, ${num(r.sent)}টি পাঠানো`)); reload(true); } catch (e) { toast.error(e); } };
  return (
    <Card pad={false}>
      <div className="toolbar">
        {data && !data.sms_configured && <Alert tone="warning">{t('No SMS gateway configured (SMS_API_URL). Messages are logged but not sent; demo OTP codes are shown on screen.', 'কোনো এসএমএস গেটওয়ে কনফিগার করা নেই (SMS_API_URL)। বার্তা লগ হয় কিন্তু পাঠানো হয় না; ডেমো ওটিপি স্ক্রিনে দেখানো হয়।')}</Alert>}
        <span className="spacer" /><Button variant="outline" icon="refresh" onClick={retry}>{t('Retry failed', 'ব্যর্থগুলো আবার পাঠান')}</Button>
      </div>
      {loading && !data ? <Skeleton rows={5} /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.rows.length ? <Empty icon="message" title={t('No SMS yet', 'এখনো কোনো এসএমএস নেই')} /> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>{t('Time', 'সময়')}</th><th>{t('Phone', 'ফোন')}</th><th>{t('Type', 'ধরন')}</th><th>{t('Message', 'বার্তা')}</th><th>{t('Status', 'অবস্থা')}</th></tr></thead>
          <tbody>{data.rows.map(m => <tr key={m.id}><td className="small nowrap">{fmtDateTime(m.created_at, lang)}</td><td className="mono small">{m.phone}</td><td><Badge>{m.kind}</Badge></td><td className="small" style={{ maxWidth: 420 }}>{m.kind === 'otp' ? m.message.replace(/\d{6}/, '••••••') : m.message}</td><td><Badge tone={SMS[m.status][0]} dot>{lang === 'bn' ? SMS[m.status][2] : SMS[m.status][1]}</Badge></td></tr>)}</tbody>
        </table></div>
      )}
    </Card>
  );
}

function Audit() {
  const { t, lang, num } = useLang();
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useFetch(() => api(`/admin/audit?limit=50&offset=${offset}${dq ? `&q=${encodeURIComponent(dq)}` : ''}`), [dq, offset]);
  return (
    <Card pad={false}>
      <div className="toolbar"><SearchBox value={q} onChange={v => { setQ(v); setOffset(0); }} placeholder={t('User, action, record, details', 'ব্যবহারকারী, কার্যক্রম, রেকর্ড, বিস্তারিত')} />{data && <span className="small faint">{num(data.total)} {t('entries', 'টি এন্ট্রি')}</span>}</div>
      {loading && !data ? <Skeleton rows={6} /> : error ? <ErrorState error={error} onRetry={reload} /> : (
        <>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>{t('Time', 'সময়')}</th><th>{t('User', 'ব্যবহারকারী')}</th><th>{t('Action', 'কার্যক্রম')}</th><th>{t('Record', 'রেকর্ড')}</th><th>{t('Details', 'বিস্তারিত')}</th><th>IP</th></tr></thead>
            <tbody>{data.rows.map(a => <tr key={a.id}><td className="small nowrap">{fmtDateTime(a.created_at, lang)}</td><td className="small">{a.user_name || '—'}</td><td><Badge tone={/fail|reject|delete|suspend|escalat/.test(a.action) ? 'red' : 'green'}>{a.action}</Badge></td><td className="mono small">{a.entity}{a.entity_id ? ` ${a.entity_id}` : ''}</td><td className="small faint" style={{ maxWidth: 320, overflowWrap: 'anywhere' }}>{a.details}</td><td className="mono small faint">{a.ip}</td></tr>)}</tbody>
          </table></div>
          <div className="pager"><span>{num(offset + 1)}–{num(offset + data.rows.length)} / {num(data.total)}</span><span className="row"><Button size="sm" variant="outline" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 50))}>{t('Previous', 'আগের')}</Button><Button size="sm" variant="outline" disabled={offset + 50 >= data.total} onClick={() => setOffset(offset + 50)}>{t('Next', 'পরের')}</Button></span></div>
        </>
      )}
    </Card>
  );
}

function Backups() {
  const { t, lang } = useLang();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, reload } = useFetch(() => api('/admin/backups'), []);
  const [busy, setBusy] = useState('');
  const create = async () => { setBusy('create'); try { const r = await api('/admin/backups', { method: 'POST' }); toast.success(t(`Backup created: ${r.name}`, `ব্যাকআপ তৈরি: ${r.name}`)); reload(true); } catch (e) { toast.error(e); } finally { setBusy(''); } };
  const restore = async (body, label) => {
    if (!(await confirm({ title: t('Restore this backup?', 'এই ব্যাকআপ রিস্টোর করবেন?'), danger: true, confirmText: t('Restore', 'রিস্টোর'), message: t(`All current data will be replaced by "${label}". A safety copy of the current database is saved first.`, `বর্তমান সব তথ্য "${label}" দিয়ে প্রতিস্থাপিত হবে। আগে বর্তমান ডাটাবেসের একটি নিরাপত্তা কপি সংরক্ষিত হবে।`) }))) return;
    setBusy('restore');
    try { const r = await api('/admin/restore', body instanceof FormData ? { method: 'POST', form: body } : { method: 'POST', body }); toast.success(t(`Restored. Safety copy: ${r.safety_copy}`, `রিস্টোর সম্পন্ন। নিরাপত্তা কপি: ${r.safety_copy}`)); reload(true); }
    catch (e) { toast.error(e); } finally { setBusy(''); }
  };
  if (loading || !data) return <Skeleton rows={4} />;
  return (
    <div className="stack-lg">
      <Card title={t('Backup & recovery', 'ব্যাকআপ ও পুনরুদ্ধার')} icon="database" subtitle={t(`Automatic daily backups; the newest ${data.keep} are kept in ${data.folder}`, `প্রতিদিন স্বয়ংক্রিয় ব্যাকআপ; সর্বশেষ ${data.keep}টি রাখা হয়: ${data.folder}`)}
        actions={<><Button icon="plus" loading={busy === 'create'} onClick={create}>{t('Create backup now', 'এখনই ব্যাকআপ')}</Button><Button variant="outline" icon="download" onClick={() => downloadFile('/admin/backup/current', `gramsheba-${new Date().toISOString().slice(0, 10)}.sqlite`)}>{t('Download current database', 'বর্তমান ডাটাবেস ডাউনলোড')}</Button>{isDesktop && <Button variant="ghost" icon="external" onClick={() => openDataFolder()}>{t('Open data folder', 'ডাটা ফোল্ডার খুলুন')}</Button>}</>}>
        <label className="btn btn-outline"><Icon name="upload" size={17} /><span>{t('Restore from a file…', 'ফাইল থেকে রিস্টোর…')}</span><input type="file" accept=".sqlite,.db" hidden onChange={e => { const f = e.target.files[0]; if (f) { const fd = new FormData(); fd.append('file', f); restore(fd, f.name); } e.target.value = ''; }} /></label>
      </Card>
      <Card pad={false}>
        {!data.backups.length ? <Empty icon="database" title={t('No backups yet', 'এখনো কোনো ব্যাকআপ নেই')} /> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>{t('Backup', 'ব্যাকআপ')}</th><th>{t('Created', 'তৈরি')}</th><th>{t('Size', 'আকার')}</th><th /></tr></thead>
            <tbody>{data.backups.map(b => <tr key={b.name}><td className="mono small">{b.name}</td><td className="small">{fmtDateTime(b.created_at, lang)} <span className="faint">({timeAgo(b.created_at, lang)})</span></td><td className="small">{fmtSize(b.size)}</td>
              <td className="acts"><Button size="sm" variant="outline" icon="download" onClick={() => downloadFile(`/admin/backups/${encodeURIComponent(b.name)}/download`, b.name)}>{t('Download', 'ডাউনলোড')}</Button><Button size="sm" variant="danger-soft" icon="refresh" loading={busy === 'restore'} onClick={() => restore({ name: b.name }, b.name)}>{t('Restore', 'রিস্টোর')}</Button></td></tr>)}</tbody></table></div>
        )}
      </Card>
    </div>
  );
}

function Monitor() {
  const { t, lang, num } = useLang();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => api('/admin/monitor'), []);
  const run = async () => { try { const r = await api('/admin/jobs/run', { method: 'POST' }); toast.success(t(`Jobs done: ${r.expiredNotices} notices expired, ${r.reminded} reminders, ${r.escalated} escalations`, `কাজ সম্পন্ন: ${num(r.expiredNotices)} নোটিশ মেয়াদোত্তীর্ণ, ${num(r.reminded)} রিমাইন্ডার, ${num(r.escalated)} এস্কেলেশন`)); reload(true); } catch (e) { toast.error(e); } };
  if (loading && !data) return <Skeleton rows={4} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const up = data.uptime_seconds; const upText = up > 86400 ? `${Math.floor(up / 86400)}d ${Math.floor((up % 86400) / 3600)}h` : up > 3600 ? `${Math.floor(up / 3600)}h ${Math.floor((up % 3600) / 60)}m` : `${Math.floor(up / 60)}m`;
  const jobName = { expireNotices: t('Notice expiry', 'নোটিশের মেয়াদ'), remindAndEscalate: t('Reminders & escalation', 'রিমাইন্ডার ও এস্কেলেশন'), retryEmails: t('Email retry', 'ইমেইল পুনঃচেষ্টা'), dailyBackup: t('Daily backup', 'দৈনিক ব্যাকআপ') };
  return (
    <div className="stack-lg">
      <div className="kpis">
        <Kpi icon="activity" tone="green" label={t('Uptime', 'চালু আছে')} value={upText} />
        <Kpi icon="database" tone="blue" label={t('Database', 'ডাটাবেস')} value={fmtSize(data.db_size)} hint={t(`saved ${timeAgo(data.db.lastSaveAt, 'en')}`, `সংরক্ষিত ${timeAgo(data.db.lastSaveAt, 'bn')}`)} />
        <Kpi icon="upload" tone="amber" label={t('Uploaded files', 'আপলোড ফাইল')} value={fmtSize(data.uploads_bytes)} />
        <Kpi icon="monitor" tone="violet" label={t('Memory', 'মেমরি')} value={`${num(data.memory_mb)} MB`} />
      </div>
      <div className="cols-2">
        <Card title={t('Environment', 'পরিবেশ')} icon="monitor">
          <dl className="kv"><dt>{t('Version', 'ভার্সন')}</dt><dd>GramSheba {data.version}</dd><dt>Node.js</dt><dd>{data.node}</dd>{data.electron && <><dt>Electron</dt><dd>{data.electron}</dd></>}<dt>{t('Platform', 'প্ল্যাটফর্ম')}</dt><dd>{data.platform}</dd><dt>{t('Data folder', 'ডাটা ফোল্ডার')}</dt><dd className="mono small">{data.data_dir}</dd>
            <dt>{t('Database engine', 'ডাটাবেস ইঞ্জিন')}</dt><dd>SQLite (sql.js / WebAssembly) · {num(data.db.saves)} {t('saves', 'বার সংরক্ষণ')}{data.db.lastError && <Badge tone="red">{data.db.lastError}</Badge>}</dd>
            <dt>Email</dt><dd>{data.smtp_configured ? <Badge tone="green" dot>SMTP</Badge> : <Badge tone="amber" dot>{t('Outbox only', 'শুধু আউটবক্স')}</Badge>}</dd><dt>SMS</dt><dd>{data.sms_configured ? <Badge tone="green" dot>{t('Gateway', 'গেটওয়ে')}</Badge> : <Badge tone="amber" dot>{t('Not configured', 'কনফিগার নেই')}</Badge>}</dd></dl>
        </Card>
        <Card title={t('Background jobs', 'ব্যাকগ্রাউন্ড কাজ')} icon="refresh" actions={<Button size="sm" icon="refresh" onClick={run}>{t('Run all now', 'এখনই চালান')}</Button>}>
          <dl className="kv">{Object.entries(jobName).map(([k, l]) => [<dt key={k}>{l}</dt>, <dd key={k + 'v'}>{data.jobs[k] ? timeAgo(data.jobs[k], lang) : '—'}</dd>])}</dl>
        </Card>
        <Card title={t('Records', 'রেকর্ড')} icon="layers" className="full">
          <div className="grid-4">{Object.entries(data.tables).map(([k, v]) => <div key={k} style={{ padding: '8px 0' }}><div className="small faint">{k}</div><b style={{ fontSize: 20 }}>{num(v)}</b></div>)}</div>
        </Card>
      </div>
    </div>
  );
}

export default function System() {
  const { t } = useLang();
  const [tab, setTab] = useState('monitor');
  const tabs = [{ value: 'monitor', label: t('Monitoring', 'পর্যবেক্ষণ'), icon: 'monitor' }, { value: 'settings', label: t('Settings', 'সেটিংস'), icon: 'settings' }, { value: 'email', label: t('Email log', 'ইমেইল লগ'), icon: 'mail' }, { value: 'sms', label: t('SMS log', 'এসএমএস লগ'), icon: 'message' }, { value: 'audit', label: t('Audit log', 'অডিট লগ'), icon: 'activity' }, { value: 'backup', label: t('Backup & restore', 'ব্যাকআপ ও রিস্টোর'), icon: 'database' }];
  return (
    <>
      <PageHeader icon="settings" title={t('System', 'সিস্টেম')} subtitle={t('Settings, delivery logs, audit trail, backups and health.', 'সেটিংস, ডেলিভারি লগ, অডিট, ব্যাকআপ ও সিস্টেমের অবস্থা।')} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {{ monitor: <Monitor />, settings: <Settings />, email: <EmailLog />, sms: <SmsLog />, audit: <Audit />, backup: <Backups /> }[tab]}
    </>
  );
}
