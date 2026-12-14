import Icon from '../../components/Icon';
import { useLang } from '../../lib/i18n';
export default function AuthShell({ children, wide }) {
  const { t } = useLang();
  return (
    <div className="auth">
      <div className="auth-side">
        <h2>{t('One account for every Union Parishad service', 'ইউনিয়ন পরিষদের সব সেবার জন্য একটি অ্যাকাউন্ট')}</h2>
        <p>{t('Certificates, holding tax, notices and village problems — tracked from your phone.', 'সনদ, হোল্ডিং ট্যাক্স, নোটিশ ও গ্রামের সমস্যা — আপনার ফোন থেকেই ট্র্যাক করুন।')}</p>
        <ul>
          <li><Icon name="checkCircle" />{t('QR-verified digital certificates', 'কিউআর যাচাইযোগ্য ডিজিটাল সনদ')}</li>
          <li><Icon name="checkCircle" />{t('Every step recorded with time and officer', 'প্রতিটি ধাপ সময় ও কর্মকর্তাসহ সংরক্ষিত')}</li>
          <li><Icon name="checkCircle" />{t('Available in Bangla and English', 'বাংলা ও ইংরেজিতে')}</li>
        </ul>
      </div>
      <div className="auth-main"><div className={`auth-card ${wide ? 'wide' : ''}`}>{children}</div></div>
    </div>
  );
}
