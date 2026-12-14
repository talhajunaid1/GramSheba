// Role-based dashboards. All numbers come from /api/dashboard (live database queries).
import { Link } from 'react-router-dom';
import Icon, { SERVICE_ICON } from '../../components/Icon';
import { Avatar } from '../../components/Layouts';
import { BarChart, StatusBreakdown } from '../../components/shared';
import { Badge, Card, Empty, ErrorState, Kpi, LinkButton, OverdueBadge, Progress, Skeleton, StatusBadge, useFetch } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useLabels } from '../../lib/config';
import { fmtDate, fmtDateTime, fmtMoney, fmtSize, timeAgo } from '../../lib/format';

function Welcome({ title, subtitle, actions }) {
  const { user } = useAuth();
  const L = useLabels();
  const { pick, t } = useLang();
  return (
    <div className="welcome">
      <Avatar user={user} size={58} />
      <div className="welcome-text">
        <h1>{title}</h1>
        <p><span className="role-chip"><Icon name="user" size={13} />{L.role(user.role)}</span>
          {user.location ? <span>{pick(user.location.union_name, user.location.union_bn)} {t('Union', 'ইউনিয়ন')}, {pick(user.location.upazila_name, user.location.upazila_bn)}, {pick(user.location.district_name, user.location.district_bn)}</span> : <span>{t('Nationwide administration', 'জাতীয় পর্যায়ের প্রশাসন')}</span>}
          {subtitle && <span>· {subtitle}</span>}</p>
      </div>
      {actions && <div className="welcome-actions">{actions}</div>}
    </div>
  );
}

// Due-date text for tasks: "due in 5h" or "12h overdue".
export function DueText({ due, overdue }) {
  const { t, lang, digits } = useLang();
  if (!due) return null;
  const h = Math.round((new Date(due) - Date.now()) / 3600e3);
  if (overdue || h < 0) return <span className="badge tone-red no-dot"><Icon name="clock" size={12} />{t(`${Math.abs(h)}h overdue`, `${digits(Math.abs(h))} ঘণ্টা দেরি`)}</span>;
  return <span className="small faint" title={fmtDateTime(due, lang)}>{h < 48 ? t(`due in ${h}h`, `${digits(h)} ঘণ্টা বাকি`) : t(`due ${fmtDate(due, lang)}`, `শেষ সময় ${fmtDate(due, lang)}`)}</span>;
}

function TaskList({ rows, empty }) {
  const L = useLabels();
  const { t } = useLang();
  if (!rows || !rows.length) return <Empty icon="checkCircle" title={empty || t('Nothing pending', 'কিছু বাকি নেই')} />;
  return (
    <div className="task-list">
      {rows.map(a => (
        <Link key={a.id} to={`/app/applications/${a.id}`} className="task">
          <span className={`kpi-icon ${a.overdue ? 'tone-red' : 'tone-green'}`}><Icon name={SERVICE_ICON[a.service] || 'file'} size={17} /></span>
          <span className="task-body"><b>{a.applicant_name} — {L.service(a.service)}</b><small className="mono">{a.tracking_no}</small></span>
          <span className="task-right"><StatusBadge status={a.status} /><DueText due={a.due_at} overdue={a.overdue} /></span>
        </Link>
      ))}
    </div>
  );
}
function ProblemTasks({ rows }) {
  const L = useLabels(); const { t, digits } = useLang();
  if (!rows || !rows.length) return <Empty icon="checkCircle" title={t('No open problems', 'কোনো চলমান সমস্যা নেই')} />;
  return (
    <div className="task-list">
      {rows.map(p => (
        <Link key={p.id} to={`/app/problems/${p.id}`} className="task">
          <span className={`kpi-icon ${p.overdue ? 'tone-red' : p.priority === 'urgent' ? 'tone-orange' : 'tone-amber'}`}><Icon name="megaphone" size={17} /></span>
          <span className="task-body"><b>{p.title}</b><small><span className="mono">{p.tracking_no}</span> · {t('Ward', 'ওয়ার্ড')} {digits(p.ward_no)} · {digits(p.progress)}%</small></span>
          <span className="task-right"><StatusBadge status={p.status} kind="problem" />{p.overdue ? <OverdueBadge show /> : p.priority === 'urgent' ? <Badge tone="red">{t('Urgent', 'জরুরি')}</Badge> : null}</span>
        </Link>
      ))}
    </div>
  );
}
// Human-readable audit actions.
export function actionText(action, t) {
  const M = {
    'auth.login': t('signed in', 'লগইন করেছেন'), 'auth.login_failed': t('failed sign-in attempt', 'ব্যর্থ লগইন চেষ্টা'), 'auth.register': t('registered an account', 'অ্যাকাউন্ট নিবন্ধন করেছেন'), 'auth.password_reset': t('reset the password', 'পাসওয়ার্ড রিসেট করেছেন'),
    'application.create': t('created application', 'আবেদন তৈরি করেছেন'), 'application.submit': t('submitted application', 'আবেদন জমা দিয়েছেন'), 'application.resubmit': t('resubmitted application', 'আবেদন পুনরায় জমা দিয়েছেন'),
    'application.check': t('checked documents of', 'কাগজ যাচাই করেছেন'), 'application.review': t('started review of', 'পর্যালোচনা শুরু করেছেন'), 'application.verify': t('verified application', 'আবেদন যাচাই করেছেন'),
    'application.approve': t('approved application', 'আবেদন অনুমোদন করেছেন'), 'application.reject': t('rejected application', 'আবেদন প্রত্যাখ্যান করেছেন'), 'application.return': t('returned for correction', 'সংশোধনের জন্য ফেরত দিয়েছেন'),
    'application.complete': t('issued the certificate of', 'সনদ প্রদান করেছেন'), 'application.escalated': t('escalated overdue application', 'সময় পেরোনো আবেদন এস্কেলেট করেছে'), 'application.assign': t('assigned application', 'আবেদন বরাদ্দ করেছেন'),
    'application.documents_upload': t('uploaded documents to', 'কাগজ আপলোড করেছেন'), 'problem.report': t('reported problem', 'সমস্যা রিপোর্ট করেছেন'), 'problem.update': t('updated problem', 'সমস্যা হালনাগাদ করেছেন'), 'problem.escalated': t('escalated overdue problem', 'সময় পেরোনো সমস্যা এস্কেলেট করেছে'),
    'verification.submit': t('submitted NID for verification', 'এনআইডি যাচাইয়ে জমা দিয়েছেন'), 'verification.verified': t('verified a citizen’s identity', 'নাগরিকের পরিচয় যাচাই করেছেন'), 'verification.rejected': t('rejected an identity verification', 'পরিচয় যাচাই প্রত্যাখ্যান করেছেন'),
    'notice.publish': t('published a notice', 'নোটিশ প্রকাশ করেছেন'), 'notice.expired': t('notice expired automatically', 'নোটিশের মেয়াদ স্বয়ংক্রিয়ভাবে শেষ'), 'notice.archive': t('archived a notice', 'নোটিশ আর্কাইভ করেছেন'),
    'payment.cash_recorded': t('recorded a cash tax payment', 'নগদ ট্যাক্স পরিশোধ রেকর্ড করেছেন'), 'holding.create': t('registered holding', 'হোল্ডিং নিবন্ধন করেছেন'), 'user.create': t('created a user account', 'ব্যবহারকারী অ্যাকাউন্ট তৈরি করেছেন'),
    'profile.update': t('updated the profile', 'প্রোফাইল হালনাগাদ করেছেন'), 'backup.create': t('created a backup', 'ব্যাকআপ তৈরি করেছেন'), 'backup.restore': t('restored a backup', 'ব্যাকআপ রিস্টোর করেছেন'), 'system.seed_demo': t('created demo data', 'ডেমো ডাটা তৈরি করেছে')
  };
  return M[action] || action.replace(/[._]/g, ' ');
}
function Activity({ rows }) {
  const { lang, t } = useLang();
  if (!rows || !rows.length) return <Empty icon="activity" title={t('No activity yet', 'এখনো কোনো কার্যক্রম নেই')} />;
  return <ul className="activity">{rows.map(a => <li key={a.id}><span className="a-dot" style={/fail|escalat|reject/.test(a.action) ? { background: 'var(--red)' } : undefined} /><div><b>{a.user_name || t('System', 'সিস্টেম')}</b> <span className="muted">{actionText(a.action, t)}</span> {a.entity_id && !/^(auth|profile|user)\./.test(a.action) && /[A-Z]/.test(a.entity_id) && <span className="mono small">{a.entity_id}</span>}<small>{timeAgo(a.created_at, lang)}</small></div></li>)}</ul>;
}
function Charts({ d }) {
  const { t } = useLang();
  return (
    <>
      <Card title={t('Applications — last 6 months', 'আবেদন — গত ৬ মাস')} icon="trending">
        <BarChart data={d.monthly} />
        <div className="chart-legend"><span><i style={{ background: 'var(--g-200)' }} />{t('Submitted', 'জমা')}</span><span><i style={{ background: 'var(--g-600)' }} />{t('Approved', 'অনুমোদিত')}</span></div>
      </Card>
      <Card title={t('Applications by status', 'অবস্থা অনুযায়ী আবেদন')} icon="layers"><StatusBreakdown byStatus={d.by_status} /></Card>
    </>
  );
}

function CitizenDash({ d }) {
  const { t, num, lang, pick } = useLang();
  const { user } = useAuth();
  const L = useLabels();
  const k = d.kpis;
  const pendingText = p => ({
    verification: [p.status === 'pending' ? t('Identity verification in progress', 'পরিচয় যাচাই চলছে') : p.status === 'rejected' ? t('Identity verification was not accepted — resubmit', 'পরিচয় যাচাই গ্রহণ হয়নি — আবার জমা দিন') : t('Verify your identity (NID) to submit applications', 'আবেদন জমা দিতে পরিচয় (এনআইডি) যাচাই করুন'), 'idcard', p.status === 'pending' ? 'amber' : 'red'],
    returned: [`${t('Correction needed', 'সংশোধন প্রয়োজন')}: ${L.service(p.service)} (${p.tracking_no})`, 'refresh', 'orange'],
    draft: [`${t('Draft not submitted', 'খসড়া জমা হয়নি')}: ${L.service(p.service)}`, 'edit', 'gray'],
    tax: [t(`${p.count} unpaid holding tax bill(s): ${fmtMoney(p.amount, 'en')}`, `${num(p.count)}টি অপরিশোধিত হোল্ডিং ট্যাক্স বিল: ${fmtMoney(p.amount, 'bn')}`), 'receipt', 'gold'],
    certificate: [`${t('Certificate ready', 'সনদ প্রস্তুত')}: ${L.service(p.service)}`, 'award', 'green']
  }[p.type]);
  return (
    <>
      <Welcome title={t(`Welcome, ${user.name}`, `স্বাগতম, ${user.name_bn || user.name}`)} actions={<><LinkButton to="/app/applications/new" variant="gold" icon="plus">{t('New application', 'নতুন আবেদন')}</LinkButton><LinkButton to="/problems" variant="glass" icon="megaphone">{t('Report a problem', 'সমস্যা জানান')}</LinkButton></>} />
      <div className="kpis">
        <Kpi icon="file" tone="blue" label={t('My applications', 'আমার আবেদন')} value={num(k.applications)} to="/app/applications" />
        <Kpi icon="clock" tone="amber" label={t('In process', 'প্রক্রিয়াধীন')} value={num(k.in_process)} to="/app/applications" />
        <Kpi icon="award" tone="green" label={t('Certificates', 'সনদ')} value={num(k.certificates)} to="/app/applications?status=approved,completed" />
        <Kpi icon="receipt" tone="gold" label={t('Tax due', 'বকেয়া ট্যাক্স')} value={fmtMoney(k.unpaid_amount, lang)} to="/app/tax" />
        <Kpi icon="megaphone" tone="teal" label={t('My open problems', 'আমার চলমান সমস্যা')} value={num(k.problems_open)} to="/app/problems" />
      </div>
      <div className="dash-grid">
        <Card title={t('Pending actions', 'আপনার করণীয়')} icon="bell" pad={false} subtitle={d.pending.length ? t('Things that need your attention', 'যেগুলোতে আপনার মনোযোগ প্রয়োজন') : undefined}>
          {!d.pending.length ? <Empty icon="checkCircle" title={t('You are all caught up', 'আপনার কোনো কাজ বাকি নেই')} /> : d.pending.map((p, i) => {
            const [text, icon, tone] = pendingText(p);
            return <Link key={i} to={p.link} className="pending-item"><span className={`kpi-icon tone-${tone}`} style={{ width: 38, height: 38 }}><Icon name={icon} size={17} /></span><span style={{ flex: 1 }}>{text}</span><Icon name="chevronRight" size={16} /></Link>;
          })}
        </Card>
        <Card title={t('Recent applications', 'সাম্প্রতিক আবেদন')} icon="file" pad={false} actions={<Link className="small" to="/app/applications">{t('View all', 'সব দেখুন')}</Link>}>
          <TaskList rows={d.recent_applications} empty={t('No applications yet', 'এখনো কোনো আবেদন নেই')} />
        </Card>
        <Card title={t('Notices for you', 'আপনার জন্য নোটিশ')} icon="bell" actions={<Link className="small" to="/notices">{t('All notices', 'সব নোটিশ')}</Link>}>
          {!d.notices.length ? <p className="muted small">{t('No active notices.', 'কোনো সক্রিয় নোটিশ নেই।')}</p> : <ul className="stack" style={{ gap: 12 }}>{d.notices.map(n => <li key={n.id}><b style={{ fontSize: 14 }}>{n.title}</b> {n.scope === 'national' && <Badge tone="blue">{t('National', 'জাতীয়')}</Badge>}<p className="small muted" style={{ marginTop: 2 }}>{n.body.slice(0, 140)}{n.body.length > 140 ? '…' : ''}</p></li>)}</ul>}
        </Card>
        <Card title={t('Latest notifications', 'সাম্প্রতিক নোটিফিকেশন')} icon="bell" pad={false} actions={<Link className="small" to="/app/notifications">{t('View all', 'সব দেখুন')}</Link>}>
          {!d.recent_notifications.length ? <Empty icon="bell" title={t('No notifications', 'কোনো নোটিফিকেশন নেই')} /> : <ul className="activity">{d.recent_notifications.map(n => <li key={n.id}><span className="a-dot" style={{ background: n.read_at ? 'var(--line-2)' : n.priority === 'high' ? 'var(--red)' : 'var(--g-500)' }} /><div><Link to={n.link || '/app/notifications'} style={{ color: 'var(--ink)', fontWeight: 600 }}>{n.title}</Link><small>{timeAgo(n.created_at, lang)}</small></div></li>)}</ul>}
        </Card>
      </div>
      {user.location && <p className="hint" style={{ marginTop: 18 }}><Icon name="pin" size={13} /> {pick(user.location.union_name, user.location.union_bn)}, {pick(user.location.upazila_name, user.location.upazila_bn)}, {pick(user.location.district_name, user.location.district_bn)}</p>}
    </>
  );
}

function OperatorDash({ d }) {
  const { t, num } = useLang();
  const k = d.kpis;
  return (
    <>
      <Welcome title={t('Data entry & document checking', 'ডাটা এন্ট্রি ও কাগজপত্র যাচাই')} actions={<><LinkButton to="/app/citizens?new=1" variant="gold" icon="user">{t('Register a citizen', 'নাগরিক নিবন্ধন')}</LinkButton><LinkButton to="/app/applications/new" variant="glass" icon="plus">{t('Prepare application', 'আবেদন প্রস্তুত')}</LinkButton></>} />
      <div className="kpis">
        <Kpi icon="clip" tone="blue" label={t('New — documents to check', 'নতুন — কাগজ যাচাই বাকি')} value={num(k.to_check)} to="/app/applications?status=submitted" />
        <Kpi icon="user" tone="violet" label={t('Assigned to me', 'আমাকে বরাদ্দ')} value={num(k.assigned_to_me)} to="/app/applications?assigned=me" />
        <Kpi icon="award" tone="green" label={t('Certificates to issue', 'প্রদানযোগ্য সনদ')} value={num(k.to_issue)} to="/app/applications?status=approved" />
        <Kpi icon="idcard" tone="amber" label={t('NID checks pending', 'এনআইডি যাচাই বাকি')} value={num(k.verifications_pending)} to="/app/verifications" />
        <Kpi icon="alert" tone="red" label={t('Overdue', 'সময় পেরোনো')} value={num(k.overdue)} to="/app/applications?overdue=1" />
      </div>
      <div className="dash-grid">
        <Card title={t('Assigned to me', 'আমাকে বরাদ্দকৃত')} icon="user" pad={false}><TaskList rows={d.assigned} empty={t('No assigned records', 'কোনো বরাদ্দকৃত রেকর্ড নেই')} /></Card>
        <Card title={t('Union tasks: check documents & issue certificates', 'ইউনিয়নের কাজ: কাগজ যাচাই ও সনদ প্রদান')} icon="clip" pad={false}><TaskList rows={d.tasks} /></Card>
        <Card title={t('Registry', 'রেজিস্টার')} icon="database">
          <dl className="kv"><dt>{t('Holdings registered', 'নিবন্ধিত হোল্ডিং')}</dt><dd>{num(k.holdings)}</dd><dt>{t('Villages', 'গ্রাম')}</dt><dd>{num(k.villages)} <Link className="small" to="/app/locations">{t('Manage', 'ব্যবস্থাপনা')}</Link></dd></dl>
        </Card>
        <Card title={t('Recent activity in your Union', 'আপনার ইউনিয়নের সাম্প্রতিক কার্যক্রম')} icon="activity" pad={false}><Activity rows={d.recent_activity} /></Card>
      </div>
    </>
  );
}

function SecretaryDash({ d }) {
  const { t, num } = useLang();
  const k = d.kpis;
  return (
    <>
      <Welcome title={t('UP Secretary workspace', 'ইউপি সচিবের কর্মক্ষেত্র')} actions={<><LinkButton to="/app/applications?status=submitted,pending_verification,under_review" variant="gold" icon="checkCircle">{t('Review queue', 'যাচাইয়ের তালিকা')}</LinkButton><LinkButton to="/app/notices" variant="glass" icon="bell">{t('Publish notice', 'নোটিশ প্রকাশ')}</LinkButton></>} />
      <div className="kpis">
        <Kpi icon="inbox" tone="blue" label={t('Waiting for review', 'যাচাইয়ের অপেক্ষায়')} value={num(k.to_review)} to="/app/applications?status=submitted,pending_verification" />
        <Kpi icon="search" tone="amber" label={t('Under review', 'পর্যালোচনাধীন')} value={num(k.under_review)} to="/app/applications?status=under_review" />
        <Kpi icon="refresh" tone="orange" label={t('Returned to citizens', 'নাগরিকের কাছে ফেরত')} value={num(k.returned)} to="/app/applications?status=returned" />
        <Kpi icon="award" tone="violet" label={t('With the Chairman', 'চেয়ারম্যানের কাছে')} value={num(k.awaiting_chairman)} to="/app/applications?status=awaiting_chairman" />
        <Kpi icon="idcard" tone="teal" label={t('NID verifications', 'এনআইডি যাচাই')} value={num(k.verifications_pending)} to="/app/verifications" />
        <Kpi icon="megaphone" tone="gold" label={t('Open problems', 'চলমান সমস্যা')} value={num(k.problems_open)} to="/app/problems?open=1" />
        <Kpi icon="alert" tone="red" label={t('Overdue tasks', 'সময় পেরোনো কাজ')} value={num(k.overdue)} to="/app/applications?overdue=1" />
        <Kpi icon="users" tone="green" label={t('Registered citizens', 'নিবন্ধিত নাগরিক')} value={num(k.citizens)} to="/app/citizens" />
      </div>
      <div className="dash-grid">
        <Card title={t('My official tasks', 'আমার দাপ্তরিক কাজ')} icon="checkCircle" pad={false} subtitle={t('Overdue items first', 'সময় পেরোনো কাজ আগে')}><TaskList rows={d.tasks} /></Card>
        <Card title={t('Overdue Union problems', 'সময় পেরোনো এলাকার সমস্যা')} icon="alert" pad={false}><ProblemTasks rows={d.overdue.problems} /></Card>
        <Charts d={d} />
        <Card title={t('Returned for correction', 'সংশোধনের জন্য ফেরত')} icon="refresh" pad={false}><TaskList rows={d.returned} empty={t('No returned applications', 'কোনো ফেরত আবেদন নেই')} /></Card>
        <Card title={t('Recent activity', 'সাম্প্রতিক কার্যক্রম')} icon="activity" pad={false}><Activity rows={d.recent_activity} /></Card>
      </div>
    </>
  );
}

function ChairmanDash({ d }) {
  const { t, num, lang } = useLang();
  const L = useLabels();
  const k = d.kpis; const ns = d.notification_status;
  const mailTone = { sent: 'green', failed: 'red', logged: 'gray', queued: 'blue' };
  const mailText = { sent: t('Accepted by mail server', 'মেইল সার্ভার গ্রহণ করেছে'), failed: t('Failed', 'ব্যর্থ'), logged: t('Not sent (no SMTP)', 'পাঠানো হয়নি (SMTP নেই)'), queued: t('Queued', 'অপেক্ষমাণ') };
  return (
    <>
      <Welcome title={t('UP Chairman dashboard', 'ইউপি চেয়ারম্যানের ড্যাশবোর্ড')} actions={<LinkButton to="/app/applications?status=awaiting_chairman" variant="gold" icon="award">{t(`Approve applications (${k.awaiting_approval})`, `আবেদন অনুমোদন (${num(k.awaiting_approval)})`)}</LinkButton>} />
      <div className="kpis">
        <Kpi icon="award" tone="violet" label={t('Awaiting my approval', 'আমার অনুমোদনের অপেক্ষায়')} value={num(k.awaiting_approval)} to="/app/applications?status=awaiting_chairman" />
        <Kpi icon="megaphone" tone="amber" label={t('Pending grievances', 'চলমান অভিযোগ')} value={num(k.problems_open)} to="/app/problems?open=1" />
        <Kpi icon="flag" tone="orange" label={t('Urgent issues', 'জরুরি বিষয়')} value={num(k.urgent)} to="/app/problems?open=1&priority=urgent" />
        <Kpi icon="alert" tone="red" label={t('Overdue tasks', 'সময় পেরোনো কাজ')} value={num(k.overdue)} to="/app/applications?overdue=1" />
        <Kpi icon="checkCircle" tone="green" label={t('Approved so far', 'এ পর্যন্ত অনুমোদিত')} value={num(k.approved_total)} />
      </div>
      <div className="dash-grid">
        <Card title={t('Applications awaiting approval', 'অনুমোদনের অপেক্ষায় আবেদন')} icon="award" pad={false} subtitle={t('These stay here until you act — no email needs to be opened.', 'আপনি সিদ্ধান্ত না নেওয়া পর্যন্ত এগুলো এখানে থাকবে — ইমেইল খোলার প্রয়োজন নেই।')}><TaskList rows={d.awaiting} empty={t('No applications waiting', 'কোনো আবেদন অপেক্ষমাণ নেই')} /></Card>
        <Card title={t('Pending grievances (by priority)', 'চলমান অভিযোগ (অগ্রাধিকার অনুযায়ী)')} icon="megaphone" pad={false}><ProblemTasks rows={d.pending_problems} /></Card>
        <Card title={t('Overdue tasks in my Union', 'আমার ইউনিয়নে সময় পেরোনো কাজ')} icon="alert" pad={false}>
          {!d.overdue.applications.length && !d.overdue.problems.length ? <Empty icon="checkCircle" title={t('Nothing overdue', 'কোনো কাজ দেরি হয়নি')} /> : <><TaskList rows={d.overdue.applications} empty=" " /><ProblemTasks rows={d.overdue.problems} /></>}
        </Card>
        <Card title={t('Notification status', 'নোটিফিকেশনের অবস্থা')} icon="mail">
          <p className="small muted" style={{ marginBottom: 12 }}>{ns.email ? t(`Emails to ${ns.email}. GramSheba records whether the mail server accepted an email; it does not track delivery or whether it was opened.`, `${ns.email}-এ ইমেইল। মেইল সার্ভার ইমেইল গ্রহণ করেছে কিনা গ্রামসেবা তা রেকর্ড করে; ইনবক্সে পৌঁছানো বা খোলা হয়েছে কিনা তা ট্র্যাক করে না।`) : t('No email address on your profile — add one to receive email alerts.', 'আপনার প্রোফাইলে ইমেইল নেই — ইমেইল সতর্কতা পেতে যোগ করুন।')}</p>
          <div className="row" style={{ marginBottom: 12 }}>{Object.entries(ns.counts).map(([s, n]) => <Badge key={s} tone={mailTone[s]} dot>{mailText[s]}: {num(n)}</Badge>)}<Badge tone="blue" icon="bell">{t('Unread in-app', 'অপঠিত অ্যাপ নোটিফিকেশন')}: {num(ns.unread_in_app)}</Badge></div>
          {!ns.smtp_configured && <p className="hint"><Icon name="info" size={13} /> {t('SMTP is not configured on this server, so emails are kept in the outbox only.', 'এই সার্ভারে SMTP কনফিগার করা নেই, তাই ইমেইল শুধু আউটবক্সে রাখা হয়।')}</p>}
          <ul className="activity" style={{ margin: '8px -22px -22px' }}>{ns.recent.map(m => <li key={m.id}><span className="a-dot" style={{ background: `var(--${m.status === 'sent' ? 'g-500' : m.status === 'failed' ? 'red' : 'line-2'})` }} /><div>{m.subject}<small>{mailText[m.status]} · {timeAgo(m.created_at, lang)}</small></div></li>)}</ul>
        </Card>
        <Card title={t('My approval history', 'আমার অনুমোদনের ইতিহাস')} icon="history" pad={false}>
          {!d.approval_history.length ? <Empty icon="history" title={t('No decisions yet', 'এখনো কোনো সিদ্ধান্ত নেই')} /> : <ul className="activity">{d.approval_history.map(e => <li key={e.id}><span className="a-dot" style={{ background: e.action === 'approve' ? 'var(--g-500)' : 'var(--red)' }} /><div><Link to={`/app/applications/${e.application_id}`} style={{ fontWeight: 600, color: 'var(--ink)' }}>{e.applicant_name} — {L.service(e.service)}</Link> <Badge tone={e.action === 'approve' ? 'green' : e.action === 'reject' ? 'red' : 'orange'}>{e.action === 'approve' ? t('Approved', 'অনুমোদিত') : e.action === 'reject' ? t('Rejected', 'প্রত্যাখ্যাত') : t('Returned', 'ফেরত')}</Badge><small>{fmtDateTime(e.created_at, lang)}</small></div></li>)}</ul>}
        </Card>
        <Card title={t('Recent activity', 'সাম্প্রতিক কার্যক্রম')} icon="activity" pad={false}><Activity rows={d.recent_activity} /></Card>
      </div>
    </>
  );
}

function AdminDash({ d }) {
  const { t, num, lang } = useLang();
  const L = useLabels();
  const k = d.kpis;
  return (
    <>
      <Welcome title={t('System administration', 'সিস্টেম প্রশাসন')} actions={<><LinkButton to="/app/users" variant="gold" icon="users">{t('Users & roles', 'ব্যবহারকারী ও ভূমিকা')}</LinkButton><LinkButton to="/app/system" variant="glass" icon="settings">{t('System', 'সিস্টেম')}</LinkButton></>} />
      <div className="kpis">
        <Kpi icon="users" tone="blue" label={t('Total users', 'মোট ব্যবহারকারী')} value={num(k.users)} hint={t(`${k.citizens} citizens · ${k.officials} officials`, `${num(k.citizens)} নাগরিক · ${num(k.officials)} কর্মকর্তা`)} to="/app/users" />
        <Kpi icon="map" tone="green" label={t('Union Parishads', 'ইউনিয়ন পরিষদ')} value={num(k.unions)} hint={t(`${k.unions_active} with officials`, `${num(k.unions_active)}টিতে কর্মকর্তা আছেন`)} to="/app/locations" />
        <Kpi icon="file" tone="violet" label={t('Applications', 'আবেদন')} value={num(k.applications)} to="/app/applications" />
        <Kpi icon="idcard" tone="amber" label={t('NID verifications pending', 'এনআইডি যাচাই বাকি')} value={num(k.verifications_pending)} to="/app/verifications" />
        <Kpi icon="megaphone" tone="gold" label={t('Open problems', 'চলমান সমস্যা')} value={num(k.problems_open)} to="/app/problems?open=1" />
        <Kpi icon="alert" tone="red" label={t('Escalations', 'এস্কেলেশন')} value={num(k.escalations)} to="/app/notifications" />
      </div>
      <div className="dash-grid">
        <Charts d={d} />
        <Card title={t('Users by role', 'ভূমিকা অনুযায়ী ব্যবহারকারী')} icon="users">
          <ul className="breakdown">{Object.entries(d.roles).map(([r, n]) => <li key={r}><span className="badge tone-green no-dot">{L.role(r)}</span><div className="bd-bar"><span style={{ width: `${(n / k.users) * 100}%` }} /></div><b>{num(n)}</b></li>)}</ul>
        </Card>
        <Card title={t('System health', 'সিস্টেমের অবস্থা')} icon="monitor" actions={<Link className="small" to="/app/system">{t('Details', 'বিস্তারিত')}</Link>}>
          <dl className="kv">
            <dt>{t('Database size', 'ডাটাবেস আকার')}</dt><dd>{fmtSize(d.db.size)}</dd>
            <dt>{t('Last saved', 'সর্বশেষ সংরক্ষণ')}</dt><dd>{fmtDateTime(d.db.last_save, lang)}</dd>
            <dt>{t('Last backup', 'সর্বশেষ ব্যাকআপ')}</dt><dd>{d.db.last_backup ? fmtDateTime(d.db.last_backup.created_at, lang) : '—'} ({num(d.db.backups)})</dd>
            <dt>{t('Email', 'ইমেইল')}</dt><dd>{d.smtp_configured ? <Badge tone="green" dot>{t('SMTP configured', 'SMTP চালু')}</Badge> : <Badge tone="amber" dot>{t('Outbox only (no SMTP)', 'শুধু আউটবক্স (SMTP নেই)')}</Badge>} {d.email.failed ? <Badge tone="red">{num(d.email.failed)} {t('failed', 'ব্যর্থ')}</Badge> : null}</dd>
            <dt>{t('SMS', 'এসএমএস')}</dt><dd>{d.sms_configured ? <Badge tone="green" dot>{t('Gateway configured', 'গেটওয়ে চালু')}</Badge> : <Badge tone="amber" dot>{t('Not configured', 'কনফিগার করা নেই')}</Badge>}</dd>
          </dl>
        </Card>
        <Card title={t('Recent activity (all areas)', 'সাম্প্রতিক কার্যক্রম (সব এলাকা)')} icon="activity" pad={false}><Activity rows={d.recent_activity} /></Card>
      </div>
    </>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useFetch(() => api('/dashboard'), [user.role]);
  if (loading && !data) return <><Skeleton rows={2} /><div className="kpis" style={{ marginTop: 16 }}>{[1, 2, 3, 4].map(i => <div key={i} className="skeleton" style={{ height: 86 }} />)}</div></>;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const View = { citizen: CitizenDash, operator: OperatorDash, secretary: SecretaryDash, chairman: ChairmanDash, admin: AdminDash }[data.role] || CitizenDash;
  return <View d={data} />;
}
