import { readNonNegativeInt, readPositiveInt } from './env-numbers';

describe('env-numbers', () => {
  describe('readPositiveInt', () => {
    it('parsea string válido', () => {
      expect(readPositiveInt('5', 1)).toBe(5);
    });

    it('usa fallback si el valor no es >= 1', () => {
      expect(readPositiveInt('0', 3)).toBe(3);
      expect(readPositiveInt('-1', 3)).toBe(3);
    });

    it('usa fallback si es undefined', () => {
      expect(readPositiveInt(undefined, 7)).toBe(7);
    });
  });

  describe('readNonNegativeInt', () => {
    it('acepta 0', () => {
      expect(readNonNegativeInt('0', 2)).toBe(0);
    });

    it('usa fallback si es negativo', () => {
      expect(readNonNegativeInt('-3', 2)).toBe(2);
    });
  });
});
