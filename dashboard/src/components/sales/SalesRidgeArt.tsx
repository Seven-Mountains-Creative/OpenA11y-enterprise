/** Quiet decorative ridge for the sales hero — brand nod, not a scan animation. */
export function SalesRidgeArt() {
  return (
    <svg
      className="sales-ridge"
      viewBox="0 0 960 160"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="sales-ridge-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(20, 86, 41, 0.22)" />
          <stop offset="100%" stopColor="rgba(0, 0, 0, 0)" />
        </linearGradient>
        <linearGradient id="sales-ridge-stroke" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="rgba(98, 64, 142, 0)" />
          <stop offset="40%" stopColor="rgba(143, 212, 168, 0.55)" />
          <stop offset="70%" stopColor="rgba(98, 64, 142, 0.5)" />
          <stop offset="100%" stopColor="rgba(20, 86, 41, 0)" />
        </linearGradient>
      </defs>
      <path
        className="sales-ridge__mass"
        d="M0 120 C120 96 180 108 280 72 C360 48 420 88 520 56 C620 28 700 78 820 64 C900 56 940 72 960 80 L960 160 L0 160 Z"
        fill="url(#sales-ridge-fill)"
      />
      <path
        className="sales-ridge__line"
        d="M0 120 C120 96 180 108 280 72 C360 48 420 88 520 56 C620 28 700 78 820 64 C900 56 940 72 960 80"
        fill="none"
        stroke="url(#sales-ridge-stroke)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={100}
      />
    </svg>
  );
}
