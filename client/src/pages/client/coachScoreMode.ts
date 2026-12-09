// "Score my content" arms the NEXT message as a score request. Pure so it can be unit-tested without a DOM.
// Only `arm` turns it on. Sending any message (typed, or a recipe card) or starting a new chat turns it off.
export type ScoreEvent = "arm" | "send" | "new_chat";

export function scoreArmedReducer(armed: boolean, event: ScoreEvent): boolean {
  return event === "arm";
}
