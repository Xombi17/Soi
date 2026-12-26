import type { ChainMode, HealthResponse } from "@ethcm/api";

import { configuredChain, configuredTreasury, getChain, getLiveChain } from "@/lib/chain";
import { chainMode } from "@/lib/env";
import { describeError, errorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";

function orNull<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

export async function GET(): Promise<Response> {
  let mode: ChainMode;
  try {
    mode = chainMode();
  } catch (e) {
    return errorResponse(e);
  }

  try {
    if (mode === "live") await getLiveChain().check();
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
