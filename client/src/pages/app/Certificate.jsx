// Printable A4 certificate with QR code. Print, or save as PDF (desktop app saves directly).
import { Link, useParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { LogoMark } from '../../components/Logo';
import { LangToggle } from '../../components/Layouts';
import { Button, ErrorState, Spinner, useFetch, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useLabels } from '../../lib/config';
import { fmtDate } from '../../lib/format';
import { isDesktop, printPage, savePdf } from '../../lib/desktop';

export default function Certificate() {
  const { id } = useParams();
  const { t, lang, pick, digits } = useLang();
  const L = useLabels();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(() => api(`/applications/${id}/certificate`), [id]);
  if (loading) return <div className="print-page"><Spinner /></div>;
  if (error) return <div className="print-page"><ErrorState error={error} onRetry={reload} /></div>;
  const { application: a, citizen: c, location: loc, verified_by: vb, approved_by: ab, qr, verify_url } = data;
  const d = a.data;
  const def = L.serviceDef(a.service);
  const un = pick(loc.union_name, loc.union_bn);
  const place = `${pick(loc.upazila_name, loc.upazila_bn)}, ${pick(loc.district_name, loc.district_bn)}`;
  const wardText = `${t('Ward', 'ওয়ার্ড')} ${digits(a.ward_no)}`;
  const vil = c.village ? pick(c.village.name, c.village.bn_name) + ', ' : '';
  const optLabel = (key, v) => { const f = def.fields.find(x => x.key === key); const o = f && f.options && f.options.find(x => x[0] === v); return o ? (lang === 'bn' ? o[2] : o[1]) : v; };

  const body = {
    birth: lang === 'bn'
      ? <>এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <b>{d.child_name_bn || d.child_name}</b> ({d.child_name}), পিতা: <b>{d.father_name}</b>, মাতা: <b>{d.mother_name}</b>, <b>{fmtDate(d.dob, 'bn')}</b> তারিখে <b>{d.birth_place}</b>-এ জন্মগ্রহণ করেছে। তার পরিবার {vil}{wardText}, {un} ইউনিয়ন পরিষদের বাসিন্দা।</>
      : <>This is to certify that <b>{d.child_name}</b> ({d.child_name_bn}), child of <b>{d.father_name}</b> and <b>{d.mother_name}</b>, was born on <b>{fmtDate(d.dob, 'en')}</b> at <b>{d.birth_place}</b>. The family resides in {vil}{wardText}, {un} Union Parishad.</>,
    death: lang === 'bn'
      ? <>এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <b>{d.deceased_name}</b> (পিতা/স্বামী/স্ত্রী: {d.father_or_spouse}), {vil}{wardText}, {un} ইউনিয়নের বাসিন্দা, <b>{fmtDate(d.date_of_death, 'bn')}</b> তারিখে <b>{d.place_of_death}</b>-এ মৃত্যুবরণ করেছেন। আবেদনকারী: {c.name} ({d.relation})।</>
      : <>This is to certify that <b>{d.deceased_name}</b> (father/spouse: {d.father_or_spouse}), a resident of {vil}{wardText}, {un} Union, died on <b>{fmtDate(d.date_of_death, 'en')}</b> at <b>{d.place_of_death}</b>. Applicant: {c.name} ({d.relation}).</>,
    character: lang === 'bn'
      ? <>এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <b>{c.name_bn || c.name}</b>, পিতা: <b>{d.father_name}</b>, এনআইডি: {c.nid_masked}, {vil}{wardText}, {un} ইউনিয়ন পরিষদের একজন স্থায়ী বাসিন্দা এবং প্রায় {digits(d.years_resident)} বছর ধরে এখানে বসবাস করছেন। আমার জানামতে তিনি সৎ চরিত্রের অধিকারী এবং রাষ্ট্র বা সমাজবিরোধী কোনো কাজে জড়িত নন। উদ্দেশ্য: {optLabel('purpose', d.purpose)}।</>
      : <>This is to certify that <b>{c.name}</b>, son/daughter of <b>{d.father_name}</b>, NID {c.nid_masked}, is a permanent resident of {vil}{wardText}, {un} Union Parishad and has lived here for about {d.years_resident} years. To the best of my knowledge, he/she bears a good moral character and is not involved in any activity against the state or society. Purpose: {optLabel('purpose', d.purpose)}.</>,
    relationship: lang === 'bn'
      ? <>এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <b>{c.name_bn || c.name}</b> (এনআইডি: {c.nid_masked}), {vil}{wardText}, {un} ইউনিয়ন পরিষদের বাসিন্দা, এবং <b>{d.related_name}</b>{d.related_nid ? ` (এনআইডি: ${d.related_nid})` : ''}-এর সাথে তার সম্পর্ক: <b>{optLabel('relation', d.relation)}</b>। উদ্দেশ্য: {d.purpose}।</>
      : <>This is to certify that <b>{c.name}</b> (NID {c.nid_masked}), a resident of {vil}{wardText}, {un} Union Parishad, is the <b>{optLabel('relation', d.relation)}</b> of <b>{d.related_name}</b>{d.related_nid ? ` (NID ${d.related_nid})` : ''}, as verified from the records and documents provided. Purpose: {d.purpose}.</>
  }[a.service];

  const onPdf = async () => {
    const r = await savePdf(`${a.certificate_no}.pdf`);
    if (r && r.ok && r.path) toast.success(t(`Saved: ${r.path}`, `সংরক্ষিত: ${r.path}`));
    else if (r && r.error) toast.error(r.error);
  };
  return (
    <div className="print-page">
      <div className="print-toolbar">
        <Link className="btn btn-outline" to={`/app/applications/${a.id}`}><Icon name="arrowLeft" size={17} /><span>{t('Back', 'পেছনে')}</span></Link>
        <span className="spacer" />
        <LangToggle />
        <a className="btn btn-outline" href={qr} download={`${a.certificate_no}-QR.png`}><Icon name="qr" size={17} /><span>{t('QR image', 'কিউআর ছবি')}</span></a>
        <Button variant="outline" icon="download" onClick={onPdf}>{isDesktop ? t('Save as PDF', 'পিডিএফ সংরক্ষণ') : t('Download PDF', 'পিডিএফ ডাউনলোড')}</Button>
        <Button icon="printer" onClick={() => printPage()}>{t('Print', 'প্রিন্ট')}</Button>
      </div>
      <article className="cert">
        <img className="cert-watermark" src="/brand/gramsheba-mark.svg" alt="" />
        <header className="cert-head">
          <LogoMark size={56} />
          <div className="cert-org" style={{ marginTop: 8 }}>{t('UNION PARISHAD · ISSUED THROUGH GRAMSHEBA', 'ইউনিয়ন পরিষদ · গ্রামসেবার মাধ্যমে ইস্যুকৃত')}</div>
          <h2>{un} {t('Union Parishad', 'ইউনিয়ন পরিষদ')}</h2>
          <div className="cert-place">{place}, {pick(loc.division_name, loc.division_bn)}</div>
          <div className="cert-title">{L.service(a.service)}</div>
        </header>
        <div className="cert-meta">
          <span><b>{t('Certificate no.', 'সনদ নং')}:</b> {a.certificate_no}</span>
          <span><b>{t('Tracking ID', 'ট্র্যাকিং আইডি')}:</b> {a.tracking_no}</span>
          <span><b>{t('Issue date', 'ইস্যুর তারিখ')}:</b> {fmtDate(a.decided_at, lang)}</span>
        </div>
        <p className="cert-body">{body}</p>
        <table className="cert-table"><tbody>
          <tr><td>{t('Applicant', 'আবেদনকারী')}</td><td>{c.name}{c.name_bn ? ` / ${c.name_bn}` : ''}</td></tr>
          <tr><td>{t('NID (masked)', 'এনআইডি (আংশিক)')}</td><td>{c.nid_masked || '—'}</td></tr>
          <tr><td>{t('Address', 'ঠিকানা')}</td><td>{[c.address_line, vil.replace(/, $/, ''), wardText, un, place].filter(Boolean).join(', ')}</td></tr>
          <tr><td>{t('Verification code', 'যাচাই কোড')}</td><td className="mono">{a.verify_code}</td></tr>
        </tbody></table>
        <footer className="cert-foot">
          <div className="cert-sig"><div className="line">{vb ? vb.name : '—'}</div><span>{t('UP Secretary (verified)', 'ইউপি সচিব (যাচাইকারী)')}</span><br /><small>{vb ? fmtDate(vb.created_at, lang) : ''}</small></div>
          <div className="cert-qr"><img src={qr} alt="QR" /><b>{t('Scan to verify', 'স্ক্যান করে যাচাই করুন')}</b><div>{a.verify_code}</div></div>
          <div className="cert-sig"><div className="line">{ab ? ab.name : '—'}</div><span>{t('UP Chairman (approved)', 'ইউপি চেয়ারম্যান (অনুমোদনকারী)')}</span><br /><small>{ab ? fmtDate(ab.created_at, lang) : ''}</small></div>
        </footer>
        <p className="cert-note">{t('This certificate was approved digitally in GramSheba. Verify it at', 'এই সনদটি গ্রামসেবায় ডিজিটালি অনুমোদিত। যাচাই করুন:')} {verify_url}</p>
      </article>
    </div>
  );
}
