"use client";
// Which account this browser is using, and what signs for it. Small enough to load with the page.
import { useSyncExternalStore } from "react";

export type Wallet = "test" | "varial" | "albedo";
export const WALLETS: Record<Wallet, string> = { test: "Test account", varial: "Varial", albedo: "Albedo" };

export const ADDRESS_KEY = "makegood.testnet-address";
const WALLET_KEY = "makegood.wallet";

const subscribe = (changed: () => void) => {
  window.addEventListener(ADDRESS_KEY, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(ADDRESS_KEY, changed);
    window.removeEventListener("storage", changed);
  };
};

export function currentWallet(): Wallet {
  const saved = localStorage.getItem(WALLET_KEY);
  return saved === "varial" || saved === "albedo" ? saved : "test";
}

/** Null address: the test account hasn't been made yet. */
export function setAccount(wallet: Wallet, address: string | null) {
  localStorage.setItem(WALLET_KEY, wallet);
  if (address) localStorage.setItem(ADDRESS_KEY, address);
  else localStorage.removeItem(ADDRESS_KEY);
  window.dispatchEvent(new Event(ADDRESS_KEY));
}

/** The public address in use, or null before there is one. */
export const useMyAddress = () => useSyncExternalStore(subscribe, () => localStorage.getItem(ADDRESS_KEY), () => null);
export const useWallet = () => useSyncExternalStore(subscribe, currentWallet, () => "test" as const);

/** GABC…WXYZ */
export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/**
 * Albedo asks in its own window. Browsers only allow one to open during a click, and there is
 * a transaction to prepare first, so open it at once; Albedo then takes over the same window.
 * Returns a function that closes it again if we never get as far as asking.
 */
export function holdWalletWindow() {
  if (currentWallet() !== "albedo") return () => {};
  return openAlbedoWindow();
}
let albedoWindow: Window | null = null;
export const albedoWindowOpen = () => albedoWindow !== null && !albedoWindow.closed;
export function openAlbedoWindow() {
  const w = window.open("", "auth.albedo.link", "height=600,width=480,menubar=0,toolbar=0,location=0,status=0");
  if (!w) throw new Error("Your browser blocked Albedo’s window. Allow pop-ups for this site, then try again.");
  albedoWindow = w;
  return () => w.close();
}
