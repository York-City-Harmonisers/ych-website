export const prerender = false;

import type { APIRoute } from "astro";

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  const secret = url.searchParams.get("secret");
  const previewUrl = url.searchParams.get("url");

  if (secret !== import.meta.env.PREVIEW_SECRET) {
    return new Response("Invalid preview secret", { status: 401 });
  }

  if (!previewUrl?.startsWith("/")) {
    return new Response("Invalid preview URL", { status: 400 });
  }

  cookies.set("preview", "true", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60, // 1 hour
  });

  return redirect(previewUrl);
};
