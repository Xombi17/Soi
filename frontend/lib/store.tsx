"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { IconName } from "@/components/soi";
import { MAX_SATANG, satangToUsdcMicro } from "./money.ts";
import { NETWORK_FEE_SATANG, QUOTE_MS } from "./config.ts";
import { parseQr, type Scenario } from "./qr.ts";
import { TOKENS, tokensFor, type TokenId } from "./tokens.ts";

/** Everything here is a stand-in for the wallet, quote API and contract. No request leaves the browser. */
export type Order = {
  ref: string; satang: bigint; usdcMicro: bigint; feeSatang: bigint;
  scenario: Scenario; expiresAt: number; paidAt?: number; paidWith?: TokenId;
};
export type ReadResult = "ok" | "unsupported" | "not-listed" | "too-much";
type Wallet = { connected: boolean; usdcMicro: bigint; hasGas: boolean };
type Balances = Record<Exclude<TokenId, "USDC">, bigint>;

/** `micro` is signed: negative when money left the wallet. `paid` names the amount when it was not paid in USDC. */
export type Activity = { id: number; icon: IconName; title: string; note: string; micro: bigint; satang?: bigint; paid?: string };

type Store = {
  activity: Activity[]; log(entry: Omit<Activity, "id">): void;
  wallet: Wallet; order: Order | null;
  /** Holdings other than USDC, which stays in `wallet.usdcMicro`. */
  balances: Balances; payWith: TokenId; setPayWith(id: TokenId): void;
  connect(): void; deposit(micro: bigint, gas: boolean): void; spend(usdcMicro: bigint, tokenId?: TokenId): void;
  read(payload: string): ReadResult; requote(): void; clearProblem(): void; markPaid(paidWith?: TokenId): void;
};
const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("StoreProvider is missing");
  return s;
};

/** Spec 3.4: sequential DEMO- references. The backend issues the real sequence. */
let orders = 0;
const newRef = () => `DEMO-${String(++orders).padStart(4, "0")}`;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<Wallet>({ connected: false, usdcMicro: TOKENS.USDC.balance, hasGas: true });
  const [balances, setBalances] = useState<Balances>({ USDT: TOKENS.USDT.balance, DAI: TOKENS.DAI.balance, ETH: TOKENS.ETH.balance });
  const [payWith, setPayWith] = useState<TokenId>("USDC");
  const [order, setOrder] = useState<Order | null>(null);

  const [activity, setActivity] = useState<Activity[]>([]);
  const log = useCallback((entry: Omit<Activity, "id">) => setActivity((a) => [{ ...entry, id: a.length }, ...a]), []);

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
    wallet, order, activity, log, read, balances, payWith, setPayWith,
    connect: () => setWallet((w) => ({ ...w, connected: true })),
    deposit: (m, gas) => setWallet((w) => ({ ...w, usdcMicro: w.usdcMicro + m, hasGas: w.hasGas || gas })),
    spend: (m, id = "USDC") => id === "USDC"
      ? setWallet((w) => ({ ...w, usdcMicro: w.usdcMicro - m }))
      : setBalances((b) => ({ ...b, [id]: b[id] - tokensFor(m, id) })),
    requote: () => setOrder((o) => o && { ...o, scenario: "ok", expiresAt: Date.now() + QUOTE_MS }),
    clearProblem: () => setOrder((o) => o && { ...o, scenario: "ok" }),
    markPaid: (paidWith = "USDC") => setOrder((o) => o && { ...o, paidAt: Date.now(), paidWith }),
  }), [wallet, order, activity, log, read, balances, payWith]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
