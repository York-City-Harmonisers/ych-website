declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    FILES: R2Bucket;
    /** The Cloudflare Access team address, without a final slash. */
    ACCESS_ISSUER: string;
    /** The Access application's audience tag. */
    ACCESS_AUD: string;
    CF_ACCOUNT_ID: string;
    /** The Access group of people who may sign in. */
    ACCESS_GROUP_ID: string;
    /** A secret that can edit Access groups. Not set in development. */
    CF_ACCESS_TOKEN?: string;
    /** Who the dev server signs you in as (.dev.vars). Ignored in builds. */
    DEV_MEMBER_EMAIL?: string;
  }
}

declare namespace App {
  interface Locals {
    /** Set by src/middleware.ts on every request it allows, and on no other. */
    member?: import("./lib/members/identity").Member;
    /** Set only for the no-access page: the address that was signed in with. */
    signedInEmail?: string;
  }
}
