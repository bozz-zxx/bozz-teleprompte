import { describe, expect, it } from 'vitest';
import { wrapText } from '../src/shared/wrap.js';

/** Every code point measures 10px. */
const measure = (text: string): number => Array.from(text).length * 10;

describe('wrapText', () => {
  it('wraps Latin text on word boundaries', () => {
    expect(wrapText('hello world', 50, measure)).toEqual(['hello', 'world']);
    expect(wrapText('hello world', 110, measure)).toEqual(['hello world']);
    expect(wrapText('one two three four', 80, measure)).toEqual(['one two', 'three', 'four']);
  });

  it('wraps CJK text between characters', () => {
    expect(wrapText('提词器测试文本', 40, measure)).toEqual(['提词器测', '试文本']);
    expect(wrapText('透明悬浮提词器', 60, measure)).toEqual(['透明悬浮提词', '器']);
  });

  it('keeps explicit newlines as paragraph boundaries including empty lines', () => {
    expect(wrapText('first line\nsecond line', 200, measure)).toEqual(['first line', 'second line']);
    expect(wrapText('a\n\nb', 200, measure)).toEqual(['a', '', 'b']);
    expect(wrapText('a\r\nb', 200, measure)).toEqual(['a', 'b']);
  });

  it('hard-breaks words that are wider than the max width', () => {
    expect(wrapText('abcdefghij', 30, measure)).toEqual(['abc', 'def', 'ghi', 'j']);
    expect(wrapText('hi abcdefghij', 30, measure)).toEqual(['hi', 'abc', 'def', 'ghi', 'j']);
  });

  it('drops leading whitespace at new wrapped lines and trailing whitespace at line ends', () => {
    const result = wrapText('alpha   beta', 60, measure);
    expect(result).toEqual(['alpha', 'beta']);
    expect(result.every((line) => line === line.trimEnd())).toBe(true);
  });

  it('returns a single empty visual line for empty input', () => {
    expect(wrapText('', 200, measure)).toEqual(['']);
    expect(wrapText('', 0, measure)).toEqual(['']);
  });

  it('returns at least one line for whitespace-only input', () => {
    expect(wrapText('   ', 200, measure)).toEqual(['']);
  });

  it('uses the provided measure function (proportional widths)', () => {
    const wide = (text: string): number => Array.from(text).reduce((sum, ch) => sum + (ch === 'W' ? 30 : 10), 0);
    // "W" (30) + "i" (10) + "W" (30) = 70 > 60 => 'Wi' fits (40), 'W' goes to next line.
    expect(wrapText('WiW', 50, wide)).toEqual(['Wi', 'W']);
    expect(wrapText('WiW', 70, wide)).toEqual(['WiW']);
  });
});
