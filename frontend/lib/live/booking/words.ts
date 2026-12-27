/** The contract's and the wallet's reasons for refusing, in plain words. */
export function reasonWords(reason: string | undefined, network = "Arbitrum Sepolia"): string {
  if (!reason) return "The network would not accept it.";
  const known: Record<string, string> = {
    "booking exists": "This booking is already on the network.",
    "not offered": "The booking is no longer waiting for this.",
    "not accepted": "The booking is not waiting for this.",
    "not seller": "Only the seller's wallet can do this.",
    "not payer": "Only the payer's wallet can do this.",
    "accept expired": "The time to accept has passed.",
    "accept deadline open": "The seller still has time to accept.",
    "complaint window open": "Only the payer can release before the review time ends.",
    "complaint window closed": "The time to report a problem has ended.",
    "insufficient fee": "The court fee was too low.",
    "insufficient funds": "There is not enough test ETH for the network fee.",
    "cancelled in the wallet": "You cancelled it in your wallet.",
    "no wallet connected": "No wallet is connected.",
    "wrong network": `Your wallet is on another network. Switch to ${network}.`,
  };
  if (Object.hasOwn(known, reason)) return known[reason];
  if (/allowance/i.test(reason)) return "The allowed tUSD was not seen yet. Try again in a moment.";
  if (/balance/i.test(reason)) return "There is not enough test tUSD in this wallet.";
  return "The network would not accept it.";
}
