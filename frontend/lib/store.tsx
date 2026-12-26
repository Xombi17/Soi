"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { MAX_SATANG, satangToUsdcMicro } from "./money.ts";
import { NETWORK_FEE_SATANG, QUOTE_MS } from "./config.ts";
import { parseQr, type Scenario } from "./qr.ts";

/** Everything here is a stand-in for the wallet, quote API and contract. No request leaves the browser. */
export type Order = {
  ref: string; satang: bigint; usdcMicro: bigint; feeSatang: bigint;
  scenario: Scenario; expiresAt: number; paidAt?: number;
};
export type ReadResult = "ok" | "unsupported" | "not-listed" | "too-much";
type Wallet = { connected: boolean; usdcMicro: bigint; hasGas: boolean };

type Store = {
  wallet: Wallet; order: Order | null;
  connect(): void; deposit(micro: bigint, gas: boolean): void; spend(micro: bigint): void;
  read(payload: string): ReadResult; requote(): void; clearProblem(): void; markPaid(): void;
};
const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("StoreProvider is missing");
  return s;
};

const newRef = () => {
  const a = crypto.getRandomValues(new Uint8Array(4));
  return `TEST-${Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<Wallet>({ connected: false, usdcMicro: 12_400_000n, hasGas: true });
  const [order, setOrder] = useState<Order | null>(null);

  const read = useCallback((payload: string): ReadResult => {
    const qr = parseQr(payload);
    if (qr.kind === "unsupported") return "unsupported";
    if (qr.kind === "promptpay") return "not-listed";
    if (qr.satang > MAX_SATANG) return "too-much";
    setOrder({
      ref: newRef(), satang: qr.satang, usdcMicro: satangToUsdcMicro(qr.satang), feeSatang: NETWORK_FEE_SATANG,
      scenario: qr.scenario, expiresAt: Date.now() + (qr.scenario === "expire" ? 6_000 : QUOTE_MS),
    });
    return "ok";
  }, []);

  const value = useMemo<Store>(() => ({
    wallet, order, read,
    connect: () => setWallet((w) => ({ ...w, connected: true })),
    deposit: (m, gas) => setWallet((w) => ({ ...w, usdcMicro: w.usdcMicro + m, hasGas: w.hasGas || gas })),
    spend: (m) => setWallet((w) => ({ ...w, usdcMicro: w.usdcMicro - m })),
    requote: () => setOrder((o) => o && { ...o, ref: newRef(), scenario: "ok", expiresAt: Date.now() + QUOTE_MS }),
    clearProblem: () => setOrder((o) => o && { ...o, scenario: "ok" }),
    markPaid: () => setOrder((o) => o && { ...o, paidAt: Date.now() }),
  }), [wallet, order, read]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
