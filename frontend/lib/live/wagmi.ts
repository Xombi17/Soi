import { createConfig, http, injected } from "wagmi";
import { arbitrumSepolia, optimismSepolia, sepolia } from "wagmi/chains";
import { walletConnect } from "wagmi/connectors";
import { APP_NAME } from "../config.ts";
import { ETH_SEPOLIA_RPC_URL } from "./chain.ts";

const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;

export const wagmiConfig = createConfig({
  chains: [optimismSepolia, arbitrumSepolia, sepolia],
  connectors: [
    injected(),
    // Browser only: WalletConnect opens indexedDB as soon as it is set up.
    ...(projectId && typeof window !== "undefined"
      ? [walletConnect({
          projectId,
          metadata: {
            name: APP_NAME,
            description: "Scan a Thai QR with test USDC. No money is sent to shops.",
            url: window.location.origin,
            icons: [],
          },
        })]
      : []),
  ],
  transports: {
    [optimismSepolia.id]: http(),
    [arbitrumSepolia.id]: http(),
    [sepolia.id]: http(ETH_SEPOLIA_RPC_URL),
  },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
