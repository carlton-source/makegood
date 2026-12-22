import { contract } from "@stellar/stellar-sdk";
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

// The interface ships with the app (exported from the deployed contract), so a page view
// doesn't have to download the contract's code first.
export function makegood(signer?: { publicKey: string } & ReturnType<typeof contract.basicNodeSigner>) {
  return new contract.Client(new contract.Spec(spec), {
    contractId: CONTRACT_ID,
    rpcUrl: RPC_URL,
    networkPassphrase: PASSPHRASE,
    ...signer,
  }) as MakegoodClient;
}
