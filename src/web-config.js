// ssh://[user@]host[:port]/abs/api.sock, unix:<socket>, or http://127.0.0.1:<port>.
export function parseApi(value) {
  const ssh = /^ssh:\/\/(?:([\w.-]+)@)?([\w.-]+)(?::(\d+))?(\/[^\s:]+\.sock)$/.exec(value ?? "");
  if (ssh) return { ssh: { user: ssh[1], host: ssh[2], port: ssh[3] ? Number(ssh[3]) : undefined, remote: ssh[4] } };
  if (/^unix:[^:\s]+\.sock$/.test(value ?? "") || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(value ?? ""))
    return { direct: value.replace(/\/$/, "") };
  throw Error("web.api phải là ssh://máy/đường/dẫn/api.sock, unix:<socket> hoặc http://127.0.0.1:<cổng>");
}

