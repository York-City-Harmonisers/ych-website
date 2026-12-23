// The gate to the members' area. Every on-demand request goes through it,
// whatever its address, and any failure means no access.
import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { createRemoteJWKSet, type JWTVerifyGetKey } from "jose";
import {
  chooseOutcome,
  isMembersRoute,
  type Outcome,
} from "./lib/members/gate";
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
  const { request, url, routePattern, locals } = context;

  if (context.isPrerendered) {
    // A static file would be open to everyone, so this stops the build.
    if (isMembersRoute(routePattern)) {
      throw new Error(`${routePattern} needs "export const prerender = false"`);
    }
    return next();
  }

  let email: string | null;
  let member: Member | null;
  let outcome: Outcome;
  try {
    if (
      !isSameOrigin(request.method, request.headers.get("Origin"), url.origin)
    ) {
      return refuse(403, "This request didn't come from our website.");
    }
    email = await signedInEmail(request);
    member = email ? await findMember(env.DB, email) : null;
    outcome = chooseOutcome({
      decision: decideAccess({ email, member, routePattern }),
      method: request.method,
      routePattern,
    });
  } catch (error) {
    console.error("Members' area check failed:", errorLabel(error));
    return refuse(
      503,
      "The members' area isn't available right now. Try again in a few minutes.",
    );
  }

  if (outcome.do === "refuse") return refuse(403, outcome.message);

  // Left to Astro, an error here would be logged with its message, which can
  // hold personal details. This only catches errors in a page's frontmatter or
  // an endpoint, so read the database there. Errors in a page's template, its
  // components or a file being sent happen after the response has started.
  try {
    if (outcome.do === "go-to-members") {
      return keepPrivate(context.redirect("/members"));
    }
    if (outcome.do === "show-no-access-page") {
      locals.signedInEmail = email ?? undefined;
      // Shown in place of the page asked for, without coming back here.
      return keepPrivate(await next("/members/no-access"), 403);
    }
    locals.member = member ?? undefined;
    return keepPrivate(await next());
  } catch (error) {
    // The dev server's error page needs the original. Builds drop this line.
    if (import.meta.env.DEV) throw error;
    console.error("Members' area page failed:", errorLabel(error));
    return refuse(500, "Something went wrong. Try again in a few minutes.");
  }
});
