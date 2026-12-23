// Keeps Cloudflare's list of who may sign in the same as ours.
import { errorLabel } from "./identity.ts";

/**
 * Replaces the whole Access group with these emails. False means Cloudflare
 * still has its old list, or may have. Never throws.
 */
export async function syncAccessGroup(
  emails: string[],
  config: { accountId: string; groupId: string; token: string },
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const { accountId, groupId, token } = config;
  const failed = (why: string) => {
    console.error("Access group not updated:", why);
    return false;
  };
  if (!token) return failed("CF_ACCESS_TOKEN isn't set");
  // An empty group would lock everyone out, admins included.
  if (emails.length === 0) return failed("no members");
  try {
    const response = await fetcher(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/access/groups/${groupId}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: "Members",
          include: emails.map((email) => ({ email: { email } })),
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    // The answer can repeat email addresses, so only its status is logged.
    if (!response.ok) return failed(`HTTP ${response.status}`);
    const answer = (await response.json()) as { success?: unknown } | null;
    return answer?.success === true || failed(`HTTP ${response.status}`);
  } catch (error) {
    return failed(errorLabel(error));
  }
}
