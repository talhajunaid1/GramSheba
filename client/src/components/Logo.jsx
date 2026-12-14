// GramSheba brand: original mark (roof + "G" + service node) and wordmark.
export function LogoMark({ size = 40, className = '' }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs><linearGradient id="gsMark" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#16A070" /><stop offset="1" stopColor="#094A37" /></linearGradient></defs>
      <rect width="64" height="64" rx="16" fill="url(#gsMark)" />
      <path d="M14 27 32 12.5l18 14.5" fill="none" stroke="#fff" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M40.49 31.51A12 12 0 1 0 44 40H36" fill="none" stroke="#fff" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="40" r="3.6" fill="#F4B740" />
    </svg>
  );
}
export default function Logo({ size = 40, light = false, tagline }) {
  return (
    <span className={`logo${light ? ' logo-light' : ''}`}>
      <LogoMark size={size} />
      <span className="logo-words">
        <span className="logo-name"><b>Gram</b><span>Sheba</span></span>
        {tagline && <span className="logo-tag">{tagline}</span>}
      </span>
    </span>
  );
}
