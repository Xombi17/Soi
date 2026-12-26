import { describe, expect, it } from "vitest";
import { getContractAddress, getNetwork } from "../src/index";
import ProtectedBookingAbi from "../abi/ProtectedBooking.json";

type AbiParameter = { name?: string; type: string; indexed?: boolean };
type AbiItem = {
  type: string;
  name?: string;
  inputs?: AbiParameter[];
  outputs?: AbiParameter[];
  stateMutability?: string;
};

const abi = ProtectedBookingAbi as AbiItem[];
const fn = (name: string) => abi.find((item) => item.type === "function" && item.name === name);
const event = (name: string) => abi.find((item) => item.type === "event" && item.name === name);
const fields = (parameters: AbiParameter[] | undefined) =>
  (parameters ?? []).map((parameter) => `${parameter.type} ${parameter.name ?? ""}`.trim());

describe("ProtectedBooking ABI", () => {
  it("has the agreed bookings getter in exact order", () => {
    expect(fn("bookings")?.stateMutability).toBe("view");
    expect(fields(fn("bookings")?.inputs)).toEqual(["bytes32 bookingId"]);
    expect(fields(fn("bookings")?.outputs)).toEqual([
      "address payer",
      "address seller",
      "uint256 amount",
      "uint64 serviceTime",
      "uint64 acceptDeadline",
      "uint64 complaintWindow",
      "bytes32 termsHash",
      "uint256 disputeId",
      "uint256 ruling",
      "uint8 status",
    ]);
  });

  it("has the BookingStatusChanged event with indexed bookingId", () => {
    expect(fn("bookings")).toBeTruthy();
    const changed = event("BookingStatusChanged");
    expect(changed?.inputs?.map((input) => ({ name: input.name, type: input.type, indexed: input.indexed }))).toEqual([
      { name: "bookingId", type: "bytes32", indexed: true },
      { name: "status", type: "uint8", indexed: false },
    ]);
  });

  it("has the dispute and rule entry points", () => {
    expect(fn("dispute")?.stateMutability).toBe("payable");
    expect(fields(fn("dispute")?.inputs)).toEqual(["bytes32 bookingId", "string _evidenceUri"]);
    expect(fn("rule")?.stateMutability).toBe("nonpayable");
    expect(fields(fn("rule")?.inputs)).toEqual(["uint256 disputeId", "uint256 ruling"]);
  });

  it("resolves the deployed Arbitrum Sepolia address", () => {
    expect(getContractAddress("arbitrumSepolia", "ProtectedBooking")).toBe(
      "0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e",
    );
  });

  it("resolves the tUSD stack on Optimism Sepolia", () => {
    expect(getContractAddress("optimismSepolia", "TestUSD")).toBe("0x4c14629dAfF3CBd8968F42c574eDb278986CFB96");
    expect(getContractAddress("optimismSepolia", "EthToTusdSwap")).toBe("0xA7a1aD526859d81B8C0507a9ef408d0fA6466859");
    expect(getContractAddress("optimismSepolia", "PromptPayTreasuryTusd")).toBe(
      "0x023cb527983155E6cC88E36063FDFEef32Ced9e3",
    );
    expect(getNetwork("optimismSepolia").tusd).toBe("0x4c14629dAfF3CBd8968F42c574eDb278986CFB96");
  });
});
