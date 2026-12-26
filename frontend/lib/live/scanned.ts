/** The QR being paid. Kept for this tab so it survives the phone dropping it while the wallet is open. */
export type Scanned = { payload: string; satang: bigint | null };

const KEY = "ethcm.scanned.v1";
// Holds it when the browser refuses to write.
let unsaved: string | null = null;

export function saveScanned({ payload, satang }: Scanned): void {
  const text = JSON.stringify({ payload, satang: satang === null ? null : satang.toString() });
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
    const v = text ? (JSON.parse(text) as { payload?: unknown; satang?: unknown }) : null;
    if (!v || typeof v.payload !== "string" || !v.payload) return undefined;
    if (v.satang === null) return { payload: v.payload, satang: null };
    if (typeof v.satang !== "string" || !/^[1-9]\d{0,14}$/.test(v.satang)) return undefined;
    return { payload: v.payload, satang: BigInt(v.satang) };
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
