// Public configuration from the server: services, categories, statuses and integration status.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { useLang } from './i18n';
import shared from '../../../shared/services.json';

const ConfigContext = createContext(null);

export function ConfigProvider({ children }) {
  const [cfg, setCfg] = useState({ ...shared, smtp_configured: false, sms_configured: false, demo_mode: false, max_upload_mb: 5 });
  useEffect(() => { api('/config').then(setCfg).catch(() => {}); }, []);
  return <ConfigContext.Provider value={cfg}>{children}</ConfigContext.Provider>;
}

// Helpers that translate keys (service, status, role…) into labels in the current language.
export function useLabels() {
  const cfg = useContext(ConfigContext);
  const { lang } = useLang();
  return useMemo(() => {
    const i = lang === 'bn' ? 2 : 1;
    const table = list => Object.fromEntries(list.map(r => [r[0], r[i]]));
    const svc = Object.fromEntries(cfg.services.map(s => [s.key, s]));
    const st = table(cfg.application_statuses); const ps = table(cfg.problem_statuses); const roles = table(cfg.roles); const cats = table(cfg.problem_categories);
    return {
      cfg,
      service: k => (svc[k] ? (lang === 'bn' ? svc[k].bn : svc[k].en) : k),
      serviceDef: k => svc[k],
      status: k => st[k] || k,
      problemStatus: k => ps[k] || k,
      role: k => roles[k] || k,
      category: k => cats[k] || k
    };
  }, [cfg, lang]);
}
export const useConfig = () => useContext(ConfigContext);
