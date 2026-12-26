// ALLOWED_QR_OR_WALLETS mixes PromptPay proxy ids and 0x seller addresses. The two are kept
// apart here so a QR naming an address as its proxy id cannot pass on a seller's entry.
function entries(): string[] {
  return (process.env.ALLOWED_QR_OR_WALLETS ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

const isAddressEntry = (value: string) => value.toLowerCase().startsWith("0x");

export function isAllowedProxy(proxyId: string): boolean {
  return !isAddressEntry(proxyId) && entries().includes(proxyId);
}

export function isAllowedSeller(seller: string): boolean {
  const wanted = seller.toLowerCase();
  return isAddressEntry(wanted) && entries().some((entry) => entry.toLowerCase() === wanted);
}
