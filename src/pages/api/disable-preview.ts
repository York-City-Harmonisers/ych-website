export const prerender = false;

import type { APIRoute } from "astro";

export const GET: APIRoute = async ({ cookies, redirect }) => {
  cookies.delete("preview", { path: "/" });
  return redirect("/");
};
