import { isIP } from "net";
import type { Request } from "express";

export const normalizeIpAddress = (value: unknown): string | null => {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  if (trimmed.length === 0 || isIP(trimmed) === 0) {
    return null;
  }

  return trimmed;
};

export const getRequestIp = (req: Request): string | null => {
  return normalizeIpAddress(req.ip || req.socket?.remoteAddress);
};
