#!/usr/bin/env node
// Stands in for ssh in tests: forwards -L like ssh would, on this machine.
// FAKE_SSH_DOWN=<file>: while the file (or <file>.<host>) exists, fail like an
// unreachable host.
// FAKE_SSH_NO_STREAM=1: refuse socket forwarding like AllowStreamLocalForwarding no.
import { existsSync, unlinkSync } from "node:fs";
import { createConnection, createServer } from "node:net";

const args = process.argv.slice(2);
const forward = args[args.indexOf("-L") + 1];
const host = args.at(-1);
if (process.env.FAKE_SSH_LOG) console.error("fake-ssh " + host + " " + forward);
const down = () => !!process.env.FAKE_SSH_DOWN &&
  (existsSync(process.env.FAKE_SSH_DOWN) || existsSync(process.env.FAKE_SSH_DOWN + "." + host));
if (down()) {
  console.error(`ssh: connect to host ${host} port 22: Connection refused`);
  process.exit(255);
}
const parts = forward.split(":");
let listen, target;
if (parts.length === 4) {
  listen = { host: parts[0], port: Number(parts[1]) };
  target = { host: parts[2], port: Number(parts[3]) };
} else {
  listen = { path: parts[0] };
  target = { path: parts[1] };
  if (existsSync(parts[0])) unlinkSync(parts[0]);
}
const refuse = parts.length === 2 && process.env.FAKE_SSH_NO_STREAM === "1";
const server = createServer((socket) => {
  if (refuse) {
    console.error("channel 2: open failed: administratively prohibited: open failed");
    return socket.destroy();
  }
  const upstream = createConnection(target);
  socket.pipe(upstream).pipe(socket);
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});
server.on("error", (error) => {
  console.error("bind: " + error.message);
  process.exit(255);
});
server.listen(listen);
const quit = () => {
  server.close();
  if (listen.path && existsSync(listen.path)) unlinkSync(listen.path);
  process.exit(0);
};
process.on("SIGTERM", quit);
process.on("SIGINT", quit);
if (process.env.FAKE_SSH_DOWN) setInterval(() => down() && quit(), 100);
