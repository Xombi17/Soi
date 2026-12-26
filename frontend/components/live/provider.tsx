"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { disconnect } from "wagmi/actions";
import { onSwitch } from "@/lib/account/session";
import { wagmiConfig } from "@/lib/live/wagmi";

export function LiveProvider({ children }: { children: ReactNode }) {
  const [queries] = useState(() => new QueryClient());
  // A second person logging in on this phone must not find the first one's wallet connected.
  useEffect(() => onSwitch(() => void disconnect(wagmiConfig).catch(() => {})), []);
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queries}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
