"use client";

import { io, type Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "@/shared/types/socket";

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");

export function withBasePath(pathname: string): string {
  if (!pathname.startsWith("/")) return `${BASE_PATH}/${pathname}`;
  return `${BASE_PATH}${pathname}`;
}

let socketSingleton: AppSocket | null = null;

export function getSocket(): AppSocket {
  if (!socketSingleton) {
    socketSingleton = io({
      path: `${BASE_PATH}/socket.io`,
      transports: ["websocket", "polling"],
      autoConnect: true,
    });
  }
  return socketSingleton;
}

const SESSION_KEY = "werewolf_hybrid_session_id";
const NICKNAME_KEY = "werewolf_hybrid_nickname";

export function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "";
  let existing = window.localStorage.getItem(SESSION_KEY);
  if (!existing) {
    existing =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(SESSION_KEY, existing);
  }
  return existing;
}

export function getSavedNickname(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(NICKNAME_KEY) || "";
}

export function saveNickname(name: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(NICKNAME_KEY, name.trim());
}
