"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Hex } from "@ethcm/api";
import { useBalance, useConnect, useConnection, useConnectors, useDisconnect, useReadContract, useSwitchChain, type Connector } from "wagmi";
import { zeroAddress } from "viem";
import { toast } from "@/components/toast";
import { USDC_ABI } from "@/lib/live/abi";
import { BOOKING_CHAIN_ID, BOOKING_USDC_ADDRESS } from "@/lib/live/booking/chain";
import { CHAIN_ID, ETH_SEPOLIA_CHAIN_ID, TUSD_ADDRESS } from "@/lib/live/chain";
import { isRejected } from "@/lib/live/errors";
import { METAMASK_ID } from "@/lib/live/metamask";
import { prepareMetaMask } from "@/lib/live/wagmi";

export const shortAddress = (a: Hex) => `${a.slice(0, 6)}…${a.slice(-4)}`;

// Once reconnecting has ended in this tab, a later `connecting` is the person's own.
let booted = false;
// A wallet that never answers must not leave the screen waiting.
const BOOT_LIMIT_MS = 5_000;

function useBooted(busy: boolean) {
  const [done, setDone] = useState(booted);
  useEffect(() => {
    if (done) return;
    // The wait lets wagmi start reconnecting, which it does after the children's effects.
    const t = setTimeout(() => { booted = true; setDone(true); }, busy ? BOOT_LIMIT_MS : 50);
    return () => clearTimeout(t);
  }, [done, busy]);
  return done;
}

const CHAINS = {
  quickpay: { chainId: CHAIN_ID, token: TUSD_ADDRESS as `0x${string}` | undefined },
  booking: { chainId: BOOKING_CHAIN_ID, token: BOOKING_USDC_ADDRESS as `0x${string}` | undefined },
  bridgeSource: { chainId: ETH_SEPOLIA_CHAIN_ID, token: undefined as `0x${string}` | undefined },
} as const;

export function useWallet(chain: keyof typeof CHAINS = "quickpay") {
  const { chainId, token } = CHAINS[chain];
  const connection = useConnection();
  const { status } = connection;
  const ready = useBooted(status === "connecting" || status === "reconnecting");
  const address: Hex | undefined = ready && status === "connected" ? connection.address : undefined;
  const rightChain = !!address && connection.chainId === chainId;
  const tokens = useReadContract({ address: token ?? zeroAddress, abi: USDC_ABI, functionName: "balanceOf", args: address && [address], chainId, query: { enabled: !!address && !!token } });
  const gas = useBalance({ address, chainId, query: { enabled: !!address } });
  const { mutateAsync: change } = useSwitchChain();
  const { mutate: leave } = useDisconnect();
  const { refetch: readTokens } = tokens;
  const { refetch: readGas } = gas;

  const refresh = useCallback(async () => {
    if (address) await Promise.all([readTokens(), readGas()]);
  }, [address, readTokens, readGas]);
  const switchChain = useCallback(async () => {
    try {
      await change({ chainId });
      return true;
    } catch {
      return false;
    }
  }, [change, chainId]);
  const disconnect = useCallback(() => leave(), [leave]);

  return {
    ready, address, rightChain,
    usdc: address && token ? tokens.data : undefined,
    eth: address ? gas.data?.value : undefined,
    /** A balance could not be read. */
    failed: !!address && (tokens.isError || gas.isError),
    refresh, switchChain, disconnect,
  };
}

export function ConnectButton({ className = "btn go wide", children = "Connect wallet" }: { className?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{children}</button>
      {/* At the end of the body, so the styles around the button do not reach into the sheet. */}
      {open && createPortal(<ConnectSheet onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

/** Mounted only after a tap, so it may look at the browser while rendering. */
function ConnectSheet({ onClose }: { onClose: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const connectors = useConnectors();
  const { mutateAsync } = useConnect();
  const [pending, setPending] = useState<string>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => { if (!sheet.current?.open) sheet.current?.showModal(); }, []);

  const named = connectors.filter((c) => c.type === "injected" && c.id !== "injected");
  const generic = named.length || !("ethereum" in window) ? [] : connectors.filter((c) => c.id === "injected");
  const walletConnect = connectors.filter((c) => c.id === "walletConnect");
  // The extension and MetaMask's own browser are already listed, or are the browser wallet.
  const here = named.some((c) => c.id.startsWith("io.metamask"))
    || (!named.length && !!(window as { ethereum?: { isMetaMask?: boolean } }).ethereum?.isMetaMask);
  const app = here ? [] : connectors.filter((c) => c.id === METAMASK_ID);
  const offered = app.length > 0;
  useEffect(() => { if (offered) prepareMetaMask(); }, [offered]);
  const list = [...named, ...generic, ...app, ...walletConnect];
  const label = (c: Connector) => (c.id === "injected" ? "Browser wallet" : c.name);

  const join = async (connector: Connector) => {
    if (pending) return;
    setPending(connector.uid);
    setProblem(undefined);
    // Its window would sit under our dialog, which is in the top layer.
    if (connector.id === "walletConnect" || connector.id === METAMASK_ID) sheet.current?.close();
    try {
      await mutateAsync({ connector });
      toast("Wallet connected", "wallet");
      onClose();
    } catch (error) {
      setPending(undefined);
      setProblem(isRejected(error) ? "You declined in your wallet." : "Could not connect. Try again.");
      if (sheet.current && !sheet.current.open) sheet.current.showModal();
    }
  };

  return (
    <dialog ref={sheet} className="sheet" aria-labelledby="connect" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2 id="connect">Connect a wallet</h2>
      {list.length === 0 && <p>Open this page in your wallet app&apos;s browser.</p>}
      {list.map((c) => (
        <button key={c.uid} type="button" className="btn ink" disabled={!!pending} aria-busy={pending === c.uid} onClick={() => join(c)}>
          {label(c)}{pending === c.uid && <span className="spin" aria-hidden />}
        </button>
      ))}
      {pending && <p role="status">Waiting for your wallet. Approve the connection there.</p>}
      <p role="alert">{problem}</p>
      <button type="button" className="btn line" onClick={onClose}>Cancel</button>
    </dialog>
  );
}
