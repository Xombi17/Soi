import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// iOS rounds the corners itself.
export default function AppleIcon() {
  return new ImageResponse(
    (
      <svg width="180" height="180" viewBox="0 0 64 64">
        <rect width="64" height="64" fill="#171714" />
        <path d="M43 20C37 13 20 15 20 25c0 10 24 4 24 15 0 10-17 12-24 5" fill="none" stroke="#ff692c" strokeWidth="8" strokeLinecap="round" />
      </svg>
    ),
    size,
  );
}
