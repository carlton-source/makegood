/** A failure with a sentence the visitor can act on. */
export class ActionError extends Error {
  constructor(message: string, readonly kind: "bonus-taken" | "too-early" | "refused" | "network" | "not-installed") {
    super(message);
  }
}
