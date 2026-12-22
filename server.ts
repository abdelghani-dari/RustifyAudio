import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

interface Room {
  receiver: WebSocket | null;
  sender: WebSocket | null;
}

interface SignalMessage {
  type: "join" | "offer" | "answer" | "ice" | "ping" | "source-update";
  token?: string;
  role?: "receiver" | "sender";
  sdp?: unknown;
  candidate?: unknown;
  source?: string;
}

const rooms = new Map<string, Room>();

function safeSend(ws: WebSocket | null, payload: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getOrCreateRoom(token: string): Room {
  let room = rooms.get(token);
  if (!room) {
    room = { receiver: null, sender: null };
    rooms.set(token, room);
  }
  return room;
}

function cleanupClient(ws: WebSocket, token: string | null, role: "receiver" | "sender" | null): void {
  if (!token || !role) return;
  const room = rooms.get(token);
  if (!room) return;

  if (role === "receiver" && room.receiver === ws) {
    room.receiver = null;
    safeSend(room.sender, { type: "peer-disconnected", role: "receiver" });
  } else if (role === "sender" && room.sender === ws) {
    room.sender = null;
    safeSend(room.receiver, { type: "peer-disconnected", role: "sender" });
  }

  if (!room.receiver && !room.sender) {
    rooms.delete(token);
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  // Health endpoint for diagnostics
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  // Real-time WebSocket signaling server for peer-to-peer WebRTC audio pairing
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const pathname = (req.url ?? "").split("?")[0];
    if (pathname === "/ws/signal") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on("connection", (ws: WebSocket) => {
    let clientToken: string | null = null;
    let clientRole: "receiver" | "sender" | null = null;

    ws.on("message", (raw) => {
      let msg: SignalMessage;
      try {
        msg = JSON.parse(raw.toString()) as SignalMessage;
      } catch {
        return;
      }

      if (msg.type === "ping") {
        safeSend(ws, { type: "pong" });
        return;
      }

      if (msg.type === "join") {
        const token = typeof msg.token === "string" ? msg.token.trim().slice(0, 32) : "";
        const role = msg.role === "receiver" || msg.role === "sender" ? msg.role : null;
        if (!token || !role) {
          safeSend(ws, { type: "error", message: "Invalid session token or role." });
          return;
        }

        // Clean up any previous binding on this socket cleanly
        cleanupClient(ws, clientToken, clientRole);

        clientToken = token;
        clientRole = role;
        const room = getOrCreateRoom(token);

        if (role === "receiver") {
          room.receiver = ws;
          safeSend(ws, { type: "joined", role: "receiver", peerPresent: Boolean(room.sender) });
          if (room.sender) {
            safeSend(room.sender, { type: "peer-ready", role: "receiver" });
          }
        } else {
          room.sender = ws;
          safeSend(ws, { type: "joined", role: "sender", peerPresent: Boolean(room.receiver) });
          if (room.receiver) {
            safeSend(room.receiver, { type: "peer-ready", role: "sender" });
          }
        }
        return;
      }

      if (!clientToken || !clientRole) return;
      const room = rooms.get(clientToken);
      if (!room) return;

      const peer = clientRole === "receiver" ? room.sender : room.receiver;
      if (msg.type === "offer" || msg.type === "answer" || msg.type === "ice" || msg.type === "source-update") {
        safeSend(peer, msg as unknown as Record<string, unknown>);
      }
    });

    ws.on("close", () => {
      cleanupClient(ws, clientToken, clientRole);
    });

    ws.on("error", () => {
      cleanupClient(ws, clientToken, clientRole);
    });
  });

  if (!isProd) {
    // In middleware mode inside proxied environments where HMR is disabled,
    // Vite's default /@vite/client still attempts a WebSocket connection to port 24678.
    // Serve a clean no-WebSocket client shim that preserves CSS injection and hot context APIs.
    const noopViteClient = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== "undefined") {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay extends (typeof HTMLElement !== "undefined" ? HTMLElement : Object) {}
`.trim();

    app.get("/@vite/client", (_req, res) => {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.send(noopViteClient);
    });

    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: false,
        hmr: false,
        watch: null,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[rustifyAudio] Server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
