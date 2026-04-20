/** Normaliza CUIT a solo dígitos (sin guiones). */
export function normalizeCuitInput(raw: string): string {
  return raw.replace(/\D/g, '');
}

/** Valida longitud y dígito verificador (CUIT argentino, 11 dígitos). */
export function isValidCuitChecksum(cuitDigits: string): boolean {
  if (!/^\d{11}$/.test(cuitDigits)) {
    return false;
  }

  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const body = cuitDigits
    .slice(0, 10)
    .split('')
    .map((d) => Number(d));
  const verifier = Number(cuitDigits[10]);

  let sum = 0;
  for (let i = 0; i < weights.length; i += 1) {
    sum += (body[i] ?? 0) * (weights[i] ?? 0);
  }

  const mod = sum % 11;
  let expected = 11 - mod;
  if (expected === 11) {
    expected = 0;
  }
  if (expected === 10) {
    expected = 9;
  }

  return expected === verifier;
}
