import {afterEach, describe, expect, it} from 'vitest';
import i18n from '@/i18n';
import {annualLeaveEn, annualLeaveKo} from '@/shared/locales/annual-leave';
import {WEB_LANGUAGES} from '../locale';

function leaves(value: unknown, prefix = ''): Record<string, string> {
    if (typeof value === 'string') return {[prefix]: value};
    if (!value || typeof value !== 'object') return {};

    return Object.fromEntries(
        Object.entries(value).flatMap(([key, child]) => Object.entries(leaves(child, prefix ? `${prefix}.${key}` : key))),
    );
}

const reference = leaves(annualLeaveKo);
const english = leaves(annualLeaveEn);
const tokens = (value: string) => [...value.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((match) => match[1]!).sort();

afterEach(async () => {
    await i18n.changeLanguage('ko');
});

describe('annual leave translations', () => {
    it('uses a Japanese annual leave title and labels instead of English', async () => {
        await i18n.changeLanguage('ja');

        expect(i18n.t('annualLeave.title')).toBe('年休管理');
        expect(i18n.t('annualLeave.notEntered')).toBe('未入力');
        expect(i18n.t('annualLeave.current')).toBe('現在の残日数');
    });

    it.each(WEB_LANGUAGES)('ships every annual leave key directly in %s with matching placeholders', async (language) => {
        const bundle = i18n.getResourceBundle(language, 'translation');
        const translated = leaves(bundle?.annualLeave);

        expect(Object.keys(translated).sort()).toEqual(Object.keys(reference).sort());

        for (const [key, source] of Object.entries(reference)) {
            expect(translated[key]?.trim(), `${language}: ${key}`).toBeTruthy();
            expect(tokens(translated[key]!), `${language}: ${key}`).toEqual(tokens(source));
        }

        if (language !== 'en') {
            const englishFallbacks = Object.entries(english)
                .filter(([, value]) => /[a-zA-Z]{2}/.test(value.replace(/\{\{[^{}]+\}\}/g, '')))
                .filter(([key, value]) => translated[key] === value)
                .map(([key]) => key);

            expect(englishFallbacks, language).toEqual([]);
        }

        await i18n.changeLanguage(language);

        for (const [key, source] of Object.entries(reference)) {
            const values = Object.fromEntries(tokens(source).map((token) => [token, token === 'count' ? 2.5 : `value-${token}`]));

            expect(i18n.t(`annualLeave.${key}`, values), `${language}: ${key}`).not.toMatch(/\{\{|^annualLeave\./);
        }
    });
});
