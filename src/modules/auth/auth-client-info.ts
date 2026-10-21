import type { Request } from 'express';
import { UAParser } from 'ua-parser-js';

export interface AuthClientInfo {
  ipAddress?: string;
  userAgent?: string;
  deviceInfo?: string;
}

export function extractClientInfo(req: Request): AuthClientInfo {
  const ipAddress = req.ip || req.socket?.remoteAddress;
  const userAgent = req.headers['user-agent'];
  const parser = new UAParser(userAgent);
  const deviceInfo =
    `${parser.getDevice().vendor || ''} ${parser.getDevice().model || ''} - ${parser.getOS().name || ''} ${parser.getOS().version || ''}`.trim();
  return { ipAddress, userAgent, deviceInfo };
}
