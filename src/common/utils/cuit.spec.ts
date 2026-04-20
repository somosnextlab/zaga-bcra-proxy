import { isValidCuitChecksum, normalizeCuitInput } from './cuit';

describe('cuit', () => {
  it('normalizeCuitInput elimina no-dígitos', () => {
    expect(normalizeCuitInput('20-00000000-1')).toBe('20000000001');
  });

  it('isValidCuitChecksum acepta CUIT válido', () => {
    expect(isValidCuitChecksum('20000000001')).toBe(true);
  });

  it('isValidCuitChecksum rechaza checksum incorrecto', () => {
    expect(isValidCuitChecksum('20000000002')).toBe(false);
  });

  it('isValidCuitChecksum rechaza longitud incorrecta', () => {
    expect(isValidCuitChecksum('123')).toBe(false);
  });
});
