interface RustifyLogoProps {
  size?: number;
  className?: string;
}

export function RustifyLogo({ size = 28, className = "" }: RustifyLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id="rustifyOrangeGrad"
          x1="4"
          y1="3"
          x2="32"
          y2="33"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FB923C" />
          <stop offset="52%" stopColor="#F97316" />
          <stop offset="100%" stopColor="#C2410C" />
        </linearGradient>
      </defs>
      <rect
        x="0.5"
        y="0.5"
        width="35"
        height="35"
        rx="9.5"
        fill="#111114"
        stroke="#27272A"
      />
      <path
        d="M9 22.5C9 15.6 12.9 11.8 18 11.8C23.1 11.8 27 15.6 27 22.5"
        stroke="url(#rustifyOrangeGrad)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M13.2 23C13.2 18.8 15.2 16.4 18 16.4C20.8 16.4 22.8 18.8 22.8 23"
        stroke="url(#rustifyOrangeGrad)"
        strokeOpacity="0.72"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <rect
        x="16.5"
        y="21"
        width="3"
        height="5.8"
        rx="1.5"
        fill="url(#rustifyOrangeGrad)"
      />
    </svg>
  );
}
