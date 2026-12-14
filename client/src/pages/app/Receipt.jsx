// Printable holding tax receipt. Sandbox (demo) receipts are clearly marked as not valid.
import { Link, useParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { LogoMark } from '../../components/Logo';
import { LangToggle } from '../../components/Layouts';
import { Button, ErrorState, Spinner, useFetch } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { fmtDateTime, fmtMoney } from '../../lib/format';
import { printPage, savePdf } from '../../lib/desktop';

export default function Receipt() {
  const { id } = useParams();
  const { t, lang, pick, digits } = useLang();
  const { data, loading, error, reload } = useFetch(() => api(`/tax/payments/${id}`), [id]);
  if (loading) return <div className="print-page"><Spinner /></div>;
  if (error) return <div className="print-page"><ErrorState error={error} onRetry={reload} /></div>;
  const { payment: p, holding: h, location: loc } = data;
  const sandbox = p.mode === 'sandbox';
  const method = { bkash: 'bKash', nagad: 'Nagad', card: t('Card', 'কার্ড'), cash: t('Cash at UP office', 'ইউপি অফিসে নগদ') }[p.method] || p.method;
  if (p.status !== 'success') return <div className="print-page"><ErrorState error={t('No receipt — this payment did not succeed.', 'কোনো রসিদ নেই — এই পেমেন্ট সফল হয়নি।')} /></div>;
  return (
    <div className="print-page">
      <div className="print-toolbar">
        <Link className="btn btn-outline" to="/app/tax"><Icon name="arrowLeft" size={17} /><span>{t('Back', 'পেছনে')}</span></Link>
        <span className="spacer" /><LangToggle />
        <Button variant="outline" icon="download" onClick={() => savePdf(`${p.receipt_no}.pdf`)}>{t('Save as PDF', 'পিডিএফ সংরক্ষণ')}</Button>
        <Button icon="printer" onClick={() => printPage()}>{t('Print', 'প্রিন্ট')}</Button>
      </div>
      <article className="cert" style={{ maxWidth: 720 }}>
        <header className="cert-head">
          <LogoMark size={50} />
          <div className="cert-org" style={{ marginTop: 8 }}>{t('HOLDING TAX RECEIPT', 'হোল্ডিং ট্যাক্স রসিদ')}</div>
          <h2>{pick(loc.union_name, loc.union_bn)} {t('Union Parishad', 'ইউনিয়ন পরিষদ')}</h2>
          <div className="cert-place">{pick(loc.upazila_name, loc.upazila_bn)}, {pick(loc.district_name, loc.district_bn)}</div>
        </header>
        <div className={sandbox ? 'sandbox-stamp' : 'paid-stamp'}>{sandbox ? t('SANDBOX — NOT VALID', 'স্যান্ডবক্স — বৈধ নয়') : t('PAID', 'পরিশোধিত')}</div>
        <table className="cert-table"><tbody>
          <tr><td>{t('Receipt no.', 'রসিদ নং')}</td><td className="mono">{p.receipt_no}</td></tr>
          <tr><td>{t('Holding no.', 'হোল্ডিং নং')}</td><td>{h.holding_no}</td></tr>
          <tr><td>{t('Owner', 'মালিক')}</td><td>{h.owner_name}</td></tr>
          <tr><td>{t('Ward / village', 'ওয়ার্ড / গ্রাম')}</td><td>{t('Ward', 'ওয়ার্ড')} {digits(h.ward_no)}{h.village ? `, ${pick(h.village.name, h.village.bn_name)}` : ''}</td></tr>
          <tr><td>{t('Fiscal year', 'অর্থবছর')}</td><td>{digits(p.fiscal_year)}</td></tr>
          <tr><td>{t('Payment method', 'পরিশোধ পদ্ধতি')}</td><td>{method}{sandbox ? ` (${t('sandbox/demo', 'স্যান্ডবক্স/ডেমো')})` : ''}</td></tr>
          <tr><td>{t('Transaction reference', 'লেনদেন রেফারেন্স')}</td><td className="mono">{p.txn_ref || '—'}</td></tr>
          <tr><td>{t('Date', 'তারিখ')}</td><td>{fmtDateTime(p.completed_at, lang)}</td></tr>
          {p.recorded_by_name && <tr><td>{t('Received by', 'গ্রহণকারী')}</td><td>{p.recorded_by_name}</td></tr>}
          <tr><td><b>{t('Amount', 'পরিমাণ')}</b></td><td style={{ fontSize: 20, color: '#0A3D2F' }}>{fmtMoney(p.amount, lang)}</td></tr>
        </tbody></table>
        <p className="cert-note">{sandbox ? t('This receipt was produced by a SANDBOX (demo) payment. No real money was transferred and it is not proof of tax payment.', 'এই রসিদ একটি স্যান্ডবক্স (ডেমো) পেমেন্টের। কোনো আসল টাকা লেনদেন হয়নি এবং এটি ট্যাক্স পরিশোধের প্রমাণ নয়।') : t('Computer-generated receipt recorded by the Union Parishad office in GramSheba.', 'গ্রামসেবায় ইউনিয়ন পরিষদ অফিস কর্তৃক রেকর্ডকৃত কম্পিউটার-জেনারেটেড রসিদ।')}</p>
      </article>
    </div>
  );
}
