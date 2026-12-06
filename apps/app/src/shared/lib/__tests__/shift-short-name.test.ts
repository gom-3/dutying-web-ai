import {describe, expect, it} from 'vitest';
import {
    getShiftShortNameEntryKey,
    getShiftShortNameValueKey,
    hasInvalidShiftShortNameEntryKey,
    hasInvalidShiftShortNameLengthInput,
    normalizeShiftShortNameInput,
} from '../shift-short-name';

describe('shift short-name normalization', () => {
    it('compares complete normalized abbreviations while preserving shared first letters', () => {
        expect(getShiftShortNameValueKey('d1')).toBe('D1');
        expect(getShiftShortNameValueKey('Ｄ１')).toBe('D1');
        expect(getShiftShortNameValueKey('ﾊﾞ')).toBe(getShiftShortNameValueKey('ハ\u3099'));
        expect(getShiftShortNameValueKey('D1')).not.toBe(getShiftShortNameValueKey('D2'));
        expect(getShiftShortNameValueKey('D')).not.toBe(getShiftShortNameValueKey('D1'));
        expect(getShiftShortNameValueKey('日勤')).not.toBe(getShiftShortNameValueKey('日短'));
        expect(getShiftShortNameValueKey('ⓓ')).not.toBe(getShiftShortNameValueKey('D'));
        expect(getShiftShortNameValueKey('ⓝ')).not.toBe(getShiftShortNameValueKey('N'));
        expect(getShiftShortNameEntryKey('D1')).toBe(getShiftShortNameEntryKey('D2'));
    });

    it('keeps the full identity of existing longer abbreviations', () => {
        expect(getShiftShortNameValueKey('OFF')).toBe('OFF');
        expect(getShiftShortNameValueKey('Ｄ１０')).toBe('D10');
        expect(getShiftShortNameValueKey('D10')).not.toBe(getShiftShortNameValueKey('D11'));
        expect(getShiftShortNameValueKey('D100')).toBe('D100');
        expect(normalizeShiftShortNameInput('D100')).toBe('D10');
        expect(hasInvalidShiftShortNameLengthInput('D100')).toBe(true);
    });

    it.each(['D10', '日勤A', '早出1', 'Ｎ１２', 'ﾊﾞﾝﾄﾞ'])('accepts three normalized characters: %s', (input) => {
        expect(hasInvalidShiftShortNameLengthInput(input)).toBe(false);
        expect(Array.from(normalizeShiftShortNameInput(input))).toHaveLength(3);
    });

    it('uppercases ASCII letters without changing the two-shift circled symbols', () => {
        expect(normalizeShiftShortNameInput('ab')).toBe('AB');
        expect(normalizeShiftShortNameInput('ⓓ')).toBe('ⓓ');
        expect(normalizeShiftShortNameInput('ⓝ')).toBe('ⓝ');
        expect(normalizeShiftShortNameInput('Ⓓ')).toBe('ⓓ');
        expect(normalizeShiftShortNameInput('Ⓝ')).toBe('ⓝ');
    });

    it('uses the same duplicate key for legacy uppercase and canonical lowercase circled symbols', () => {
        expect(getShiftShortNameEntryKey('Ⓓ')).toBe(getShiftShortNameEntryKey('ⓓ'));
        expect(getShiftShortNameEntryKey('Ⓝ')).toBe(getShiftShortNameEntryKey('ⓝ'));
    });

    it.each(['日', '夜', 'あ', 'ニ', 'ﾆ', 'ﾊﾞ', 'Ｄ', 'Ｎ１'])('accepts Japanese and width variants: %s', (input) => {
        expect(hasInvalidShiftShortNameEntryKey(input)).toBe(false);
    });

    it.each(['주', '초번', '밤', '쉼'])('accepts the Korean roster abbreviation %s', (input) => {
        expect(hasInvalidShiftShortNameEntryKey(input)).toBe(false);
        expect(normalizeShiftShortNameInput(input)).toBe(input);
    });

    it('normalizes width before counting characters or checking duplicate entry keys', () => {
        expect(normalizeShiftShortNameInput('ｎ１')).toBe('N1');
        expect(normalizeShiftShortNameInput('ﾊﾞﾝ')).toBe('バン');
        expect(normalizeShiftShortNameInput('ハ\u3099ン')).toBe('バン');
        expect(hasInvalidShiftShortNameLengthInput('ﾊﾞﾝ')).toBe(false);
        expect(hasInvalidShiftShortNameLengthInput('ハ\u3099ン')).toBe(false);
        expect(hasInvalidShiftShortNameLengthInput('ﾊﾞﾝﾄﾞ')).toBe(false);
        expect(hasInvalidShiftShortNameLengthInput('ﾊﾞﾝﾄﾞ1')).toBe(true);
        expect(getShiftShortNameEntryKey('Ｄ')).toBe(getShiftShortNameEntryKey('D'));
        expect(getShiftShortNameEntryKey('ﾊﾞ')).toBe(getShiftShortNameEntryKey('バ'));
        expect(hasInvalidShiftShortNameEntryKey('😀')).toBe(true);
    });

    it('preserves stored width variants when updating other fields of a legacy shift', () => {
        expect(normalizeShiftShortNameInput('Ｄ', {preserveWidth: true})).toBe('Ｄ');
        expect(normalizeShiftShortNameInput('ﾊﾞ', {preserveWidth: true})).toBe('ﾊﾞ');
        expect(normalizeShiftShortNameInput('Ⓓ', {preserveWidth: true})).toBe('ⓓ');
        expect(normalizeShiftShortNameInput('n1', {preserveWidth: true})).toBe('N1');
    });
});
