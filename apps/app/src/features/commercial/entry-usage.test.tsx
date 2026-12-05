import {cleanup, render, screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import type * as CommercialApi from './api';
import type {Entitlement} from './api';
import {AiPlanNotice, WardUsageSummary} from './entry';

const state = vi.hoisted(() => ({data: undefined as Entitlement | undefined, isError: false}));

vi.mock('@/features/auth/model/store', () => ({default: (select: (value: {wardId: number}) => unknown) => select({wardId: 11})}));
vi.mock('./api', async (original) => ({
    ...(await original<typeof CommercialApi>()),
    useWardEntitlement: () => state,
}));

const entitlement = (remaining = 1, enforced = true): Entitlement => ({
    scope: {id: 'ward-11', scopeType: 'WARD', scopeRef: '11', version: 0, cancelAtPeriodEnd: false, customerId: 'customer-11'},
    billingScopeId: 'ward-11',
    role: 'OWNER',
    plan: 'FREE',
    entitlementSource: 'FREE',
    canManageBilling: true,
    checkoutEnabled: true,
    capacity: {used: 14, purchased: 30, overLimit: false},
    adminSeats: {active: 1, reserved: 0, limit: 10},
    allowedActions: ['FULL_GENERATE'],
    promotion: null,
    policy: {
        plan: 'FREE',
        features: {AI_CHAT_ADJUST: false},
        baseGross: 0,
        includedStaff: 30,
        extraStaffGross: 0,
        generate: 1,
        adjust: 0,
        adminSeats: 10,
        generatePackSize: 10,
        generatePackGross: 2900,
        adjustPackSize: 0,
        adjustPackGross: 0,
        validityDays: 365,
        setupBase: 0,
        setupExtra: 0,
    },
    usage: [{meter: 'AI_FILL', granted: 1, used: 1 - remaining, reserved: 0, remaining, enforced, lots: []}],
});

beforeEach(async () => {
    await i18n.changeLanguage('ko');
    state.data = entitlement();
    state.isError = false;
});
afterEach(cleanup);

const mountNotice = (showUpgrade = true) =>
    render(
        <MemoryRouter>
            <AiPlanNotice showUpgrade={showUpgrade} renderUpgrade={(reason) => <p>blocked:{reason}</p>} />
        </MemoryRouter>,
    );

describe('editor quota notices', () => {
    it('does not advertise an upgrade or repeat usage when a Free generation is still available', () => {
        mountNotice();
        expect(screen.queryByText(/blocked:/)).not.toBeInTheDocument();
        expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
        expect(screen.queryByText(/AI 채우기|FREE/)).not.toBeInTheDocument();
    });

    it('retains the upgrade path for a confirmed exhausted allowance', () => {
        state.data = entitlement(0);
        mountNotice();
        expect(screen.getByText('blocked:quota')).toBeInTheDocument();
    });

    it('does not treat a zero balance as exhaustion when enforcement is disabled', () => {
        state.data = entitlement(0, false);
        mountNotice();
        expect(screen.queryByText(/blocked:/)).not.toBeInTheDocument();
    });

    it('does not turn a failed entitlement refresh with stale zero balance into an upgrade prompt', () => {
        state.data = entitlement(0);
        state.isError = true;
        mountNotice();
        expect(screen.queryByText(/blocked:/)).not.toBeInTheDocument();
    });

    it('does not show an upgrade before entitlement data has loaded', () => {
        state.data = undefined;
        mountNotice();
        expect(screen.queryByText(/blocked:/)).not.toBeInTheDocument();
    });

    it('does not duplicate the active conversation notice', () => {
        state.data = entitlement(0);
        mountNotice(false);
        expect(screen.queryByText(/blocked:/)).not.toBeInTheDocument();
    });

    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])('keeps the legacy free editor in %s', async (language) => {
        await i18n.changeLanguage(language);
        state.data = entitlement(0);
        mountNotice();
        expect(screen.queryByText(/blocked:/)).not.toBeInTheDocument();
    });
});

describe('quiet navigation allowance', () => {
    it('links the readable plan and allowance to the selected ward usage page', () => {
        render(
            <MemoryRouter>
                <WardUsageSummary />
            </MemoryRouter>,
        );
        expect(screen.getByRole('link', {name: 'Free AI 채우기 1회 남음'})).toHaveAttribute('href', '/billing/11/usage');
    });
});

it.each([
    {full: 0, partial: 3},
    {full: 1, partial: 0},
])('does not add a generic editor upsell for split $full/$partial balances', ({full, partial}) => {
    state.data = {
        ...entitlement(),
        separateAiAllowances: true,
        usage: [
            {meter: 'FULL_GENERATE', granted: 1, used: 1 - full, reserved: 0, remaining: full, enforced: true, lots: []},
            {meter: 'PARTIAL_ADJUST', granted: 3, used: 3 - partial, reserved: 0, remaining: partial, enforced: true, lots: []},
        ],
    };
    mountNotice();
    expect(screen.queryByText(/blocked:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
});
