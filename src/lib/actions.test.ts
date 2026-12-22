import { contract } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { campaign } from "@/test/campaign";
import { payOut, refundEveryone } from "./actions";
import { setAccount } from "./my-address";

// The network is stood in for here, and only here: these are answers it can give.
const client = vi.hoisted(() => ({ refund_many: vi.fn(), payout: vi.fn() }));
vi.mock("./contract", () => ({ makegood: () => client }));
vi.mock("./wallet", () => ({ visitor: async () => ({ wallet: "test", address: "ME", sign: async (xdr: string) => xdr }), testSigner: vi.fn() }));

const NONE = BigInt(0);
const XLM = 10_000_000;
type Answer = { status: string; ledger?: number } | Error;

/** A prepared transaction. `answers` are what the network says each time one is sent. */
function prepared(value: unknown, answers: Answer[] = [{ status: "SUCCESS", ledger: 99 }], { fee = 1000, archived = 0, refusal = "" } = {}) {
  return {
    result: { isErr: () => refusal !== "", unwrapErr: () => ({ message: refusal }), unwrap: () => value },
    built: { fee: String(fee) },
    simulationData: { transactionData: { ext: archived ? { type: "resourceExt", resourceExt: { archivedSorobanEntries: Array(archived).fill(0) } } : { type: "none" } } },
    signAndSend: async () => {
      const answer = answers.shift()!;
      if (answer instanceof Error) throw answer;
      return { result: { unwrap: () => value }, getTransactionResponse: { ...answer, txHash: "HASH" } };
    },
  };
}
const crowd = (n: number, refunded: (i: number) => boolean = () => false) => campaign({ target: BigInt(10) ** BigInt(15), backers: Array.from({ length: n }, (_, i) => ({ from: `B${i}`, amount: 10, refunded: refunded(i) })) });

beforeEach(() => {
  localStorage.clear();
  client.refund_many.mockReset();
  client.payout.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("refunding everyone", () => {
  it("covers every backer, twenty to a transaction", async () => {
    client.refund_many.mockImplementation(async ({ from }: { from: number }) => prepared(Math.min(20, 45 - from)));
    const done = await refundEveryone(crowd(45), NONE);
    expect(done).toMatchObject({ paid: 45, sends: [{ hash: "HASH", ledger: 99 }, {}, {}] });
    expect(new Set(client.refund_many.mock.calls.map(([a]) => a.from))).toEqual(new Set([0, 20, 40]));
  });

  it("skips a batch that has already been paid", async () => {
    client.refund_many.mockImplementation(async () => prepared(5));
    await refundEveryone(crowd(25, (i) => i < 20), NONE);
    expect(client.refund_many.mock.calls.every(([a]) => a.from === 20)).toBe(true);
  });

  it("sends nothing when nobody can receive the money right now", async () => {
    client.refund_many.mockImplementation(async () => prepared(0, []));
    expect(await refundEveryone(crowd(2), NONE)).toEqual({ paid: 0, sends: [] });
  });

  it("asks before paying to bring an archived campaign back, then goes ahead once agreed", async () => {
    client.refund_many.mockImplementation(async () => prepared(2, undefined, { fee: 40 * XLM, archived: 3 }));
    const first = await refundEveryone(crowd(2), NONE);
    expect(first).toEqual({ paid: 0, sends: [], ask: BigInt(42 * XLM) });
    expect(await refundEveryone(crowd(2), BigInt(42 * XLM))).toMatchObject({ paid: 2, sends: [{ hash: "HASH" }] });
  });
});

describe("what counts as sent", () => {
  const failed = { status: "FAILED" };

  it("tries again after a failure the network confirmed", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const answers: Answer[] = [failed, { status: "SUCCESS", ledger: 12 }];
    client.payout.mockImplementation(async () => prepared(undefined, answers));
    expect(await payOut(7, NONE)).toEqual({ hash: "HASH", ledger: 12 });
    expect(answers).toHaveLength(0);
  });

  it("asks a wallet to sign only once per click", async () => {
    setAccount("varial", "ME");
    const answers: Answer[] = [failed, { status: "SUCCESS" }];
    client.payout.mockImplementation(async () => prepared(undefined, answers));
    await expect(payOut(7, NONE)).rejects.toThrow("Try again.");
    expect(answers).toHaveLength(1);
  });

  it("never resends when it can't tell what happened", async () => {
    const answers: Answer[] = [new contract.SentTransaction.Errors.TransactionStillPending("still waiting"), { status: "SUCCESS" }];
    client.payout.mockImplementation(async () => prepared(undefined, answers));
    await expect(payOut(7, NONE)).rejects.toThrow("Check the page for the latest state");
    expect(answers).toHaveLength(1);
  });

  it("passes on the contract's own reason, and signs nothing", async () => {
    const answers: Answer[] = [{ status: "SUCCESS" }];
    client.payout.mockImplementation(async () => prepared(undefined, answers, { refusal: "This has already been settled." }));
    await expect(payOut(7, NONE)).rejects.toThrow("This has already been settled.");
    expect(answers).toHaveLength(1);
  });
});
