import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

export function stubWorkflow() {
  const nodes = new Map();
  function register(definition) {
    const stub = {
      ...definition,
      cases: new Map(),
      to(target) { this.next = target; return this; },
      onCase(index, target) { this.cases.set(index, target); return this; },
      onTrue(target) { this.yes = target; return this; },
      onFalse(target) { this.no = target; return this; },
    };
    nodes.set(definition.config.name, stub);
    return stub;
  }
  const workflow = {
    starts: [],
    add(target) { this.starts.push(target); return this; },
    to() { return this; },
    group() { return this; },
  };
  const source = readFileSync(new URL("../n8n/tourist-concierge.ts", import.meta.url), "utf8");
  runInNewContext(source.replace("export default workflow(", "workflow("), {
    trigger: register,
    node: register,
    switchCase: register,
    ifElse: register,
    expr: (expression) => ({ expression }),
    placeholder: (value) => value,
    newCredential: (value) => value,
    workflow: () => workflow,
  });
  return { nodes, workflow };
}

export function evaluate(value, json, lookUp = () => undefined) {
  return value?.expression
    ? runInNewContext(value.expression.slice(2, -2).trim(), { $json: json, $: lookUp })
    : value;
}

export function parse(nodes, text) {
  return Object.fromEntries(
    nodes.get("Parse Update").config.parameters.assignments.assignments.map(({ name, value }) => [
      name,
      evaluate(value, { message: { chat: { id: 42 }, text } }),
    ]),
  );
}

export function bookingReply(response, bookingId) {
  const { nodes } = stubWorkflow();
  const parsed = parse(nodes, `/booking ${bookingId}`);
  const { value } = nodes.get("Format Booking Reply").config.parameters.assignments.assignments
    .find(({ name }) => name === "message");
  return evaluate(value, response, (name) => {
    if (name !== "Parse Update") throw new Error(`unexpected node lookup: ${name}`);
    return { item: { json: parsed } };
  });
}
