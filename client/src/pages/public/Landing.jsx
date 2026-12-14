// Public landing page.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon, { SERVICE_ICON } from '../../components/Icon';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useConfig } from '../../lib/config';
import { api } from '../../lib/api';
import { fmtMoney } from '../../lib/format';
import { ProblemCard, QrModal } from '../../components/shared';
import { useToast } from '../../components/ui';
import { NoticeCard } from './Notices';

export default function Landing() {
  const { t, num, lang } = useLang();
  const { user } = useAuth();
  const cfg = useConfig();
  const nav = useNavigate();
  const toast = useToast();
  const [stats, setStats] = useState(null);
  const [problems, setProblems] = useState([]);
  const [notices, setNotices] = useState([]);
  const [code, setCode] = useState('');
  const [qr, setQr] = useState(null);

  useEffect(() => {
    api('/stats').then(setStats).catch(() => {});
    api('/problems/public?limit=3').then(r => setProblems(r.rows)).catch(() => {});
    api('/notices?limit=3').then(r => setNotices(r.rows)).catch(() => {});
  }, []);

  const track = e => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!c) { toast.error(t('Enter a tracking ID or certificate code', 'ট্র্যাকিং আইডি বা সনদ কোড লিখুন')); return; }
    if (c.startsWith('APP') || c.startsWith('PRB')) nav(`/track?id=${encodeURIComponent(c)}`);
    else nav(`/verify/${encodeURIComponent(c)}`);
  };
  const vote = async p => { const r = await api(`/problems/${p.id}/upvote`, { method: 'POST' }); setProblems(list => list.map(x => (x.id === p.id ? { ...x, upvotes: r.upvotes } : x))); };

  const statItems = stats ? [
    ['users', t('Registered citizens', 'নিবন্ধিত নাগরিক'), num(stats.citizens), 'blue'],
    ['award', t('Certificates issued', 'প্রদত্ত সনদ'), num(stats.certificates), 'green'],
    ['megaphone', t('Problems reported', 'রিপোর্টকৃত সমস্যা'), num(stats.problems), 'amber'],
    ['checkCircle', t('Problems resolved', 'সমাধানকৃত সমস্যা'), num(stats.problems_resolved), 'teal'],
    ['map', t('Union Parishads covered', 'অন্তর্ভুক্ত ইউনিয়ন পরিষদ'), num(stats.unions_total), 'dark']
  ] : [];

  return (
    <>
      <section className="hero">
        <div className="hero-bg" aria-hidden="true" />
        <div className="wrap hero-inner">
          <div>
            <span className="eyebrow"><span className="live" />{t('All 64 districts · 4,540 Union Parishads', '৬৪ জেলা · ৪,৫৪০ ইউনিয়ন পরিষদ')}</span>
            <h1>{t('Your Union Parishad, ', 'আপনার ইউনিয়ন পরিষদ, ')}<em>{t('now in your hands', 'এখন হাতের মুঠোয়')}</em></h1>
            <p className="hero-lead">{t('Apply for certificates, track every step, verify certificates by QR, pay holding tax and report village problems — without standing in line.', 'সনদের আবেদন, প্রতিটি ধাপের ট্র্যাকিং, কিউআর দিয়ে সনদ যাচাই, হোল্ডিং ট্যাক্স এবং গ্রামের সমস্যা রিপোর্ট — লাইনে দাঁড়ানো ছাড়াই।')}</p>
            <div className="hero-actions">
              {user ? <Link className="btn btn-white btn-lg" to="/app"><Icon name="grid" /><span>{t('Go to my dashboard', 'আমার ড্যাশবোর্ডে যান')}</span></Link> : (
                <><Link className="btn btn-white btn-lg" to="/register"><Icon name="user" /><span>{t('Create free account', 'বিনামূল্যে অ্যাকাউন্ট খুলুন')}</span></Link>
                  <Link className="btn btn-glass btn-lg" to="/login"><Icon name="login" /><span>{t('Log in', 'লগইন')}</span></Link></>
              )}
            </div>
            <div className="hero-trust">
              <span><Icon name="shield" size={16} />{t('NID-verified accounts', 'এনআইডি যাচাইকৃত অ্যাকাউন্ট')}</span>
              <span><Icon name="qr" size={16} />{t('QR-secured certificates', 'কিউআর সুরক্ষিত সনদ')}</span>
              <span><Icon name="bell" size={16} />{t('SMS, email & in-app updates', 'এসএমএস, ইমেইল ও অ্যাপ আপডেট')}</span>
            </div>
          </div>
          <div className="hero-card">
            <h2><span className="icon-chip"><Icon name="search" size={17} /></span>{t('Track or verify', 'ট্র্যাক বা যাচাই করুন')}</h2>
            <p>{t('Enter an application ID (APP-…), a problem ID (PRB-…) or a certificate verification code.', 'আবেদন আইডি (APP-…), সমস্যার আইডি (PRB-…) অথবা সনদের যাচাই কোড লিখুন।')}</p>
            <form className="track-form" onSubmit={track}>
              <div className="search-box"><Icon name="search" size={17} /><input className="input" value={code} onChange={e => setCode(e.target.value)} placeholder="APP-2026-000001" aria-label={t('Tracking ID', 'ট্র্যাকিং আইডি')} /></div>
              <button type="submit" className="btn btn-primary"><span>{t('Search', 'খুঁজুন')}</span><Icon name="arrowRight" size={17} /></button>
            </form>
            <div className="try-codes">{t('Try:', 'উদাহরণ:')} {['APP-2026-000002', 'PRB-2026-00001'].map(c => <button key={c} type="button" onClick={() => setCode(c)}>{c}</button>)}</div>
            <div className="hero-links">
              <Link to="/problems"><span className="kpi-icon tone-amber" style={{ width: 36, height: 36 }}><Icon name="megaphone" size={17} /></span><span>{t('Report a problem', 'সমস্যা জানান')}<small>{t('No account needed', 'অ্যাকাউন্ট লাগবে না')}</small></span></Link>
              <Link to="/notices"><span className="kpi-icon tone-blue" style={{ width: 36, height: 36 }}><Icon name="bell" size={17} /></span><span>{t('Public notices', 'পাবলিক নোটিশ')}<small>{t('From your Union', 'আপনার ইউনিয়ন থেকে')}</small></span></Link>
            </div>
          </div>
        </div>
      </section>

      <div className="wrap stats-band">
        <div className="stats-panel" aria-label={t('Live statistics', 'সরাসরি পরিসংখ্যান')}>
          {(statItems.length ? statItems : Array.from({ length: 5 }, (_, i) => ['info', '…', '—', 'gray', i])).map(([icon, label, value, tone], i) => (
            <div className="stat" key={i}><span className={`kpi-icon tone-${tone}`}><Icon name={icon} size={19} /></span><div><small>{label}</small><b>{value}</b></div></div>
          ))}
        </div>
      </div>

      <section className="section" id="services">
        <div className="wrap">
          <div className="section-head"><div><span className="kicker">{t('Citizen services', 'নাগরিক সেবা')}</span><h2>{t('Union Parishad services, online', 'ইউনিয়ন পরিষদের সেবা, অনলাইনে')}</h2><p>{t('Every service has a clear form, document upload, step-by-step tracking and notifications at each stage.', 'প্রতিটি সেবায় আছে সহজ ফর্ম, কাগজ আপলোড, ধাপে ধাপে ট্র্যাকিং ও প্রতিটি পর্যায়ে নোটিফিকেশন।')}</p></div>
            <Link className="btn btn-outline" to="/services"><span>{t('All services', 'সব সেবা')}</span><Icon name="arrowRight" size={17} /></Link></div>
          <div className="service-grid">
            {cfg.services.map(s => (
              <Link key={s.key} className="service-card" to={user ? '/app/applications/new?service=' + s.key : '/register'}>
                <span className="kpi-icon tone-green"><Icon name={SERVICE_ICON[s.key]} size={24} /></span>
                <h3>{lang === 'bn' ? s.bn : s.en}</h3>
                <p>{lang === 'bn' ? s.desc_bn : s.desc_en}</p>
                <span className="sc-docs"><Icon name="clip" size={14} />{lang === 'bn' ? s.docs_bn : s.docs_en}</span>
                <span className="sc-go">{t('Apply online', 'অনলাইনে আবেদন')}<Icon name="arrowRight" size={16} /></span>
              </Link>
            ))}
            <Link className="service-card" to={user ? '/app/tax' : '/login?next=/app/tax'}>
              <span className="kpi-icon tone-gold"><Icon name="receipt" size={24} /></span>
              <h3>{t('Holding tax', 'হোল্ডিং ট্যাক্স')}</h3>
              <p>{t('See your holding tax bills, payment history and download receipts.', 'হোল্ডিং ট্যাক্সের বিল, পরিশোধের ইতিহাস দেখুন ও রসিদ ডাউনলোড করুন।')}</p>
              <span className="sc-docs"><Icon name="info" size={14} />{t('Online payment runs in sandbox (demo) mode', 'অনলাইন পেমেন্ট স্যান্ডবক্স (ডেমো) মোডে চলে')}</span>
              <span className="sc-go">{t('View my tax', 'আমার ট্যাক্স দেখুন')}<Icon name="arrowRight" size={16} /></span>
            </Link>
            <Link className="service-card" to="/problems">
              <span className="kpi-icon tone-amber"><Icon name="megaphone" size={24} /></span>
              <h3>{t('Union problem reporting', 'এলাকার সমস্যা রিপোর্ট')}</h3>
              <p>{t('Report broken roads, drains, tube-wells or street lights with a photo. Track the repair publicly.', 'ভাঙা রাস্তা, ড্রেন, নলকূপ বা সড়কবাতির সমস্যা ছবিসহ জানান। মেরামতের অগ্রগতি প্রকাশ্যে দেখুন।')}</p>
              <span className="sc-docs"><Icon name="info" size={14} />{t('The Chairman is notified instantly', 'চেয়ারম্যান সাথে সাথে জানতে পারেন')}</span>
              <span className="sc-go">{t('Report now', 'এখনই জানান')}<Icon name="arrowRight" size={16} /></span>
            </Link>
          </div>
        </div>
      </section>

      <section className="section section-alt">
        <div className="wrap">
          <div className="section-head center"><span className="kicker">{t('How it works', 'কীভাবে কাজ করে')}</span><h2>{t('From application to certificate in four steps', 'চার ধাপে আবেদন থেকে সনদ')}</h2><p>{t('Every step is recorded with the officer’s name and time, so nothing gets lost.', 'প্রতিটি ধাপ কর্মকর্তার নাম ও সময়সহ সংরক্ষিত হয়, তাই কিছুই হারিয়ে যায় না।')}</p></div>
          <div className="steps">
            {[[t('Register & verify', 'নিবন্ধন ও যাচাই'), t('Create an account with your mobile number and upload your NID for verification.', 'মোবাইল নম্বর দিয়ে অ্যাকাউন্ট খুলুন এবং যাচাইয়ের জন্য এনআইডি আপলোড করুন।')],
              [t('Apply online', 'অনলাইনে আবেদন'), t('Fill in the form, attach documents and submit. You get a tracking ID instantly.', 'ফর্ম পূরণ করে কাগজ সংযুক্ত করে জমা দিন। সাথে সাথে ট্র্যাকিং আইডি পাবেন।')],
              [t('Secretary verifies', 'সচিব যাচাই করেন'), t('The UP office checks documents and the Secretary verifies or asks for corrections.', 'ইউপি অফিস কাগজ যাচাই করে এবং সচিব যাচাই বা সংশোধন চান।')],
              [t('Chairman approves', 'চেয়ারম্যান অনুমোদন দেন'), t('After approval your QR-secured certificate is ready to download and print.', 'অনুমোদনের পর কিউআর সুরক্ষিত সনদ ডাউনলোড ও প্রিন্টের জন্য প্রস্তুত।')]
            ].map(([h, p], i) => <div className="step" key={i}><div className="step-num">{num(i + 1)}</div><h3>{h}</h3><p>{p}</p></div>)}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="feature">
            <div className="feature-media"><img src="/images/certificate-verify.svg" alt="" loading="lazy" /></div>
            <div>
              <span className="kicker">{t('Digital certificates', 'ডিজিটাল সনদ')}</span>
              <h3>{t('Certificates anyone can verify in seconds', 'যেকেউ কয়েক সেকেন্ডে যাচাই করতে পারে এমন সনদ')}</h3>
              <p>{t('Each approved certificate carries a unique QR code and verification code. Employers, schools and banks can scan it to confirm it is genuine.', 'প্রতিটি অনুমোদিত সনদে থাকে আলাদা কিউআর কোড ও যাচাই কোড। চাকরিদাতা, স্কুল ও ব্যাংক স্ক্যান করে আসল কিনা নিশ্চিত হতে পারে।')}</p>
              <ul className="check-list">
                <li><Icon name="check" size={16} />{t('Printable A4 certificate with QR code', 'কিউআর কোডসহ প্রিন্টযোগ্য A4 সনদ')}</li>
                <li><Icon name="check" size={16} />{t('Shows who verified and who approved it', 'কে যাচাই ও কে অনুমোদন দিয়েছেন তা দেখায়')}</li>
                <li><Icon name="check" size={16} />{t('Fake or unapproved certificates are flagged', 'জাল বা অননুমোদিত সনদ শনাক্ত হয়')}</li>
              </ul>
              <Link className="btn btn-primary" to="/verify"><Icon name="qr" /><span>{t('Verify a certificate', 'সনদ যাচাই করুন')}</span></Link>
            </div>
          </div>
          <div className="feature reverse">
            <div className="feature-media"><img src="/images/tracking.svg" alt="" loading="lazy" /></div>
            <div>
              <span className="kicker">{t('Online tracking', 'অনলাইন ট্র্যাকিং')}</span>
              <h3>{t('Know exactly where your application is', 'আপনার আবেদন কোথায় আছে, ঠিক জেনে নিন')}</h3>
              <p>{t('Submitted, under review, verified, waiting for the Chairman, approved — every status change is time-stamped and you are notified by SMS and in the app.', 'জমা, পর্যালোচনা, যাচাই, চেয়ারম্যানের অপেক্ষা, অনুমোদন — প্রতিটি পরিবর্তন সময়সহ সংরক্ষিত হয় এবং এসএমএস ও অ্যাপে জানানো হয়।')}</p>
              <ul className="check-list">
                <li><Icon name="check" size={16} />{t('Deadlines for every stage, with reminders to officials', 'প্রতিটি ধাপের সময়সীমা ও কর্মকর্তাদের রিমাইন্ডার')}</li>
                <li><Icon name="check" size={16} />{t('Overdue tasks are escalated automatically', 'সময় পেরোনো কাজ স্বয়ংক্রিয়ভাবে এস্কেলেট হয়')}</li>
                <li><Icon name="check" size={16} />{t('Correction requests explain exactly what to fix', 'সংশোধনের অনুরোধে ঠিক কী ঠিক করতে হবে তা বলা থাকে')}</li>
              </ul>
              <Link className="btn btn-primary" to="/track"><Icon name="search" /><span>{t('Track an application', 'আবেদন ট্র্যাক করুন')}</span></Link>
            </div>
          </div>
          <div className="feature">
            <div className="feature-media"><img src="/images/community-report.svg" alt="" loading="lazy" /></div>
            <div>
              <span className="kicker">{t('Community problems', 'এলাকার সমস্যা')}</span>
              <h3>{t('Report a village problem. Watch it get fixed.', 'গ্রামের সমস্যা জানান। সমাধান হতে দেখুন।')}</h3>
              <p>{t('Choose your Union and ward, describe the problem and add a photo. The Chairman is emailed immediately and every official update is shown publicly with a progress bar.', 'ইউনিয়ন ও ওয়ার্ড বেছে নিয়ে সমস্যা লিখুন ও ছবি দিন। চেয়ারম্যানকে সাথে সাথে ইমেইল করা হয় এবং প্রতিটি দাপ্তরিক আপডেট অগ্রগতিসহ প্রকাশ্যে দেখানো হয়।')}</p>
              <ul className="check-list">
                <li><Icon name="check" size={16} />{t('QR code for every report to share and track', 'প্রতিটি রিপোর্টের জন্য শেয়ার ও ট্র্যাকযোগ্য কিউআর কোড')}</li>
                <li><Icon name="check" size={16} />{t('Neighbours can support a problem to raise its priority', 'প্রতিবেশীরা সমর্থন দিয়ে অগ্রাধিকার বাড়াতে পারেন')}</li>
              </ul>
              <Link className="btn btn-primary" to="/problems"><Icon name="megaphone" /><span>{t('Report a problem', 'সমস্যা জানান')}</span></Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section section-alt">
        <div className="wrap">
          <div className="section-head"><div><span className="kicker">{t('Transparency', 'স্বচ্ছতা')}</span><h2>{t('Problems being solved right now', 'এখন যে সমস্যাগুলোর সমাধান চলছে')}</h2><p>{stats ? t(`Average work progress across all reported problems: ${stats.avg_progress}%`, `সকল রিপোর্টকৃত সমস্যার গড় কাজের অগ্রগতি: ${num(stats.avg_progress)}%`) : ''}</p></div>
            <Link className="btn btn-outline" to="/problems"><span>{t('See all', 'সব দেখুন')}</span><Icon name="arrowRight" size={17} /></Link></div>
          {problems.map(p => <ProblemCard key={p.id} p={p} onVote={vote} onQr={x => setQr(x.tracking_no)} />)}
          {!problems.length && <p className="muted">{t('No problems reported yet.', 'এখনো কোনো সমস্যা রিপোর্ট হয়নি।')}</p>}
        </div>
      </section>

      <section className="section">
        <div className="wrap cols-2" style={{ gap: 48 }}>
          <div>
            <div className="section-head" style={{ marginBottom: 22 }}><div><span className="kicker">{t('Public notices', 'পাবলিক নোটিশ')}</span><h2>{t('Latest notices', 'সাম্প্রতিক নোটিশ')}</h2></div><Link className="link" to="/notices">{t('All notices', 'সব নোটিশ')} →</Link></div>
            <div className="stack">{notices.map(n => <NoticeCard key={n.id} n={n} />)}{!notices.length && <p className="muted">{t('No active notices.', 'কোনো সক্রিয় নোটিশ নেই।')}</p>}</div>
          </div>
          <div className="faq">
            <div className="section-head" style={{ marginBottom: 22 }}><div><span className="kicker">{t('Questions', 'জিজ্ঞাসা')}</span><h2>{t('Frequently asked', 'সাধারণ প্রশ্ন')}</h2></div></div>
            {[
              [t('Do I need an account to report a problem?', 'সমস্যা জানাতে কি অ্যাকাউন্ট লাগবে?'), t('No. Anyone can report a Union problem with a name and mobile number. You need an account to apply for certificates.', 'না। যেকেউ নাম ও মোবাইল নম্বর দিয়ে সমস্যা জানাতে পারেন। সনদের আবেদনের জন্য অ্যাকাউন্ট লাগবে।')],
              [t('How is my NID verified?', 'আমার এনআইডি কীভাবে যাচাই হয়?'), t('GramSheba does not access the Election Commission NID server. You upload a copy of your NID and a Union Parishad official compares it with your details manually. This is shown as “manual verification”.', 'গ্রামসেবা নির্বাচন কমিশনের এনআইডি সার্ভারে প্রবেশ করে না। আপনি এনআইডির কপি আপলোড করেন এবং ইউনিয়ন পরিষদের কর্মকর্তা ম্যানুয়ালি আপনার তথ্যের সাথে মিলিয়ে দেখেন। এটি “ম্যানুয়াল যাচাই” হিসেবে দেখানো হয়।')],
              [t('Is online tax payment real?', 'অনলাইন ট্যাক্স পরিশোধ কি আসল?'), t('Not yet. Online payment runs in sandbox (demo) mode and receipts are clearly marked. Real payments are recorded by the UP office when you pay at the counter.', 'এখনো নয়। অনলাইন পেমেন্ট স্যান্ডবক্স (ডেমো) মোডে চলে এবং রসিদে তা স্পষ্টভাবে লেখা থাকে। কাউন্টারে পরিশোধ করলে ইউপি অফিস আসল পরিশোধ রেকর্ড করে।')],
              [t('What if the Chairman does not open the email?', 'চেয়ারম্যান ইমেইল না খুললে কী হবে?'), t('Nothing gets stuck. Every pending task stays on the Chairman’s dashboard with a deadline, reminders are sent, and overdue tasks are escalated to the administrator.', 'কিছুই আটকে থাকে না। প্রতিটি অপেক্ষমাণ কাজ সময়সীমাসহ চেয়ারম্যানের ড্যাশবোর্ডে থাকে, রিমাইন্ডার পাঠানো হয় এবং সময় পেরোলে অ্যাডমিনের কাছে এস্কেলেট হয়।')]
            ].map(([q, a], i) => <details key={i} open={i === 0}><summary><span className="icon-chip"><Icon name="info" size={16} /></span><span>{q}</span><Icon name="chevronDown" className="chev" /></summary><p>{a}</p></details>)}
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="cta-band">
            <div><h2>{t('Ready to skip the queue?', 'লাইনে দাঁড়ানো এড়াতে প্রস্তুত?')}</h2><p>{stats ? t(`Tax recorded at Union counters: ${fmtMoney(stats.tax_collected, lang)}. Join ${num(stats.citizens)} citizens already using GramSheba.`, `ইউনিয়ন কাউন্টারে রেকর্ডকৃত ট্যাক্স: ${fmtMoney(stats.tax_collected, lang)}। ইতিমধ্যে ${num(stats.citizens)} জন নাগরিক গ্রামসেবা ব্যবহার করছেন।`) : ''}</p></div>
            <div className="row">{user ? <Link className="btn btn-gold btn-lg" to="/app"><Icon name="grid" /><span>{t('Open dashboard', 'ড্যাশবোর্ড খুলুন')}</span></Link> : <><Link className="btn btn-gold btn-lg" to="/register"><Icon name="user" /><span>{t('Create account', 'অ্যাকাউন্ট খুলুন')}</span></Link><Link className="btn btn-glass btn-lg" to="/problems"><Icon name="megaphone" /><span>{t('Report a problem', 'সমস্যা জানান')}</span></Link></>}</div>
          </div>
        </div>
      </section>
      <QrModal open={Boolean(qr)} code={qr} onClose={() => setQr(null)} />
    </>
  );
}
