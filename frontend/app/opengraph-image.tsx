import { ImageResponse } from "next/og";
import { Mark } from "@/components/mark";
import { APP_NAME } from "@/lib/config";

export const alt = `${APP_NAME}: scan a Thai QR and pay with test tUSD`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The colours of styles/tokens.css, which cannot be read here.
export default function Preview() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#f8f5eb", color: "#171714" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 72, letterSpacing: -4 }}>
            <Mark size={76} />
            {APP_NAME}
          </div>
          <div style={{ display: "flex", fontSize: 32, padding: "12px 32px", borderRadius: 99, background: "#ff692c" }}>Testnet</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 108, lineHeight: 1, letterSpacing: -6 }}>
          <span>One wallet,</span>
          <span style={{ color: "#2348ee" }}>scan like a local.</span>
        </div>
        <div style={{ display: "flex", fontSize: 36, color: "#5d5a51" }}>Scan a Thai QR and pay with test tUSD</div>
      </div>
    ),
    size,
  );
}
