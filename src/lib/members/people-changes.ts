// What the people page (/members/admin/people) does with a submitted form.
import { errorLabel } from "./identity.ts";
import {
  addMember,
  listMembers,
  removeMember,
  setAdmin,
  type Db,
} from "./people.ts";

// The codes go in the page's address, so they must never say who was changed.
const messages = {
  saved: "Saved.",
  added: "Saved.",
  "saved-not-synced": "Saved, but sign-in hasn't been updated.",
  "added-not-synced": "Saved, but sign-in hasn't been updated.",
  "last-admin": "This is the only admin. Make someone else an admin first.",
  exists: "That email address is already on the list.",
  "exists-not-synced":
    "That email address is already on the list, but sign-in hasn't been updated.",
  invalid: "Not saved. Enter a name and a full email address.",
  "not-found": "That person isn't on the list any more.",
  "unknown-action": "Nothing was changed. Try again.",
};

export type ResultCode = keyof typeof messages;

/**
 * Makes the change a form asks for, then syncs the whole list as it now is in
 * the database. A refused change isn't synced, except adding someone who is
 * already there: the request that added them may have been cut short.
 */
export async function applyChange(
  db: Db,
  form: FormData,
  sync: (emails: string[]) => Promise<boolean>,
): Promise<ResultCode> {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const email = text("email");

  let result:
    "added" | "done" | "exists" | "invalid" | "last-admin" | "not-found";
  switch (text("action")) {
    case "add":
      result = await addMember(db, { email, name: text("name") });
      break;
    case "remove":
      result = await removeMember(db, email);
      break;
    case "make-admin":
      result = await setAdmin(db, email, true);
      break;
    case "remove-admin":
      result = await setAdmin(db, email, false);
      break;
    case "sync":
      // Trying again after adding someone keeps the message to send them.
      result = text("after") === "added" ? "added" : "done";
      break;
    default:
      return "unknown-action";
  }
  if (result !== "added" && result !== "done" && result !== "exists")
    return result;

  const code = result === "done" ? "saved" : result;
  return (await syncList(db, sync)) ? code : `${code}-not-synced`;
}

async function syncList(
  db: Db,
  sync: (emails: string[]) => Promise<boolean>,
): Promise<boolean> {
  const readEmails = async () =>
    (await listMembers(db)).map((member) => member.email);
  try {
    const emails = await readEmails();
    if (!(await sync(emails))) return false;
    // Another admin's change may have been synced first, then undone by ours.
    const latest = await readEmails();
    return latest.join() === emails.join() || (await sync(latest));
  } catch (error) {
    // The change is already saved, so say so and offer to try again.
    console.error("Members list not read back:", errorLabel(error));
    return false;
  }
}

/** What to show for a code from the page's address, or null if it isn't ours. */
export function describeResult(code: string | null) {
  if (code === null || !Object.hasOwn(messages, code)) return null;
  return {
    message: messages[code as ResultCode],
    wasAdded: code.startsWith("added"),
    canTryAgain: code.endsWith("-not-synced"),
  };
}
