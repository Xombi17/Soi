import { ImageResponse } from "next/og";
import { APP_NAME } from "@/lib/config";

export const alt = `${APP_NAME}: scan a Thai QR or protect a booking, and pay in USDC. Testnet demo.`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The colours of styles/tokens.css, which cannot be read here.
export default function Preview() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#f8f5eb", color: "#171714" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 72, letterSpacing: -4 }}>
            {APP_NAME}
            <span style={{ color: "#ff692c", marginLeft: 6 }}>{"//"}</span>
          </div>
          <div style={{ display: "flex", fontSize: 32, padding: "12px 32px", borderRadius: 99, background: "#ff692c" }}>Testnet demo</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 108, lineHeight: 1, letterSpacing: -6 }}>
          <span>One wallet,</span>
          <span style={{ color: "#2348ee" }}>two ways to travel.</span>
        </div>
        <div style={{ display: "flex", fontSize: 36, color: "#5d5a51" }}>Scan a Thai QR or protect a booking, and pay in test USDC.</div>
      </div>
    ),
    size,
  );
}
