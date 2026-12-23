// The headers that keep the members' area out of caches and search results.

/**
 * A copy of a response, not to be indexed. It isn't to be stored either, unless
 * its route lets the visitor's own browser keep it, as the file route does.
 */
export function keepPrivate(
  response: Response,
  status = response.status,
): Response {
  // Copied because some responses, such as redirects, have fixed headers.
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", "noindex");
  if (!isForBrowserOnly(headers.get("Cache-Control")))
    headers.set("Cache-Control", "private, no-store");
  // Cloudflare's cache would follow these instead.
  headers.delete("CDN-Cache-Control");
  headers.delete("Cloudflare-CDN-Cache-Control");
  return new Response(response.body, { status, headers });
}

/** Whether a Cache-Control value keeps a response out of every shared cache. */
function isForBrowserOnly(cacheControl: string | null): boolean {
  const rules = (cacheControl ?? "")
    .toLowerCase()
    .split(",")
    .map((rule) => rule.trim());
  return (
    rules.includes("private") &&
    !rules.some((rule) => rule === "public" || rule.startsWith("s-maxage"))
  );
}

export function refuse(status: 403 | 500 | 503, message: string): Response {
  return keepPrivate(
    new Response(message, {
      status,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    }),
  );
}
