export function evidenceMessage({ chainId, contract, bookingId, evidenceHash, expiresAt }: {
  chainId: number;
  contract: string;
  bookingId: string;
  evidenceHash: string;
  expiresAt: number;
}): string {
  return [
    "Soi booking evidence authorization",
    `Chain ID: ${chainId}`,
    `Booking contract: ${contract.toLowerCase()}`,
    `Booking ID: ${bookingId.toLowerCase()}`,
    `Evidence hash: ${evidenceHash.toLowerCase()}`,
    `Expires at: ${expiresAt}`,
  ].join("\n");
}
