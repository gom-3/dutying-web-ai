import {afterEach, describe, expect, it} from 'vitest';
import i18n from '@/i18n';
import {aiChatAdjustmentNotice, isAiChatAdjustmentAllowed} from './ai-chat-adjustment';
import type {Entitlement} from './api';

const entitlement = (features: Record<string, boolean>) => ({policy: {features}}) as Pick<Entitlement, 'policy'>;

afterEach(async () => {
    await i18n.changeLanguage('ko');
});

describe('AI chat adjustment entitlement', () => {
    it('preserves older server responses without a feature flag', () => {
        expect(isAiChatAdjustmentAllowed(undefined)).toBe(true);
        expect(isAiChatAdjustmentAllowed(entitlement({}))).toBe(true);
    });

    it('follows the explicit administrator setting independently of the plan name', () => {
        expect(isAiChatAdjustmentAllowed(entitlement({AI_CHAT_ADJUST: false}))).toBe(false);
        expect(isAiChatAdjustmentAllowed(entitlement({AI_CHAT_ADJUST: true}))).toBe(true);
    });

    it('keeps the explicit Korean and legacy English boolean contracts', async () => {
        await i18n.changeLanguage('ko');
        expect(aiChatAdjustmentNotice(true)).toBe(
            '현재 요금제에서는 채팅으로 AI 조절을 사용할 수 없어요. 자동 채우기와 직접 수정은 계속 이용할 수 있어요.',
        );
        expect(aiChatAdjustmentNotice(false)).toBe(
            'Chat AI adjustments are unavailable on this plan. You can still use automatic fill and edit the schedule directly.',
        );
        await i18n.changeLanguage('ja');
        expect(aiChatAdjustmentNotice(true)).toBe(
            '현재 요금제에서는 채팅으로 AI 조절을 사용할 수 없어요. 자동 채우기와 직접 수정은 계속 이용할 수 있어요.',
        );
    });

    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])('uses the actual %s translation instead of the English fallback', async (language) => {
        await i18n.changeLanguage(language);

        const key = 'page.plusBilling.aiUpgrade.chatAdjustmentUnavailable';
        const expected = i18n.getFixedT(language)(key);
        const notice = aiChatAdjustmentNotice(false);

        expect(expected).not.toBe(key);
        expect(notice).toBe(expected);
        expect(notice).not.toMatch(/[가-힣]/);

        if (language !== 'en')
            expect(notice).not.toBe(
                'Chat AI adjustments are unavailable on this plan. You can still use automatic fill and edit the schedule directly.',
            );
    });
});

it.each(['ko', 'en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])('localizes only the exhausted chat allowance in %s', async (language) => {
    await i18n.changeLanguage(language);

    for (const suffix of ['automaticFill', 'independentAllowances', 'remaining', 'chatExhausted', 'generationExhausted']) {
        const resourceKey = `page.plusBilling.freeSeparate.${suffix}`;
        const result = i18n.getFixedT(language)(resourceKey, {remaining: 3});

        expect(i18n.exists(resourceKey, {lng: language, fallbackLng: false})).toBe(true);
        expect(result).not.toContain('{{');
        expect(result).not.toBe(resourceKey);
    }

    const key = 'page.plusBilling.freeSeparate.chatExhausted';
    const notice = aiChatAdjustmentNotice(language === 'ko', true);

    expect(notice).toBe(i18n.getFixedT(language)(key));
    expect(notice).not.toBe(key);
    expect(notice).not.toContain('{{');

    if (language !== 'ko') expect(notice).not.toMatch(/[가-힣]/);

    if (language !== 'ko' && language !== 'en') expect(notice).not.toBe(i18n.getFixedT('en')(key));
});
