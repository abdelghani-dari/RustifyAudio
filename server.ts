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
  const wss = new WebSocketServer({ server, path: "/ws/signal" });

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
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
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
