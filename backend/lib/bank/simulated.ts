import type {
  BankHealth,
  BankMode,
  BankRail,
  PayoutRequest,
  PayoutResult,
  SlipVerification,
  SlipVerificationRequest,
} from "./types";

const SLIP_SATANG = 100n;

/** Offline rail: no bank API is called. Used in tests and when BANK_MODE is not sandbox. */
export function createSimulatedBankRail(mode: BankMode = "simulated"): BankRail {
  return {
    provider: "simulated",
    mode,

    async health(): Promise<BankHealth> {
      return {
        ok: true,
        provider: "simulated",
        mode,
        detail: "local simulator; no bank API is called",
      };
    },

    async verifySlip(input: SlipVerificationRequest): Promise<SlipVerification> {
      return {
        verified: true,
        provider: "simulated",
        mode,
        sendingBank: input.sendingBank,
        transRef: input.transRef,
        amountThb: "1.00",
        amountSatang: SLIP_SATANG.toString(),
        currency: "764",
        transDate: "20260401",
        transTime: "10:15:07",
        senderName: "SIMULATED SENDER",
        receiverName: "SIMULATED MERCHANT",
        amountMatches:
          input.expectedSatang === undefined ? undefined : input.expectedSatang === SLIP_SATANG,
        sandbox: true,
        message: "SIMULATED: no money was sent",
      };
    },

    createPayout: simulatedPayout,
  };
}

export async function simulatedPayout(this: BankRail, input: PayoutRequest): Promise<PayoutResult> {
  return {
    provider: this.provider,
    mode: this.mode,
    ref: input.demoRef,
    status: "simulated",
    simulated: true,
    message: "SIMULATED: no money was sent",
  };
}
