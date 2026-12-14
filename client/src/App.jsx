// Routes. Pages are loaded on demand to keep the first load fast.
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { LangProvider, useLang } from './lib/i18n';
import { AuthProvider, useAuth } from './lib/auth';
import { ConfigProvider } from './lib/config';
import { ConfirmProvider, ToastProvider, Spinner, Empty, LinkButton } from './components/ui';
import { AppLayout, PublicLayout } from './components/Layouts';

const Landing = lazy(() => import('./pages/public/Landing'));
const Services = lazy(() => import('./pages/public/Services'));
const Login = lazy(() => import('./pages/public/Login'));
const Register = lazy(() => import('./pages/public/Register'));
const Forgot = lazy(() => import('./pages/public/Forgot'));
const Verify = lazy(() => import('./pages/public/Verify'));
const Track = lazy(() => import('./pages/public/Track'));
const PublicNotices = lazy(() => import('./pages/public/Notices'));
const PublicProblems = lazy(() => import('./pages/public/Problems'));
const Dashboard = lazy(() => import('./pages/app/Dashboard'));
const Applications = lazy(() => import('./pages/app/Applications'));
const ApplicationNew = lazy(() => import('./pages/app/ApplicationNew'));
const ApplicationDetail = lazy(() => import('./pages/app/ApplicationDetail'));
const Certificate = lazy(() => import('./pages/app/Certificate'));
const Problems = lazy(() => import('./pages/app/Problems'));
const ProblemDetail = lazy(() => import('./pages/app/ProblemDetail'));
const Tax = lazy(() => import('./pages/app/Tax'));
const Receipt = lazy(() => import('./pages/app/Receipt'));
const NoticesManage = lazy(() => import('./pages/app/NoticesManage'));
const Notifications = lazy(() => import('./pages/app/Notifications'));
const Profile = lazy(() => import('./pages/app/Profile'));
const Verifications = lazy(() => import('./pages/app/Verifications'));
const VerificationDetail = lazy(() => import('./pages/app/VerificationDetail'));
const Citizens = lazy(() => import('./pages/app/Citizens'));
const Users = lazy(() => import('./pages/app/Users'));
const Locations = lazy(() => import('./pages/app/Locations'));
const System = lazy(() => import('./pages/app/System'));

function Protected({ roles, children }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <div className="page-loading"><Spinner /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (roles && !roles.includes(user.role)) return <Forbidden />;
  return children;
}
function Forbidden() {
  const { t } = useLang();
  return <div className="page"><Empty icon="lock" title={t('You do not have access to this page', 'এই পেজে আপনার প্রবেশাধিকার নেই')} text={t('This section is for a different role.', 'এই অংশটি অন্য ভূমিকার জন্য।')} action={<LinkButton to="/app" variant="outline">{t('Go to dashboard', 'ড্যাশবোর্ডে যান')}</LinkButton>} /></div>;
}
function NotFound() {
  const { t } = useLang();
  return <div className="page narrow"><Empty icon="search" title={t('Page not found', 'পেজটি পাওয়া যায়নি')} text={t('The link may be wrong or the page was moved.', 'লিংকটি ভুল হতে পারে বা পেজটি সরানো হয়েছে।')} action={<LinkButton to="/" variant="outline">{t('Go home', 'হোমে যান')}</LinkButton>} /></div>;
}

const OFFICIALS = ['operator', 'secretary', 'chairman', 'admin'];
export default function App() {
  return (
    <LangProvider>
      <ConfigProvider>
        <AuthProvider>
          <ToastProvider>
            <ConfirmProvider>
              <BrowserRouter>
                <Suspense fallback={<div className="page-loading"><Spinner /></div>}>
                  <Routes>
                    <Route element={<PublicLayout />}>
                      <Route index element={<Landing />} />
                      <Route path="services" element={<Services />} />
                      <Route path="verify" element={<Verify />} />
                      <Route path="verify/:code" element={<Verify />} />
                      <Route path="track" element={<Track />} />
                      <Route path="track/:code" element={<Track />} />
                      <Route path="notices" element={<PublicNotices />} />
                      <Route path="problems" element={<PublicProblems />} />
                      <Route path="login" element={<Login />} />
                      <Route path="register" element={<Register />} />
                      <Route path="forgot" element={<Forgot />} />
                      <Route path="*" element={<NotFound />} />
                    </Route>
                    <Route path="app/applications/:id/certificate" element={<Protected><Certificate /></Protected>} />
                    <Route path="app/tax/receipt/:id" element={<Protected><Receipt /></Protected>} />
                    <Route path="app" element={<Protected><AppLayout /></Protected>}>
                      <Route index element={<Dashboard />} />
                      <Route path="applications" element={<Applications />} />
                      <Route path="applications/new" element={<Protected roles={['citizen', 'operator', 'secretary']}><ApplicationNew /></Protected>} />
                      <Route path="applications/:id" element={<ApplicationDetail />} />
                      <Route path="problems" element={<Problems />} />
                      <Route path="problems/:id" element={<ProblemDetail />} />
                      <Route path="tax" element={<Tax />} />
                      <Route path="notices" element={<Protected roles={['secretary', 'chairman', 'admin']}><NoticesManage /></Protected>} />
                      <Route path="notifications" element={<Notifications />} />
                      <Route path="profile" element={<Profile />} />
                      <Route path="verifications" element={<Protected roles={OFFICIALS}><Verifications /></Protected>} />
                      <Route path="verifications/:id" element={<Protected roles={OFFICIALS}><VerificationDetail /></Protected>} />
                      <Route path="citizens" element={<Protected roles={OFFICIALS}><Citizens /></Protected>} />
                      <Route path="users" element={<Protected roles={['admin']}><Users /></Protected>} />
                      <Route path="locations" element={<Protected roles={['operator', 'secretary', 'admin']}><Locations /></Protected>} />
                      <Route path="system" element={<Protected roles={['admin']}><System /></Protected>} />
                      <Route path="*" element={<NotFound />} />
                    </Route>
                  </Routes>
                </Suspense>
              </BrowserRouter>
            </ConfirmProvider>
          </ToastProvider>
        </AuthProvider>
      </ConfigProvider>
    </LangProvider>
  );
}
