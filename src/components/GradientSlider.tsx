interface GradientSliderProps {
  id: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (val: number) => void;
  ariaLabel: string;
  dimmed?: boolean;
}

export function GradientSlider({
  id,
  min,
  max,
  step = 1,
  value,
  onChange,
  ariaLabel,
  dimmed = false,
}: GradientSliderProps) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));

  return (
    <div className="relative flex items-center h-6">
      <div className="pointer-events-none absolute inset-x-0 h-3 rounded-full bg-[#18181D] border border-[#27272E] shadow-[inset_0_1px_2px_rgba(0,0,0,0.65)] overflow-hidden">
        <div
          className={`h-full rounded-full transition-[width,opacity] duration-100 ${
            dimmed ? "opacity-35" : "opacity-100"
          }`}
          style={{
            width: `${pct}%`,
            background:
              "linear-gradient(90deg, #C2410C 0%, #EA580C 30%, #F97316 68%, #FDBA74 100%)",
            boxShadow: dimmed ? "none" : "0 0 14px rgba(249, 115, 22, 0.45)",
          }}
        />
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        className="rustify-slider relative z-10"
      />
    </div>
  );
}
