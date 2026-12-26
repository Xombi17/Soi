const SHARE_MS = 10_000;

type Answer = { body: string; init: ResponseInit };
type Shared = { answer: Promise<Answer>; until: number };

// On globalThis like the clients the checks use: Next dev reloads modules.
const globals = globalThis as typeof globalThis & { ethcmHealth?: Map<string, Shared> };

/**
 * One check for all callers of a health route: anyone may call it, and each check costs chain, Redis
 * or bank requests. A check still running is shared, and its result for 10 s more.
 */
export async function sharedHealth(name: string, check: () => Promise<Response>): Promise<Response> {
  const answers = (globals.ethcmHealth ??= new Map());
  let shared = answers.get(name);
  if (!shared || Date.now() >= shared.until) {
    const next: Shared = {
      // Kept as text: a Response body can be read only once.
      answer: check().then(async (res) => ({
        body: await res.text(),
        init: { status: res.status, headers: [...res.headers] },
      })),
      until: Infinity,
    };
    const settled = () => {
      next.until = Date.now() + SHARE_MS;
    };
    next.answer.then(settled, settled);
    answers.set(name, (shared = next));
  }
  const { body, init } = await shared.answer;
  return new Response(body, init);
}
