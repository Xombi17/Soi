"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/soi";

export function Copy({ text, label, className = "btn line small", iconOnly }: { text: string; label: string; className?: string; iconOnly?: boolean }) {
  const [result, setResult] = useState<"Copied" | "Could not copy" | null>(null);
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(reset.current), []);
  const copy = async () => {
    clearTimeout(reset.current);
    try { await navigator.clipboard.writeText(text); setResult("Copied"); }
    catch { setResult("Could not copy"); }
    reset.current = setTimeout(() => setResult(null), 1500);
  };
  return (
    <>
      <button type="button" className={className} onClick={copy} aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined}><Icon name={result === "Copied" ? "check" : "paste"} />{!iconOnly && (result ?? label)}</button>
      <p className="sr" role="status">{result}</p>
    </>
  );
}
