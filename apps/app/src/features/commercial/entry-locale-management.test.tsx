import {act, cleanup, render, screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import type * as CommercialApi from './api';
import type {AccessContext, Scope} from './api';
import {CommercialEntry} from './entry';

const state = vi.hoisted(() => ({context: {data: undefined as AccessContext | undefined, isError: false}, wardId: 11}));

vi.mock('@/features/auth', () => ({default: () => ({state: {accountMe: null}})}));
vi.mock('@/features/auth/model/store', () => ({default: (select: (value: object) => unknown) => select({wardId: state.wardId})}));
vi.mock('./api', async (original) => ({
    ...(await original<typeof CommercialApi>()),
    useCommercialContext: () => state.context,
}));
vi.mock('./hospital-entry', () => ({HospitalEntry: () => null}));

const ward = (ref: string, role: Scope['role'] = 'OWNER'): Scope => ({type: 'WARD', ref, scopeId: `ward-${ref}`, name: ref, role});
const mount = (compact = false) =>
    render(
        <MemoryRouter>
            <CommercialEntry compact={compact} />
        </MemoryRouter>,
    );

beforeEach(() => {
    state.wardId = 11;
    state.context = {data: {enabled: true, scopes: [ward('11')]}, isError: false};
});
afterEach(cleanup);

describe('existing subscription management across languages', () => {
    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])(
        'keeps an owner management entry without a new purchase entry in %s',
        async (language) => {
            await i18n.changeLanguage(language);
            mount();
            expect(screen.getByRole('link', {name: i18n.t('page.plusBilling.copy.manageSubscription')})).toHaveAttribute(
                'href',
                '/billing/11/subscription',
            );
            expect(screen.getAllByRole('link')).toHaveLength(1);
            expect(screen.queryByRole('button')).not.toBeInTheDocument();
            expect(screen.queryByText(/Plus|₩|KRW|3개월/)).not.toBeInTheDocument();
        },
    );

    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])('does not advertise owner controls to an editor in %s', async (language) => {
        state.context.data!.scopes = [ward('11', 'EDITOR')];
        await i18n.changeLanguage(language);
        mount();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('uses the current owned ward when there are several owned wards', async () => {
        state.context.data!.scopes = [ward('12'), ward('11')];
        await i18n.changeLanguage('en');
        mount();
        expect(screen.getByRole('link')).toHaveAttribute('href', '/billing/11/subscription');
    });

    it('uses the only owned ward when the current ward is edited by this account', async () => {
        state.context.data!.scopes = [ward('11', 'EDITOR'), ward('12')];
        await i18n.changeLanguage('en');
        mount();
        expect(screen.getByRole('link')).toHaveAttribute('href', '/billing/12/subscription');
    });

    it('opens the chooser when several wards are owned and the current ward is not owned', async () => {
        state.context.data!.scopes = [ward('11', 'EDITOR'), ward('12'), ward('13')];
        await i18n.changeLanguage('en');
        mount();
        expect(screen.getByRole('link')).toHaveAttribute('href', '/billing');
    });

    it('does not expose a stale owner entry after access context fails', async () => {
        state.context.isError = true;
        await i18n.changeLanguage('en');
        mount();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('keeps existing management available even when new policy configuration is not ready', async () => {
        state.context.data!.configurationReady = false;
        await i18n.changeLanguage('en');
        mount(true);
        expect(screen.getByRole('link', {name: 'Manage subscription'})).toHaveAttribute('href', '/billing/11/subscription');
    });

    it('preserves the Korean billing navigation and replaces it with management on a language switch', async () => {
        mount();
        expect(screen.getByRole('link', {name: '요금제·결제'})).toHaveAttribute('href', '/billing/11/subscription');
        await act(async () => void (await i18n.changeLanguage('en')));
        expect(screen.getByRole('link', {name: 'Manage subscription'})).toHaveAttribute('href', '/billing/11/subscription');
        expect(screen.getAllByRole('link')).toHaveLength(1);
    });
});
