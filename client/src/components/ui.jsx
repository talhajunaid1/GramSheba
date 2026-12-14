// Reusable UI building blocks used across all pages.
import { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import Icon from './Icon';
import { useLang } from '../lib/i18n';
import { useLabels } from '../lib/config';

// ---------- Buttons ----------
export function Button({ variant = 'primary', size, icon, iconRight, loading, block, className = '', children, ...rest }) {
  const cls = ['btn', `btn-${variant}`, size && `btn-${size}`, block && 'btn-block', loading && 'is-loading', className].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls} disabled={loading || rest.disabled} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 15 : 18} />}
      {children && <span>{children}</span>}
      {iconRight && <Icon name={iconRight} size={size === 'sm' ? 15 : 18} />}
    </button>
  );
}
export function LinkButton({ to, variant = 'primary', size, icon, iconRight, block, className = '', children, ...rest }) {
  const cls = ['btn', `btn-${variant}`, size && `btn-${size}`, block && 'btn-block', className].filter(Boolean).join(' ');
  return <Link to={to} className={cls} {...rest}>{icon && <Icon name={icon} size={size === 'sm' ? 15 : 18} />}<span>{children}</span>{iconRight && <Icon name={iconRight} size={size === 'sm' ? 15 : 18} />}</Link>;
}

// ---------- Form fields ----------
export function Field({ label, hint, error, required, optional, children, className = '' }) {
  const { t } = useLang();
  const id = useId();
  const child = typeof children === 'function' ? children(id) : isValidElement(children) && !children.props.id ? cloneElement(children, { id }) : children;
  return (
    <div className={`field ${error ? 'has-error' : ''} ${className}`}>
      {label && <label htmlFor={id}>{label}{required && <span className="req" aria-hidden="true">*</span>}{optional && <span className="opt"> ({t('optional', 'ঐচ্ছিক')})</span>}</label>}
      {child}
      {error ? <span className="field-error" role="alert"><Icon name="alert" size={13} />{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}
export const Input = ({ id, ...p }) => <input id={id} className="input" {...p} />;
export const Textarea = ({ id, ...p }) => <textarea id={id} className="input" rows={4} {...p} />;
export function Select({ id, options = [], placeholder, ...p }) {
  return (
    <select id={id} className="input" {...p}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map(o => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
    </select>
  );
}
export function PasswordInput({ id, ...p }) {
  const [show, setShow] = useState(false);
  const { t } = useLang();
  return (
    <div className="input-wrap">
      <input id={id} className="input" type={show ? 'text' : 'password'} {...p} />
      <button type="button" className="input-addon" onClick={() => setShow(s => !s)} aria-label={show ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Show password', 'পাসওয়ার্ড দেখুন')}>
        <Icon name={show ? 'eyeOff' : 'eye'} size={17} />
      </button>
    </div>
  );
}
export function Check({ label, ...p }) {
  return <label className="check"><input type="checkbox" {...p} /><span>{label}</span></label>;
}
// Collect form values from a <form> element by name.
export const formData = form => Object.fromEntries(new FormData(form).entries());

// ---------- Layout pieces ----------
export function Card({ title, icon, actions, subtitle, children, className = '', pad = true }) {
  return (
    <section className={`card ${pad ? '' : 'card-flush'} ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          {icon && <span className="icon-chip"><Icon name={icon} size={17} /></span>}
          <div className="card-titles">{title && <h3>{title}</h3>}{subtitle && <p>{subtitle}</p>}</div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className={pad ? 'card-body' : ''}>{children}</div>
    </section>
  );
}
export function PageHeader({ title, subtitle, icon, actions, back }) {
  return (
    <div className="page-header">
      {back && <Link to={back} className="back-link"><Icon name="arrowLeft" size={16} /></Link>}
      {icon && <span className="page-icon"><Icon name={icon} size={22} /></span>}
      <div className="page-titles"><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
export function Kpi({ icon, label, value, tone = 'green', to, hint }) {
  const body = (
    <>
      <span className={`kpi-icon tone-${tone}`}><Icon name={icon} size={20} /></span>
      <span className="kpi-text"><span className="kpi-label">{label}</span><span className="kpi-value">{value}</span>{hint && <span className="kpi-hint">{hint}</span>}</span>
    </>
  );
  return to ? <Link to={to} className="kpi kpi-link">{body}</Link> : <div className="kpi">{body}</div>;
}
export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(tb => (
        <button key={tb.value} type="button" role="tab" aria-selected={value === tb.value} className={`tab ${value === tb.value ? 'is-active' : ''}`} onClick={() => onChange(tb.value)}>
          {tb.icon && <Icon name={tb.icon} size={16} />}<span>{tb.label}</span>{tb.count !== undefined && tb.count !== null && <span className={`count ${tb.hot ? 'hot' : ''}`}>{tb.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------- Status & feedback ----------
const APP_TONE = { draft: 'gray', submitted: 'blue', pending_verification: 'amber', under_review: 'amber', verified: 'teal', awaiting_chairman: 'violet', approved: 'green', rejected: 'red', returned: 'orange', completed: 'green' };
const PRB_TONE = { submitted: 'amber', acknowledged: 'blue', in_progress: 'teal', resolved: 'green', rejected: 'gray' };
export function StatusBadge({ status, kind = 'application' }) {
  const L = useLabels();
  const tone = (kind === 'problem' ? PRB_TONE : APP_TONE)[status] || 'gray';
  return <span className={`badge tone-${tone}`}><i />{kind === 'problem' ? L.problemStatus(status) : L.status(status)}</span>;
}
export const Badge = ({ tone = 'gray', children, dot = false, icon }) => <span className={`badge tone-${tone} ${dot ? '' : 'no-dot'}`}>{dot && <i />}{icon && <Icon name={icon} size={12} />}{children}</span>;
export function OverdueBadge({ show }) {
  const { t } = useLang();
  return show ? <span className="badge tone-red no-dot pulse"><Icon name="clock" size={12} />{t('Overdue', 'সময় পেরিয়েছে')}</span> : null;
}
export function Progress({ value = 0, done }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return <div className="progress" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}><div className={`progress-fill ${done || v === 100 ? 'is-done' : ''}`} style={{ width: `${v}%` }} /></div>;
}
export function Spinner({ label }) { return <div className="spinner-wrap" role="status"><span className="spinner" />{label && <span>{label}</span>}</div>; }
export function Skeleton({ rows = 3 }) { return <div className="skeleton-list">{Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton" />)}</div>; }
export function Empty({ icon = 'inbox', title, text, action }) {
  return <div className="empty"><span className="empty-icon"><Icon name={icon} size={26} /></span><h4>{title}</h4>{text && <p>{text}</p>}{action}</div>;
}
export function Alert({ tone = 'info', icon, children, title }) {
  return <div className={`alert alert-${tone}`} role={tone === 'error' ? 'alert' : undefined}><Icon name={icon || { info: 'info', success: 'checkCircle', warning: 'alert', error: 'xCircle' }[tone]} size={18} /><div>{title && <b>{title}</b>}{children}</div></div>;
}
export function ErrorState({ error, onRetry }) {
  const { t, lang } = useLang();
  return <Empty icon="alert" title={t('Could not load this page', 'এই পেজ লোড করা যায়নি')} text={error && error.text ? error.text(lang) : String(error || '')}
    action={onRetry && <Button variant="outline" icon="refresh" onClick={onRetry}>{t('Try again', 'আবার চেষ্টা করুন')}</Button>} />;
}

// ---------- Modal & confirm ----------
export function Modal({ open, onClose, title, icon, children, footer, size = 'md' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const onKey = e => { if (e.key === 'Escape') onClose && onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    setTimeout(() => { const f = ref.current && ref.current.querySelector('input, textarea, select, button:not(.modal-x)'); (f || ref.current)?.focus(); }, 30);
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('modal-open'); prev && prev.focus && prev.focus(); };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="modal-bg" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} ref={ref} tabIndex={-1}>
        <header className="modal-head">{icon && <span className="icon-chip"><Icon name={icon} size={17} /></span>}<h3>{title}</h3>{onClose && <button type="button" className="modal-x" onClick={onClose} aria-label="Close"><Icon name="x" /></button>}</header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>, document.body);
}

const ConfirmContext = createContext(null);
export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null);
  const confirm = useCallback(opts => new Promise(resolve => setState({ ...opts, resolve })), []);
  const { t } = useLang();
  const done = v => { state && state.resolve(v); setState(null); };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal open={Boolean(state)} onClose={() => done(false)} title={state && state.title} icon={state && (state.danger ? 'alert' : 'info')} size="sm"
        footer={<><Button variant="ghost" onClick={() => done(false)}>{t('Cancel', 'বাতিল')}</Button><Button variant={state && state.danger ? 'danger' : 'primary'} onClick={() => done(true)}>{(state && state.confirmText) || t('Confirm', 'নিশ্চিত করুন')}</Button></>}>
        <p className="muted">{state && state.message}</p>
      </Modal>
    </ConfirmContext.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmContext);

// ---------- Toasts ----------
const ToastContext = createContext(null);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const remove = id => setItems(x => x.map(i => (i.id === id ? { ...i, out: true } : i)));
  const push = useCallback((message, tone = 'success', ms) => {
    const id = Math.random().toString(36).slice(2);
    const dur = ms || (tone === 'error' ? 6500 : 4200);
    setItems(x => [...x.slice(-3), { id, message, tone, dur }]);
    setTimeout(() => setItems(x => x.map(i => (i.id === id ? { ...i, out: true } : i))), dur);
    setTimeout(() => setItems(x => x.filter(i => i.id !== id)), dur + 400);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      {createPortal(
        <div className="toasts" aria-live="polite">
          {items.map(i => (
            <div key={i.id} className={`toast toast-${i.tone} ${i.out ? 'is-out' : ''}`} style={{ '--dur': `${i.dur}ms` }} role={i.tone === 'error' ? 'alert' : 'status'}>
              <span className="toast-icon"><Icon name={i.tone === 'success' ? 'check' : i.tone === 'error' ? 'alert' : 'info'} size={16} /></span>
              <span className="toast-msg">{i.message}</span>
              <button type="button" onClick={() => remove(i.id)} aria-label="Dismiss"><Icon name="x" size={15} /></button>
            </div>
          ))}
        </div>, document.body)}
    </ToastContext.Provider>
  );
}
// toast.success('…'), toast.error(err) — errors from the API are shown in the current language.
export function useToast() {
  const push = useContext(ToastContext);
  const { lang } = useLang();
  return {
    success: m => push(m, 'success'),
    info: m => push(m, 'info'),
    error: e => push(e && e.text ? e.text(lang) : (e && e.message) || String(e), 'error')
  };
}

// ---------- Data hook ----------
export function useFetch(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const run = useCallback(async (silent) => {
    if (!silent) setState(s => ({ ...s, loading: true, error: null }));
    try { const data = await fn(); setState({ data, loading: false, error: null }); return data; }
    catch (error) { if (error.name !== 'AbortError') setState(s => ({ ...s, loading: false, error })); return null; }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { ...state, reload: run, setData: d => setState(s => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}

// Debounced value for search boxes.
export function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

export function SearchBox({ value, onChange, placeholder }) {
  return <div className="search-box"><Icon name="search" size={17} /><input className="input" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} /></div>;
}
