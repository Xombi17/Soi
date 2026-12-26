// Test-only PromptPay payload builder, with its own CRC so parseQr is not checked against itself.
export const DEMO_PROXY = "0066000000000";

const field = (tag: string, value: string) => tag + String(value.length).padStart(2, "0") + value;

export function qrPayload({ proxy = DEMO_PROXY, amount }: { proxy?: string; amount?: string } = {}) {
  const data = [
    field("00", "01"),
    field("01", amount === undefined ? "11" : "12"),
    field("29", field("00", "A000000677010111") + field("01", proxy)),
    field("58", "TH"),
    field("53", "764"),
    amount === undefined ? "" : field("54", amount),
    "6304",
  ].join("");

  let crc = 0xffff;
  for (const byte of Buffer.from(data)) {
    let x = ((crc >> 8) ^ byte) & 0xff;
    x ^= x >> 4;
    crc = ((crc << 8) ^ (x << 12) ^ (x << 5) ^ x) & 0xffff;
  }
  return data + crc.toString(16).toUpperCase().padStart(4, "0");
}
