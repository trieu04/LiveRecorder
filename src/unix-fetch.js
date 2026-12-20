import { request as httpRequest } from "node:http";
import { Readable } from "node:stream";

// fetch() for addresses of the form unix:/path/to/file.sock[:/http/path], used
// for sync, api and media sockets reached through SSH tunnels. Plain http(s)
// addresses go to the global fetch. The answer is a standard Response.
export function parseUnix(url) {
  const match = /^unix:(\/[^:]*|[^/:][^:]*)(?::(\/.*))?$/.exec(url);
  return match ? { socketPath: match[1], path: match[2] || "/" } : null;
}

// Joins a base address with a path: "unix:/a.sock" + "/v1/status".
export function joinUrl(base, path) {
  const unix = parseUnix(base);
  if (!unix) return base.replace(/\/$/, "") + path;
  return "unix:" + unix.socketPath + ":" + (unix.path === "/" ? "" : unix.path.replace(/\/$/, "")) + path;
}

export async function unixFetch(url, init = {}) {
  const target = parseUnix(url);
  if (!target) return fetch(url, init);
  const headers = { host: "127.0.0.1", ...Object.fromEntries(new Headers(init.headers ?? {})) };
  return new Promise((resolve, reject) => {
    const req = httpRequest({ socketPath: target.socketPath, path: target.path, method: init.method ?? "GET", headers }, (res) => {
      const responseHeaders = new Headers();
      for (const [key, value] of Object.entries(res.headers))
        if (value !== undefined) for (const v of [].concat(value)) responseHeaders.append(key, v);
      const empty = [204, 304].includes(res.statusCode) || init.method === "HEAD";
      if (empty) res.resume();
      resolve(new Response(empty ? null : Readable.toWeb(res), { status: res.statusCode, headers: responseHeaders }));
    });
    req.on("error", reject);
    const signal = init.signal;
    if (signal) {
      if (signal.aborted) return req.destroy(Object.assign(Error("aborted"), { name: "AbortError" }));
      signal.addEventListener("abort", () => req.destroy(Object.assign(Error("aborted"), { name: "AbortError" })), { once: true });
    }
    const body = init.body;
    if (body == null) return req.end();
    if (typeof body === "string" || body instanceof Uint8Array) return req.end(body);
    const stream = body instanceof ReadableStream ? Readable.fromWeb(body) : body;
    stream.on("error", (error) => req.destroy(error));
    stream.pipe(req);
  });
}
