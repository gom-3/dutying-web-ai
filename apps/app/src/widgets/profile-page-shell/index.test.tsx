import {cleanup, render, screen, within} from '@testing-library/react';
import {MemoryRouter} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type * as CommercialApi from '@/features/commercial/api';
import type {AccessContext, Scope} from '@/features/commercial/api';
import i18n from '@/i18n';
import {ProfilePageShell} from '.';

const state = vi.hoisted(() => ({context: {data: undefined as AccessContext | undefined, isError: false}, wardId: 11 as number | null}));
vi.mock('@/features/commercial/api', async (original) => ({
    ...(await original<typeof CommercialApi>()),
    useCommercialContext: () => state.context,
}));
vi.mock('@/features/auth/model/store', () => ({
    default: (select: (value: object) => unknown) => select({wardId: state.wardId}),
}));

const ward: Scope = {type: 'WARD', ref: '11', scopeId: 'ward-11', name: '3병동', role: 'OWNER'};
const mount = (section: 'account' | 'usage' | 'billing' = 'account', hideNavigation = false) =>
    render(
        <MemoryRouter>
            <ProfilePageShell section={section} hideNavigation={hideNavigation}>
                <p>existing page content</p>
            </ProfilePageShell>
        </MemoryRouter>,
    );

beforeEach(async () => {
    state.wardId = 11;
    state.context = {data: {enabled: true, scopes: [ward]}, isError: false};
    await i18n.changeLanguage('ko');
});
afterEach(cleanup);

describe('account navigation with ward billing', () => {
    it.each(['account', 'usage', 'billing'] as const)('groups %s under one account heading and marks its active link', (section) => {
        mount(section);
        const nav = screen.getByRole('navigation', {name: '마이페이지 메뉴'});
        const links = within(nav).getAllByRole('link');

        expect(screen.getAllByRole('heading', {level: 1})).toHaveLength(1);
        expect(screen.getByRole('heading', {name: '마이페이지'})).toBeInTheDocument();
        expect(links.map((link) => link.getAttribute('href'))).toEqual(['/profile', '/billing/11/usage', '/billing/11/subscription']);
        expect(links.filter((link) => link.getAttribute('aria-current') === 'page')).toHaveLength(1);
        expect(links[['account', 'usage', 'billing'].indexOf(section)]).toHaveAttribute('aria-current', 'page');
        expect(screen.getByText('existing page content')).toBeInTheDocument();
    });

    it('uses the current ward rather than the first ward in the account', () => {
        state.context.data!.scopes = [{...ward, ref: '12', scopeId: 'ward-12'}, ward];
        mount();
        expect(screen.getByRole('link', {name: '요금제·결제'})).toHaveAttribute('href', '/billing/11/subscription');
    });

    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])(
        'keeps existing owner subscription management without advertising paid usage in %s',
        async (language) => {
            await i18n.changeLanguage(language);
            mount();
            const links = screen.getAllByRole('link');

            expect(links).toHaveLength(2);
            expect(links[0]).toHaveTextContent(i18n.t('page.profile.tabs.account'));
            expect(links[1]).toHaveTextContent(i18n.t('page.plusBilling.copy.manageSubscription'));
            expect(links[1]).toHaveAttribute('href', '/billing/11/subscription');
            expect(screen.queryByText(/Plus|₩|3개월/)).not.toBeInTheDocument();
            expect(document.querySelector('[href$="/usage"]')).toBeNull();
        },
    );

    it('keeps another owned ward manageable when the current ward is only edited', async () => {
        await i18n.changeLanguage('en');
        state.context.data!.scopes = [
            {...ward, role: 'EDITOR'},
            {...ward, ref: '12', scopeId: 'ward-12'},
        ];
        mount();
        expect(screen.getByRole('link', {name: 'Manage subscription'})).toHaveAttribute('href', '/billing/12/subscription');
    });

    it.each(['disabled', 'error', 'foreign-editor'] as const)(
        'preserves the profile without unavailable billing tabs: %s',
        async (mode) => {
            if (mode === 'disabled') state.context.data!.enabled = false;
            if (mode === 'error') state.context.isError = true;
            if (mode === 'foreign-editor') {
                await i18n.changeLanguage('ja');
                state.context.data!.scopes = [{...ward, role: 'EDITOR'}];
            }
            mount();

            expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
            expect(screen.getByText('existing page content')).toBeInTheDocument();
        },
    );

    it('keeps provider return pages focused on the existing payment flow', () => {
        mount('billing', true);
        expect(screen.getByRole('heading', {name: '마이페이지'})).toBeInTheDocument();
        expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
        expect(screen.getByText('existing page content')).toBeInTheDocument();
    });
});
