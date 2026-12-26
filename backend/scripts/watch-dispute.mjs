// Where a Kleros dispute stands and which call comes next. Read only: no keys, one pass.
//   node backend/scripts/watch-dispute.mjs <sepolia|one> <disputeId>
// RPC_URL replaces the public RPC. It may hold a key, so library error messages are not printed.
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  http,
  parseAbi,
} from "viem";

const NETWORKS = {
  sepolia: {
    name: "Arbitrum Sepolia",
    rpc: "https://sepolia-rollup.arbitrum.io/rpc",
    core: "0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479",
  },
  one: {
    name: "Arbitrum One",
    rpc: "https://arb1.arbitrum.io/rpc",
    core: "0x991d2df165670b9cac3B022f4B68D65b664222ea",
  },
};

// As deployed. The ABI in the Kleros npm package differs.
const ABI = parseAbi([
  "function disputes(uint256) view returns (uint96 courtID, address arbitrated, uint8 period, bool ruled, uint256 lastPeriodChange)",
  "function currentRuling(uint256) view returns (uint256 ruling, bool tied, bool overridden)",
  "function getTimesPerPeriod(uint96) view returns (uint256[4])",
]);

const PERIODS = ["evidence", "commit", "vote", "appeal", "execution"];
const APPEAL = 3;

function duration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h && `${h} h`, m && `${m} min`, (s || (!h && !m)) && `${s} s`].filter(Boolean).join(" ");
}

const left = (seconds) => (seconds > 0 ? `${duration(seconds)} left` : "time is up");
const when = (seconds) => (seconds > 0 ? `in ${duration(seconds)}` : "now");

const [network, id, ...rest] = process.argv.slice(2);
if (!Object.hasOwn(NETWORKS, network ?? "") || !/^\d+$/.test(id ?? "") || rest.length) {
  console.error("usage: node backend/scripts/watch-dispute.mjs <sepolia|one> <disputeId>");
  process.exit(1);
}
const { name, rpc, core } = NETWORKS[network];

try {
  const client = createPublicClient({ transport: http(process.env.RPC_URL || rpc) });
  const read = (functionName, arg) =>
    client.readContract({ address: core, abi: ABI, functionName, args: [arg] });

  const [courtID, , period, ruled, lastPeriodChange] = await read("disputes", BigInt(id));
  const [ruling] = await read("currentRuling", BigInt(id));
  const times = await read("getTimesPerPeriod", courtID);
  const { timestamp } = await client.getBlock();

  const elapsed = Number(timestamp - lastPeriodChange);
  // The execution period has no length.
  const length = period < times.length ? Number(times[period]) : undefined;
  const full = length - elapsed;
  // An appeal that nobody funds can be closed once half the period has passed.
  const half = Math.floor(length / 2) - elapsed;

  console.log(`dispute ${id} on ${name}, court ${courtID}`);

  let line = `period: ${PERIODS[period]}`;
  if (length !== undefined) line += `, ${left(full)}`;
  if (period === APPEAL) line += `, can be closed ${when(half)} if no appeal is funded`;
  console.log(line);

  console.log(`ruling: ${ruling} (${ruled ? "final" : "not final"})`);

  const pass = `next: anyone may call passPeriod(${id}) on KlerosCore`;
  if (ruled) {
    console.log("next: nothing, the ruling has been executed");
  } else if (length === undefined) {
    console.log(
      `next: anyone may call executeRuling(${id}) on KlerosCore now; a revert there means ProtectedBooking.rule() reverted`,
    );
  } else if (period === APPEAL) {
    console.log(`${pass} ${when(half)} if no appeal is funded, else ${when(full)}`);
  } else if (period === 0) {
    console.log(`${pass} ${when(full)}, once the jurors are drawn`);
  } else {
    console.log(`${pass} ${when(full)}, or sooner once every juror has acted`);
  }
} catch (error) {
  const reverted =
    error instanceof BaseError &&
    error.walk((e) => e instanceof ContractFunctionRevertedError) !== null;
  console.error(
    reverted
      ? `no dispute ${id} on ${name}`
      : `could not read dispute ${id} on ${name}: ${error?.name}`,
  );
  process.exitCode = 1;
}
