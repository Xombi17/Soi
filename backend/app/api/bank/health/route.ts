import { getBankRail } from "@/lib/bank";
import { describeError, errorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  let rail;
  try {
    rail = getBankRail();
  } catch (e) {
    return errorResponse(e);
  }
  try {
    const health = await rail.health();
    return Response.json(health, { status: health.ok ? 200 : 503 });
  } catch (e) {
    console.error(describeError(e));
    return Response.json(
      {
        ok: false,
        provider: rail.provider,
        mode: rail.mode,
        detail: "bank rail check failed",
      },
      { status: 503 },
    );
  }
}
