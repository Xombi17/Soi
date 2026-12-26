import type { ErrorCode, Hex } from "@ethcm/api";
import { getAddress, isAddress } from "viem";
import { z } from "zod";

import { ApiException, errorResponse } from "@/lib/errors";

const MAX_BODY_BYTES = 16 * 1024;

/** Lower-cased, so one id cannot become two store keys. */
export const bytes32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((v) => v.toLowerCase() as Hex);

export const address = z
  .string()
  .refine((v) => isAddress(v))
  .transform((v) => getAddress(v));

export const decimalString = z
  .string()
  .max(40)
  .regex(/^\d+(\.\d+)?$/);

// Counted while streaming: content-length can be absent or wrong.
async function readLimited(req: Request): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Every failure is a 400 carrying `code`. Messages never echo the body: it may hold a QR payload. */
export async function readJson<T extends z.ZodType>(
  req: Request,
  schema: T,
  code: ErrorCode,
): Promise<z.output<T>> {
  const fail = (message: string): never => {
    throw new ApiException(code, message, 400);
  };

  const text = await readLimited(req);
  if (text === null) return fail("request body is too large");

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("request body is not valid JSON");
  }

  const result = schema.safeParse(json);
  if (!result.success) {
    const field = result.error.issues[0]?.path.join(".");
    return fail(field ? `invalid field: ${field}` : "invalid request body");
  }
  return result.data;
}

export function route<Context>(handler: (req: Request, context: Context) => Promise<Response>) {
  return async (req: Request, context: Context): Promise<Response> => {
    try {
      return await handler(req, context);
    } catch (e) {
      return errorResponse(e);
    }
  };
}
