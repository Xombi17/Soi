/** The QR being paid. Kept in this tab's memory only, so raw payment payloads are never persisted. */
export type Scanned = { payload: string; satang: bigint | null; originalPayload?: string };

let held: Scanned | undefined;

export function saveScanned({ payload, satang, originalPayload }: Scanned): void {
  held = {
    payload,
    satang,
    ...(originalPayload !== undefined ? { originalPayload } : {}),
  };
}

export function readScanned(): Scanned | undefined {
  return held ? { ...held } : undefined;
}

export function clearScanned(): void {
  held = undefined;
}
