import type { ChainMode, HealthResponse } from "@ethcm/api";

import { configuredChain, configuredTreasury, getChain, getLiveChain } from "@/lib/chain";
import { chainMode } from "@/lib/env";
import { describeError, errorResponse } from "@/lib/errors";
import { sharedHealth } from "@/lib/health";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const STORE_CHECK_MS = 5_000;

function orNull<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

async function checkStore(): Promise<void> {
  const store = getStore();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(reject, STORE_CHECK_MS);
  });
  try {
    await Promise.race([store.get("health:probe"), late]);
  } catch {
    throw new Error("could not read from the Quick Pay Redis store");
  } finally {
    clearTimeout(timer);
  }
}

export function GET(): Promise<Response> {
  return sharedHealth("api", check);
}

async function check(): Promise<Response> {
  let mode: ChainMode;
  try {
    mode = chainMode();
  } catch (e) {
    return errorResponse(e);
  }

  try {
    if (mode === "live") await Promise.all([getLiveChain().check(), checkStore()]);
    const { treasury } = getChain();
    return Response.json({
      ok: true,
      chain: treasury.chainId,
      contract: treasury.contract,
      mode,
    } satisfies HealthResponse);
  } catch (e) {
    if (mode !== "live") return errorResponse(e);
    // The response shape has no room for a reason.
    console.error(describeError(e));
    return Response.json(
      {
        ok: false,
        chain: orNull(configuredChain)?.id ?? 10,
        contract: orNull(configuredTreasury),
        mode,
      } satisfies HealthResponse,
      { status: 503 },
    );
  }
}
