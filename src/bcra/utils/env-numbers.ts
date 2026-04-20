export function readPositiveInt(raw: string | number | undefined, fallback: number): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 1 ? Math.trunc(raw) : fallback;
  }
  if (raw === undefined) {
    return fallback;
  }
  const parsed = Number.parseInt(String(raw), 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback;
}

export function readNonNegativeInt(raw: string | number | undefined, fallback: number): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.trunc(raw) : fallback;
  }
  if (raw === undefined) {
    return fallback;
  }
  const parsed = Number.parseInt(String(raw), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}
