// small helpers for showing sessions and login attempts
import { parseDbDate } from '@dokankhata/shared';

// "Chrome on Android" from a user agent string. good enough to recognise your own phone
export function describeDevice(ua: string | null | undefined): string {
  if (!ua) return 'Unknown device';
  if (/curl|node|python|postman/i.test(ua)) return 'Script / API client';
  const os = /android/i.test(ua)
    ? 'Android'
    : /iphone|ipad/i.test(ua)
      ? 'iPhone'
      : /windows/i.test(ua)
        ? 'Windows'
        : /mac os/i.test(ua)
          ? 'Mac'
          : /linux/i.test(ua)
            ? 'Linux'
            : 'Unknown OS';
  const browser = /edg\//i.test(ua)
    ? 'Edge'
    : /chrome|crios/i.test(ua)
      ? 'Chrome'
      : /firefox|fxios/i.test(ua)
        ? 'Firefox'
        : /safari/i.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${browser} on ${os}`;
}

export const isPhone = (ua: string | null | undefined) => !!ua && /android|iphone|mobile/i.test(ua);

// "5 min ago", "3 h ago", "2 days ago"
export function timeAgo(s: string | null | undefined): string {
  if (!s) return 'never';
  const mins = Math.round((Date.now() - parseDbDate(s).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

// "2 days 3 h" for how long something has been waiting
export function hoursLabel(h: number): string {
  if (h < 1) return 'under an hour';
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  const rest = h % 24;
  return `${d} day${d > 1 ? 's' : ''}${rest ? ` ${rest} h` : ''}`;
}

// whole hours since a DB datetime
export const hoursSince = (s: string) =>
  Math.max(0, Math.round((Date.now() - parseDbDate(s).getTime()) / 3600000));

// "05 Dec" for n days from today
export const dayFromToday = (n: number) =>
  new Date(Date.now() + n * 86400000).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
  });
