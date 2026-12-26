import { Anuphan, Figtree, JetBrains_Mono } from "next/font/google";

const sans = Figtree({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });
const thai = Anuphan({ subsets: ["thai"], variable: "--font-thai", display: "swap" });

export const fonts = `${sans.variable} ${mono.variable} ${thai.variable}`;
