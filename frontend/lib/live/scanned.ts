/** The QR being paid. Kept for this tab so it survives the phone dropping it while the wallet is open. */
export type Scanned = { payload: string; satang: bigint | null; originalPayload?: string };

const KEY = "ethcm.scanned.v1";
// Holds it when the browser refuses to write.
let unsaved: string | null = null;

export function saveScanned({ payload, satang, originalPayload }: Scanned): void {
  const text = JSON.stringify({ payload, satang: satang === null ? null : satang.toString(), originalPayload });
  try {
    globalThis.sessionStorage.setItem(KEY, text);
    unsaved = null;
  } catch {
    unsaved = text;
  }
}

export function readScanned(): Scanned | undefined {
  try {
    const text = unsaved ?? globalThis.sessionStorage.getItem(KEY);
    const v = text ? (JSON.parse(text) as { payload?: unknown; satang?: unknown; originalPayload?: unknown }) : null;
    if (!v || typeof v.payload !== "string" || !v.payload) return undefined;
    if (v.satang !== null && (typeof v.satang !== "string" || !/^[1-9]\d{0,14}$/.test(v.satang))) return undefined;
    const scanned: Scanned = { payload: v.payload, satang: v.satang === null ? null : BigInt(v.satang) };
    if (typeof v.originalPayload === "string" && v.originalPayload) scanned.originalPayload = v.originalPayload;
    return scanned;
  } catch {
    return undefined;
  }
}

export function clearScanned(): void {
  unsaved = null;
  try {
    globalThis.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}
