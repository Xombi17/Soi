// An in-memory stand-in for the Upstash REST API, so tests drive the real SDK with no network.
import { RELEASE_LOCK_SCRIPT } from "@/lib/store/redis";

export type Command = (string | number)[];
type Reply = { result: string | number | string[] | null } | { error: string };

/** `now` returns unix seconds. */
export function createFakeUpstash(now: () => number) {
  const entries = new Map<string, { value: string; expiresAt: number | null }>();
  const lists = new Map<string, string[]>();
  const commands: Command[] = [];
  let lose: ((command: Command) => boolean) | undefined;

  function live(key: string) {
    const entry = entries.get(key);
    if (entry && entry.expiresAt !== null && now() >= entry.expiresAt) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  }

  function bounds(length: number, start: number, stop: number): [number, number] {
    const from = start < 0 ? Math.max(0, length + start) : start;
    const to = stop < 0 ? length + stop : stop;
    return [from, Math.min(length - 1, to)];
  }

  function run(command: Command): Reply {
    commands.push(command);
    const [name, ...args] = command;
    const key = String(args[0]);
    switch (String(name).toLowerCase()) {
      case "get":
        return { result: live(key)?.value ?? null };
      case "set": {
        const flags = args.slice(2).map((a) => String(a).toLowerCase());
        if (flags.includes("nx") && live(key)) return { result: null };
        const ex = flags.indexOf("ex");
        const expiresAt = ex < 0 ? null : now() + Number(flags[ex + 1]);
        entries.set(key, { value: String(args[1]), expiresAt });
        return { result: "OK" };
      }
      case "incr": {
        const entry = live(key);
        const value = Number(entry?.value ?? 0) + 1;
        if (!Number.isSafeInteger(value)) return { error: "ERR value is not an integer" };
        entries.set(key, { value: String(value), expiresAt: entry?.expiresAt ?? null });
        return { result: value };
      }
      case "del": {
        const removed = Boolean(live(key) && entries.delete(key));
        const removedList = lists.delete(key);
        return { result: removed || removedList ? 1 : 0 };
      }
      case "eval": {
        const [script, , target, token] = args.map(String);
        if (script !== RELEASE_LOCK_SCRIPT) return { error: "ERR unknown script" };
        if (live(target!)?.value !== token) return { result: 0 };
        entries.delete(target!);
        return { result: 1 };
      }
      case "lpush": {
        const list = lists.get(key) ?? [];
        // Redis LPUSH pushes each value to the head in argument order.
        for (const value of args.slice(1).map(String)) list.unshift(value);
        lists.set(key, list);
        return { result: list.length };
      }
      case "lrange": {
        const list = lists.get(key) ?? [];
        const [from, to] = bounds(list.length, Number(args[1]), Number(args[2]));
        return { result: from > to ? [] : list.slice(from, to + 1) };
      }
      case "ltrim": {
        const list = lists.get(key);
        if (!list) return { result: "OK" };
        const [from, to] = bounds(list.length, Number(args[1]), Number(args[2]));
        const kept = from > to ? [] : list.slice(from, to + 1);
        if (kept.length === 0) lists.delete(key);
        else lists.set(key, kept);
        return { result: "OK" };
      }
      default:
        return { error: `ERR unknown command ${name}` };
    }
  }

  async function fetch(url: string | URL | Request, init?: RequestInit): Promise<Response> {
    const body = JSON.parse(String(init?.body)) as Command | Command[];
    const piped = String(url).endsWith("/pipeline");
    const sent = piped ? (body as Command[]) : [body as Command];
    const replies = sent.map(run);
    if (lose && sent.some(lose)) {
      lose = undefined;
      // The command has run; only its reply never arrives.
      throw new TypeError("fetch failed");
    }
    return Response.json(piped ? replies : replies[0]);
  }

  return {
    fetch,
    commands,
    /** The next request holding a matching command runs, then fails as if the network dropped. */
    loseReplyTo(matches: (command: Command) => boolean) {
      lose = matches;
    },
  };
}
