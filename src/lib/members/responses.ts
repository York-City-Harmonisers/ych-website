// The headers that keep the members' area out of caches and search results.

/** A copy of a response, not to be indexed, or stored unless its route says so. */
export function keepPrivate(
  response: Response,
  status = response.status,
): Response {
  // Copied because some responses, such as redirects, have fixed headers.
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", "noindex");
  if (!headers.has("Cache-Control"))
    headers.set("Cache-Control", "private, no-store");
  return new Response(response.body, { status, headers });
}

export function refuse(status: 403 | 500 | 503, message: string): Response {
  return keepPrivate(
    new Response(message, {
      status,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    }),
  );
}
