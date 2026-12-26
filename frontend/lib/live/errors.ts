type Layer = { name?: unknown; code?: unknown; message?: unknown; cause?: unknown };

/** The error and everything it wraps. */
function* layers(error: unknown): Generator<Layer> {
  for (let e = error, i = 0; typeof e === "object" && e !== null && i < 10; e = (e as Layer).cause, i++) yield e as Layer;
}

/** The person said no in the wallet, so nothing was sent. 4001 is EIP-1193, 5000 is WalletConnect. */
export function isRejected(error: unknown): boolean {
  for (const e of layers(error))
    if (e.name === "UserRejectedRequestError" || e.code === 4001 || e.code === 5000 || /user (rejected|denied)/i.test(String(e.message ?? ""))) return true;
  return false;
}

export function mentions(error: unknown, words: RegExp): boolean {
  for (const e of layers(error)) if (words.test(`${String(e.name ?? "")} ${String(e.message ?? "")}`)) return true;
  return false;
}
