// The gate to the members' area. Every on-demand request goes through it,
// whatever its address, and any failure means no access.
import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { createRemoteJWKSet, type JWTVerifyGetKey } from "jose";
import {
  decideAccess,
  errorLabel,
  isSameOrigin,
  normaliseEmail,
  verifyAccessToken,
  type Member,
} from "./lib/members/identity";
import { findMember } from "./lib/members/people";
import { keepPrivate, refuse } from "./lib/members/responses";

// Kept between requests, so Cloudflare's public keys aren't fetched every time.
let accessKeys: JWTVerifyGetKey | undefined;

async function signedInEmail(request: Request): Promise<string | null> {
  // Access isn't there in development. Builds drop this block.
  if (import.meta.env.DEV) {
    return normaliseEmail(env.DEV_MEMBER_EMAIL ?? "") || null;
  }
  accessKeys ??= createRemoteJWKSet(
    new URL(`${env.ACCESS_ISSUER}/cdn-cgi/access/certs`),
  );
  return verifyAccessToken(request.headers.get("Cf-Access-Jwt-Assertion"), {
    issuer: env.ACCESS_ISSUER,
    audience: env.ACCESS_AUD,
    keys: accessKeys,
  });
}

export const onRequest = defineMiddleware(async (context, next) => {
  if (context.isPrerendered) return next();

  const { request, url, routePattern, locals } = context;
  let member: Member | null;
  let decision: ReturnType<typeof decideAccess>;
  try {
    if (
      !isSameOrigin(request.method, request.headers.get("Origin"), url.origin)
    ) {
      return refuse(403, "This request didn't come from our website.");
    }
    const email = await signedInEmail(request);
    member = email ? await findMember(env.DB, email) : null;
    decision = decideAccess({ email, member, routePattern });
  } catch (error) {
    console.error("Members' area check failed:", errorLabel(error));
    return refuse(
      503,
      "The members' area isn't available right now. Try again in a few minutes.",
    );
  }

  if (decision === "allow" && member) {
    locals.member = member;
    return keepPrivate(await next());
  }
  if (decision === "not-a-member") {
    // Shows this page in place of the one asked for, without coming back here.
    return keepPrivate(await next("/members/no-access"), 403);
  }
  return refuse(
    403,
    decision === "not-an-admin"
      ? "Only admins can see this page."
      : "Sign in to see this page.",
  );
});
