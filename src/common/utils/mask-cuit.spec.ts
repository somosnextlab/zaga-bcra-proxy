import { maskCuit } from './mask-cuit';

describe('maskCuit', () => {
  it('enmascara CUIT de 11 dígitos', () => {
    expect(maskCuit('20000000001')).toBe('20*******01');
  });

  it('devuelve placeholder corto si hay pocos dígitos', () => {
    expect(maskCuit('123')).toBe('****');
  });
});
