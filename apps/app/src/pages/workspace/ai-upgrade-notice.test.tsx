import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, cleanup, render, screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MemoryRouter} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type * as CommercialApi from '@/features/commercial/api';
import i18n from '@/i18n';
import type * as OfferModule from '@/pages/subscription-info';
import type {TPlusTrialStatus} from '@/pages/workspace/plus-trial';
import {AiUpgradeNotice} from './ai-upgrade-notice';

const mocks = vi.hoisted(() => ({
    get: vi.fn(),
    post: vi.fn(),
    load: vi.fn(),
    open: vi.fn(),
    offer: vi.fn(),
    context: {} as object,
    entitlement: {} as object,
}));

vi.mock('@/features/commercial/api', async (original) => ({
    ...(await original<typeof CommercialApi>()),
    commercialGet: mocks.get,
    commercialPost: mocks.post,
    useCommercialContext: () => ({data: mocks.context}),
    useWardEntitlement: () => ({data: mocks.entitlement}),
}));
vi.mock('@/features/auth/model/store', () => ({default: (select: (state: object) => unknown) => select({accountId: 7})}));
vi.mock('@/pages/subscription-info', async (original) => ({...(await original<typeof OfferModule>()), fetchPublicOffer: mocks.offer}));
vi.mock('@/features/commercial/toss-sdk', () => ({loadToss: mocks.load, openTossBilling: mocks.open}));
vi.mock('@/shared/business/profile', async (original) => ({...(await original<object>()), sellerReady: true}));

let trial: TPlusTrialStatus;

const scope = {type: 'WARD', ref: '11', scopeId: 'ward-scope', name: '테스트 병동', role: 'OWNER'};
const offer = {
    plan: 'PLUS',
    ready: true,
    currency: 'KRW',
    baseGross: 9900,
    includedStaff: 20,
    extraStaffGross: 550,
    generate: 30,
    adjust: 0,
    adminSeats: 10,
    maxChargeGross: 1000000,
    priceVersion: 'price-v1',
    termsVersion: 'paid',
    trial: {enabled: true, months: 3, termsVersion: 'trial-v1'},
};

function page(beforeRegister?: () => void | (() => void)) {
    const client = new QueryClient({defaultOptions: {queries: {retry: false}}});
    const view = render(
        <QueryClientProvider client={client}>
            <MemoryRouter initialEntries={['/make?year=2027&month=1&shiftTeamId=12&step=4']}>
                <AiUpgradeNotice wardId={11} reason="chat-adjust" beforeRegister={beforeRegister} onEditManually={vi.fn()} />
            </MemoryRouter>
        </QueryClientProvider>,
    );

    return {...view, client};
}

beforeEach(async () => {
    vi.clearAllMocks();
    sessionStorage.clear();
    await i18n.changeLanguage('ko');
    mocks.context = {enabled: true, scopes: [scope]};
    mocks.entitlement = {scope: {id: 'ward-scope', archived: false}, plan: 'FREE', canManageBilling: true};
    trial = {
        available: true,
        months: 3,
        termsVersion: 'trial-v1',
        priceVersion: 'price-v1',
        baseGross: 9900,
        includedStaff: 20,
        minimumCapacity: 20,
        extraStaffGross: 550,
        generate: 30,
        estimatedFirstChargeAt: '2027-03-04T03:00:00',
        trial: null,
    };
    mocks.offer.mockResolvedValue(offer);
    mocks.get.mockImplementation(() => Promise.resolve(trial));
    mocks.post.mockResolvedValue({
        id: 'mandate-1',
        trialId: 'trial-1',
        clientKey: 'test-client',
        customerKey: 'customer-fixture',
        returnUrl: 'https://dev.dutying.ai/workspace/billing-return?trialId=trial-1',
    });
    mocks.load.mockResolvedValue(undefined);
    mocks.open.mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe('AI trial upgrade notice', () => {
    it('puts the approved headline first and opens a same-page signup without losing a draft', async () => {
        const preserve = vi.fn();

        page(preserve);
        expect(await screen.findByRole('heading', {name: '이어서 근무표를 AI로 원하는 대로 조절해 보세요.'})).toBeInTheDocument();
        expect(screen.getByText('지금 Plus 3개월 무료 이벤트를 진행하고 있어요.')).toBeInTheDocument();
        expect(screen.getByText('카드 등록 필요 · 오늘 청구 0원')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: '3개월 무료로 계속하기'}));
        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        expect(screen.getByRole('dialog')).toHaveTextContent('오늘 결제금액₩0');
        await userEvent.click(screen.getByRole('button', {name: '체험 신청 팝업 닫기'}));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: '3개월 무료로 계속하기'})).toHaveFocus();
        expect(preserve).not.toHaveBeenCalled();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('opens terms over signup and returns to the same staff input without accepting consent', async () => {
        page();
        await userEvent.click(await screen.findByRole('button', {name: '3개월 무료로 계속하기'}));

        const capacity = await screen.findByRole('spinbutton', {name: '편성할 총 인원'});

        await userEvent.clear(capacity);
        await userEvent.type(capacity, '30');
        await userEvent.click(screen.getByRole('button', {name: '이용 조건 보기'}));

        const terms = await screen.findByRole('dialog', {name: '이용 조건 보기'});

        expect(terms).toHaveTextContent('달력 기준 3개월');
        await userEvent.click(within(terms).getByRole('button', {name: /^닫기$/}));
        expect(screen.getByRole('dialog', {name: 'Plus 3개월 무료 체험'})).toBeInTheDocument();
        expect(screen.getByRole('spinbutton')).toHaveValue(30);
        expect(screen.getByRole('checkbox')).not.toBeChecked();
        expect(screen.getByRole('button', {name: '이용 조건 보기'})).toHaveFocus();
        expect(mocks.post).not.toHaveBeenCalled();
    });

    it('preserves the editor before card registration, never creates a paid checkout and saves only a safe return route', async () => {
        const restore = vi.fn();
        const preserve = vi.fn(() => restore);

        mocks.open.mockImplementation(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(document.body.style.pointerEvents).not.toBe('none');

            return Promise.resolve();
        });

        page(preserve);
        await userEvent.click(await screen.findByRole('button', {name: '3개월 무료로 계속하기'}));
        await userEvent.click(await screen.findByRole('checkbox'));
        await userEvent.click(screen.getByRole('button', {name: '카드 등록하고 무료 시작'}));
        await waitFor(() => expect(mocks.open).toHaveBeenCalledOnce());
        expect(preserve).toHaveBeenCalledOnce();
        expect(restore).toHaveBeenCalledOnce();
        expect(mocks.post).toHaveBeenCalledExactlyOnceWith(
            '/v2/billing-scopes/ward-scope/trial',
            expect.objectContaining({capacity: 20, consent: true}),
            expect.any(String),
        );
        expect(JSON.stringify({...sessionStorage})).toContain('/make?year=2027&month=1&shiftTeamId=12&step=4');
        expect(JSON.stringify({...sessionStorage})).not.toMatch(/clientKey|customerKey|authKey/);
    });

    it('stops before creating a registration if the draft cannot be saved', async () => {
        page(() => {
            throw new Error('작성 중인 근무표를 보관하지 못했어요. 저장한 뒤 다시 시도해 주세요.');
        });
        await userEvent.click(await screen.findByRole('button', {name: '3개월 무료로 계속하기'}));
        await userEvent.click(await screen.findByRole('checkbox'));
        await userEvent.click(screen.getByRole('button', {name: '카드 등록하고 무료 시작'}));
        expect(await screen.findByRole('alert')).toHaveTextContent('보관하지 못했어요');
        expect(mocks.post).not.toHaveBeenCalled();
        expect(mocks.open).not.toHaveBeenCalled();
    });

    it('offers owner guidance to an editor without querying owner-only trial details', async () => {
        mocks.context = {enabled: true, scopes: [{...scope, role: 'EDITOR'}]};
        mocks.entitlement = {scope: {id: 'ward-scope'}, plan: 'FREE', canManageBilling: false};
        page();
        expect(await screen.findByText('최고 관리자에게 요청해 주세요.')).toBeInTheDocument();
        expect(screen.queryByText('지금 Plus 3개월 무료 이벤트를 진행하고 있어요.')).not.toBeInTheDocument();
        expect(mocks.get).not.toHaveBeenCalled();
        expect(mocks.offer).not.toHaveBeenCalled();
    });

    it.each([false, 'yes'])('does not promise a trial for unavailable or malformed eligibility %s', async (available) => {
        trial = {...trial, available: available as boolean};
        page();
        expect(await screen.findByRole('link', {name: '요금제·결제 보기'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '3개월 무료로 계속하기'})).not.toBeInTheDocument();
    });

    it('keeps older servers on ordinary plans instead of inventing a free event', async () => {
        mocks.offer.mockResolvedValue({...offer, trial: undefined});
        page();
        expect(await screen.findByRole('link', {name: '요금제·결제 보기'})).toBeInTheDocument();
        expect(mocks.get).not.toHaveBeenCalled();
    });

    it('withdraws a cached free-trial promise when eligibility revalidation fails', async () => {
        const {client} = page();

        expect(await screen.findByRole('button', {name: '3개월 무료로 계속하기'})).toBeInTheDocument();
        mocks.get.mockRejectedValue(new Error('Unavailable'));
        await act(async () => {
            await client.invalidateQueries({queryKey: ['commercial', 7, 'ward-scope', 'plus-trial']});
        });
        expect(await screen.findByText('체험 가능 여부를 확인하지 못했어요.')).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '3개월 무료로 계속하기'})).not.toBeInTheDocument();
    });

    it('reopens signup after a canceled provider window with no extra checkout or payment', async () => {
        mocks.open.mockRejectedValue(new Error('Card registration canceled'));
        page();
        await userEvent.click(await screen.findByRole('button', {name: '3개월 무료로 계속하기'}));
        await userEvent.click(await screen.findByRole('checkbox'));
        await userEvent.click(screen.getByRole('button', {name: '카드 등록하고 무료 시작'}));
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByRole('checkbox')).not.toBeChecked();
        expect(mocks.post).toHaveBeenCalledTimes(1);
    });

    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])(
        'keeps the legacy free chat flow in %s without an upsell or owner-only requests',
        async (language) => {
            await i18n.changeLanguage(language);
            page();
            expect(screen.queryByRole('note')).not.toBeInTheDocument();
            expect(screen.queryByRole('button')).not.toBeInTheDocument();
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(mocks.get).not.toHaveBeenCalled();
            expect(mocks.offer).not.toHaveBeenCalled();
            expect(mocks.post).not.toHaveBeenCalled();
        },
    );

    it('withdraws a cached Korean upsell immediately when the page language changes', async () => {
        page();
        expect(await screen.findByRole('button', {name: '3개월 무료로 계속하기'})).toBeInTheDocument();
        await act(async () => void (await i18n.changeLanguage('en')));
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        expect(mocks.post).not.toHaveBeenCalled();
    });
});
