import { type Transaction, rpc } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { server } from "./contract";

const tx = {} as Transaction;
const busy = { code: -32004, message: "preflight queue full; retry later" };
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("asks again when the network is too busy to simulate", async () => {
  const ask = vi.spyOn(rpc.Server.prototype, "simulateTransaction").mockRejectedValueOnce(busy).mockRejectedValueOnce(busy).mockResolvedValue({ latestLedger: 1 } as never);
  const answer = server.simulateTransaction(tx);
  await vi.runAllTimersAsync();
  expect(await answer).toEqual({ latestLedger: 1 });
  expect(ask).toHaveBeenCalledTimes(3);
});

it("gives up after four tries", async () => {
  const ask = vi.spyOn(rpc.Server.prototype, "simulateTransaction").mockRejectedValue(busy);
  const answer = expect(server.simulateTransaction(tx)).rejects.toBe(busy);
  await vi.runAllTimersAsync();
  await answer;
  expect(ask).toHaveBeenCalledTimes(4);
});

it("never repeats a send, because the first one may have worked", () => {
  // The patient version overrides simulation and nothing else.
  expect(server.sendTransaction).toBe(rpc.Server.prototype.sendTransaction);
});
