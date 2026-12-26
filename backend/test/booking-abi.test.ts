// The hand-typed ABI against the one built from the deployed contract's source. The getter is read
// by position, so two swapped fields would decode silently into each other's values.
import builtAbi from "@ethcm/contracts/abi/ProtectedBooking.json";
import { getAbiItem, toEventSelector, toFunctionSelector, zeroAddress } from "viem";
import { describe, expect, it } from "vitest";

import { BOOKING_ABI, bookingFields } from "@/lib/chain/booking-abi";

type Param = { name?: string; type: string; indexed?: boolean };
type Entry = {
  type: string;
  name?: string;
  stateMutability?: string;
  inputs?: readonly Param[];
  outputs?: readonly Param[];
};

// Drops the artifact's internalType and fills in `indexed`, which parseAbi leaves off when false.
const params = (list: readonly Param[] = []) =>
  list.map(({ name = "", type, indexed = false }) => ({ name, type, indexed }));

const shape = ({ type, name, stateMutability, inputs, outputs }: Entry) => ({
  type,
  name,
  stateMutability,
  inputs: params(inputs),
  outputs: params(outputs),
});

describe("BOOKING_ABI", () => {
  it.each(BOOKING_ABI.map((entry) => [entry.name, entry] as const))(
    "%s matches the built contract",
    (name, entry) => {
      const built = (builtAbi as Entry[]).filter((e) => e.name === name);
      expect(built).toHaveLength(1);
      expect(shape(entry)).toEqual(shape(built[0]!));
    },
  );

  it("reads the getter's fields in the contract's order", () => {
    const { outputs } = getAbiItem({ abi: BOOKING_ABI, name: "bookings" });
    expect(outputs.map(({ type, name }) => `${type} ${name}`)).toEqual([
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

  it("takes each field from its place", () => {
    const payer = `0x${"6d".repeat(20)}` as const;
    const hash = `0x${"7e".repeat(32)}` as const;
    expect(
      bookingFields([payer, zeroAddress, 1n, 2n, 3n, 4n, hash, 5n, 3n, 6]),
    ).toStrictEqual({
      payer,
      seller: zeroAddress,
      amount: 1n,
      serviceTime: 2n,
      acceptDeadline: 3n,
      complaintWindow: 4n,
      termsHash: hash,
      disputeId: 5n,
      ruling: 3n,
      status: 6,
    });
  });

  it("calls dispute(bytes32,string) and filters on the status event's topic", () => {
    const dispute = getAbiItem({ abi: BOOKING_ABI, name: "dispute" });
    const changed = getAbiItem({ abi: BOOKING_ABI, name: "BookingStatusChanged" });
    expect(toFunctionSelector(dispute)).toBe("0x84146b9d");
    expect(toFunctionSelector(getAbiItem({ abi: BOOKING_ABI, name: "accept" }))).toBe("0xe4725ba1");
    expect(toEventSelector(changed)).toBe(
      "0x41531607ec9cfe2e3d7c53d2ff045850f0753985cf625c899e955706f2ab28a5",
    );
  });
});
