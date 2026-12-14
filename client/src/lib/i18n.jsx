// Bangla / English. Every UI string is written in both languages next to each other: t('English', 'বাংলা').
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const LangContext = createContext(null);
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

export function LangProvider({ children }) {
  const [lang, setLang] = useState(() => { try { return localStorage.getItem('gs_lang') || 'bn'; } catch (_) { return 'bn'; } });
  useEffect(() => {
    try { localStorage.setItem('gs_lang', lang); } catch (_) { /* ignore */ }
    document.documentElement.lang = lang;
    document.body.classList.toggle('lang-bn', lang === 'bn');
  }, [lang]);
  const value = useMemo(() => {
    const bn = lang === 'bn';
    const t = (en, bnText) => (bn && bnText !== undefined ? bnText : en);
    const num = n => { const s = Number(n || 0).toLocaleString(bn ? 'en-IN' : 'en-IN'); return bn ? s.replace(/\d/g, d => BN_DIGITS[d]) : s; };
    const digits = s => (bn ? String(s ?? '').replace(/\d/g, d => BN_DIGITS[d]) : String(s ?? ''));
    const pick = (en, bnText) => (bn ? bnText || en : en || bnText);
    return { lang, setLang, t, num, digits, pick, toggle: () => setLang(bn ? 'en' : 'bn') };
  }, [lang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}
export const useLang = () => useContext(LangContext);
