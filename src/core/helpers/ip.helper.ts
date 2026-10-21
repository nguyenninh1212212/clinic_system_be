import { Request } from 'express';

export const getClientIp = (req: Request) => {
  const forwardedFor = req.headers['x-forwarded-for'];
  if (forwardedFor) {
    const ips = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : forwardedFor.toString();
    return ips.split(',')[0].trim();
  }
  return (
    req.headers['x-real-ip']?.toString() ||
    req.socket.remoteAddress ||
    req.connection.remoteAddress ||
    req.ip ||
    'unknown'
  );
};
