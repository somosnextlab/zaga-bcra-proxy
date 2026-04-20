export function maskCuit(cuitDigits: string): string {
  const clean = cuitDigits.replace(/\D/g, '');
  if (clean.length <= 4) {
    return '****';
  }
  const middle = '*'.repeat(Math.max(0, clean.length - 4));
  return `${clean.slice(0, 2)}${middle}${clean.slice(-2)}`;
}
