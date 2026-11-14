import { test, expect } from 'vitest';
import { isAllowed } from '../src/auth.js';

test('允許名單內的人可以用', () => expect(isAllowed('111', { ALLOWED_USER_IDS: '111, 222' })).toBe(true));
test('名單外的人不行', () => expect(isAllowed('333', { ALLOWED_USER_IDS: '111,222' })).toBe(false));
test('名單是空的時候誰都不行', () => expect(isAllowed('111', { ALLOWED_USER_IDS: '' })).toBe(false));
test('沒設定名單時誰都不行', () => expect(isAllowed('111', {})).toBe(false));
