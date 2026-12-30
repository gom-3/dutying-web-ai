import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {TShift} from '@/entities';
import {loadMonthlyRestRequirement} from '@/pages/make-shift/model/monthly-rest-requirement';
import {DEFAULT_REST_LEAVE_POLICY, restLeavePolicyQueryKey, type TRestLeavePolicyResponse} from '../../model/rest-leave-policy';
import {RestLeavePolicySection} from '../rest-leave-policy-section';

const {get, put, post, success, errorToast} = vi.hoisted(() => ({
    get: vi.fn(),
    put: vi.fn(),
    post: vi.fn(),
    success: vi.fn(),
    errorToast: vi.fn(),
}));

vi.mock('@/shared/api/client', () => ({default: {get, put, post}}));
vi.mock('react-hot-toast', () => ({default: {success, error: errorToast}}));
vi.mock('@/shared/hook/use-typed-translation', () => ({
    useTypedTranslation: () => ({
        t: (key: string, values?: {year?: number; month?: number}) =>
            key === 'page.duty.monthHeader' ? `${values?.year}-${values?.month}` : key,
    }),
}));
vi.mock('@/i18n', () => ({default: {resolvedLanguage: 'ko', language: 'ko'}}));

const key = (suffix: string) => `page.wardSettings.restLeavePolicy.${suffix}`;

let shared: TRestLeavePolicyResponse;

const clients: QueryClient[] = [];

function mount(wardId = 1) {
    const client = new QueryClient({defaultOptions: {queries: {retry: false}, mutations: {retry: false}}});

    clients.push(client);

    const view = render(
        <QueryClientProvider client={client}>
            <RestLeavePolicySection wardId={wardId} shiftTypes={[]} />
        </QueryClientProvider>,
    );

    return {client, ...view};
}

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    shared = {
        ...DEFAULT_REST_LEAVE_POLICY,
        enabled: true,
        holidayCountry: 'GB',
        holidayRegion: 'ENG',
        wardId: 1,
        persisted: true,
        version: 1,
    };
    get.mockImplementation(async () => ({data: {...shared}}));
    // The deployed server may not know the preview endpoint yet.
    post.mockRejectedValue({code: 404});
    put.mockImplementation(async (_url: string, body: TRestLeavePolicyResponse) => {
        shared = {...body, wardId: 1, persisted: true, version: body.version + 1};

        return {data: shared};
    });
});
afterEach(() => {
    cleanup();
    clients.splice(0).forEach((client) => client.clear());
    vi.useRealTimers();
});

describe('shared rest leave policy editor', () => {
    it('moves the preview across year boundaries without changing or saving the policy', async () => {
        mount();

        const next = await screen.findByRole('button', {name: 'page.duty.nextMonth'});
        const today = new Date();
        const year = today.getFullYear();
        const month = today.getMonth() + 1;

        expect(screen.getByText(`${year}-${month}`)).toBeInTheDocument();

        for (let i = month; i <= 12; i++) fireEvent.click(next);

        expect(screen.getByText(`${year + 1}-1`)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: 'page.duty.prevMonth'}));

        expect(screen.getByText(`${year}-12`)).toBeInTheDocument();
        expect(screen.getByRole('button', {name: key('save')})).toBeDisabled();
        expect(put).not.toHaveBeenCalled();
    });

    it('recalculates the example for the next two months from a month-end date without saving', async () => {
        vi.useFakeTimers({toFake: ['Date']});
        vi.setSystemTime(new Date(2026, 0, 31, 12));
        shared = {...shared, targetMode: 'weekly', weeklyOffDays: 2, includeHolidays: false};
        mount();

        const next = await screen.findByRole('button', {name: 'page.duty.nextMonth'});

        expect(screen.getByRole('status', {name: key('previewLabel')})).toHaveTextContent('9');
        fireEvent.click(next);
        expect(screen.getByRole('group', {name: '2026-2'})).toContainElement(next);
        expect(screen.getByRole('status', {name: key('previewLabel')})).toHaveTextContent('8');
        fireEvent.click(next);
        expect(screen.getByRole('group', {name: '2026-3'})).toContainElement(next);
        expect(screen.getByRole('status', {name: key('previewLabel')})).toHaveTextContent('9');
        expect(screen.getByRole('button', {name: key('save')})).toBeDisabled();
        expect(put).not.toHaveBeenCalled();
    });

    it.each([
        ['an unconfigured ward', {persisted: false, version: 0, enabled: false}],
        ['a ward without a country', {persisted: true, version: 1, enabled: true}],
    ])('shows the same target that autofill sends for %s in every month', async (_name, saved) => {
        vi.useFakeTimers({toFake: ['Date']});
        vi.setSystemTime(new Date(2027, 0, 15, 12));
        shared = {...shared, ...saved, holidayCountry: null, holidayRegion: null};
        mount();

        const next = await screen.findByRole('button', {name: 'page.duty.nextMonth'});
        const shift = {
            wardShiftTypes: [],
            divisionShiftNurses: [[{shiftNurse: {shiftNurseId: 11, isWorker: true, carried: 0}}]],
        } as unknown as TShift;

        for (let month = 1; month <= 12; month += 1) {
            const requirement = await loadMonthlyRestRequirement(1, 2, shift, 2027, month);

            await waitFor(() =>
                expect(screen.getByRole('status', {name: key('previewLabel')}).textContent).toContain(
                    `${requirement?.minimumDaysByShiftNurseId[11]}${key('unit.day')}`,
                ),
            );

            if (month === 2) expect(requirement?.minimumDaysByShiftNurseId[11]).toBe(10);

            fireEvent.click(next);
        }
    });

    it('shows the server target for the saved policy and for unsaved edits', async () => {
        const today = new Date();
        const target = (targetDays: number) => [{year: today.getFullYear(), month: today.getMonth() + 1, targetDays, holidayDays: 3}];

        shared = {...shared, holidayCountry: 'KR', holidayRegion: null, monthlyTargets: target(17)};
        post.mockImplementation(async (_url: string, body: TRestLeavePolicyResponse) => ({
            data: {...body, monthlyTargets: target(20 + body.weeklyOffDays)},
        }));
        mount();

        const preview = await screen.findByRole('status', {name: key('previewLabel')});

        await waitFor(() => expect(preview).toHaveTextContent('17'));
        expect(post).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', {name: `${key('target.weekly.stepperLabel')} +1`}));
        await waitFor(() => expect(preview).toHaveTextContent('23'));
        expect(post).toHaveBeenCalledWith(
            '/wards/1/rest-leave-policy/preview',
            expect.objectContaining({weeklyOffDays: 3, monthlyTargets: undefined}),
            expect.anything(),
        );
        fireEvent.click(screen.getByRole('button', {name: key('save')}));
        await waitFor(() => expect(put.mock.calls[0]?.[1]).toMatchObject({weeklyOffDays: 3, monthlyTargets: undefined}));
    });

    it('defaults a missing holiday country from the display language', async () => {
        shared = {...shared, holidayCountry: null, holidayRegion: null};
        mount();

        expect(await screen.findByLabelText(key('holiday.country'))).toHaveValue('KR');
        expect(screen.getByRole('button', {name: key('save')})).toBeDisabled();
    });

    it('resets region on country change and another device reads the saved policy', async () => {
        const first = mount();
        const country = await screen.findByLabelText(key('holiday.country'));

        expect(country).toHaveValue('GB');
        expect(screen.getByLabelText(key('holiday.region'))).toHaveValue('ENG');
        fireEvent.change(country, {target: {value: 'DE'}});
        expect(screen.getByLabelText(key('holiday.region'))).toHaveValue('');
        fireEvent.change(screen.getByLabelText(key('holiday.region')), {target: {value: 'BE'}});
        fireEvent.click(screen.getByRole('button', {name: key('save')}));
        await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
        expect(put).toHaveBeenCalledWith(
            '/wards/1/rest-leave-policy',
            expect.objectContaining({holidayCountry: 'DE', holidayRegion: 'BE', version: 1}),
            expect.anything(),
        );
        first.unmount();
        mount();
        expect(await screen.findByLabelText(key('holiday.country'))).toHaveValue('DE');
        expect(screen.getByLabelText(key('holiday.region'))).toHaveValue('BE');
    });
    it('does not report success before the server acknowledges the save', async () => {
        let resolve!: (value: {data: TRestLeavePolicyResponse}) => void;

        put.mockImplementation(
            () =>
                new Promise((r) => {
                    resolve = r;
                }),
        );
        mount();
        fireEvent.change(await screen.findByLabelText(key('holiday.country')), {target: {value: 'IE'}});
        fireEvent.click(screen.getByRole('button', {name: key('save')}));
        await screen.findByRole('button', {name: key('sync.saving')});
        expect(success).not.toHaveBeenCalled();
        expect(screen.getByLabelText(key('holiday.country'))).toBeDisabled();
        await act(async () => resolve({data: {...shared, holidayCountry: 'IE', holidayRegion: null, version: 2}}));
        await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    });
    it('preserves dirty edits during refetch and rejects stale versions without overwriting them', async () => {
        const {client} = mount();

        fireEvent.change(await screen.findByLabelText(key('holiday.country')), {target: {value: 'IE'}});
        shared = {...shared, holidayRegion: 'SCT', version: 2};
        await act(async () => {
            await client.refetchQueries({queryKey: restLeavePolicyQueryKey(1)});
        });
        expect(screen.getByLabelText(key('holiday.country'))).toHaveValue('IE');
        put.mockRejectedValue({code: 409});
        fireEvent.click(screen.getByRole('button', {name: key('save')}));
        expect(await screen.findByRole('alert')).toHaveTextContent(key('sync.conflict'));
        expect(put.mock.calls[0][1].version).toBe(1);
        expect(success).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', {name: key('sync.reload')}));
        await waitFor(() => expect(screen.getByLabelText(key('holiday.region'))).toHaveValue('SCT'));
    });
    it('keeps edits and exposes a save failure instead of falling back to local storage', async () => {
        put.mockRejectedValue({code: 500});
        mount();
        fireEvent.change(await screen.findByLabelText(key('holiday.country')), {target: {value: 'IE'}});
        fireEvent.click(screen.getByRole('button', {name: key('save')}));
        expect(await screen.findByRole('alert')).toHaveTextContent(key('sync.saveFailed'));
        expect(screen.getByLabelText(key('holiday.country'))).toHaveValue('IE');
        expect(localStorage.getItem('dutying:ward:1:rest-leave-policy')).toBeNull();
        expect(success).not.toHaveBeenCalled();
    });
    it('shows loading failure and never auto-imports old browser settings', async () => {
        localStorage.setItem('dutying:ward:1:rest-leave-policy', JSON.stringify({...DEFAULT_REST_LEAVE_POLICY, holidayCountry: 'US'}));
        get.mockRejectedValue({code: 500});
        mount();
        expect(await screen.findByRole('alert')).toHaveTextContent(key('sync.loadFailed'));
        expect(put).not.toHaveBeenCalled();
    });
    it('requires a UK region and explicitly imports legacy settings only for an unconfigured ward', async () => {
        shared = {...shared, persisted: false, version: 0, enabled: false, holidayCountry: null, holidayRegion: null};
        localStorage.setItem('dutying:ward:1:rest-leave-policy', JSON.stringify(DEFAULT_REST_LEAVE_POLICY));
        mount();
        fireEvent.click(await screen.findByRole('button', {name: key('sync.importLegacy')}));
        fireEvent.change(screen.getByLabelText(key('holiday.country')), {target: {value: 'GB'}});
        fireEvent.click(screen.getByRole('button', {name: key('save')}));
        expect(errorToast).toHaveBeenCalledWith(key('holiday.required'));
        expect(put).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText(key('holiday.region')), {target: {value: 'SCT'}});
        expect(screen.getByRole('button', {name: key('save')})).toBeEnabled();
        expect(put).not.toHaveBeenCalled();
    });
});
