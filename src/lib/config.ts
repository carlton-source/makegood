import deployment from "../../deployments/testnet.json";

export const RPC_URL = "https://soroban-testnet.stellar.org";
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const PASSPHRASE = "Test SDF Network ; September 2015";
export const CONTRACT_ID = deployment.contractId;
export const TOKEN = { code: deployment.assetCode, issuer: deployment.assetIssuer, contract: deployment.asset };
export const FEATURED = deployment.featured;
export const MISSED = { id: deployment.missed, refundTx: deployment.refundTx };
/** Byte limits, as the contract enforces them. */
export const MAX_NAME_BYTES = 24;
export const MAX_TITLE_BYTES = 80;
export const byteLength = (s: string) => new TextEncoder().encode(s).length;

const EXPLORER = "https://stellar.expert/explorer/testnet";
export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const contractUrl = `${EXPLORER}/contract/${CONTRACT_ID}`;
