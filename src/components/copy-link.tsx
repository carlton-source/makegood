"use client";
import { useState } from "react";

export function CopyLink() {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(location.href).then(
          () => setState("copied"),
          () => setState("failed"),
        )
      }
      className="press mt-1 inline-flex min-h-11 items-center font-medium underline underline-offset-4"
    >
      <span role="status">{state === "copied" ? "Link copied" : state === "failed" ? "Couldn’t copy. Use the address bar." : "Copy the link to share"}</span>
    </button>
  );
}
