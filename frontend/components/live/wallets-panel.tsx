"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useConnection, useSignMessage } from "wagmi";
import type { Hex } from "@ethcm/api";
import { useUser } from "@/lib/account/session";
import { finishWalletLink, readWallets, startWalletLink, unlinkWallet } from "@/lib/account/wallets";
import { ApiFailure } from "@/lib/live/api";
import { isRejected } from "@/lib/live/errors";
import { shortAddress } from "./connect";

export function WalletsPanel() {
  const user = useUser();
  const { address, status } = useConnection();
  const { signMessageAsync } = useSignMessage();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const walletsQuery = useQuery({
    queryKey: ["wallets", user?.uid ?? ""],
    queryFn: readWallets,
    enabled: !!user,
    retry: 1,
    networkMode: "always",
  });
  const wallets = walletsQuery.data ?? [];
  const linked = !!address && wallets.some((wallet) => wallet.address.toLowerCase() === address.toLowerCase());

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["wallets", user?.uid ?? ""] }),
    queryClient.invalidateQueries({ queryKey: ["activity", user?.uid ?? ""] }),
  ]);

  const link = async () => {
    if (!address || busy) return;
    setBusy("link");
    setProblem(undefined);
    try {
      const challenge = await startWalletLink(address as Hex);
      const signature = await signMessageAsync({ message: challenge.message });
      await finishWalletLink(challenge.nonce, signature);
      await refresh();
    } catch (error) {
      setProblem(
        isRejected(error) ? "You declined the signature. Nothing was linked."
        : error instanceof ApiFailure ? error.message
        : "Could not link this wallet. Try again.",
      );
    } finally {
      setBusy(undefined);
    }
  };

  const unlink = async (target: Hex) => {
    if (busy) return;
    setBusy(target);
    setProblem(undefined);
    try {
      await unlinkWallet(target);
      await refresh();
    } catch (error) {
      setProblem(error instanceof ApiFailure ? error.message : "Could not unlink this wallet. Try again.");
    } finally {
      setBusy(undefined);
    }
  };

  if (!user) return null;
  const connected = status === "connected" || status === "connecting" || status === "reconnecting";
  return (
    <section className="wallets" aria-labelledby="wallets-title">
      <h2 id="wallets-title">Linked wallets</h2>
      <p className="history-quiet">Sign a message to link a wallet. No transaction, no gas.</p>
      {wallets.length > 0 && (
        <ul>
          {wallets.map((wallet) => (
            <li key={wallet.address}>
              <span>{shortAddress(wallet.address)}</span>
              <button type="button" className="btn line small" disabled={!!busy} aria-busy={busy === wallet.address} onClick={() => unlink(wallet.address)}>
                {busy === wallet.address ? "Unlinking…" : "Unlink"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {address && !linked && (
        <button type="button" className="btn line small" disabled={!!busy} aria-busy={busy === "link"} onClick={link}>
          {busy === "link" ? "Waiting for your wallet…" : `Link ${shortAddress(address)}`}
        </button>
      )}
      {!address && connected && <p className="history-quiet">Waiting for your wallet…</p>}
      {!address && !connected && <p className="history-quiet">Connect a wallet to link it.</p>}
      {walletsQuery.isError && <p className="history-quiet" role="alert">Could not read linked wallets.</p>}
      {problem && <p className="history-quiet" role="alert" data-loud>{problem}</p>}
    </section>
  );
}
