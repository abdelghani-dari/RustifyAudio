export function HowItWorks() {
  const steps = [
    {
      index: "01",
      title: "Install once",
      body: "Run the lightweight Windows receiver on your PC and install the native Android sender on your phone. Both stay completely offline on your local network.",
    },
    {
      index: "02",
      title: "Scan the QR code",
      body: "Point your phone camera at the QR code shown on your desktop. Pairing links your IP, UDP port, session token, and channel format in one step.",
    },
    {
      index: "03",
      title: "Listen at sub-20 ms",
      body: "Audio streams as raw 48 kHz PCM over UDP directly into Windows WASAPI. Slide the jitter buffer between 5 ms and 50 ms anytime without reconnecting.",
    },
  ];

  return (
    <section id="how-it-works" className="max-w-5xl mx-auto px-6 sm:px-8 py-16 border-t border-[#1F1F23]">
      <div className="max-w-xl mb-10">
        <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
          Built to disappear while you listen.
        </h2>
        <p className="mt-2.5 text-sm text-[#A1A1AA] leading-relaxed">
          No sign-in screens, no background telemetry, and no manual IP configuration.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-2">
        {steps.map((step) => (
          <div
            key={step.index}
            className="pt-5 border-t border-[#27272A] space-y-2.5"
          >
            <div className="font-mono text-xs tabular-nums bg-gradient-to-r from-[#FB923C] to-[#EA580C] bg-clip-text text-transparent font-semibold">
              {step.index}
            </div>
            <h3 className="font-display text-base font-semibold text-[#FAFAFA]">
              {step.title}
            </h3>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              {step.body}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
