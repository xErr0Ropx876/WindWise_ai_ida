import { Server as HttpServer } from "http";
import jwt from "jsonwebtoken";
import { Server as SocketIOServer } from "socket.io";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";

export type WindWiseSocketEvent =
  | "sensor:new"
  | "prediction:new"
  | "anomaly:new"
  | "alert:new"
  | "source:status"
  | "simulation:completed"
  | "federated:round_completed";

let ioInstance: SocketIOServer | null = null;

export function initSocketGateway(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.clientOriginsList,
      methods: ["GET", "POST"],
    },
  });

  io.use((socket, next) => {
    const token =
      (socket.handshake.auth?.token as string | undefined) ||
      (socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, "") ?? undefined);
    if (!token) {
      next(new Error("UNAUTHORIZED"));
      return;
    }
    try {
      const decoded = jwt.verify(token, env.JWT_SECRET);
      socket.data.user = decoded;
      next();
    } catch {
      next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", (socket) => {
    logger.info({ socketId: socket.id }, "Authenticated Socket.IO client connected");
    socket.on("disconnect", () => {
      logger.info({ socketId: socket.id }, "Socket.IO client disconnected");
    });
  });

  ioInstance = io;
  return io;
}

/** Broadcasts only actual newly ingested records or completed computations. */
export function emitRealTimeEvent(event: WindWiseSocketEvent, payload: unknown): void {
  if (ioInstance) {
    ioInstance.emit(event, payload);
  }
}
