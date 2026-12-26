import qrcode from "qrcode-generator";

export function matrix(text: string) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  return { n: q.getModuleCount(), dark: (r: number, c: number) => q.isDark(r, c) };
}

export function Qr({ text, label, className, quiet = 4 }: { text: string; label?: string; className?: string; quiet?: number }) {
  const { n, dark } = matrix(text);
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (dark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  return (
    <svg className={className} viewBox={`0 0 ${n + quiet * 2} ${n + quiet * 2}`} shapeRendering="crispEdges" {...a11y}>
      <path d={d} fill="currentColor" />
    </svg>
  );
}
