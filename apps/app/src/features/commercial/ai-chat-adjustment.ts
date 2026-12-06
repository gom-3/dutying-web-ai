import i18n from '@/i18n';
import {normalizeWebLanguage} from '@/shared/i18n/locale';
import type {Entitlement} from './api';

/** Older entitlement responses do not advertise this independently managed feature. */
export function isAiChatAdjustmentAllowed(entitlement: Pick<Entitlement, 'policy'> | undefined): boolean {
    return entitlement?.policy?.features?.AI_CHAT_ADJUST !== false;
}

export function aiChatAdjustmentNotice(ko: boolean, quotaExhausted = false): string {
    const currentLanguage = normalizeWebLanguage(i18n.resolvedLanguage ?? i18n.language) ?? 'en';
    // Retain callers that explicitly request the old English fallback while the app is Korean.
    const language = ko ? 'ko' : currentLanguage === 'ko' ? 'en' : currentLanguage;

    if (quotaExhausted) return i18n.getFixedT(language)('page.plusBilling.freeSeparate.chatExhausted');

    return i18n.getFixedT(language)('page.plusBilling.aiUpgrade.chatAdjustmentUnavailable', {
        defaultValue: ko
            ? '현재 요금제에서는 채팅으로 AI 조절을 사용할 수 없어요. 자동 채우기와 직접 수정은 계속 이용할 수 있어요.'
            : 'Chat AI adjustments are unavailable on this plan. You can still use automatic fill and edit the schedule directly.',
    });
}
