import * as crypto from 'crypto';

export const md5 = (data: string): string => crypto.createHash('md5').update(data).digest('hex');

export function parseAuthHeader(header: string): Record<string, string> {
  const obj: Record<string, string> = {};

  const regex = /([a-z]+)=([^, ]+)/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(header)) !== null) {
    if (match[1] && match[2]) {
      obj[match[1]] = match[2].replace(/"/g, '');
    }
  }

  return obj;
}
