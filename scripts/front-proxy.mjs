/**
 * 網站大門（使用者 2026-11-30「接著做」：部署規劃第二步，正式版＋藍綠切換）。
 *
 * 常駐在 127.0.0.1:3200，把請求原封不動轉給目前上線的正式版（`npm run deploy:local` 輪流啟動在 3201／3202）。
 * 切換版本只改 `data/cache/deploy/active.json`，這裡每秒重讀一次，不必重啟、也不必改 Tailscale 設定
 * （`tailscale serve --bg 3200` 照舊指向這裡）。
 *
 * - 標頭原樣轉送、不加 X-Forwarded-For：Tailscale 附上的身分（Tailscale-User-Login）與來源位址照舊交給
 *   Next 的 Proxy 判斷（ADR-267）；本機直接開 localhost:3200 仍是擁有者。
 * - 上線中的正式版連不上時，退回開發伺服器（3210）；兩個都連不上才回 502 說明頁。
 * - 支援 WebSocket 升級（退回開發伺服器時的熱更新）。
 *
 * 用法：npm run front（背景常駐：nohup npm run front > data/cache/deploy/front.log 2>&1 &）
 */
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";

const HOST = "127.0.0.1";
const PORT = Number(process.env.FRONT_PORT || 3200);
const DEV_PORT = Number(process.env.DEV_PORT || 3210);
const ACTIVE_FILE = path.join(process.cwd(), "data", "cache", "deploy", "active.json");

let active = { port: null, at: 0 };
function activePort() {
  const now = Date.now();
  if (now - active.at < 1000) return active.port;
  let port = null;
  try {
    port = JSON.parse(fs.readFileSync(ACTIVE_FILE, "utf8")).port ?? null;
  } catch {
    port = null;
  }
  if (port !== active.port)
    console.log(
      `[front] ${new Date().toISOString()} 上線版本 → ${port ?? "（無，使用開發伺服器）"}`,
    );
  active = { port, at: now };
  return port;
}

/** 依序嘗試的目標：上線中的正式版 → 開發伺服器。 */
function targets() {
  const p = activePort();
  return p ? [p, DEV_PORT] : [DEV_PORT];
}

function forward(req, res, list) {
  const [port, ...rest] = list;
  if (port === undefined) {
    res.writeHead(502, { "content-type": "text/html; charset=utf-8" });
    res.end("<p style='font-family:sans-serif'>網站正在更新或尚未啟動，請稍後重新整理。</p>");
    return;
  }
  const upstream = http.request(
    { host: HOST, port, method: req.method, path: req.url, headers: req.headers },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.rawHeaders);
      up.pipe(res);
    },
  );
  upstream.on("error", (err) => {
    // 還沒送出任何回應時才換下一個目標（連不上）；回應途中斷線就直接結束。
    if (!res.headersSent && err.code === "ECONNREFUSED") forward(req, res, rest);
    else res.destroy(err);
  });
  req.pipe(upstream);
}

const server = http.createServer((req, res) => forward(req, res, targets()));

server.on("upgrade", (req, socket, head) => {
  const tryPort = (list) => {
    const [port, ...rest] = list;
    if (port === undefined) return socket.destroy();
    const up = net.connect(port, HOST, () => {
      const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2)
        lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      up.write(lines.join("\r\n") + "\r\n\r\n");
      if (head?.length) up.write(head);
      up.pipe(socket);
      socket.pipe(up);
    });
    up.on("error", (err) => (err.code === "ECONNREFUSED" ? tryPort(rest) : socket.destroy()));
    socket.on("error", () => up.destroy());
  };
  tryPort(targets());
});

// 長連線（串流回應）不設逾時。
server.requestTimeout = 0;
server.headersTimeout = 60_000;
server.listen(PORT, HOST, () => {
  console.log(
    `[front] 監聽 http://${HOST}:${PORT}，上線版本 ${activePort() ?? "（無）"}，備援開發伺服器 ${DEV_PORT}`,
  );
});
