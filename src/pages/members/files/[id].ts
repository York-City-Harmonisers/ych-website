// Sends a file from R2. Like every address under /members, it is only reached
// by people the gate (src/middleware.ts) lets in.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { serveFile } from "../../../lib/members/files";
import { getFile } from "../../../lib/members/library";

export const prerender = false;

export const GET: APIRoute = async ({ params, request }) =>
  serveFile(request, await getFile(env.DB, params.id!), env.FILES);

// Without this, Astro would answer HEAD by running GET, which reads the file.
export const HEAD = GET;
