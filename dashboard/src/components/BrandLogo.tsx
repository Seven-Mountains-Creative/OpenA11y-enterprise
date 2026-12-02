import { BRAND, ORG } from "../brand.js";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="sidebar-brand sidebar-brand--compact">
        <img
          className="sidebar-mark-img"
          src={ORG.logos.markGreen}
          width={44}
          height={44}
          alt=""
          decoding="async"
        />
        <span className="visually-hidden">{ORG.name}</span>
      </div>
    );
  }

  return (
    <div className="sidebar-brand">
      <img
        className="sidebar-wordmark"
        src={ORG.logos.wordmarkWhite}
        alt={ORG.name}
        width={168}
        height={48}
        decoding="async"
      />
      <p className="sidebar-product">
        <span className="sidebar-product__name">{BRAND.short}</span>
        <span className="sidebar-product__tag">{BRAND.tagline}</span>
      </p>
    </div>
  );
}
