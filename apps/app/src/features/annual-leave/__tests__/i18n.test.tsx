import type {TAnnualLeavePerson, TAnnualLeaveSettings} from '@dutying/api/ward';
import {MemoryRouter} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import {WardAPI} from '@/shared/api';
import {render, screen, userEvent, within} from '@/shared/util/test-utils';
import {AnnualLeaveSettingsSection} from '../settings-section';

const settings: TAnnualLeaveSettings = {
    available: true,
    enabled: true,
    version: 1,
    startedOn: '2026-01-01',
    stoppedOn: null,
    reviewOn: null,
    unitRules: [],
};
const people: TAnnualLeavePerson[] = [
    {nurseId: 1, name: '佐藤花子', openingDays: null, currentDays: null, remainingDays: null, checks: ['NOT_ENTERED']},
    {nurseId: 2, name: '田中美咲', openingDays: 10, currentDays: 8.5, remainingDays: 6.5, checks: []},
].map((person) => ({
    shiftTeamId: 1,
    active: true,
    version: 1,
    startedOn: '2026-01-01',
    balanceBasis: 'TODAY_INCLUDED',
    reviewOn: null,
    reconciledOn: null,
    usedDays: 1.5,
    plannedDays: 2,
    monthDays: 2,
    ...person,
})) as TAnnualLeavePerson[];

vi.mock('../queries', () => ({
    annualLeaveKey: (wardId: number) => ['annual-leave', wardId],
    useRefreshAnnualLeave: () => async () => {},
    useAnnualLeave: () => ({
        isPending: false,
        isError: false,
        data: {settings, people, days: [], today: '2026-11-30'},
    }),
}));

beforeEach(async () => {
    await i18n.changeLanguage('ja');
    vi.spyOn(WardAPI, 'getAnnualLeaveHistory').mockResolvedValue({entries: [], nextCursor: null});
});

afterEach(async () => {
    vi.restoreAllMocks();
    await i18n.changeLanguage('ko');
});

const englishUi = /Annual leave|Remaining now|Not entered|Search by name|All teams|After planned leave|\bHistory\b|\bdays\b/;

describe('Japanese annual leave screen', () => {
    it('localizes the table and registration dialog without changing nurse names', async () => {
        const user = userEvent.setup();
        const {container} = render(
            <MemoryRouter>
                <AnnualLeaveSettingsSection wardId={1} shiftTypes={[]} shiftTeams={[]} />
            </MemoryRouter>,
        );

        expect(screen.getByPlaceholderText('名前で検索')).toBeVisible();
        expect(screen.getByText('現在の残日数')).toBeVisible();
        expect(screen.getAllByText('1.5日')[0]).toBeVisible();
        expect(screen.getByText('佐藤花子')).toBeVisible();
        expect(container.textContent).not.toMatch(englishUi);

        await user.click(screen.getByRole('button', {name: i18n.t('annualLeave.registerPerson', {name: '佐藤花子'})}));

        const dialog = screen.getByRole('dialog', {name: i18n.t('annualLeave.registerSingleTitle', {name: '佐藤花子'})});

        expect(dialog).toBeVisible();
        expect(dialog.textContent).not.toMatch(englishUi);
        expect(within(dialog).getByRole('button', {name: i18n.t('annualLeave.bulkRegister')})).toBeVisible();
    });

    it('localizes the actions menu and saved leave history', async () => {
        const user = userEvent.setup();

        render(
            <MemoryRouter>
                <AnnualLeaveSettingsSection wardId={1} shiftTypes={[]} shiftTeams={[]} />
            </MemoryRouter>,
        );
        await user.click(screen.getByRole('button', {name: i18n.t('annualLeave.bulkGrant.menu')}));

        expect(screen.getByRole('menuitem', {name: i18n.t('annualLeave.bulk')})).toBeVisible();
        expect(screen.getByRole('menu').textContent).not.toMatch(englishUi);

        await user.keyboard('{Escape}');
        await user.click(screen.getByRole('button', {name: `田中美咲 ${i18n.t('annualLeave.history')}`}));

        const dialog = screen.getByRole('dialog', {name: `田中美咲 · ${i18n.t('annualLeave.history')}`});

        expect(dialog).toBeVisible();
        expect(await within(dialog).findByText(i18n.t('annualLeave.noHistory'))).toBeVisible();
        expect(dialog.textContent).not.toMatch(englishUi);
    });
});
