// Takes one uploaded file. Only admins get here, as the gate
// (src/middleware.ts) checks first.
import type { APIRoute } from "astro";
import { env, waitUntil } from "cloudflare:workers";
import { receiveUpload } from "../../../lib/members/upload-request";

export const prerender = false;

export const PUT: APIRoute = async ({ request }) => {
  const response = receiveUpload(request, env.DB, (sizeBytes) => ({
    // Fails if the file turns out longer or shorter, so part of one is never
    // kept. The file passes straight through, without being held in memory.
    put: (key, body, options) =>
      env.FILES.put(
        key,
        body.pipeThrough(new FixedLengthStream(sizeBytes)),
        options,
      ),
    delete: (keys) => env.FILES.delete(keys),
  }));
  // Finishes, or clears up, even if the browser stops waiting. Errors are
  // caught in this copy only: the gate handles the other.
  waitUntil(response.catch(() => {}));
  return response;
};
