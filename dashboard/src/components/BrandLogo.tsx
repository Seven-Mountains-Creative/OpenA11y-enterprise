import { BRAND } from "../brand.js";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="sidebar-brand">
      <div className="sidebar-mark" aria-hidden>
        <span className="sidebar-mark__glyph">A11y</span>
      </div>
      {!compact && (
        <div>
          <p className="sidebar-title">{BRAND.name}</p>
          <p className="sidebar-tag">{BRAND.tagline}</p>
        </div>
      )}
    </div>
  );
}
