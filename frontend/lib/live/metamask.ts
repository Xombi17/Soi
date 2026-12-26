/**
 * MetaMask on a phone browser: opens the MetaMask app and keeps the session in our page, with our login.
 * wagmi's connector, with three things put right.
 */
import { numberToHex, type Chain } from "viem";
import type { CreateConnectorFn } from "wagmi";
import { metaMask } from "wagmi/connectors";

export const METAMASK_ID = "metaMaskSDK";

type Dapp = { name: string; url: string };

export function metaMaskApp(dapp: Dapp, chains: readonly Chain[]) {
  let ready: Promise<unknown> | undefined;
  // wagmi replaces the `analytics` option with its own, so the SDK is set up first: it never turns them back on.
  const prepare = () => (ready ??= import("@metamask/connect-evm").then(({ createEVMClient }) => createEVMClient({
    dapp,
    api: { supportedNetworks: Object.fromEntries(chains.map((c) => [numberToHex(c.id), c.rpcUrls.default.http[0]!])) },
    analytics: { enabled: false },
    skipAutoAnnounce: true,
  })).catch((error) => { ready = undefined; throw error; }));

  const inner = metaMask({ dapp });
  const connector: CreateConnectorFn = (config) => {
    const made = inner(config) as any;
    const { getInstance, getProvider, isAuthorized, connect } = made;
    let asked = false;
    // wagmi asks every connector on each page load. Only someone who used this one should download the SDK.
    const used = async () => asked || (await config.storage?.getItem("recentConnectorId")) === METAMASK_ID;
    return Object.assign(made, {
      // With its `rdns` wagmi would drop the MetaMask extension from the list in favour of this.
      rdns: undefined,
      async getInstance(this: unknown) { await prepare(); return getInstance.call(this); },
      async getProvider(this: unknown, ...args: unknown[]) { return (await used()) ? getProvider.apply(this, args) : undefined; },
      async isAuthorized(this: unknown) { return (await used()) && isAuthorized.call(this); },
      connect(this: unknown, ...args: unknown[]) { asked = true; return connect.apply(this, args); },
    });
  };
  return { connector, prepare };
}
