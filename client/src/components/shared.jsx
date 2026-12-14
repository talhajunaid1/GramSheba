// Shared domain components: workflow timeline, document list/upload, QR modal, charts, problem card.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon';
import { Button, Modal, Progress, StatusBadge, OverdueBadge, Badge, useToast } from './ui';
import { api, fetchBlobUrl } from '../lib/api';
import { useLang } from '../lib/i18n';
import { useLabels, useConfig } from '../lib/config';
import { fmtDateTime, fmtDate, fmtSize, timeAgo } from '../lib/format';

const ACTION_ICON = { create: 'edit', submit: 'send', resubmit: 'send', check: 'clip', review: 'search', verify: 'checkCircle', forward: 'arrowRight', approve: 'award', reject: 'xCircle', return: 'refresh', complete: 'check', assign: 'user' };
export function ActionLabel({ action }) {
  const { t } = useLang();
  const L = {
    create: t('Application created', 'আবেদন তৈরি'), submit: t('Submitted', 'জমা দেওয়া হয়েছে'), resubmit: t('Resubmitted after correction', 'সংশোধনের পর পুনরায় জমা'),
    check: t('Documents checked', 'কাগজপত্র যাচাই'), review: t('Review started', 'পর্যালোচনা শুরু'), verify: t('Verified by UP Secretary', 'ইউপি সচিব কর্তৃক যাচাইকৃত'),
    forward: t('Forwarded to Chairman', 'চেয়ারম্যানের কাছে প্রেরিত'), approve: t('Approved by UP Chairman', 'ইউপি চেয়ারম্যান কর্তৃক অনুমোদিত'), reject: t('Rejected', 'প্রত্যাখ্যাত'),
    return: t('Returned for correction', 'সংশোধনের জন্য ফেরত'), complete: t('Certificate issued — completed', 'সনদ প্রদান — সম্পন্ন'), assign: t('Assignment changed', 'দায়িত্ব বরাদ্দ')
  };
  return <>{L[action] || action}</>;
}

export function Timeline({ events, publicView = false }) {
  const { lang, t } = useLang();
  const L = useLabels();
  return (
    <ol className="timeline">
      {events.map((e, i) => (
        <li key={e.id || i} className={`tl-${e.action} ${i === events.length - 1 ? 'is-last' : ''}`}>
          <span className="tl-dot"><Icon name={ACTION_ICON[e.action] || 'info'} size={13} /></span>
          <div className="tl-body">
            <div className="tl-head"><b><ActionLabel action={e.action} /></b><StatusBadge status={e.to_status} /></div>
            <div className="tl-meta">
              <span><Icon name="clock" size={12} />{fmtDateTime(e.created_at, lang)}</span>
              {!publicView && <span><Icon name="user" size={12} />{e.actor_name || (e.actor_role === 'system' ? t('System (automatic)', 'সিস্টেম (স্বয়ংক্রিয়)') : '—')}{e.actor_role && e.actor_role !== 'system' && ` · ${L.role(e.actor_role)}`}</span>}
              {publicView && e.actor_role && <span><Icon name="user" size={12} />{e.actor_role === 'system' ? t('System', 'সিস্টেম') : L.role(e.actor_role)}</span>}
            </div>
            {e.remarks && <p className="tl-note">{e.remarks}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

// Opens a protected document in a new tab (fetched with the session token).
export function useOpenDocument() {
  const toast = useToast();
  return async doc => {
    const win = window.open('', '_blank');
    try {
      const url = await fetchBlobUrl(`/documents/${doc.id}/file`);
      if (win) win.location = url; else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (e) { if (win) win.close(); toast.error(e); }
  };
}

export function DocumentList({ docs, onDelete }) {
  const { t, lang } = useLang();
  const open = useOpenDocument();
  if (!docs.length) return <p className="muted small">{t('No documents attached yet.', 'এখনো কোনো কাগজ সংযুক্ত করা হয়নি।')}</p>;
  return (
    <ul className="doc-list">
      {docs.map(d => (
        <li key={d.id}>
          <span className="doc-icon"><Icon name={/pdf/.test(d.mime) ? 'file' : 'image'} size={18} /></span>
          <span className="doc-name"><b title={d.original_name}>{d.original_name}</b><small>{fmtSize(d.size)} · {fmtDate(d.created_at, lang)}</small></span>
          <Button size="sm" variant="outline" icon="external" onClick={() => open(d)}>{t('Open', 'খুলুন')}</Button>
          {onDelete && <Button size="sm" variant="ghost-danger" icon="trash" onClick={() => onDelete(d)} aria-label={t('Remove', 'সরান')} />}
        </li>
      ))}
    </ul>
  );
}

export function FileDrop({ name = 'files', multiple = true, accept = '.pdf,.jpg,.jpeg,.png', onFiles, files = [] }) {
  const { t } = useLang();
  const cfg = useConfig();
  const ref = useRef(null);
  const [over, setOver] = useState(false);
  const add = list => onFiles(multiple ? [...files, ...Array.from(list)].slice(0, 6) : Array.from(list).slice(0, 1));
  return (
    <div className={`file-drop ${over ? 'is-over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}>
      <input ref={ref} type="file" name={name} multiple={multiple} accept={accept} hidden onChange={e => { add(e.target.files); e.target.value = ''; }} />
      <span className="fd-icon"><Icon name="upload" size={22} /></span>
      <div><b>{t('Drag files here or', 'ফাইল এখানে টেনে আনুন অথবা')} <button type="button" className="link" onClick={() => ref.current.click()}>{t('browse', 'ব্রাউজ করুন')}</button></b>
        <small>{accept.includes('pdf') ? 'PDF, JPG, PNG' : 'JPG, PNG'} · {t(`max ${cfg.max_upload_mb} MB each`, `প্রতিটি সর্বোচ্চ ${cfg.max_upload_mb} এমবি`)}</small></div>
      {files.length > 0 && (
        <ul className="fd-files">{files.map((f, i) => <li key={i}><Icon name="clip" size={14} /><span>{f.name}</span><small>{fmtSize(f.size)}</small><button type="button" onClick={() => onFiles(files.filter((_, j) => j !== i))} aria-label={t('Remove', 'সরান')}><Icon name="x" size={14} /></button></li>)}</ul>
      )}
    </div>
  );
}

export function QrModal({ open, onClose, code }) {
  const { t, digits } = useLang();
  const [data, setData] = useState(null);
  useEffect(() => { if (open && code) { setData(null); api(`/problems/qr/${code}`).then(setData).catch(() => setData({ error: true })); } }, [open, code]);
  return (
    <Modal open={open} onClose={onClose} title={t('Tracking QR code', 'ট্র্যাকিং কিউআর কোড')} icon="qr" size="sm">
      {!data ? <div className="center"><span className="spinner" /></div> : data.error ? <p>{t('Could not load the QR code.', 'কিউআর কোড লোড করা যায়নি।')}</p> : (
        <div className="qr-box">
          <img src={data.qr} alt={`QR ${data.tracking_no}`} />
          <b className="mono">{data.tracking_no}</b>
          <p>{data.title} · {digits(data.progress)}%</p>
          <small className="mono muted">{data.url}</small>
          <a className="btn btn-primary" href={data.qr} download={`${data.tracking_no}-QR.png`}><Icon name="download" size={17} /><span>{t('Download QR', 'কিউআর ডাউনলোড')}</span></a>
        </div>
      )}
    </Modal>
  );
}

// Simple, accessible SVG bar chart (no chart library needed).
export function BarChart({ data, height = 180 }) {
  const { lang, digits } = useLang();
  const max = Math.max(1, ...data.map(d => d.total));
  const w = 100 / data.length;
  return (
    <div className="bar-chart" style={{ height }}>
      {data.map(d => {
        const label = new Date(d.month + '-01').toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { month: 'short' });
        return (
          <div key={d.month} className="bar-col" style={{ width: `${w}%` }} title={`${label}: ${d.total} / ${d.approved}`}>
            <div className="bar-stack">
              <span className="bar-val">{digits(d.total)}</span>
              <div className="bar bar-total" style={{ height: `${(d.total / max) * 100}%` }}><div className="bar bar-approved" style={{ height: d.total ? `${(d.approved / d.total) * 100}%` : 0 }} /></div>
            </div>
            <span className="bar-label">{label}</span>
          </div>
        );
      })}
    </div>
  );
}
export function StatusBreakdown({ byStatus }) {
  const L = useLabels(); const { digits } = useLang();
  const entries = Object.entries(byStatus || {}).filter(([k]) => k !== 'draft').sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((a, [, n]) => a + n, 0) || 1;
  return (
    <ul className="breakdown">
      {entries.map(([k, n]) => (
        <li key={k}><StatusBadge status={k} /><div className="bd-bar"><span style={{ width: `${(n / total) * 100}%` }} /></div><b>{digits(n)}</b></li>
      ))}
      {!entries.length && <li className="muted small">—</li>}
    </ul>
  );
}

export function ProblemCard({ p, to, onVote, onQr }) {
  const { t, pick, digits, lang } = useLang();
  const L = useLabels();
  const [voted, setVoted] = useState(false);
  return (
    <article className="problem-card">
      <div className="pc-top">
        <span className="mono code">{p.tracking_no}</span>
        <StatusBadge status={p.status} kind="problem" />
        <OverdueBadge show={p.overdue} />
        {['urgent', 'high'].includes(p.priority) && <Badge tone={p.priority === 'urgent' ? 'red' : 'orange'} icon="flag">{p.priority === 'urgent' ? t('Urgent', 'জরুরি') : t('High', 'উচ্চ')}</Badge>}
        <span className="spacer" />
        <Badge icon="layers">{L.category(p.category)}</Badge>
      </div>
      <div className="pc-body">
        <div className="pc-main">
          <h3>{to ? <Link to={to}>{p.title}</Link> : p.title}</h3>
          <p className="pc-loc"><Icon name="pin" size={14} />{[p.location_text, p.village_name && pick(p.village_name, p.village_bn), `${t('Ward', 'ওয়ার্ড')} ${digits(p.ward_no)}`, pick(p.union_name, p.union_bn), pick(p.upazila_name, p.upazila_bn)].filter(Boolean).join(', ')}</p>
          <p className="pc-desc">{p.description}</p>
        </div>
        {p.has_photo && <img className="pc-photo" src={`/api/problems/${p.id}/photo`} alt={p.title} loading="lazy" />}
      </div>
      <div className="pc-progress"><div className="pc-progress-head"><span>{t('Work progress', 'কাজের অগ্রগতি')}</span><b>{digits(p.progress)}%</b></div><Progress value={p.progress} done={p.status === 'resolved'} /></div>
      {p.latest_update && <div className="pc-update"><Icon name="megaphone" size={15} /><div><small>{t('Latest official update', 'সর্বশেষ দাপ্তরিক আপডেট')}</small>{p.latest_update}</div></div>}
      <footer className="pc-foot">
        <span className="muted small"><Icon name="user" size={13} /> {p.reporter_name} · {timeAgo(p.created_at, lang)}</span>
        <span className="pc-actions">
          {onVote && <Button size="sm" variant={voted ? 'soft' : 'outline'} icon="thumbs" disabled={voted} onClick={async () => { await onVote(p); setVoted(true); }}>{t('Support', 'সমর্থন')} · {digits(p.upvotes)}</Button>}
          {onQr && <Button size="sm" variant="outline" icon="qr" onClick={() => onQr(p)}>QR</Button>}
          {to && <Link className="btn btn-ghost btn-sm" to={to}><span>{t('Details', 'বিস্তারিত')}</span><Icon name="arrowRight" size={15} /></Link>}
        </span>
      </footer>
    </article>
  );
}
