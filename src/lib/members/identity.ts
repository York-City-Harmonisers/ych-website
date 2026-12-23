// Decides who gets into the members' area. Everything here fails closed.
import { errors, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface Member {
  email: string;
  name: string;
  isAdmin: boolean;
}

export function normaliseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** The email from a genuine Cloudflare Access token, or null for any failure. */
export async function verifyAccessToken(
  token: string | null,
  options: { issuer: string; audience: string; keys: JWTVerifyGetKey },
): Promise<string | null> {
  const { issuer, audience, keys } = options;
  // jose skips a check whose expected value is undefined.
  if (!token || !issuer || !audience) return null;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
    });
    if (typeof payload.email !== "string") return null;
    return normaliseEmail(payload.email) || null;
  } catch (error) {
    console.warn("Access token refused:", errorLabel(error));
    return null;
  }
}

/** What may be logged about an error: messages can hold personal details. */
export function errorLabel(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  // The claim's name, such as "iss" or "aud", tells wrong settings apart.
  if (error instanceof errors.JWTClaimValidationFailed)
    return `${error.code} (${error.claim})`;
  return "code" in error && typeof error.code === "string"
    ? error.code
    : error.name;
}

export function decideAccess({
  email,
  member,
  routePattern,
}: {
  email: string | null;
  member: Member | null;
  routePattern: string;
}): "allow" | "not-signed-in" | "not-a-member" | "not-an-admin" {
  if (!email) return "not-signed-in";
  if (!member) return "not-a-member";
  const adminOnly = `${routePattern}/`.startsWith("/members/admin/");
  if (adminOnly && member.isAdmin !== true) return "not-an-admin";
  return "allow";
}

/** Whether a request may go ahead: only reads are allowed from elsewhere. */
export function isSameOrigin(
  method: string,
  origin: string | null,
  siteOrigin: string,
): boolean {
  return method === "GET" || method === "HEAD" || origin === siteOrigin;
}
