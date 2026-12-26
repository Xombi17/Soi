import type { PromptPayTarget } from "@ethcm/qr";

export function thaiPhone({ type, value }: PromptPayTarget) {
  const match = type === "phone" && /^0066(\d{2})(\d{3})(\d{4})$/.exec(value);
  return match ? `0${match[1]}-${match[2]}-${match[3]}` : undefined;
}
