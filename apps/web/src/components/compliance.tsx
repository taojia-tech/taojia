// Compliance copy that must appear on every page (Plan section 10 / Brief).
// Plain language, no Robinhood branding, no implication of affiliation.

export function NonAffiliation({ className }: { className?: string }) {
  return (
    <p className={className}>
      Taojia <strong>tidak berafiliasi dengan Robinhood</strong> dan tidak disponsori, didukung, atau
      dioperasikan oleh Robinhood.
    </p>
  );
}

export function TokenDisclosure({ className }: { className?: string }) {
  return (
    <p className={className}>
      Stock Token adalah <strong>surat utang (debt obligation)</strong> yang diterbitkan Robinhood
      Assets (Jersey) Limited, <strong>bukan saham atau ekuitas</strong>, dan tidak memberi hak
      kepemilikan, dividen, atau hak suara. Penerbit dapat <strong>menjeda (pause)</strong> token,
      membakarnya, atau <strong>mengubah multiplier</strong> token kapan saja; settle akan gagal bila
      hal itu terjadi.
    </p>
  );
}

export function RiskBanner() {
  return (
    <div className="border-b border-amber-500/30 bg-amber-500/10">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 text-xs text-amber-100">
        <span aria-hidden>⚠</span>
        <NonAffiliation className="m-0" />
        <span className="text-amber-200/70">·</span>
        <span>
          Stock Token = surat utang Robinhood Assets (Jersey) Limited, bukan saham; penerbit dapat
          menjeda atau mengubah multiplier.
        </span>
        <span className="text-amber-200/70">·</span>
        <span>Bukan nasihat keuangan atau hukum.</span>
      </div>
    </div>
  );
}
