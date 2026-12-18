import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  site: "https://yorkcityharmonisers.com",
  output: "static",
  // The site is fully static: no sessions, and images are optimised at build
  // time, so the adapter doesn't need to provision KV or Cloudflare Images.
  session: false,
  adapter: cloudflare({ imageService: "compile" }),
});
