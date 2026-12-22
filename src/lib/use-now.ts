"use client";
import { useEffect, useState } from "react";

/** Unix seconds, ticking. Starts from the server's time so the first render matches. */
export function useNow(serverSeconds: number) {
  const [now, setNow] = useState(serverSeconds);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
