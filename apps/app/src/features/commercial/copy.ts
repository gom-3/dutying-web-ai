import {useTranslation} from 'react-i18next';
import {en, ko} from '@/shared/i18n/resources.generated';

type TCopyTree = {readonly [key: string]: string | TCopyTree};

const keys = new Map<string, string>();

function indexCopies(source: TCopyTree, english: TCopyTree, prefix: string) {
    for (const [name, message] of Object.entries(source)) {
        const translated = english[name];
        const key = `${prefix}.${name}`;

        if (typeof message === 'string' && typeof translated === 'string') keys.set(`${message}\u0000${translated}`, key);
        else if (typeof message === 'object' && typeof translated === 'object') indexCopies(message, translated, key);
    }
}

// Keep the existing copy API while registered payment messages use all web locales.
indexCopies(ko.page.plusBilling, en.page.plusBilling, 'page.plusBilling');

export function useCommercialCopy() {
    const {t, i18n} = useTranslation();

    return (korean: string, english: string) => {
        const key = keys.get(`${korean}\u0000${english}`);

        return key ? t(key) : i18n.language.startsWith('ko') ? korean : english;
    };
}
