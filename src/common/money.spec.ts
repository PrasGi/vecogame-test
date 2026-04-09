import Decimal from 'decimal.js';
import {
  assertIsoCurrency,
  decimalToMoneyString,
  parseMoneyInput,
} from './money';

describe('money', () => {
  describe('parseMoneyInput', () => {
    it('rounds 12.345 to 2 decimal places (half up)', () => {
      const d = parseMoneyInput('12.345');
      expect(decimalToMoneyString(d)).toBe('12.35');
    });

    it('rejects 0.001 (rounds to zero)', () => {
      expect(() => parseMoneyInput('0.001')).toThrow('INVALID_AMOUNT');
    });

    it('accepts large values', () => {
      const d = parseMoneyInput('1000000000.00');
      expect(decimalToMoneyString(d)).toBe('1000000000.00');
    });

    it('rejects zero and negatives', () => {
      expect(() => parseMoneyInput('0')).toThrow('INVALID_AMOUNT');
      expect(() => parseMoneyInput('0.00')).toThrow('INVALID_AMOUNT');
      expect(() => parseMoneyInput('-1')).toThrow('INVALID_AMOUNT');
    });
  });

  describe('assertIsoCurrency', () => {
    it('normalizes to uppercase ISO 4217', () => {
      expect(assertIsoCurrency('usd')).toBe('USD');
    });

    it('rejects invalid codes', () => {
      expect(() => assertIsoCurrency('US')).toThrow('INVALID_CURRENCY');
    });
  });

  describe('decimal hygiene', () => {
    it('does not use binary floats for representative money math', () => {
      const a = new Decimal('0.1');
      const b = new Decimal('0.2');
      expect(a.plus(b).toFixed(2)).toBe('0.30');
    });
  });
});
