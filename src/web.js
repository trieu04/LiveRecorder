import { localNode } from "./node.js";

// pnpm run web: the page with this machine's data, or, on a machine whose
// node.json has "web": { "api": … } (the Mac), the page with osv's data
// through the api tunnel. pnpm run api always serves this machine's data.
const remote = !process.argv.includes("--api") && process.env.LIVE_RECORDER_WEB_MODE !== "api" && localNode().web?.api;
await import(remote ? "./remote-web.js" : "./local-web.js");
