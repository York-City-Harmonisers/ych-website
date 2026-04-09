import { defineMiddleware } from "astro:middleware";

export const onRequest = defineMiddleware(async (_ctx, next) => {
  const response = await next();
  response.headers.set(
    "Content-Security-Policy",
    `frame-ancestors 'self' http://localhost:1337`,
  );
  return response;
});
