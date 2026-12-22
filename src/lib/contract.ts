import { contract, rpc } from "@stellar/stellar-sdk";
import { CONTRACT_ID, PASSPHRASE, RPC_URL } from "./config";
import spec from "./contract-spec.json";

type Tx<T> = contract.AssembledTransaction<contract.Result<T>>;
export type ChainPledge = { backer: string; name: string; amount: bigint; bonus: bigint; refunded: boolean };
export type ChainCampaign = {
  organiser: string; payee: string; token: string; title: string; target: bigint; deadline: bigint;
  early_cap: bigint; bonus_bps: number; pledged: bigint; pledges: number; settled: boolean;
};
export type MakegoodClient = contract.Client & {
  campaign(args: { id: number }): Promise<Tx<ChainCampaign>>;
  pledges(args: { id: number; from: number; limit: number }): Promise<Tx<ChainPledge[]>>;
  create(args: {
    organiser: string; payee: string; token: string; title: string; target: bigint;
    deadline: bigint; early_cap: bigint; bonus_bps: number;
  }): Promise<Tx<number>>;
  refund_many(args: { id: number; from: number; limit: number }): Promise<Tx<number>>;
  reclaim(args: { id: number }): Promise<Tx<bigint>>;
  payout(args: { id: number }): Promise<Tx<void>>;
  pledge(args: { id: number; backer: string; name: string; amount: bigint; min_bonus: bigint }): Promise<Tx<number>>;
};

const TRIES = 4;

/**
 * The public testnet server turns work away when it's busy ("preflight queue full; retry later").
 * A simulation sends nothing, so it's safe to ask again. Sending is never repeated here.
 */
class PatientServer extends rpc.Server {
  override async simulateTransaction(...args: Parameters<rpc.Server["simulateTransaction"]>) {
    for (let tries = 1; ; tries++) {
      try {
        return await super.simulateTransaction(...args);
      } catch (e) {
        if (tries >= TRIES) throw e;
        await new Promise((r) => setTimeout(r, 500 * 2 ** tries * (0.5 + Math.random() / 2)));
      }
    }
  }
}

export const server = new PatientServer(RPC_URL);

// The interface ships with the app (exported from the deployed contract), so a page view
// doesn't have to download the contract's code first.
export function makegood(signer?: Pick<contract.ClientOptions, "publicKey" | "signTransaction">) {
  return new contract.Client(new contract.Spec(spec), {
    contractId: CONTRACT_ID,
    rpcUrl: RPC_URL,
    server,
    networkPassphrase: PASSPHRASE,
    ...signer,
  }) as MakegoodClient;
}
