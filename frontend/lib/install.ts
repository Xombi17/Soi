export type InstallHelp = "button" | "ios" | null;

export type InstallFacts = {
  userAgent: string;
  platform: string;
  touchPoints: number;
  /** Already opened from the home screen. */
  standalone: boolean;
  /** The browser has offered its own install dialog. */
  prompt: boolean;
};

/** Which way to install can be offered here, if any. */
export function installHelp({ userAgent, platform, touchPoints, standalone, prompt }: InstallFacts): InstallHelp {
  if (standalone) return null;
  if (prompt) return "button";
  // iPadOS calls itself a Mac; a Mac has no touch screen.
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && touchPoints > 1);
  // Only Safari's own name. Wallet and app browsers leave out "Version/" or add theirs, and the steps would not work there.
  const safari = /Version\/[\d.]+.*Safari\//.test(userAgent) && !/MetaMask|Trust|Coinbase|Phantom|Rainbow|OKX|TokenPocket|BitKeep|Bitget/i.test(userAgent);
  return ios && safari ? "ios" : null;
}
