import {useTranslation} from 'react-i18next';
import {getLocaleForLanguage} from '@/shared/i18n/locale';
import {quoteTimestamp} from './quote-terms';

export function formatPaymentMoney(value: number, language: string, wonSuffix = false) {
    const locale = getLocaleForLanguage(language);

    if (!Number.isFinite(value)) return '—';

    if (locale === 'ko-KR' && wonSuffix) return `${new Intl.NumberFormat(locale).format(value)}원`;

    return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'KRW',
        currencyDisplay: locale === 'ko-KR' ? 'symbol' : 'code',
        maximumFractionDigits: 0,
    }).format(value);
}

export function formatPaymentDate(value: string | undefined, language: string, exact = false) {
    const timestamp = value ? quoteTimestamp(value) : NaN;

    if (!Number.isFinite(timestamp)) return '—';

    return new Intl.DateTimeFormat(getLocaleForLanguage(language), {
        timeZone: 'Asia/Seoul',
        calendar: 'gregory',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        ...(exact ? {hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' as const} : {}),
    }).format(timestamp);
}

export function usePaymentFormat() {
    const {i18n} = useTranslation();
    const language = i18n.resolvedLanguage ?? i18n.language;

    return {
        money: (value: number, wonSuffix = false) => formatPaymentMoney(value, language, wonSuffix),
        date: (value: string | undefined, exact = false) => formatPaymentDate(value, language, exact),
        number: (value: number) => new Intl.NumberFormat(getLocaleForLanguage(language)).format(value),
    };
}
