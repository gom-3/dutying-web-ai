import {act, renderHook} from '@testing-library/react';
import {describe, expect, it} from 'vitest';
import i18n from '@/i18n';
import {commercialQueryKey} from './api';
import {isKoreanBillingLanguage, useKoreanBillingLanguage} from './locale-policy';

describe('Korean billing rollout language', () => {
    it.each(['ko', 'ko-KR', 'ko_KR', 'KO'])('enables the Korean interface %s', (language) => {
        expect(isKoreanBillingLanguage(language)).toBe(true);
    });
    it.each(['en', 'en-US', 'ja', 'zh', 'zh-TW', 'th', 'vi', 'unknown', null, undefined])('keeps %s outside new billing', (language) => {
        expect(isKoreanBillingLanguage(language)).toBe(false);
    });
    it('changes the visible mode immediately and separates the same account cache by language', async () => {
        await i18n.changeLanguage('ko');

        const {result} = renderHook(() => useKoreanBillingLanguage());
        const koreanKey = commercialQueryKey(7, 'WARD', 11, 'entitlements');

        expect(result.current).toBe(true);
        await act(async () => void (await i18n.changeLanguage('ja')));
        expect(result.current).toBe(false);
        expect(commercialQueryKey(7, 'WARD', 11, 'entitlements')).not.toEqual(koreanKey);
        expect(commercialQueryKey(7)).toEqual(['commercial', 7, 'locale', 'ja']);
        await act(async () => void (await i18n.changeLanguage('ko')));
        expect(result.current).toBe(true);
        expect(commercialQueryKey(7, 'WARD', 11, 'entitlements')).toEqual(koreanKey);
    });
});
