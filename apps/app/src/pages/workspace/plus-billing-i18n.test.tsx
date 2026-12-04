import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, cleanup, render, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MemoryRouter} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type * as CommercialApi from '@/features/commercial/api';
import type {Billing, Order} from '@/features/commercial/api';
import {useCommercialCopy} from '@/features/commercial/copy';
import {formatPaymentDate, formatPaymentMoney} from '@/features/commercial/payment-format';
import i18n from '@/i18n';
import {WEB_LANGUAGES, type TWebLanguage} from '@/shared/i18n/locale';
import {resources} from '@/shared/i18n/resources.generated';
import {PlusCheckoutConsent} from './plus-checkout';
import {PlusPaymentComplete} from './plus-payment-complete';

const mocks = vi.hoisted(() => ({get: vi.fn(), post: vi.fn(), remove: vi.fn()}));

vi.mock('@/features/commercial/api', async (original) => ({
    ...(await original<typeof CommercialApi>()),
    commercialGet: mocks.get,
    commercialPost: mocks.post,
    commercialDelete: mocks.remove,
}));
vi.mock('@/features/auth/model/store', () => ({
    default: (selector: (state: object) => unknown) => selector({accountId: 7, wardId: 11}),
}));

const order: Order = {
    id: 'localized-paid-order',
    scopeId: 'paid-ward',
    status: 'APPLIED',
    gross: 19900,
    currency: 'KRW',
    invoiceId: 'paid-invoice',
    subscriptionSummary: {
        scopeName: 'ICU-1',
        periodStart: '2026-11-29T16:30:00Z',
        periodEnd: '2026-12-29T16:30:00Z',
        monthlyGross: 19900,
        termsVersion: 'plus-ai-fill-monthly-2026-11-12',
    },
};
const billing: Billing = {
    scope: {
        id: order.scopeId,
        scopeType: 'WARD',
        scopeRef: '11',
        customerId: 'paid-customer',
        version: 4,
        periodStart: order.subscriptionSummary!.periodStart,
        periodEnd: order.subscriptionSummary!.periodEnd,
        cancelAtPeriodEnd: true,
    },
    customer: {name: 'ICU-1', plan: 'PLUS', paymentMode: 'CARD', capacity: 50},
    invoices: [],
    orders: [order],
    requests: [],
};
const messages = (language: TWebLanguage) => resources[language].translation.page.plusBilling;
const flatten = (value: unknown, prefix = ''): Record<string, string> => {
    if (typeof value === 'string') return {[prefix]: value};

    return Object.fromEntries(
        Object.entries(value as object).flatMap(([key, child]) => Object.entries(flatten(child, `${prefix}.${key}`))),
    );
};

function mountCompletion() {
    return render(
        <QueryClientProvider client={new QueryClient({defaultOptions: {queries: {retry: false}}})}>
            <MemoryRouter>
                <PlusPaymentComplete order={order} backPath="/billing" />
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    mocks.get.mockResolvedValue(billing);
});
afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('ko');
});

describe.each(WEB_LANGUAGES)('Plus billing internationalization: %s', (language) => {
    it('provides the complete message set and matching interpolation without Korean fallback', () => {
        const source = flatten(messages('ko'));
        const translated = flatten(messages(language));

        expect(Object.keys(translated)).toEqual(Object.keys(source));

        for (const [key, value] of Object.entries(translated)) {
            expect(value.trim(), key).not.toBe('');
            expect([...value.matchAll(/{{\s*(\w+)\s*}}/g)].map((match) => match[1]).sort(), key).toEqual(
                [...source[key].matchAll(/{{\s*(\w+)\s*}}/g)].map((match) => match[1]).sort(),
            );

            if (language !== 'ko') expect(value, key).not.toMatch(/[가-힣]/);
        }
    });

    it.each([true, false])('localizes the confirmed payment and current cancellation state (%s)', async (canceling) => {
        const text = messages(language).copy;

        await i18n.changeLanguage(language);
        mocks.get.mockResolvedValue({...billing, scope: {...billing.scope, cancelAtPeriodEnd: canceling}});
        mountCompletion();

        const label = await screen.findByText(canceling ? text.accessEnds : text.nextPayment);
        const row = label.closest('div')!;

        expect(screen.getByRole('heading', {name: text.yourPlusSubscriptionIsActive})).toHaveFocus();
        expect(screen.getByRole('link', {name: text.manageSubscription})).toHaveAttribute('href', '/billing');
        expect(row).toHaveTextContent(formatPaymentDate(billing.scope.periodEnd, language));
        expect(within(row).getByText(formatPaymentDate(billing.scope.periodEnd, language))).toHaveAttribute(
            'datetime',
            billing.scope.periodEnd,
        );
        expect(screen.getByText('ICU-1')).toBeInTheDocument();
        expect(screen.getByText(formatPaymentMoney(order.gross, language, true).replace(/\s+/g, ' '))).toBeInTheDocument();

        if (canceling) {
            expect(screen.getByText(text.noFurtherAutomaticPayment)).toBeInTheDocument();
            expect(screen.queryByText(text.nextPayment)).not.toBeInTheDocument();
            expect(screen.queryByText(text.yourSubscriptionRenewsMonthlyUntilCanceled)).not.toBeInTheDocument();
        } else {
            expect(screen.getByText(text.yourSubscriptionRenewsMonthlyUntilCanceled)).toBeInTheDocument();
            expect(screen.queryByText(text.noFurtherAutomaticPayment)).not.toBeInTheDocument();
        }

        expect(mocks.post).not.toHaveBeenCalled();
        expect(mocks.remove).not.toHaveBeenCalled();
    });

    it('localizes a failed status lookup while retaining the paid receipt', async () => {
        await i18n.changeLanguage(language);
        mocks.get.mockRejectedValue(new Error('Unavailable'));
        mountCompletion();
        expect(await screen.findByText(messages(language).copy.checkYourRenewalStatusInSubscriptionManagement)).toBeInTheDocument();
        expect(screen.getByText(formatPaymentMoney(order.gross, language, true).replace(/\s+/g, ' '))).toBeInTheDocument();
        expect(screen.queryByText(messages(language).copy.nextPayment)).not.toBeInTheDocument();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('localizes consent, both policy dialogs and their accessible controls without changing consent', async () => {
        const text = messages(language);
        const onChange = vi.fn();

        await i18n.changeLanguage(language);
        render(<PlusCheckoutConsent checked={false} onChange={onChange} />);
        expect(screen.getByRole('checkbox', {name: new RegExp(text.copy.agreementToSubscriptionTermsAndRefundPolicy)})).not.toBeChecked();
        await userEvent.click(screen.getByRole('button', {name: text.copy.expandAgreementDetails}));
        await userEvent.click(screen.getByRole('button', {name: text.copy.subscriptionTerms}));

        const terms = screen.getByRole('dialog', {name: text.copy.subscriptionTerms});

        expect(within(terms).getByRole('heading', {name: text.policy.durationTitle})).toBeInTheDocument();
        expect(within(terms).getByText(text.policy.changedPriceConsent)).toBeInTheDocument();
        expect(within(terms).getByText(text.policy.trialConsentAndData)).toBeInTheDocument();
        await userEvent.click(within(terms).getByRole('button', {name: text.copy.close}));
        await userEvent.click(screen.getByRole('button', {name: text.copy.refundPolicy}));

        const refund = screen.getByRole('dialog', {name: text.copy.refundPolicy});

        expect(within(refund).getByText(text.policy.unusedSevenDays)).toBeInTheDocument();
        expect(within(refund).getByText(text.policy.refundCalculation)).toBeInTheDocument();
        expect(within(refund).getByText(text.policy.processingPeriod)).toBeInTheDocument();
        expect(within(refund).getByText(text.policy.statutoryRights)).toBeInTheDocument();
        expect(within(refund).getByRole('button', {name: text.copy.closeDialog})).toBeInTheDocument();
        await userEvent.click(within(refund).getByRole('button', {name: text.copy.close}));
        expect(screen.getByRole('checkbox')).not.toBeChecked();
        expect(onChange).not.toHaveBeenCalled();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('formats the same KRW amount and Korea-time date without currency conversion or a different calendar', () => {
        const dates = {
            ko: '2026. 12. 30.',
            en: '12/30/2026',
            ja: '2026/12/30',
            zh: '2026/12/30',
            'zh-TW': '2026/12/30',
            th: '30/12/2026',
            vi: '30/12/2026',
        };
        const amount = formatPaymentMoney(19900, language, true);

        expect(formatPaymentDate('2026-12-29T16:30:00Z', language)).toBe(dates[language]);
        expect(amount.replace(/\D/g, '')).toBe('19900');
        expect(amount).toContain(language === 'ko' ? '원' : 'KRW');
        expect(formatPaymentDate('invalid', language)).toBe('—');
    });
});

it('updates payment copy when the language changes on the open page', async () => {
    mountCompletion();
    await screen.findByText(messages('ko').copy.noFurtherAutomaticPayment);
    await act(async () => void (await i18n.changeLanguage('ja')));
    expect(screen.getByRole('heading', {name: messages('ja').copy.yourPlusSubscriptionIsActive})).toBeInTheDocument();
    expect(await screen.findByText(messages('ja').copy.noFurtherAutomaticPayment)).toBeInTheDocument();
    expect(screen.queryByText(messages('ko').copy.noFurtherAutomaticPayment)).not.toBeInTheDocument();
});

it('preserves legacy bilingual copy outside the registered payment scope', async () => {
    function LegacyCopy() {
        const t = useCommercialCopy();

        return <p>{t('기존 화면의 독립 문구', 'Independent legacy copy')}</p>;
    }

    await i18n.changeLanguage('ja');
    render(<LegacyCopy />);
    expect(screen.getByText('Independent legacy copy')).toBeInTheDocument();
});
