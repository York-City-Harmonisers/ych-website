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
  return keepPrivate(messagePage(status, message));
}

/**
 * A page that only says what went wrong, with a way back. It uses none of the
 * site's own pages or styles, as they may be what failed. The message goes in
 * as HTML, so only ever pass one written in the code.
 */
export function messagePage(status: number, message: string): Response {
  const page = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${message} | York City Harmonisers</title>
<style>body{max-width:36rem;margin:0 auto;padding:15vh 1.5rem;background:#f5f4f0;color:#14213d;font:1.125rem/1.5 system-ui,sans-serif}h1{font-size:1.5rem;font-weight:500}a{color:inherit}</style>
</head>
<body><main><h1>${message}</h1><p><a href="/members">Go to the members' area</a></p></main></body>
</html>`;
  return new Response(page, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
