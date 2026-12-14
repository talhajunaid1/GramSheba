// Public certificate verification (opened from the QR code on a certificate).
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import PublicHero from '../../components/PublicHero';
import { LocationLine } from '../../components/LocationPicker';
import { Alert, Button, Spinner, StatusBadge } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useLabels } from '../../lib/config';
import { fmtDate } from '../../lib/format';

export default function Verify() {
  const { code: param } = useParams();
  const nav = useNavigate();
  const { t, lang } = useLang();
  const L = useLabels();
  const [code, setCode] = useState(param || '');
  const [state, setState] = useState({ loading: false, data: null, error: null });
  useEffect(() => {
    if (!param) { setState({ loading: false, data: null, error: null }); return; }
    setCode(param);
    setState({ loading: true, data: null, error: null });
    api(`/verify/${encodeURIComponent(param)}`).then(data => setState({ loading: false, data, error: null })).catch(error => setState({ loading: false, data: null, error }));
  }, [param]);
  const d = state.data;
  return (
    <>
      <PublicHero icon="qr" title={t('Verify a certificate', 'সনদ যাচাই করুন')} subtitle={t('Scan the QR code on a GramSheba certificate, or type its verification code or certificate number.', 'গ্রামসেবা সনদের কিউআর কোড স্ক্যান করুন অথবা যাচাই কোড বা সনদ নম্বর লিখুন।')} />
      <div className="wrap public-body narrow">
        <form className="card" onSubmit={e => { e.preventDefault(); if (code.trim()) nav(`/verify/${encodeURIComponent(code.trim().toUpperCase())}`); }}>
          <div className="card-body">
            <label className="small" htmlFor="vcode" style={{ fontWeight: 600 }}>{t('Verification code or certificate number', 'যাচাই কোড বা সনদ নম্বর')}</label>
            <div className="track-form" style={{ marginTop: 8 }}>
              <div className="search-box"><Icon name="qr" size={17} /><input id="vcode" className="input mono" value={code} onChange={e => setCode(e.target.value)} placeholder="GSC-2026-000001 / A1B2C3D4" autoComplete="off" spellCheck="false" /></div>
              <Button type="submit" icon="shield">{t('Verify', 'যাচাই')}</Button>
            </div>
          </div>
        </form>
        {state.loading && <Spinner label={t('Checking…', 'যাচাই হচ্ছে…')} />}
        {state.error && <div style={{ marginTop: 20 }}><Alert tone="error" title={t('Not found', 'পাওয়া যায়নি')}>{state.error.text(lang)}</Alert></div>}
        {d && (
          <div className={`verify-result ${d.valid ? 'valid' : 'invalid'}`}>
            <div className="vr-banner"><span className="vr-seal"><Icon name={d.valid ? 'check' : 'clock'} size={26} /></span>
              <div><b>{d.valid ? t('Genuine certificate', 'আসল সনদ') : t('Not an approved certificate', 'অনুমোদিত সনদ নয়')}</b>
                <small>{d.valid ? t('Issued and digitally approved by the Union Parishad through GramSheba.', 'গ্রামসেবার মাধ্যমে ইউনিয়ন পরিষদ কর্তৃক ইস্যু ও ডিজিটালি অনুমোদিত।') : t('This application exists but has not been approved. Do not accept it as a certificate.', 'এই আবেদনটি আছে কিন্তু অনুমোদিত হয়নি। এটিকে সনদ হিসেবে গ্রহণ করবেন না।')}</small></div></div>
            <div className="vr-body">
              <dl className="kv">
                <dt>{t('Certificate', 'সনদ')}</dt><dd>{L.service(d.service)}</dd>
                {d.certificate_no && <><dt>{t('Certificate no.', 'সনদ নং')}</dt><dd className="mono">{d.certificate_no}</dd></>}
                {d.verify_code && <><dt>{t('Verification code', 'যাচাই কোড')}</dt><dd className="mono">{d.verify_code}</dd></>}
                <dt>{t('Status', 'অবস্থা')}</dt><dd><StatusBadge status={d.status} /></dd>
                <dt>{t('Applicant', 'আবেদনকারী')}</dt><dd>{lang === 'bn' && d.holder_bn ? d.holder_bn : d.holder}</dd>
                {d.subject && d.subject !== d.holder && <><dt>{t('Certificate for', 'যার জন্য সনদ')}</dt><dd>{d.subject}</dd></>}
                {d.nid_masked && <><dt>{t('NID', 'এনআইডি')}</dt><dd className="mono">{d.nid_masked}</dd></>}
                <dt>{t('Union Parishad', 'ইউনিয়ন পরিষদ')}</dt><dd><LocationLine loc={d.location} ward={d.ward_no} /></dd>
                {d.issued_at && <><dt>{t('Issue date', 'ইস্যুর তারিখ')}</dt><dd>{fmtDate(d.issued_at, lang)}</dd></>}
                {d.verified_by && <><dt>{t('Verified by (UP Secretary)', 'যাচাইকারী (ইউপি সচিব)')}</dt><dd>{d.verified_by}</dd></>}
                {d.approved_by && <><dt>{t('Approved by (UP Chairman)', 'অনুমোদনকারী (ইউপি চেয়ারম্যান)')}</dt><dd>{d.approved_by}</dd></>}
              </dl>
            </div>
          </div>
        )}
        {!param && <div style={{ marginTop: 20 }}><Alert tone="info" icon="qr">{t('Every GramSheba certificate has a QR code. Scanning it with a phone camera opens this page with the result.', 'প্রতিটি গ্রামসেবা সনদে কিউআর কোড আছে। ফোনের ক্যামেরায় স্ক্যান করলে এই পেজে ফলাফল দেখা যাবে।')}</Alert></div>}
      </div>
    </>
  );
}
