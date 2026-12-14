import Icon from './Icon';
export default function PublicHero({ icon, title, subtitle, children }) {
  return (
    <section className="public-hero">
      <div className="wrap">
        <h1>{icon && <span className="page-icon"><Icon name={icon} size={22} /></span>}{title}</h1>
        {subtitle && <p>{subtitle}</p>}
        {children}
      </div>
    </section>
  );
}
