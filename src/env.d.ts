declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    FILES: R2Bucket;
    /** The Cloudflare Access team address, without a final slash. */
    ACCESS_ISSUER: string;
    /** The Access application's audience tag. */
    ACCESS_AUD: string;
    /** Who the dev server signs you in as (.dev.vars). Ignored in builds. */
    DEV_MEMBER_EMAIL?: string;
  }
}

declare namespace App {
  interface Locals {
    /** Set by src/middleware.ts on every request it allows, and on no other. */
    member?: import("./lib/members/identity").Member;
  }
}
