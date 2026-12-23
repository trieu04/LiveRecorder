import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { base } from "./paths.js";

// The page, its scripts and fonts: served by the web on every machine, also
// by the web on the Mac that takes its data from osv.
const assets = {
  "/": "public/index.html",
  "/hls.js": "node_modules/hls.js/dist/hls.min.js",
  "/app.js": "public/app.js",
  "/gifts.js": "public/gifts.js",
  "/gift-prices.js": "public/gift-prices.js",
  "/route-time.js": "public/route-time.js",
  "/style.css": "public/style.css",
  "/icons.js": "node_modules/lucide/dist/umd/lucide.min.js",
};
const types = { html: "text/html", js: "text/javascript", css: "text/css", woff2: "font/woff2" };

export function assetFor(path) {
  if (/^\/be-vietnam-pro-(latin|vietnamese)-[4567]00-normal\.woff2$/.test(path))
    return "node_modules/@fontsource/be-vietnam-pro/files" + path;
  return assets[path] ?? null;
}

// true when path is an asset and the answer was sent.
export async function serveAsset(path, req, res) {
  const asset = assetFor(path);
  if (!asset) return false;
  res.setHeader("Content-Type", types[asset.split(".").pop()]);
  // Pages and scripts change with every update: the browser asks each time
  // and gets 304 while unchanged. Fonts never change.
  const file = join(base, asset);
  const info = await stat(file);
  const etag = `"${info.size.toString(36)}-${Math.trunc(info.mtimeMs).toString(36)}"`;
  res.setHeader("Cache-Control", asset.endsWith(".woff2") ? "public, max-age=31536000, immutable" : "no-cache");
  res.setHeader("ETag", etag);
  if (req.headers["if-none-match"] === etag) {
    res.statusCode = 304;
    res.end();
    return true;
  }
  res.end(await readFile(file));
  return true;
}
