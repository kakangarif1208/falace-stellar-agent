// On-chain journal writer for the TradeJournal v2 contract (testnet only).
//
// Records a paper trade into the Soroban TradeJournal contract, signed by
// the recorder keypair. The recorder secret lives ONLY in the keystore file
// (contracts/trade-journal/recorder-key.json, mode 600) — it is never
// hardcoded, never printed, and never written anywhere else.
//
// If the keystore file is missing, recording is SKIPPED (one clear log line
// in the agent) and the agent run continues normally: the paper trade is
// still logged locally in logs/trades.json. Recording on-chain never fails
// a run — any error is caught by the caller.
//
// `simulateOnly: true` runs the Soroban simulation and stops there (no
// transaction is submitted, the journal does not change). Used to test this
// module without writing a trade.
import * as StellarSdk from "@stellar/stellar-sdk";
import { promises as fs } from "node:fs";

const RPC_URL = "https://soroban-testnet.stellar.org";
const SCALE = 10_000_000n; // prices & P/L are integers x 1e7, like the contract

const toScaled = (usd) => BigInt(Math.round(Number(usd) * 1e7));

/**
 * @param {object} opts
 * @param {string} opts.contractId - TradeJournal v2 contract id (testnet)
 * @param {object} opts.trade - { symbol, side ("buy"|"sell"), entryPrice,
 *   exitPrice (0 = still open), pnlUsd (may be negative), timestamp (unix s) }
 * @param {string} opts.keystorePath - path to recorder-key.json (mode 600)
 * @param {string} [opts.rpcUrl] - Soroban RPC endpoint (default testnet)
 * @param {boolean} [opts.simulateOnly] - simulate only, do not submit
 * @returns {Promise<{skipped?: string} | {simulated: true, index: number|null} | {txHash: string, index: number|null}>}
 */
export async function recordTradeOnChain({
  contractId,
  trade,
  keystorePath,
  rpcUrl = RPC_URL,
  simulateOnly = false,
}) {
  let keystore;
  try {
    keystore = JSON.parse(await fs.readFile(keystorePath, "utf8"));
  } catch {
    return { skipped: "no-keystore" };
  }
  const recorderKp = StellarSdk.Keypair.fromSecret(keystore.secret);

  const server = new StellarSdk.rpc.Server(rpcUrl);
  const account = await server.getAccount(recorderKp.publicKey());
  const contract = new StellarSdk.Contract(contractId);
  const op = contract.call(
    "record_trade",
    StellarSdk.nativeToScVal(trade.symbol, { type: "string" }),
    StellarSdk.nativeToScVal(trade.side, { type: "string" }),
    StellarSdk.nativeToScVal(toScaled(trade.entryPrice), { type: "i128" }),
    StellarSdk.nativeToScVal(toScaled(trade.exitPrice ?? 0), { type: "i128" }),
    StellarSdk.nativeToScVal(toScaled(trade.pnlUsd ?? 0), { type: "i128" }),
    StellarSdk.nativeToScVal(BigInt(trade.timestamp), { type: "u64" }),
  );
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: StellarSdk.Networks.TESTNET,
  })
    .addOperation(op)
    .setTimeout(180)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (sim.error) {
    throw new Error(`journal simulation failed: ${JSON.stringify(sim.error)}`);
  }
  const index = sim.result?.retval?.u32 ?? null;
  if (simulateOnly) {
    return { simulated: true, index };
  }

  // SDK >= 13: assembleTransaction returns a TransactionBuilder, not a
  // Transaction — build it first, then sign the built transaction.
  const assembled = StellarSdk.rpc.assembleTransaction(tx, sim);
  const built = assembled.build();
  built.sign(recorderKp);
  const sendRes = await server.sendTransaction(built);
  if (sendRes.status === "ERROR") {
    throw new Error(`journal submit failed: ${JSON.stringify(sendRes.errorResult)}`);
  }
  let final = null;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const res = await server.getTransaction(sendRes.hash);
    if (res.status !== "NOT_FOUND") {
      final = res;
      break;
    }
  }
  if (!final || final.status !== "SUCCESS") {
    throw new Error(
      `journal tx not successful: ${sendRes.hash} status=${final?.status ?? "unknown"}`,
    );
  }
  return { txHash: sendRes.hash, index };
}
