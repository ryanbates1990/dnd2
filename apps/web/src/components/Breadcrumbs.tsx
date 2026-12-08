import type { Crumb } from '@dnd/shared';

export function Breadcrumbs({
  crumbs,
  onNavigate,
}: {
  crumbs: Crumb[];
  onNavigate: (id: number) => void;
}) {
  return (
    <nav className="breadcrumbs" aria-label="Map hierarchy">
      {crumbs.map((c, i) => (
        <span key={c.mapId}>
          {i > 0 && <span className="sep"> › </span>}
          {i === crumbs.length - 1 ? (
            <strong>{c.name}</strong>
          ) : (
            <button className="link" onClick={() => onNavigate(c.mapId)}>
              {c.name}
            </button>
          )}
        </span>
      ))}
    </nav>
  );
}
