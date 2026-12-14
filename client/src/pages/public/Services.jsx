import { Link } from 'react-router-dom';
import Icon, { SERVICE_ICON } from '../../components/Icon';
import PublicHero from '../../components/PublicHero';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useConfig } from '../../lib/config';

export default function Services() {
  const { t, lang, num } = useLang();
  const { user } = useAuth();
  const cfg = useConfig();
  return (
    <>
      <PublicHero icon="landmark" title={t('Union Parishad services', 'ইউনিয়ন পরিষদের সেবাসমূহ')} subtitle={t('Apply online and follow every step. Fees, where applicable, are set by your Union Parishad.', 'অনলাইনে আবেদন করুন এবং প্রতিটি ধাপ অনুসরণ করুন। প্রযোজ্য ফি আপনার ইউনিয়ন পরিষদ নির্ধারণ করে।')} />
      <div className="wrap public-body stack-lg">
        <div className="service-grid">
          {cfg.services.map(s => (
            <div key={s.key} className="service-card">
              <span className="kpi-icon tone-green"><Icon name={SERVICE_ICON[s.key]} size={24} /></span>
              <h3>{lang === 'bn' ? s.bn : s.en}</h3>
              <p>{lang === 'bn' ? s.desc_bn : s.desc_en}</p>
              <div>
                <b className="small">{t('Information you will provide', 'যে তথ্য দিতে হবে')}</b>
                <ul className="small muted" style={{ marginTop: 6, display: 'grid', gap: 3 }}>{s.fields.filter(f => f.required).map(f => <li key={f.key}>• {lang === 'bn' ? f.bn : f.en}</li>)}</ul>
              </div>
              <span className="sc-docs"><Icon name="clip" size={14} />{lang === 'bn' ? s.docs_bn : s.docs_en}</span>
              <Link className="sc-go" to={user ? `/app/applications/new?service=${s.key}` : `/login?next=${encodeURIComponent('/app/applications/new?service=' + s.key)}`}>{t('Apply online', 'অনলাইনে আবেদন')}<Icon name="arrowRight" size={16} /></Link>
            </div>
          ))}
        </div>
        <div className="card"><div className="card-body">
          <h3 style={{ marginBottom: 14 }}>{t('Before you apply', 'আবেদনের আগে')}</h3>
          <div className="steps">
            {[[t('Create an account', 'অ্যাকাউন্ট খুলুন'), t('Register with your mobile number. An SMS code confirms it is yours.', 'মোবাইল নম্বর দিয়ে নিবন্ধন করুন। এসএমএস কোড দিয়ে নিশ্চিত করা হয়।')],
              [t('Verify your NID', 'এনআইডি যাচাই করুন'), t('Upload a clear photo or scan of your NID from your profile. An official checks it.', 'প্রোফাইল থেকে এনআইডির স্পষ্ট ছবি বা স্ক্যান আপলোড করুন। একজন কর্মকর্তা যাচাই করবেন।')],
              [t('Keep documents ready', 'কাগজপত্র প্রস্তুত রাখুন'), t('PDF, JPG or PNG files up to 5 MB each.', 'PDF, JPG বা PNG ফাইল, প্রতিটি সর্বোচ্চ ৫ এমবি।')],
              [t('No internet?', 'ইন্টারনেট নেই?'), t('Visit the UP office. The Data Entry Operator can register you and prepare the application for you.', 'ইউপি অফিসে যান। ডাটা এন্ট্রি অপারেটর আপনার নিবন্ধন ও আবেদন প্রস্তুত করে দেবেন।')]
            ].map(([h, p], i) => <div className="step" key={i}><div className="step-num">{num(i + 1)}</div><h3>{h}</h3><p>{p}</p></div>)}
          </div>
        </div></div>
      </div>
    </>
  );
}
