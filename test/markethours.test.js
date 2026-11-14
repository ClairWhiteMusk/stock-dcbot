import { test, expect } from 'vitest';
import { isTwMarketOpen, isUsMarketOpen } from '../src/markethours.js';

test('台北時間週三 10:00 是開盤', () => expect(isTwMarketOpen(new Date('2026-11-18T02:00:00Z'))).toBe(true));
test('台北時間週三 09:00 整是開盤', () => expect(isTwMarketOpen(new Date('2026-11-18T01:00:00Z'))).toBe(true));
test('台北時間週三 08:59 是收盤', () => expect(isTwMarketOpen(new Date('2026-11-18T00:59:00Z'))).toBe(false));
test('台北時間週三 13:30 整還算開盤', () => expect(isTwMarketOpen(new Date('2026-11-18T05:30:00Z'))).toBe(true));
test('台北時間週三 13:31 是收盤', () => expect(isTwMarketOpen(new Date('2026-11-18T05:31:00Z'))).toBe(false));
test('台北時間週六是收盤', () => expect(isTwMarketOpen(new Date('2026-11-21T02:00:00Z'))).toBe(false));
test('紐約時間 10:00（冬令時間）是開盤', () => expect(isUsMarketOpen(new Date('2026-11-18T15:00:00Z'))).toBe(true));
test('紐約時間 09:29 是收盤', () => expect(isUsMarketOpen(new Date('2026-11-18T14:29:00Z'))).toBe(false));
test('紐約時間 10:00（夏令時間）是開盤', () => expect(isUsMarketOpen(new Date('2026-07-15T14:00:00Z'))).toBe(true));
test('紐約時間 16:00 收盤', () => expect(isUsMarketOpen(new Date('2026-11-18T21:00:00Z'))).toBe(false));
test('紐約時間週日是收盤', () => expect(isUsMarketOpen(new Date('2026-11-22T15:00:00Z'))).toBe(false));
