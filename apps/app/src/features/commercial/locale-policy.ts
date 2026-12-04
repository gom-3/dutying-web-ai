import i18n from 'i18next';
import {useTranslation} from 'react-i18next';
import {normalizePreferredLanguage} from '@/shared/i18n/locale';

/** This rollout follows the selected UI language, independently of account/service region. */
export const isKoreanBillingLanguage = (language?: string | null) => normalizePreferredLanguage(language) === 'ko';

export const isCurrentBillingLanguageEnabled = () => isKoreanBillingLanguage(i18n.resolvedLanguage ?? i18n.language);

export function useKoreanBillingLanguage() {
    const {i18n: language} = useTranslation();

    return isKoreanBillingLanguage(language.resolvedLanguage ?? language.language);
}
