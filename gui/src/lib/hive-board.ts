import { createContext } from "react";
import { invoke } from "@tauri-apps/api/core";

export interface HivePeer {
  name: string;
  role: "master" | "worker" | string;
  status: "online" | "stopped" | "offline" | string;
  pid: number | null;
  lastSeen: number | null;
  alive: boolean;
}

export interface HivePost {
  id: number;
  author: string;
  content: string;
  createdAt: number;
}

export interface HiveInstance {
  id: string;
  port: number;
  key: string;
  cwd: string | null;
  label: string;
  bbsPid: number | null;
  workerPids: number[];
  masterPids: number[];
  workerCount: number;
  running: boolean;
}

export interface HiveBoardSnapshot {
  instance: HiveInstance;
  posts: HivePost[];
  total: number;
  authors: string[];
  peers: HivePeer[];
  bbsReachable: boolean;
}

export interface HiveStopResult {
  ok: boolean;
  stoppedPids: number[];
  notifiedBbs: boolean;
  message: string;
}

export interface HivePostResult {
  ok: boolean;
  post: HivePost | null;
  message: string;
}

export type HiveAuthorRole = "master" | "worker" | "user";

export interface HiveBoardControl {
  isOpen: boolean;
  activeCount: number;
  toggle: (source: HTMLElement) => void;
}

export const HiveBoardContext = createContext<HiveBoardControl | null>(null);

export function classifyHiveAuthor(
  author: string,
  peers?: HivePeer[],
): HiveAuthorRole {
  const peer = peers?.find((p) => p.name === author);
  if (peer) {
    const role = peer.role.trim().toLowerCase();
    if (role === "master" || role === "coordinator") return "master";
    if (role === "user" || role === "human") return "user";
    if (role === "worker") return "worker";
  }
  const normalized = author.trim().toLowerCase();
  if (normalized.includes("master") || normalized === "coordinator") {
    return "master";
  }
  if (normalized === "user" || normalized === "me" || normalized === "human") {
    return "user";
  }
  return "worker";
}

export const HIVE_WORKER_ICON_COUNT = 10;

function hashHiveName(name: string): number {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i += 1) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministically assigns each worker name an icon slot in `[0, 9]`,
 * resolving hash collisions across peers in the same Hive so distinct
 * workers display distinct icons (up to 10 unique icons).
 */
export function assignHiveWorkerIcons(
  workerNames: readonly string[],
): Record<string, number> {
  const uniqueSorted = Array.from(
    new Set(workerNames.map((n) => n.trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));
  const used = new Set<number>();
  const mapping: Record<string, number> = {};
  for (const name of uniqueSorted) {
    const base = hashHiveName(name) % HIVE_WORKER_ICON_COUNT;
    let slot = base;
    if (used.size < HIVE_WORKER_ICON_COUNT) {
      while (used.has(slot)) {
        slot = (slot + 1) % HIVE_WORKER_ICON_COUNT;
      }
      used.add(slot);
    }
    mapping[name] = slot;
  }
  return mapping;
}

export function getHiveWorkerIconIndex(
  name: string,
  iconMap?: Readonly<Record<string, number>>,
): number {
  const trimmed = name.trim();
  if (iconMap && Object.prototype.hasOwnProperty.call(iconMap, trimmed)) {
    return iconMap[trimmed];
  }
  return hashHiveName(trimmed) % HIVE_WORKER_ICON_COUNT;
}

export function formatHiveMentionContent(
  content: string,
  mentionTarget: string | null,
): string {
  const trimmed = content.trim();
  if (!trimmed || !mentionTarget) return trimmed;
  const prefix = `@${mentionTarget}`;
  if (trimmed.startsWith(prefix)) return trimmed;
  return `${prefix} ${trimmed}`;
}

export function formatHiveTime(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export async function listHiveInstances(): Promise<HiveInstance[]> {
  return invoke<HiveInstance[]>("list_hive_instances");
}

export async function getHiveBoard(params: {
  port: number;
  key: string;
  author?: string;
  limit?: number;
}): Promise<HiveBoardSnapshot> {
  return invoke<HiveBoardSnapshot>("get_hive_board", {
    port: params.port,
    key: params.key,
    author: params.author ?? null,
    limit: params.limit ?? 200,
  });
}

export async function stopHiveWorker(params: {
  port: number;
  key: string;
  workerName: string;
  pid?: number | null;
}): Promise<HiveStopResult> {
  return invoke<HiveStopResult>("stop_hive_worker", {
    port: params.port,
    key: params.key,
    workerName: params.workerName,
    pid: params.pid ?? null,
  });
}

export async function stopHiveInstance(params: {
  port: number;
  key: string;
}): Promise<HiveStopResult> {
  return invoke<HiveStopResult>("stop_hive_instance", {
    port: params.port,
    key: params.key,
  });
}

export async function postHiveMessage(params: {
  port: number;
  key: string;
  content: string;
  author?: string;
}): Promise<HivePostResult> {
  return invoke<HivePostResult>("post_hive_message", {
    port: params.port,
    key: params.key,
    content: params.content,
    author: params.author ?? "user",
  });
}
