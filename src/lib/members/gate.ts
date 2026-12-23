// Turns an access decision into what the gate (src/middleware.ts) does next.
import type { decideAccess } from "./identity.ts";

export type Outcome =
  | { do: "continue" }
  | { do: "go-to-members" }
  | { do: "show-no-access-page" }
  | { do: "refuse"; message: string };

export function chooseOutcome({
  decision,
  method,
  routePattern,
}: {
  decision: ReturnType<typeof decideAccess>;
  method: string;
  routePattern: string;
}): Outcome {
  switch (decision) {
    case "allow":
      // That page would tell a member that they aren't one.
      return routePattern === "/members/no-access"
        ? { do: "go-to-members" }
        : { do: "continue" };
    case "not-a-member":
      // Even when another page is shown instead, Astro still runs an Action
      // named in the original request, so nothing but reading may get that far.
      return method === "GET" || method === "HEAD"
        ? { do: "show-no-access-page" }
        : { do: "refuse", message: "You aren't on our members list." };
    case "not-an-admin":
      return { do: "refuse", message: "Only admins can see this page." };
    default:
      return { do: "refuse", message: "Sign in to see this page." };
  }
}

/** Whether a route belongs to the members' area, so must never be prerendered. */
export function isMembersRoute(routePattern: string): boolean {
  return `${routePattern}/`.startsWith("/members/");
}
