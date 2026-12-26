import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// iOS rounds the corners itself.
export default function AppleIcon() {
  return new ImageResponse(
    (
      <svg width="180" height="180" viewBox="0 0 64 64">
        <rect width="64" height="64" fill="#171714" />
        <path d="M26 14 14 50M46 14 34 50" stroke="#ff692c" strokeWidth="9" strokeLinecap="round" />
      </svg>
    ),
    size,
  );
}
