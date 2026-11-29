import "dotenv/config";
import http from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { RoomManager } from "./src/server/socket/RoomManager";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "./src/shared/types/socket";

const dev =
  process.env.NODE_ENV !== "production" && !process.argv.includes("--prod");
const hostname = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT || 3000);
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = http.createServer((req, res) => {
    handle(req, res);
  });

  const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    path: `${basePath}/socket.io`,
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  const roomManager = new RoomManager(io);

  io.on("connection", (socket) => {
    roomManager.attachSocket(socket);
  });

  httpServer.listen(port, hostname, () => {
    console.log(
      `> Werewolf Hybrid Server ready on http://localhost:${port} (dev=${dev})`
    );
  });
});
