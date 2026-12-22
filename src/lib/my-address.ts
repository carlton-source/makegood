"use client";
import { useSyncExternalStore } from "react";

export const ADDRESS_KEY = "makegood.testnet-address";

const subscribe = (changed: () => void) => {
  window.addEventListener(ADDRESS_KEY, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(ADDRESS_KEY, changed);
    window.removeEventListener("storage", changed);
  };
};

/** The public address of this browser's test account, or null before it has one. */
export const useMyAddress = () =>
  useSyncExternalStore(subscribe, () => localStorage.getItem(ADDRESS_KEY), () => null);
