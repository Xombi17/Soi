import { describe, expect, it } from "vitest";
import { getAddress, isAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  QUOTE_TYPEHASH,
  addresses,
  getContractAddress,
  hashQuoteTypedData,
  quoteTypedData,
  recoverQuoteSigner,
  type PromptPayQuote,
} from "../src/index";

const VECTOR_CHAIN_ID = 10;
const VECTOR_CONTRACT = "0x2222222222222222222222222222222222222222" as const;

const vectorQuote: PromptPayQuote = {
  orderId: "0x7dfd8274209068e4ed212cd6fa902f6f1274f4cc56d9bbb1d5b0c6a2c9aad7ba",
  payer: "0x1111111111111111111111111111111111111111",
  qrCommitment: "0x3cb0616c711623a1d68e1f9586771ba17ba4fed4d9f29f03eea1831c122fc949",
  thbSatang: 12_345n,
  tokenAmount: 5_000_000n,
  expiry: 1_800_000_000n,
};

describe("PromptPayTreasury EIP-712", () => {
  it("matches the verified Quote typehash", () => {
    expect(QUOTE_TYPEHASH).toBe("0xcc092a1547664a90f5273989d6a21aa12cbe24408608465dd8ec1cad8ac9da33");
  });

  it("matches the cross-checked digest vector", () => {
    expect(hashQuoteTypedData(VECTOR_CHAIN_ID, VECTOR_CONTRACT, vectorQuote)).toBe(
      "0x5d62c5f538201ad19846ff1d212f70ca8ef9fa1a87e8675070a29d48350955e6",
    );
  });

  it("signs and recovers the quote signer", async () => {
    const account = privateKeyToAccount(
      "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
    );
    const typedData = quoteTypedData(VECTOR_CHAIN_ID, VECTOR_CONTRACT, vectorQuote);
    const signature = await account.signTypedData(typedData);
    await expect(
      recoverQuoteSigner(VECTOR_CHAIN_ID, VECTOR_CONTRACT, vectorQuote, signature),
    ).resolves.toBe(account.address);
  });
});

describe("addresses.json", () => {
  it("contains all four networks with chain ids", () => {
    expect(Object.fromEntries(Object.entries(addresses).map(([name, network]) => [name, network.chainId]))).toEqual({
      optimism: 10,
      optimismSepolia: 11155420,
      arbitrumOne: 42161,
      arbitrumSepolia: 421614,
    });
  });

  it("uses checksummed addresses", () => {
    for (const [name, network] of Object.entries(addresses)) {
      expect(isAddress(network.usdc), `USDC checksum on ${name}`).toBe(true);
      expect(getAddress(network.usdc)).toBe(network.usdc);
      for (const [contractName, entry] of Object.entries(network.contracts)) {
        if (entry.address !== null) {
          expect(isAddress(entry.address), `${contractName} checksum on ${name}`).toBe(true);
        }
        for (const previous of entry.previous) {
          expect(isAddress(previous), `${contractName} previous on ${name}`).toBe(true);
        }
      }
      if (network.kleros) {
        expect(isAddress(network.kleros.klerosCore), `KlerosCore checksum on ${name}`).toBe(true);
        expect(isAddress(network.kleros.disputeTemplateRegistry), `registry checksum on ${name}`).toBe(true);
      }
    }
  });

  it("records the Optimism Sepolia tUSD treasury as the canonical Quick Pay contract", () => {
    expect(getContractAddress("optimismSepolia", "PromptPayTreasury")).toBe(
      "0x023cb527983155E6cC88E36063FDFEef32Ced9e3",
    );
    expect(addresses.optimismSepolia.contracts.PromptPayTreasury?.deployBlock).toBe(53255891);
    expect(addresses.optimismSepolia.contracts.PromptPayTreasury?.previous).toEqual([
      "0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0",
    ]);
    expect(getContractAddress("optimismSepolia", "PromptPayTreasuryUsdc")).toBe(
      "0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0",
    );
  });

  it("records the Arbitrum Sepolia ProtectedBooking deployment", () => {
    expect(getContractAddress("arbitrumSepolia", "ProtectedBooking")).toBe(
      "0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e",
    );
    expect(addresses.arbitrumSepolia.contracts.ProtectedBooking?.deployBlock).toBe(341183149);
    expect(addresses.arbitrumSepolia.kleros?.courtId).toBe(8);
    expect(addresses.arbitrumSepolia.kleros?.minJurors).toBe(3);
    expect(addresses.arbitrumSepolia.kleros?.templateId).toBe(216);
  });

  it("throws for an undeployed contract", () => {
    expect(() => getContractAddress("optimism", "PromptPayTreasury")).toThrow(/No PromptPayTreasury address/);
  });
});
