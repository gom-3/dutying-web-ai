import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {cleanup, render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MemoryRouter} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type * as CommercialApi from '@/features/commercial/api';
import type {Scope} from '@/features/commercial/api';
import {saveTrialEditorReturn} from '@/features/commercial/trial-editor-return';
import i18n from '@/i18n';
import type {TPublicOffer} from '@/pages/subscription-info';
import {PlusTrialPanel, PlusTrialReturn, type TPlusTrial, type TPlusTrialStatus} from './plus-trial';

const mocks = vi.hoisted(() => ({get: vi.fn(), post: vi.fn(), load: vi.fn(), open: vi.fn(), accountId: 7, wardId: 11}));

vi.mock('@/features/commercial/api', async (original) => ({
    ...(await original<typeof CommercialApi>()),
    commercialGet: mocks.get,
    commercialPost: mocks.post,
}));
vi.mock('@/features/auth/model/store', () => ({
    default: (selector: (state: object) => unknown) => selector({accountId: mocks.accountId, wardId: mocks.wardId}),
}));
vi.mock('@/features/commercial/toss-sdk', () => ({loadToss: mocks.load, openTossBilling: mocks.open}));
vi.mock('@/shared/business/profile', async (original) => ({...(await original<object>()), sellerReady: true}));

const scope: Scope = {type: 'WARD', ref: '11', scopeId: 'ward-scope', name: '병동', role: 'OWNER'};
const offer: TPublicOffer = {
    plan: 'PLUS',
    currency: 'KRW',
    baseGross: 9900,
    includedStaff: 20,
    extraStaffGross: 550,
    generate: 30,
    adjust: 0,
    adminSeats: 10,
    maxChargeGross: 1000000,
    termsVersion: 'paid-terms',
    priceVersion: 'price-v1',
    ready: true,
    trial: {enabled: true, months: 3, termsVersion: 'trial-v1'},
};
const registration = {
    id: 'mandate-1',
    trialId: 'trial-1',
    clientKey: 'test-client',
    customerKey: 'test-customer',
    returnUrl: 'https://dev.dutying.ai/workspace/billing-return?trialId=trial-1&registration=mandate-1',
};
const trialFixture: TPlusTrial = {
    id: 'trial-1',
    scopeId: scope.scopeId,
    status: 'TRIALING',
    capacity: 20,
    monthlyGross: 9900,
    generate: 30,
    startsAt: '2026-12-03T03:00:00',
    endsAt: '2027-03-03T03:00:00',
    consentAvailable: false,
    conversionConsented: false,
    consentHash: 'consent-hash',
    termsVersion: 'trial-v1',
    maskedCard: '1234****5678',
};

let status: TPlusTrialStatus;

function page(node?: React.ReactNode) {
    const client = new QueryClient({defaultOptions: {queries: {retry: false}, mutations: {retry: false}}});

    return render(
        <QueryClientProvider client={client}>
            <MemoryRouter>{node ?? <PlusTrialPanel scope={scope} offer={offer} fallback={<p>기존 유료 신청</p>} />}</MemoryRouter>
        </QueryClientProvider>,
    );
}

async function acceptTrial() {
    await userEvent.click(await screen.findByRole('checkbox', {name: /무료 체험 및 카드 등록/}));

    return screen.getByRole('button', {name: '카드 등록하고 무료 시작'});
}

beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    mocks.accountId = 7;
    mocks.wardId = 11;
    status = {
        available: true,
        termsVersion: 'trial-v1',
        months: 3,
        priceVersion: 'price-v1',
        baseGross: 9900,
        includedStaff: 20,
        extraStaffGross: 550,
        generate: 30,
        minimumCapacity: 20,
        estimatedFirstChargeAt: '2027-03-03T03:00:00',
        trial: null,
    };
    mocks.get.mockImplementation((path: string) =>
        Promise.resolve(path.startsWith('/v2/trials/') ? {...trialFixture, status: 'REGISTERING', startsAt: null, endsAt: null} : status),
    );
    mocks.post.mockResolvedValue(registration);
    mocks.load.mockResolvedValue(undefined);
    mocks.open.mockResolvedValue(undefined);
});
afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/');
});

describe('card-backed free trial', () => {
    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])('shows free access without new card registration in %s', async (language) => {
        await i18n.changeLanguage(language);
        page();
        expect(await screen.findByRole('heading', {name: 'Free'})).toBeInTheDocument();
        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
        expect(mocks.post).not.toHaveBeenCalled();
        expect(mocks.load).not.toHaveBeenCalled();
    });

    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])(
        'preserves an existing trial and cancellation but hides new conversion consent in %s',
        async (language) => {
            status.available = false;
            status.trial = {...trialFixture, consentAvailable: true};
            await i18n.changeLanguage(language);
            page();
            expect(await screen.findByRole('heading', {name: i18n.t('page.plusBilling.trial.activeTitle')})).toBeInTheDocument();
            expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', {name: i18n.t('page.plusBilling.trial.cancelConversion')}));
            await userEvent.click(screen.getByRole('button', {name: i18n.t('page.plusBilling.trial.confirmCancel')}));
            await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/v2/trials/trial-1/cancel', {}));
            expect(mocks.post.mock.calls.some(([path]) => String(path).endsWith('/conversion-consent'))).toBe(false);
        },
    );

    it('shows no payment today, 20-person base and exact future price without inheriting free capacity', async () => {
        page();
        expect(await screen.findByText('오늘 결제금액')).toBeInTheDocument();
        expect(screen.getByText('₩0')).toBeInTheDocument();
        expect(screen.getByRole('spinbutton', {name: '편성할 총 인원'})).toHaveValue(20);
        expect(screen.getByText('₩9,900')).toBeInTheDocument();
        expect(screen.getByText('2027. 03. 03. · 예상')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '카드 등록하고 무료 시작'})).toBeDisabled();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('describes staff pricing at the input and requires fresh consent after capacity changes', async () => {
        page();

        const input = await screen.findByRole('spinbutton', {name: '편성할 총 인원'});

        expect(input).toHaveAccessibleDescription('기본 20명 · 초과 1명당 월 ₩550');
        expect(screen.getByText('매월 AI 채우기')).toBeInTheDocument();
        expect(screen.getByText('30회')).toBeInTheDocument();

        const button = await acceptTrial();

        expect(button).toBeEnabled();
        await userEvent.clear(input);
        await userEvent.type(input, '30');
        expect(screen.getByText('₩15,400')).toBeInTheDocument();
        expect(screen.getByRole('checkbox')).not.toBeChecked();
        expect(button).toBeDisabled();
        expect(input).toHaveAccessibleDescription('기본 20명 · 초과 1명당 월 ₩550');
        expect(mocks.post).not.toHaveBeenCalled();
        expect(mocks.open).not.toHaveBeenCalled();
    });

    it('calculates additional staff and binds registration to displayed price and terms', async () => {
        page();

        const input = await screen.findByRole('spinbutton', {name: '편성할 총 인원'});

        await userEvent.clear(input);
        await userEvent.type(input, '30');
        expect(screen.getByText('₩15,400')).toBeInTheDocument();
        await userEvent.click(await acceptTrial());
        await waitFor(() => expect(mocks.open).toHaveBeenCalledWith(registration));
        expect(mocks.post).toHaveBeenCalledWith(
            '/v2/billing-scopes/ward-scope/trial',
            {capacity: 30, priceVersion: 'price-v1', termsVersion: 'trial-v1', consent: true},
            expect.any(String),
        );
        expect(mocks.post.mock.calls.some(([path]) => String(path).includes('/checkout'))).toBe(false);
    });

    it('does not create a registration if SDK loading fails', async () => {
        mocks.load.mockRejectedValue(new Error('SDK unavailable'));
        page();
        await userEvent.click(await acceptTrial());
        expect(await screen.findByRole('alert')).toHaveTextContent('SDK unavailable');
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('blocks duplicate clicks while a card registration is pending', async () => {
        let release!: (value: unknown) => void;

        mocks.post.mockImplementation(
            () =>
                new Promise((resolve) => {
                    release = resolve;
                }),
        );
        page();

        const button = await acceptTrial();

        await userEvent.dblClick(button);
        expect(mocks.post).toHaveBeenCalledTimes(1);
        release(registration);
        await waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(1));
    });

    it.each(['', '0', '19', '1.5', '10001'])('rejects invalid or insufficient capacity %s', async (value) => {
        page();

        const input = await screen.findByRole('spinbutton', {name: '편성할 총 인원'});

        await userEvent.clear(input);

        if (value) await userEvent.type(input, value);

        await userEvent.click(screen.getByRole('checkbox'));
        expect(screen.getByRole('button', {name: '카드 등록하고 무료 시작'})).toBeDisabled();
    });

    it('fails closed for malformed prices or disabled checkout', async () => {
        status.baseGross = '9900' as unknown as number;
        page();
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '카드 등록하고 무료 시작'})).not.toBeInTheDocument();
    });

    it('explains the actual ward minimum when it exceeds the base included capacity', async () => {
        status.minimumCapacity = 30;
        page();

        const input = await screen.findByRole('spinbutton', {name: '편성할 총 인원'});

        await userEvent.clear(input);
        await userEvent.type(input, '20');
        expect(input).toHaveAccessibleDescription('30~10,000명 사이의 정수로 입력해 주세요.');
        expect(screen.getByRole('button', {name: '카드 등록하고 무료 시작'})).toBeDisabled();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('keeps existing paid enrollment for ineligible wards', async () => {
        status.available = false;
        page();
        expect(await screen.findByText('기존 유료 신청')).toBeInTheDocument();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('does not ask for conversion consent before the final month', async () => {
        status.available = false;
        status.trial = {...trialFixture};
        page();
        expect(await screen.findByRole('heading', {name: 'Plus 무료 체험 이용 중'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '이 요금으로 유료 전환 동의'})).not.toBeInTheDocument();
    });

    it('requires a separate unchecked conversion consent for the exact date and amount', async () => {
        status.available = false;
        status.trial = {...trialFixture, consentAvailable: true};
        mocks.post.mockImplementation((path: string) => {
            if (path.endsWith('/conversion-consent')) status.trial = {...status.trial!, conversionConsented: true};

            return Promise.resolve(status.trial);
        });
        page();

        const button = await screen.findByRole('button', {name: '이 요금으로 유료 전환 동의'});

        expect(button).toBeDisabled();

        const checkbox = screen.getByRole('checkbox');

        expect(checkbox).not.toBeChecked();
        expect(checkbox).toHaveAccessibleName(/2027. 03. 03..*₩9,900/);
        await userEvent.click(checkbox);
        await userEvent.click(button);
        await waitFor(() =>
            expect(mocks.post).toHaveBeenCalledWith('/v2/trials/trial-1/conversion-consent', {contentHash: 'consent-hash', consent: true}),
        );
        expect(await screen.findByText(/유료 전환에 동의했어요/)).toBeInTheDocument();
    });

    it('cancels conversion with confirmation and preserves free access until the original end', async () => {
        status.available = false;
        status.trial = {...trialFixture, conversionConsented: true};
        mocks.post.mockImplementation(() => {
            status.trial = {...status.trial!, status: 'CANCELED', conversionConsented: false};

            return Promise.resolve(status.trial);
        });
        page();
        await userEvent.click(await screen.findByRole('button', {name: '유료 전환 취소'}));
        expect(mocks.post).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', {name: '취소 확정'}));
        expect(await screen.findByText(/무료 종료일까지 이용할 수 있으며 이후 청구하지 않습니다/)).toBeInTheDocument();
        expect(mocks.post).toHaveBeenCalledWith('/v2/trials/trial-1/cancel', {});
    });
});

describe('trial safeguards', () => {
    it('keeps an existing trial manageable after new enrollment closes', async () => {
        status.available = false;
        status.trial = {...trialFixture, consentAvailable: true};
        page(
            <PlusTrialPanel scope={scope} offer={{...offer, trial: {...offer.trial!, enabled: false}}} fallback={<p>기존 유료 신청</p>} />,
        );
        expect(await screen.findByRole('button', {name: '이 요금으로 유료 전환 동의'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '유료 전환 취소'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '카드 등록하고 무료 시작'})).not.toBeInTheDocument();
    });

    it('does not expose conversion controls to a changed billing owner', async () => {
        status.available = false;
        status.canManageTrial = false;
        status.eligibilityCode = 'TRIAL_PAYER_CHANGED';
        status.trial = {...trialFixture, consentAvailable: true};
        page();
        expect(await screen.findByText(/결제 담당자가 변경됐어요/)).toBeInTheDocument();
        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('does not open a late provider window after signup has unmounted', async () => {
        let complete!: (value: unknown) => void;

        mocks.post.mockImplementation(
            () =>
                new Promise((resolve) => {
                    complete = resolve;
                }),
        );

        const restore = vi.fn();
        const view = page(<PlusTrialPanel scope={scope} offer={offer} beforeRegister={() => restore} fallback={null} />);

        await userEvent.click(await acceptTrial());
        await waitFor(() => expect(mocks.post).toHaveBeenCalledOnce());
        view.unmount();
        complete(registration);
        await waitFor(() => expect(restore).toHaveBeenCalledOnce());
        expect(mocks.open).not.toHaveBeenCalled();
    });
});

describe('trial callback', () => {
    const params = () => new URLSearchParams('trialId=trial-1&registration=mandate-1&customerKey=customer-fixture&authKey=auth-fixture');

    it('does not retain a previous completion when the callback trial ID changes', async () => {
        mocks.post.mockResolvedValue(trialFixture);

        const view = page(<PlusTrialReturn params={params()} backPath="/billing" />);

        await userEvent.click(await screen.findByRole('button', {name: '결제 없이 무료 체험 시작'}));
        expect(await screen.findByRole('heading', {name: 'Plus 무료 체험을 시작했어요'})).toBeInTheDocument();
        mocks.get.mockResolvedValue({...trialFixture, id: 'trial-2', status: 'EXPIRED'});
        view.rerender(
            <QueryClientProvider client={new QueryClient({defaultOptions: {queries: {retry: false}}})}>
                <MemoryRouter>
                    <PlusTrialReturn params={new URLSearchParams('trialId=trial-2')} backPath="/billing" />
                </MemoryRouter>
            </QueryClientProvider>,
        );
        expect(await screen.findByRole('heading', {name: '무료 체험이 종료됐어요'})).toBeInTheDocument();
        expect(screen.queryByRole('heading', {name: 'Plus 무료 체험을 시작했어요'})).not.toBeInTheDocument();
    });

    it('returns to the saved team and month only in the same account and ward', async () => {
        saveTrialEditorReturn({
            accountId: 7,
            wardId: 11,
            scopeId: scope.scopeId,
            trialId: 'trial-1',
            path: '/make?year=2027&month=1&shiftTeamId=12&step=4',
        });
        mocks.get.mockResolvedValue(trialFixture);
        page(<PlusTrialReturn params={new URLSearchParams('trialId=trial-1')} backPath="/billing" />);
        expect(await screen.findByRole('link', {name: '근무표로 돌아가기'})).toHaveAttribute(
            'href',
            '/make?year=2027&month=1&shiftTeamId=12&step=4',
        );
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('does not send an old team selection into a newly selected ward', async () => {
        saveTrialEditorReturn({
            accountId: 7,
            wardId: 11,
            scopeId: scope.scopeId,
            trialId: 'trial-1',
            path: '/make?year=2027&month=1&shiftTeamId=12&step=4',
        });
        mocks.wardId = 99;
        mocks.get.mockResolvedValue(trialFixture);
        page(<PlusTrialReturn params={new URLSearchParams('trialId=trial-1')} backPath="/billing" />);
        expect(await screen.findByRole('heading', {name: 'Plus 무료 체험을 시작했어요'})).toBeInTheDocument();
        expect(screen.queryByRole('link', {name: '근무표로 돌아가기'})).not.toBeInTheDocument();
    });

    it('confirms a card without making a payment and reports the real trial end', async () => {
        mocks.post.mockResolvedValue(trialFixture);
        page(<PlusTrialReturn params={params()} backPath="/billing" />);
        await userEvent.click(await screen.findByRole('button', {name: '결제 없이 무료 체험 시작'}));
        expect(await screen.findByRole('heading', {name: 'Plus 무료 체험을 시작했어요'})).toBeInTheDocument();
        expect(mocks.post).toHaveBeenCalledExactlyOnceWith('/v2/trials/trial-1/confirm', {
            registrationId: 'mandate-1',
            customerKey: 'customer-fixture',
            authKey: 'auth-fixture',
        });
        expect(window.location.search).toBe('?trialId=trial-1');
        expect(JSON.stringify({...localStorage, ...sessionStorage})).not.toContain('auth-fixture');
    });

    it('recovers an already started trial after refresh without another authorization', async () => {
        mocks.get.mockResolvedValue(trialFixture);
        page(<PlusTrialReturn params={new URLSearchParams('trialId=trial-1')} backPath="/billing" />);
        expect(await screen.findByRole('heading', {name: 'Plus 무료 체험을 시작했어요'})).toBeInTheDocument();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('does not manufacture lost authorization after refresh or a canceled callback', async () => {
        page(<PlusTrialReturn params={new URLSearchParams('trialId=trial-1&code=PAY_PROCESS_CANCELED')} backPath="/billing" />);
        expect(await screen.findByText(/카드 등록을 완료하지 못했어요/)).toBeInTheDocument();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it.each(['EXPIRED', 'CONVERTED'] as const)('does not claim a fresh free activation for a historical %s trial', async (state) => {
        mocks.get.mockResolvedValue({...trialFixture, status: state});
        page(<PlusTrialReturn params={params()} backPath="/billing" />);
        expect(await screen.findByRole('heading', {name: '무료 체험이 종료됐어요'})).toBeInTheDocument();
        expect(screen.queryByText('오늘 결제금액은 0원입니다.')).not.toBeInTheDocument();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('rejects a callback status for another trial', async () => {
        mocks.get.mockResolvedValue({...trialFixture, id: 'different-trial'});
        page(<PlusTrialReturn params={params()} backPath="/billing" />);
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '결제 없이 무료 체험 시작'})).not.toBeInTheDocument();
        expect(mocks.post).not.toHaveBeenCalled();
    });
});
