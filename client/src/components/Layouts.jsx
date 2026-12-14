// Page shells: the public website layout and the signed-in application layout (sidebar + top bar).
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Logo, { LogoMark } from './Logo';
import Icon from './Icon';
import { Alert } from './ui';
import { useLang } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { useLabels } from '../lib/config';
import { api, fetchBlobUrl } from '../lib/api';
import { timeAgo } from '../lib/format';

export function LangToggle({ dark = false }) {
  const { lang, toggle } = useLang();
  return (
    <button type="button" className={`lang-toggle ${dark ? 'is-dark' : ''}`} onClick={toggle} aria-label="Language / ভাষা">
      <span className={lang === 'en' ? 'on' : ''}>EN</span><span className={lang === 'bn' ? 'on' : ''}>বাং</span>
    </button>
  );
}

export function Avatar({ user, size = 36 }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let url;
    if (user && user.has_photo) fetchBlobUrl(`/users/${user.id}/photo`).then(u => { url = u; setSrc(u); }).catch(() => setSrc(null));
    else setSrc(null);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [user && user.id, user && user.has_photo, user && user.photo]); // eslint-disable-line react-hooks/exhaustive-deps
  const initials = String((user && user.name) || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return src ? <img className="avatar" src={src} alt="" style={{ width: size, height: size }} /> : <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</span>;
}

// ---------- Public website ----------
export function PublicLayout() {
  const { t } = useLang();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const loc = useLocation();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { const f = () => setScrolled(window.scrollY > 12); f(); window.addEventListener('scroll', f, { passive: true }); return () => window.removeEventListener('scroll', f); }, []);
  const links = [
    ['/', t('Home', 'হোম'), 'home'], ['/services', t('Services', 'সেবাসমূহ'), 'landmark'], ['/track', t('Track', 'ট্র্যাক'), 'search'],
    ['/verify', t('Verify certificate', 'সনদ যাচাই'), 'qr'], ['/problems', t('Union problems', 'এলাকার সমস্যা'), 'megaphone'], ['/notices', t('Notices', 'নোটিশ'), 'bell']
  ];
  return (
    <div className="public">
      <header className={`site-header ${scrolled || loc.pathname !== '/' ? 'is-solid' : ''}`}>
        <div className="wrap site-header-inner">
          <Link to="/" className="brand-link" aria-label="GramSheba"><Logo size={38} tagline={t('Union Parishad Digital Services', 'ইউনিয়ন পরিষদ ডিজিটাল সেবা')} /></Link>
          <nav className={`site-nav ${open ? 'is-open' : ''}`} aria-label="Main">
            {links.map(([to, label, icon]) => <NavLink key={to} to={to} end={to === '/'}><Icon name={icon} size={17} />{label}</NavLink>)}
            <div className="site-nav-auth">
              {user ? <Link className="btn btn-primary" to="/app"><Icon name="grid" size={17} /><span>{t('My dashboard', 'আমার ড্যাশবোর্ড')}</span></Link> : (
                <><Link className="btn btn-ghost" to="/login">{t('Log in', 'লগইন')}</Link><Link className="btn btn-primary" to="/register">{t('Register', 'নিবন্ধন')}</Link></>
              )}
            </div>
          </nav>
          <div className="site-header-actions">
            <LangToggle />
            {user ? <Link className="btn btn-primary btn-sm hide-md" to="/app"><Icon name="grid" size={16} /><span>{t('Dashboard', 'ড্যাশবোর্ড')}</span></Link> : (
              <><Link className="btn btn-ghost btn-sm hide-md" to="/login">{t('Log in', 'লগইন')}</Link><Link className="btn btn-primary btn-sm hide-md" to="/register">{t('Register', 'নিবন্ধন')}</Link></>
            )}
            <button type="button" className="icon-btn menu-btn" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={t('Menu', 'মেনু')}><Icon name={open ? 'x' : 'menu'} size={22} /></button>
          </div>
        </div>
      </header>
      <main id="main"><Outlet /></main>
      <SiteFooter />
    </div>
  );
}

export function SiteFooter() {
  const { t } = useLang();
  return (
    <footer className="site-footer">
      <div className="wrap footer-grid">
        <div className="footer-brand">
          <Logo size={42} light tagline={t('Union Parishad Digital Services', 'ইউনিয়ন পরিষদ ডিজিটাল সেবা')} />
          <p>{t('A citizen-first digital platform for all Union Parishads of Bangladesh: certificates with QR verification, holding tax, problem reporting and public notices.', 'বাংলাদেশের সকল ইউনিয়ন পরিষদের জন্য নাগরিকবান্ধব ডিজিটাল প্ল্যাটফর্ম: কিউআর যাচাইযোগ্য সনদ, হোল্ডিং ট্যাক্স, সমস্যা রিপোর্ট ও পাবলিক নোটিশ।')}</p>
        </div>
        <div><h4>{t('Services', 'সেবা')}</h4><ul>
          <li><Link to="/services">{t('Certificates', 'সনদসমূহ')}</Link></li><li><Link to="/problems">{t('Report a problem', 'সমস্যা জানান')}</Link></li>
          <li><Link to="/app/tax">{t('Holding tax', 'হোল্ডিং ট্যাক্স')}</Link></li><li><Link to="/notices">{t('Public notices', 'পাবলিক নোটিশ')}</Link></li></ul></div>
        <div><h4>{t('Check & track', 'যাচাই ও ট্র্যাক')}</h4><ul>
          <li><Link to="/verify">{t('Verify a certificate', 'সনদ যাচাই')}</Link></li><li><Link to="/track">{t('Track application', 'আবেদন ট্র্যাক')}</Link></li>
          <li><Link to="/register">{t('Create account', 'অ্যাকাউন্ট খুলুন')}</Link></li><li><Link to="/login">{t('Official login', 'কর্মকর্তা লগইন')}</Link></li></ul></div>
        <div><h4>{t('Emergency helplines', 'জরুরি হেল্পলাইন')}</h4><ul className="helpline-list">
          <li><a href="tel:999"><b>999</b> {t('Police, fire, ambulance', 'পুলিশ, ফায়ার, অ্যাম্বুলেন্স')}</a></li><li><a href="tel:333"><b>333</b> {t('Government information', 'সরকারি তথ্য ও সেবা')}</a></li>
          <li><a href="tel:109"><b>109</b> {t('Violence against women & children', 'নারী ও শিশু নির্যাতন প্রতিরোধ')}</a></li><li><a href="tel:16263"><b>16263</b> {t('Health advice', 'স্বাস্থ্য বাতায়ন')}</a></li></ul></div>
      </div>
      <div className="wrap footer-bottom">
        <span>© {new Date().getFullYear()} GramSheba</span>
        <span>{t('Location data: Bangladesh Bureau of Statistics geocodes via bangladesh-geocode (MIT).', 'অবস্থান তথ্য: বাংলাদেশ পরিসংখ্যান ব্যুরোর জিওকোড (bangladesh-geocode, MIT)।')}</span>
      </div>
    </footer>
  );
}

// ---------- Signed-in application ----------
function navFor(role, t) {
  const common = { dash: ['/app', t('Dashboard', 'ড্যাশবোর্ড'), 'grid'], notif: ['/app/notifications', t('Notifications', 'নোটিফিকেশন'), 'bell'], profile: ['/app/profile', t('My profile', 'আমার প্রোফাইল'), 'user'] };
  const apps = ['/app/applications', t('Applications', 'আবেদনসমূহ'), 'file'];
  const probs = ['/app/problems', t('Union problems', 'এলাকার সমস্যা'), 'megaphone'];
  const tax = ['/app/tax', t('Holding tax', 'হোল্ডিং ট্যাক্স'), 'receipt'];
  const verif = ['/app/verifications', t('NID verification', 'এনআইডি যাচাই'), 'idcard'];
  const citizens = ['/app/citizens', t('Citizen records', 'নাগরিক তথ্য'), 'users'];
  const notices = ['/app/notices', t('Notices', 'নোটিশ ব্যবস্থাপনা'), 'bell'];
  const villages = ['/app/locations', t('Wards & villages', 'ওয়ার্ড ও গ্রাম'), 'map'];
  const groups = {
    citizen: [[common.dash, ['/app/applications/new', t('New application', 'নতুন আবেদন'), 'plus'], apps, probs, tax], [common.notif, common.profile]],
    operator: [[common.dash, apps, ['/app/applications/new', t('Prepare application', 'আবেদন প্রস্তুত'), 'plus'], citizens, verif, probs, tax, villages], [common.notif, common.profile]],
    secretary: [[common.dash, apps, verif, citizens, probs, tax, notices, villages], [common.notif, common.profile]],
    chairman: [[common.dash, ['/app/applications?status=awaiting_chairman', t('Approvals', 'অনুমোদন'), 'award'], apps, probs, notices, tax], [common.notif, common.profile]],
    admin: [[common.dash, ['/app/users', t('Users & roles', 'ব্যবহারকারী ও ভূমিকা'), 'users'], ['/app/locations', t('Administrative areas', 'প্রশাসনিক এলাকা'), 'map'], apps, verif, probs, notices, tax, ['/app/system', t('System', 'সিস্টেম'), 'settings']], [common.notif, common.profile]]
  };
  return groups[role] || groups.citizen;
}

function NotificationBell() {
  const { t, lang } = useLang();
  const { unread, setUnread } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const ref = useRef(null);
  const nav = useNavigate();
  useEffect(() => {
    if (!open) return undefined;
    api('/notifications?limit=8').then(r => { setItems(r.rows); setUnread(r.unread); }).catch(() => setItems([]));
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open, setUnread]);
  const go = async n => {
    setOpen(false);
    if (!n.read_at) { const r = await api('/notifications/read', { method: 'POST', body: { ids: [n.id] } }).catch(() => null); if (r) setUnread(r.unread); }
    if (n.link) nav(n.link.startsWith('/') ? n.link : '/app/notifications');
  };
  return (
    <div className="dropdown" ref={ref}>
      <button type="button" className="icon-btn" onClick={() => setOpen(o => !o)} aria-label={t('Notifications', 'নোটিফিকেশন')} aria-expanded={open}>
        <Icon name="bell" size={20} />{unread > 0 && <span className="dot-count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="dropdown-panel notif-panel">
          <div className="dp-head"><b>{t('Notifications', 'নোটিফিকেশন')}</b>{unread > 0 && <button type="button" className="link small" onClick={async () => { const r = await api('/notifications/read', { method: 'POST', body: {} }); setUnread(r.unread); setItems(x => x.map(i => ({ ...i, read_at: i.read_at || 'now' }))); }}>{t('Mark all read', 'সব পড়া হয়েছে')}</button>}</div>
          {!items ? <div className="center pad"><span className="spinner" /></div> : !items.length ? <p className="muted pad small">{t('No notifications yet.', 'এখনো কোনো নোটিফিকেশন নেই।')}</p> : (
            <ul>{items.map(n => (
              <li key={n.id}><button type="button" className={`notif-item ${n.read_at ? '' : 'is-unread'} ${n.priority === 'high' ? 'is-high' : ''}`} onClick={() => go(n)}>
                <span className="ni-dot" /><span className="ni-text"><b>{n.title}</b>{n.body && <small>{n.body}</small>}<em>{timeAgo(n.created_at, lang)}</em></span>
              </button></li>
            ))}</ul>
          )}
          <Link className="dp-foot" to="/app/notifications" onClick={() => setOpen(false)}>{t('View all notifications', 'সব নোটিফিকেশন দেখুন')}</Link>
        </div>
      )}
    </div>
  );
}

export function AppLayout() {
  const { t, pick } = useLang();
  const { user, logout } = useAuth();
  const L = useLabels();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => { setOpen(false); }, [loc.pathname, loc.search]);
  const groups = navFor(user.role, t);
  const here = loc.pathname + loc.search;
  const isActive = to => (to === '/app' ? loc.pathname === '/app' : to.includes('?') ? here === to : loc.pathname === to || (loc.pathname.startsWith(to + '/') && !groups.flat().some(([o]) => o !== to && o.startsWith(to + '/') && loc.pathname.startsWith(o))));
  const place = user.location ? `${pick(user.location.union_name, user.location.union_bn)} ${t('Union', 'ইউনিয়ন')}, ${pick(user.location.upazila_name, user.location.upazila_bn)}` : t('Nationwide', 'সারা দেশ');
  return (
    <div className={`app-shell ${open ? 'nav-open' : ''}`}>
      <aside className="sidebar" aria-label={t('Application menu', 'অ্যাপ মেনু')}>
        <Link to="/" className="sidebar-brand"><LogoMark size={34} /><span><b>Gram</b>Sheba</span></Link>
        <div className="sidebar-user">
          <Avatar user={user} size={40} />
          <div><b>{user.name}</b><small>{L.role(user.role)}</small></div>
        </div>
        <nav className="sidebar-nav">
          {groups.map((g, gi) => (
            <div key={gi} className="nav-group">
              {g.map(([to, label, icon]) => (
                <Link key={to} to={to} className={`nav-item ${isActive(to) ? 'is-active' : ''}`} aria-current={isActive(to) ? 'page' : undefined}><Icon name={icon} size={18} /><span>{label}</span></Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <Link to="/" className="nav-item"><Icon name="globe" size={18} /><span>{t('Public website', 'পাবলিক ওয়েবসাইট')}</span></Link>
          <button type="button" className="nav-item" onClick={() => { logout(); nav('/login'); }}><Icon name="logout" size={18} /><span>{t('Log out', 'লগআউট')}</span></button>
        </div>
      </aside>
      <div className="sidebar-scrim" onClick={() => setOpen(false)} />
      <div className="app-main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={() => setOpen(o => !o)} aria-label={t('Menu', 'মেনু')}><Icon name="menu" size={22} /></button>
          <div className="topbar-place"><Icon name="pin" size={15} /><span>{place}</span></div>
          <div className="topbar-actions">
            <LangToggle />
            <NotificationBell />
            <Link to="/app/profile" className="topbar-user" aria-label={t('My profile', 'আমার প্রোফাইল')}><Avatar user={user} size={34} /></Link>
          </div>
        </header>
        <div className="app-content">
          {user.must_change_password ? <div className="banner-wrap"><Alert tone="warning" title={t('Please set your own password', 'অনুগ্রহ করে নিজের পাসওয়ার্ড সেট করুন')}>{t('Your account uses a temporary password. ', 'আপনার অ্যাকাউন্টে অস্থায়ী পাসওয়ার্ড ব্যবহৃত হচ্ছে। ')}<Link to="/app/profile?tab=security">{t('Change it now', 'এখনই পরিবর্তন করুন')}</Link></Alert></div> : null}
          <Outlet />
        </div>
      </div>
    </div>
  );
}
