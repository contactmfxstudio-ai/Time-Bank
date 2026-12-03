import type { DurationMinutes } from '../types/domain';

/**
 * Format integer hundredths of a credit cleanly.
 * Examples:
 *  25 -> "0.25 cr"
 *  50 -> "0.50 cr"
 *  100 -> "1.00 cr"
 *  150 -> "1.50 cr"
 */
export function formatCredits(hundredths: number, withUnit = true): string {
  const sign = hundredths < 0 ? '-' : '';
  const abs = Math.abs(hundredths);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  // Show 2 decimals when quarter credits exist, or 1-2 decimals cleanly
  const fracStr = frac === 0 ? '00' : String(frac).padStart(2, '0');
  const val = `${sign}${whole}.${fracStr}`;
  return withUnit ? `${val} cr` : val;
}

export function formatSignedCredits(hundredths: number): string {
  const prefix = hundredths > 0 ? '+' : '';
  return `${prefix}${formatCredits(hundredths, true)}`;
}

export function durationToHundredths(duration: DurationMinutes): number {
  return Math.round((duration / 60) * 100);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDateTimeWithZone(utcIso: string, timezone = 'Asia/Kolkata'): string {
  try {
    const date = new Date(utcIso);
    if (Number.isNaN(date.getTime())) return utcIso;

    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).formatToParts(date);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const day = get('day');
    const month = get('month') || MONTHS[date.getUTCMonth()];
    const year = get('year');
    const hour = get('hour');
    const minute = get('minute');
    const dayPeriod = (get('dayPeriod') || '').toUpperCase();
    const zoneLabel = timezone === 'Asia/Kolkata' ? 'IST' : timezone;

    return `${day} ${month} ${year} · ${hour}:${minute} ${dayPeriod} ${zoneLabel}`;
  } catch {
    return utcIso;
  }
}

export function formatDateOnly(utcIso: string, timezone = 'Asia/Kolkata'): string {
  try {
    const date = new Date(utcIso);
    if (Number.isNaN(date.getTime())) return utcIso;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('day')} ${get('month')} ${get('year')}`;
  } catch {
    return utcIso;
  }
}

export function formatRelativeAge(utcIso: string, nowMs = Date.now()): string {
  const ts = new Date(utcIso).getTime();
  const diffMs = nowMs - ts;
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHours < 1) {
    const diffMins = Math.max(1, Math.floor(diffMs / (1000 * 60)));
    return `${diffMins}m ago`;
  }
  if (diffHours < 48) {
    return `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

/**
 * Validates that a meeting or evidence URL is strictly HTTPS (never javascript:, data:, or http:).
 */
export function isValidHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function generateSubmissionKey(prefix = 'sub'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
