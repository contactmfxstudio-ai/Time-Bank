export function durationToHundredths(minutes: number): number {
  return Math.round((minutes / 60) * 100);
}

export function formatCredits(hundredths: number): string {
  const abs = Math.abs(hundredths);
  const formatted = (abs / 100).toFixed(2);
  return `${hundredths < 0 ? '-' : ''}${formatted} cr`;
}

export function isValidHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
