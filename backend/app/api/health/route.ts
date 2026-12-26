import type { ChainMode, HealthResponse } from "@ethcm/api";

import { getChain } from "@/lib/chain";
import { chainMode } from "@/lib/env";
import { errorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";

export function GET(): Response {
  let mode: ChainMode;
  try {
    mode = chainMode();
  } catch (e) {
    return errorResponse(e);
  }

  try {
    const { treasury } = getChain();
    return Response.json({
      ok: true,
      chain: treasury.chainId,
      contract: treasury.contract,
      mode,
    } satisfies HealthResponse);
  } catch (e) {
    if (mode !== "live") return errorResponse(e);
    return Response.json({ ok: false, chain: 10, contract: null, mode } satisfies HealthResponse, {
      status: 503,
    });
  }
}
