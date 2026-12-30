import {act, fireEvent, waitFor} from '@testing-library/react';
import toast from 'react-hot-toast';
import type * as ReactRouterModule from 'react-router';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import type * as I18nModule from '@/i18n';
import {render, screen, userEvent} from '@/shared/util/test-utils';
import WardSettingsPage from '../index';
import {DEFAULT_REST_LEAVE_POLICY} from '../model/rest-leave-policy';
import type * as RestPolicyModule from '../model/rest-leave-policy';
import type * as WardSettingsModule from '../model/ward-settings-hook';

const {mockUseRestLeavePolicy, mockSaveRestPolicy} = vi.hoisted(() => ({mockUseRestLeavePolicy: vi.fn(), mockSaveRestPolicy: vi.fn()}));

vi.mock('../model/rest-leave-policy', async () => {
    const actual = await vi.importActual<typeof RestPolicyModule>('../model/rest-leave-policy');

    return {...actual, useRestLeavePolicy: () => mockUseRestLeavePolicy(), useRestLeavePolicyPreview: () => undefined};
});

const mockUseWardSettings = vi.fn();
const mockNavigate = vi.hoisted(() => vi.fn());
const mockAuthState = vi.hoisted(() => ({
    accessToken: null as string | null,
}));

vi.mock('../model/ward-settings-hook', async () => {
    const actual = await vi.importActual<typeof WardSettingsModule>('../model/ward-settings-hook');

    return {...actual, useWardSettings: (...args: unknown[]) => mockUseWardSettings(...args)};
});

vi.mock('@/features/auth', () => ({
    default: () => ({
        state: {
            accessToken: mockAuthState.accessToken,
        },
    }),
}));

vi.mock('@/features/auth/model/admin-token', () => ({
    isWardAdminAccessToken: (accessToken?: string | null) => accessToken === 'ward-admin-token',
}));

vi.mock('@/widgets/notifications/notification-bell', () => ({
    NotificationBell: () => (
        <button type="button" aria-label="notification bell">
            bell
        </button>
    ),
}));

vi.mock('react-router', async () => {
    const actual = await vi.importActual<typeof ReactRouterModule>('react-router');

    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

vi.mock('@/shared/hook/use-typed-translation', async () => {
    const {default: i18n} = await vi.importActual<typeof I18nModule>('@/i18n');

    return {
        useTypedTranslation: () => ({
            t: (key: string, values?: Record<string, string | number>) => i18n.t(key, values),
        }),
    };
});

vi.mock('@/features/create-shift-modal', () => ({
    default: ({open, shiftType}: {open: boolean; shiftType: {name: string} | null}) =>
        open ? <div>{shiftType ? `edit-modal:${shiftType.name}` : 'create-modal'}</div> : null,
}));

vi.mock('@/pages/make-shift/ui/steps/constraints', () => ({
    Constraints: ({wardId, shiftTeamId, variant}: {wardId?: number | null; shiftTeamId?: number | null; variant?: string}) => (
        <div data-testid="shift-constraint-rules">{`rules:${wardId ?? 'none'}:${shiftTeamId ?? 'none'}:${variant ?? 'flow'}`}</div>
    ),
}));

type TMockValue = {
    state: {
        wardId: number | null;
        currentTab: 'shiftTypes' | 'restLeavePolicy' | 'requestReception' | 'constraints';
        shiftTypes: Array<{
            wardShiftTypeId: number;
            name: string;
            shortName: string;
            startTime: string | null;
            endTime: string | null;
            color: string;
            isDefault: boolean;
            isOff: boolean;
            isCounted: boolean;
            classification: 'DAY' | 'EVENING' | 'NIGHT' | 'NIGHT_CONTINUATION' | 'OTHER_WORK' | 'OFF' | 'ANNUAL_LEAVE' | 'OTHER_LEAVE';
            rotationSystem?: 'THREE' | 'TWO' | 'NONE';
            isUsed?: boolean;
            displayOrder?: number;
        }>;
        shiftTypesStatus: 'success' | 'pending' | 'error';
        shiftTeams: Array<{shiftTeamId: number; name: string; nurseCnt: number; nurses: []}>;
        shiftTeamsStatus: 'success' | 'pending' | 'error';
        currentShiftTeamId: number | null;
        requestReceptionSettings: {
            enabled: boolean;
            startDay: number;
            startTime: string;
            endDay: number;
            endTime: string;
            notifyOnOpen: boolean;
            notifyBeforeDeadline: boolean;
            notifyBeforeDeadlineHours: number;
        };
        requestReceptionStatus: 'success' | 'pending' | 'error';
    };
    actions: {
        selectTab: ReturnType<typeof vi.fn>;
        selectShiftTeam: ReturnType<typeof vi.fn>;
        addShiftType: ReturnType<typeof vi.fn>;
        updateShiftType: ReturnType<typeof vi.fn>;
        deleteShiftType: ReturnType<typeof vi.fn>;
        retryShiftTypes: ReturnType<typeof vi.fn>;
        retryShiftTeams: ReturnType<typeof vi.fn>;
        retryRequestReceptionSettings: ReturnType<typeof vi.fn>;
        updateRequestReceptionSettings: ReturnType<typeof vi.fn>;
    };
};

function baseValue() {
    return {
        state: {
            wardId: 1,
            currentTab: 'shiftTypes' as const,
            shiftTypes: [
                {
                    wardShiftTypeId: 1,
                    name: '데이',
                    shortName: 'D',
                    startTime: '07:00',
                    endTime: '15:00',
                    color: '#4dc2ad',
                    isDefault: true,
                    isOff: false,
                    isCounted: true,
                    classification: 'DAY' as const,
                },
            ],
            shiftTypesStatus: 'success' as const,
            shiftTeams: [{shiftTeamId: 1, name: '중환자실 A팀', nurseCnt: 0, nurses: []}],
            shiftTeamsStatus: 'success' as const,
            currentShiftTeamId: 1,
            requestReceptionSettings: {
                enabled: true,
                startDay: 1,
                startTime: '00:00',
                endDay: 15,
                endTime: '23:59',
                notifyOnOpen: true,
                notifyBeforeDeadline: true,
                notifyBeforeDeadlineHours: 24,
            },
            requestReceptionStatus: 'success' as const,
        },
        actions: {
            selectTab: vi.fn(),
            selectShiftTeam: vi.fn(),
            addShiftType: vi.fn(),
            updateShiftType: vi.fn(),
            deleteShiftType: vi.fn(),
            retryShiftTypes: vi.fn(),
            retryShiftTeams: vi.fn(),
            retryRequestReceptionSettings: vi.fn(),
            updateRequestReceptionSettings: vi.fn(),
        },
    };
}

function createValue(overrides?: {state?: Partial<TMockValue['state']>; actions?: Partial<TMockValue['actions']>}) {
    const value = baseValue();

    return {
        state: {
            ...value.state,
            ...overrides?.state,
        },
        actions: {
            ...value.actions,
            ...overrides?.actions,
        },
    };
}

function requiredShiftTypes() {
    const dayShiftType = baseValue().state.shiftTypes[0]!;

    return [
        dayShiftType,
        {
            ...dayShiftType,
            wardShiftTypeId: 2,
            name: '이브닝',
            shortName: 'E',
            startTime: '15:00',
            endTime: '23:00',
            classification: 'EVENING' as const,
        },
        {
            ...dayShiftType,
            wardShiftTypeId: 3,
            name: '나이트',
            shortName: 'N',
            startTime: '23:00',
            endTime: '07:00',
            classification: 'NIGHT' as const,
        },
        {
            ...dayShiftType,
            wardShiftTypeId: 4,
            name: '오프',
            shortName: 'O',
            startTime: null,
            endTime: null,
            isOff: true,
            isCounted: false,
            classification: 'OFF' as const,
        },
    ];
}

function twoShiftTypes() {
    const [day, , night, off] = requiredShiftTypes();

    return [
        {
            ...day!,
            wardShiftTypeId: 5,
            name: '2교대 주간',
            shortName: 'ⓓ',
            endTime: '19:00',
            isDefault: false,
            rotationSystem: 'TWO' as const,
        },
        {
            ...night!,
            wardShiftTypeId: 6,
            name: '2교대 야간',
            shortName: 'ⓝ',
            startTime: '19:00',
            isDefault: false,
            rotationSystem: 'TWO' as const,
        },
        {...off!, rotationSystem: 'NONE' as const},
    ];
}

function mixedShiftTypes() {
    const [day, evening, night, off] = requiredShiftTypes();
    const [twoDay, twoNight] = twoShiftTypes();

    return [
        {...day!, rotationSystem: 'THREE' as const},
        {...evening!, rotationSystem: 'THREE' as const},
        {...night!, rotationSystem: 'THREE' as const},
        twoDay!,
        twoNight!,
        {...off!, rotationSystem: 'NONE' as const},
    ];
}

describe('WardSettingsPage', () => {
    beforeEach(async () => {
        await i18n.changeLanguage('ko');
        mockSaveRestPolicy
            .mockReset()
            .mockImplementation(async (policy, version) => ({...policy, wardId: 1, persisted: true, version: version + 1}));
        mockUseRestLeavePolicy.mockReturnValue({
            policy: {...DEFAULT_REST_LEAVE_POLICY, holidayCountry: 'KR'},
            version: 1,
            persisted: true,
            isLoading: false,
            isError: false,
            isSaving: false,
            refetch: vi.fn(),
            setPolicy: mockSaveRestPolicy,
        });
        mockUseWardSettings.mockReset();
        mockNavigate.mockClear();
        mockAuthState.accessToken = null;
        vi.mocked(toast.success).mockClear();
        vi.mocked(toast.error).mockClear();
        window.localStorage.removeItem('dutying:ward:1:rest-leave-policy');
    });

    it('anchors the notification bell to the same content frame as the ward settings header', () => {
        mockAuthState.accessToken = 'ward-admin-token';
        mockUseWardSettings.mockReturnValue(createValue());

        render(<WardSettingsPage />);

        const notificationBell = screen.getByRole('button', {name: 'notification bell'});
        const notificationWrapper = notificationBell.parentElement;
        const settingsHeaderFrame = notificationWrapper?.parentElement;

        expect(notificationWrapper).toHaveClass('pointer-events-none', 'absolute', 'top-0', 'right-0', 'z-[1002]');
        expect(settingsHeaderFrame).toHaveClass('relative', 'max-w-[960px]');
    });

    it('hides the notification bell while the active settings content is loading', () => {
        mockAuthState.accessToken = 'ward-admin-token';
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypesStatus: 'pending',
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.queryByRole('button', {name: 'notification bell'})).not.toBeInTheDocument();
    });

    it('근무 유형 탭에서 피그마 컬럼과 행을 보여준다', () => {
        mockUseWardSettings.mockReturnValue(createValue());

        render(<WardSettingsPage />);

        expect(screen.getByText('근무 설정')).toBeInTheDocument();
        expect(screen.getByText('약자')).toBeInTheDocument();
        expect(screen.getByText('근무 시간')).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '캘린더'})).not.toBeInTheDocument();
        expect(screen.getByDisplayValue('D')).toBeInTheDocument();
        expect(screen.getByText('8h')).toBeInTheDocument();
    });

    it('renders shift types with null times from the API without crashing', () => {
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: [
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 2,
                            name: 'Archived',
                            shortName: 'A',
                            startTime: null,
                            endTime: null,
                            isDefault: false,
                            isOff: false,
                            classification: 'OTHER_WORK',
                        },
                    ],
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByDisplayValue('A')).toBeInTheDocument();
        expect(screen.getByText('-')).toBeInTheDocument();
    });

    it('renders primary shifts, then off, then other shifts when no display order has been saved', () => {
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: [
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 5,
                            name: '교육',
                            shortName: 'W',
                            startTime: '09:00',
                            endTime: '18:00',
                            isDefault: false,
                            classification: 'OTHER_WORK',
                            rotationSystem: 'NONE',
                        },
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 1,
                            name: 'Off',
                            shortName: 'O',
                            startTime: null,
                            endTime: null,
                            isOff: true,
                            isCounted: false,
                            classification: 'OFF',
                            rotationSystem: 'NONE',
                        },
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 3,
                            name: 'Day',
                            shortName: 'D',
                            startTime: '07:00',
                            endTime: '15:00',
                            classification: 'DAY',
                        },
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 4,
                            name: 'Evening',
                            shortName: 'E',
                            startTime: '15:00',
                            endTime: '23:00',
                            classification: 'EVENING',
                        },
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 2,
                            name: 'Night',
                            shortName: 'N',
                            startTime: '23:00',
                            endTime: '07:00',
                            classification: 'NIGHT',
                        },
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 6,
                            name: '2교대 주간',
                            shortName: 'ⓓ',
                            startTime: '07:00',
                            endTime: '19:00',
                            isDefault: false,
                            classification: 'DAY',
                            rotationSystem: 'TWO',
                        },
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 7,
                            name: '2교대 야간',
                            shortName: 'ⓝ',
                            startTime: '19:00',
                            endTime: '07:00',
                            isDefault: false,
                            classification: 'NIGHT',
                            rotationSystem: 'TWO',
                        },
                    ],
                },
            }),
        );

        render(<WardSettingsPage />);

        const names = Array.from(document.querySelectorAll<HTMLInputElement>('[data-shift-name-input]')).map((input) => input.value);

        expect(names).toEqual(['Day', 'Evening', 'Night', '2교대 주간', '2교대 야간', 'Off', '교육']);
    });

    it('restores saved display orders across classifications on every visit', () => {
        const [day, evening, night, off] = requiredShiftTypes();
        const shiftTypes = [
            {...day!, displayOrder: 3},
            {...evening!, displayOrder: 4},
            {...night!, displayOrder: 2},
            {...off!, displayOrder: 1},
        ];

        mockUseWardSettings.mockReturnValue(createValue({state: {shiftTypes}}));

        const firstVisit = render(<WardSettingsPage />);
        const names = () => Array.from(document.querySelectorAll<HTMLInputElement>('[data-shift-name-input]')).map((input) => input.value);

        expect(names()).toEqual([off!.name, night!.name, day!.name, evening!.name]);
        firstVisit.unmount();
        render(<WardSettingsPage />);
        expect(names()).toEqual([off!.name, night!.name, day!.name, evening!.name]);
    });

    it.each([false, true])('starts dragging from the handle button padding (isUsed=%s)', async (isUsed) => {
        mockUseWardSettings.mockReturnValue(
            createValue({state: {shiftTypes: requiredShiftTypes().map((shiftType) => ({...shiftType, isUsed}))}}),
        );
        render(<WardSettingsPage />);

        const row = document.querySelector<HTMLElement>('[data-rfd-draggable-id="1"]')!;
        const handle = row.querySelector('button')!;

        fireEvent.mouseDown(handle, {button: 0, clientX: 10, clientY: 10});
        fireEvent.mouseMove(window, {clientX: 10, clientY: 30});
        await waitFor(() => expect(row).toHaveStyle({position: 'fixed'}));
        fireEvent.keyDown(window, {key: 'Escape', keyCode: 27});
    });

    it('reorders used shifts with the keyboard and saves their display orders', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(true);
        const shiftTypes = requiredShiftTypes().map((shiftType, index) => ({...shiftType, isUsed: true, displayOrder: index + 1}));

        mockUseWardSettings.mockReturnValue(createValue({state: {shiftTypes}, actions: {updateShiftType}}));
        render(<WardSettingsPage />);

        // jsdom has no layout; give the real drag sensors distinct row dimensions.
        const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            const rows = Array.from(document.querySelectorAll('[data-rfd-draggable-id]'));
            const index = rows.indexOf(this);

            return new DOMRect(0, index < 0 ? 0 : index * 68, 900, index < 0 ? 400 : 68);
        });

        try {
            const row = document.querySelector<HTMLElement>('[data-rfd-draggable-id="1"]')!;
            const handle = row.querySelector('button')!;

            handle.focus();
            fireEvent.keyDown(handle, {key: ' ', code: 'Space', keyCode: 32});
            await waitFor(() => expect(row).toHaveStyle({position: 'fixed'}));
            await act(async () => {
                fireEvent.keyDown(handle, {key: 'ArrowDown', keyCode: 40});
                await new Promise((resolve) => requestAnimationFrame(resolve));
            });
            fireEvent.keyDown(handle, {key: ' ', code: 'Space', keyCode: 32});
            fireEvent.transitionEnd(row, {propertyName: 'transform'});

            await waitFor(() => {
                const names = Array.from(document.querySelectorAll<HTMLInputElement>('[data-shift-name-input]')).map(
                    (input) => input.value,
                );

                expect(names).toEqual([shiftTypes[1]!.name, shiftTypes[0]!.name, shiftTypes[2]!.name, shiftTypes[3]!.name]);
            });
            await user.click(screen.getByRole('button', {name: '저장하기'}));
            await waitFor(() => {
                expect(updateShiftType).toHaveBeenCalledWith(2, expect.objectContaining({displayOrder: 1, classification: 'EVENING'}));
                expect(updateShiftType).toHaveBeenCalledWith(1, expect.objectContaining({displayOrder: 2, classification: 'DAY'}));
            });
        } finally {
            bounds.mockRestore();
        }
    });

    it('does not merge or reclassify duplicate-looking rows from their names and times', () => {
        const updateShiftType = vi.fn().mockResolvedValue(true);
        const deleteShiftType = vi.fn().mockResolvedValue(true);
        const [day, evening, night, off] = requiredShiftTypes();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: [
                        day!,
                        evening!,
                        night!,
                        {
                            ...day!,
                            wardShiftTypeId: 5,
                            name: '2교대 주간',
                            shortName: 'ⓓ',
                            endTime: '19:00',
                            isDefault: false,
                            rotationSystem: 'TWO',
                        },
                        {
                            ...night!,
                            wardShiftTypeId: 6,
                            name: '2교대 야간',
                            shortName: 'ⓝ',
                            startTime: '19:00',
                            isDefault: false,
                            rotationSystem: 'TWO',
                        },
                        off!,
                        {
                            ...day!,
                            wardShiftTypeId: 7,
                            name: '2교대 데이',
                            shortName: '1',
                            endTime: '19:00',
                            isDefault: false,
                            isUsed: true,
                            classification: 'OTHER_WORK',
                            rotationSystem: 'NONE',
                        },
                        {
                            ...night!,
                            wardShiftTypeId: 8,
                            name: '2교대 나이트',
                            shortName: '2',
                            startTime: '19:00',
                            isDefault: false,
                            isUsed: true,
                            classification: 'OTHER_WORK',
                            rotationSystem: 'NONE',
                        },
                    ],
                },
                actions: {updateShiftType, deleteShiftType},
            }),
        );

        render(<WardSettingsPage />);

        const names = Array.from(document.querySelectorAll<HTMLInputElement>('[data-shift-name-input]')).map((input) => input.value);

        expect(names).toEqual(['데이', '이브닝', '나이트', '2교대 주간', '2교대 야간', '오프', '2교대 데이', '2교대 나이트']);
        expect(updateShiftType).not.toHaveBeenCalled();
        expect(deleteShiftType).not.toHaveBeenCalled();
    });

    it('saves Japanese names and abbreviations with fullwidth times after IME conversion', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(true);

        mockUseWardSettings.mockReturnValue(createValue({state: {shiftTypes: requiredShiftTypes()}, actions: {updateShiftType}}));
        render(<WardSettingsPage />);

        const name = document.querySelector<HTMLInputElement>('[data-shift-name-input="1"]')!;
        const shortName = document.querySelector<HTMLInputElement>('[data-shift-shortname-input="1"]')!;
        const start = document.querySelector<HTMLInputElement>('[data-shift-start-input="1"]')!;
        const end = document.querySelector<HTMLInputElement>('[data-shift-end-input="1"]')!;

        fireEvent.compositionStart(name);
        fireEvent.change(name, {target: {value: 'にっきん'}});
        expect(name).toHaveValue('にっきん');
        fireEvent.change(name, {target: {value: '日勤'}});
        fireEvent.compositionEnd(name);
        fireEvent.compositionStart(shortName);
        fireEvent.change(shortName, {target: {value: 'ﾊﾞﾝ'}});
        expect(shortName).toHaveValue('ﾊﾞﾝ');
        fireEvent.compositionEnd(shortName);
        expect(shortName).toHaveValue('バン');
        fireEvent.compositionStart(start);
        fireEvent.change(start, {target: {value: '０９：００'}});
        fireEvent.compositionEnd(start);
        fireEvent.change(end, {target: {value: '１８：３０'}});
        expect(start).toHaveValue('09:00');
        expect(end).toHaveValue('18:30');
        await user.click(screen.getByRole('button', {name: '저장하기'}));

        await waitFor(() => {
            expect(updateShiftType).toHaveBeenCalledWith(
                1,
                expect.objectContaining({name: '日勤', shortName: 'バン', startTime: '09:00', endTime: '18:30'}),
            );
        });
    });

    it.each(['Ｗ', 'ﾊﾞ'])('preserves an existing used abbreviation %s when only its name changes', async (shortName) => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(true);
        const customShiftType = {
            ...baseValue().state.shiftTypes[0],
            wardShiftTypeId: 9,
            name: '既存勤務',
            shortName,
            isDefault: false,
            classification: 'OTHER_WORK' as const,
            rotationSystem: 'NONE' as const,
            isUsed: true,
        };

        mockUseWardSettings.mockReturnValue(
            createValue({state: {shiftTypes: [...requiredShiftTypes(), customShiftType]}, actions: {updateShiftType}}),
        );
        render(<WardSettingsPage />);

        const input = document.querySelector<HTMLInputElement>('[data-shift-name-input="9"]')!;

        fireEvent.change(input, {target: {value: '既存勤務改'}});
        await user.click(screen.getByRole('button', {name: '저장하기'}));
        await waitFor(() => {
            expect(updateShiftType).toHaveBeenCalledWith(9, expect.objectContaining({name: '既存勤務改', shortName}));
        });
    });

    it.each(['Ｄ１', 'Ｄ１０', '日勤A', '早出1'])('saves a distinct abbreviation up to three characters: %s', async (input) => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(true);

        mockUseWardSettings.mockReturnValue(createValue({state: {shiftTypes: requiredShiftTypes()}, actions: {updateShiftType}}));
        render(<WardSettingsPage />);

        const shortName = document.querySelector<HTMLInputElement>('[data-shift-shortname-input="2"]')!;

        fireEvent.change(shortName, {target: {value: input}});
        await user.click(screen.getByRole('button', {name: '저장하기'}));

        const expected = input === 'Ｄ１' ? 'D1' : input === 'Ｄ１０' ? 'D10' : input;

        await waitFor(() => expect(updateShiftType).toHaveBeenCalledWith(2, expect.objectContaining({shortName: expected})));
        expect(screen.queryByText('같은 약자가 이미 있어요.')).not.toBeInTheDocument();
    });

    it('still rejects duplicate abbreviation keys entered in fullwidth', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(true);

        mockUseWardSettings.mockReturnValue(createValue({state: {shiftTypes: requiredShiftTypes()}, actions: {updateShiftType}}));
        render(<WardSettingsPage />);

        const shortName = document.querySelector<HTMLInputElement>('[data-shift-shortname-input="2"]')!;

        document.querySelectorAll<HTMLInputElement>('[data-shift-shortname-input]').forEach((input) => {
            input.scrollIntoView = vi.fn();
        });
        fireEvent.change(shortName, {target: {value: 'Ｄ'}});
        expect(shortName).toHaveValue('D');
        await user.click(screen.getByRole('button', {name: '저장하기'}));
        expect(updateShiftType).not.toHaveBeenCalled();
        expect(screen.getAllByText('같은 약자가 이미 있어요.').length).toBeGreaterThan(0);
    });

    it('flags a code reserved by an inactive shift before sending a rename', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(true);
        const shiftTypes = requiredShiftTypes();
        const inactive = {...shiftTypes[1], wardShiftTypeId: 99, shortName: '準2', isActive: false};

        mockUseWardSettings.mockReturnValue(createValue({state: {shiftTypes: [...shiftTypes, inactive]}, actions: {updateShiftType}}));
        render(<WardSettingsPage />);

        const shortName = document.querySelector<HTMLInputElement>('[data-shift-shortname-input="2"]')!;

        shortName.scrollIntoView = vi.fn();
        fireEvent.change(shortName, {target: {value: '準２'}});
        await user.click(screen.getByRole('button', {name: '저장하기'}));

        expect(updateShiftType).not.toHaveBeenCalled();
        expect(shortName).toHaveFocus();
        expect(shortName).toHaveAccessibleDescription('같은 약자가 이미 있어요.');
    });

    it('allows retrying a mixed-rotation rename after rejecting a code used by another rotation', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(true);
        const shiftTypes = mixedShiftTypes().map((shiftType, index) => {
            const ordered = {...shiftType, displayOrder: index + 1};

            if (shiftType.wardShiftTypeId === 2) return {...ordered, shortName: '準2', isUsed: true};

            if (shiftType.wardShiftTypeId === 6) return {...ordered, shortName: '準', isUsed: true};

            return ordered;
        });

        mockUseWardSettings.mockReturnValue(createValue({state: {shiftTypes}, actions: {updateShiftType}}));
        render(<WardSettingsPage />);

        const shortName = document.querySelector<HTMLInputElement>('[data-shift-shortname-input="6"]')!;
        const save = screen.getByRole('button', {name: '저장하기'});

        document.querySelectorAll<HTMLInputElement>('[data-shift-shortname-input]').forEach((input) => {
            input.scrollIntoView = vi.fn();
        });
        fireEvent.change(shortName, {target: {value: '準2'}});
        await user.click(save);

        expect(updateShiftType).not.toHaveBeenCalled();
        expect(shortName).toHaveFocus();
        expect(shortName).toHaveAccessibleDescription('같은 약자가 이미 있어요.');

        fireEvent.change(shortName, {target: {value: '準3'}});
        await user.click(save);

        await waitFor(() => expect(updateShiftType).toHaveBeenCalledTimes(1));
        expect(updateShiftType).toHaveBeenCalledWith(6, expect.objectContaining({shortName: '準3', rotationSystem: 'TWO'}));
    });

    it('blocks saving a four-character abbreviation even when the input displays the first three characters', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(true);

        mockUseWardSettings.mockReturnValue(createValue({state: {shiftTypes: requiredShiftTypes()}, actions: {updateShiftType}}));
        render(<WardSettingsPage />);

        const shortName = document.querySelector<HTMLInputElement>('[data-shift-shortname-input="2"]')!;

        shortName.scrollIntoView = vi.fn();
        fireEvent.change(shortName, {target: {value: 'D100'}});
        await user.click(screen.getByRole('button', {name: '저장하기'}));

        expect(updateShiftType).not.toHaveBeenCalled();
        expect(screen.getAllByText('공백 없이 3글자까지 입력해 주세요.').length).toBeGreaterThan(0);
    });

    it('allows overnight shift times and preserves payload classifications on save', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: [
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 1,
                            name: 'Day',
                            shortName: 'D',
                            startTime: '07:00',
                            endTime: '15:00',
                            classification: 'DAY',
                        },
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 2,
                            name: 'Late',
                            shortName: 'L',
                            startTime: '16:30',
                            endTime: '00:30',
                            isDefault: false,
                            classification: 'OTHER_WORK',
                        },
                        ...requiredShiftTypes()
                            .slice(1)
                            .map((shiftType, index) => ({...shiftType, wardShiftTypeId: index + 3})),
                    ],
                },
                actions: {
                    updateShiftType,
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getAllByText('8h')).toHaveLength(4);

        const buttons = screen.getAllByRole('button');

        await user.click(buttons[buttons.length - 1]!);

        await waitFor(() => {
            expect(updateShiftType).toHaveBeenCalledWith(1, expect.objectContaining({classification: 'DAY'}));
            expect(updateShiftType).toHaveBeenCalledWith(
                2,
                expect.objectContaining({
                    startTime: '16:30',
                    endTime: '00:30',
                    classification: 'OTHER_WORK',
                }),
            );
        });
    });

    it('shows a success toast after shift settings are saved', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(true);

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: requiredShiftTypes(),
                },
                actions: {
                    updateShiftType,
                },
            }),
        );

        render(<WardSettingsPage />);

        await user.click(screen.getByRole('button', {name: '저장하기'}));

        await waitFor(() => {
            expect(toast.success).toHaveBeenCalledWith('근무 설정을 저장했어요.');
        });
    });

    it('온보딩에서 정한 교대제는 병동 설정에서 변경할 수 없다', () => {
        const addShiftType = vi.fn().mockResolvedValue(true);
        const retryShiftTypes = vi.fn().mockResolvedValue(undefined);

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {shiftTypes: requiredShiftTypes()},
                actions: {addShiftType, retryShiftTypes},
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('3교대만 운영해요')).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '변경'})).not.toBeInTheDocument();
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        expect(addShiftType).not.toHaveBeenCalled();
        expect(retryShiftTypes).not.toHaveBeenCalled();
    });

    it('respects explicit rotation metadata even when a row uses a circled symbol', () => {
        const updateShiftType = vi.fn().mockResolvedValue(true);
        const off = requiredShiftTypes()[3]!;

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: [
                        {
                            ...requiredShiftTypes()[0]!,
                            wardShiftTypeId: 5,
                            name: '2교대 주간',
                            shortName: 'Ⓓ',
                            endTime: '19:00',
                            isDefault: false,
                            rotationSystem: 'THREE',
                        },
                        {
                            ...requiredShiftTypes()[2]!,
                            wardShiftTypeId: 6,
                            name: '2교대 야간',
                            shortName: 'Ⓝ',
                            startTime: '19:00',
                            isDefault: false,
                            rotationSystem: 'THREE',
                        },
                        off,
                    ],
                },
                actions: {updateShiftType},
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('3교대만 운영해요')).toBeInTheDocument();
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        expect(updateShiftType).not.toHaveBeenCalled();
    });

    it('설정된 교대제만 읽기 전용으로 보여준다', () => {
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {shiftTypes: requiredShiftTypes()},
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('3교대만 운영해요')).toBeInTheDocument();
        expect(
            screen.queryByText('가장 가까운 운영 방식을 하나 선택해 주세요. 선택에 맞춰 표준 근무유형을 준비해요.'),
        ).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '변경'})).not.toBeInTheDocument();
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        expect(screen.queryByText('데이 · 이브닝 · 나이트 근무를 사용해요.')).not.toBeInTheDocument();
        expect(screen.queryByText('2교대 주간(07~19) · 야간(19~07)을 사용해요.')).not.toBeInTheDocument();
        expect(screen.queryByText('데이 · 이브닝 · 나이트를 기본으로 두고 2교대 주간 · 야간도 함께 사용해요.')).not.toBeInTheDocument();
    });

    it('온보딩에서 정한 2교대도 변경 UI 없이 표시한다', () => {
        const updateShiftType = vi.fn().mockResolvedValue(true);

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {shiftTypes: twoShiftTypes()},
                actions: {updateShiftType},
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('2교대만 운영해요')).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '변경'})).not.toBeInTheDocument();
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        expect(updateShiftType).not.toHaveBeenCalled();
    });

    it('saves custom work types with no rotation system', async () => {
        const user = userEvent.setup();
        const addShiftType = vi.fn().mockResolvedValue(true);

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {shiftTypes: requiredShiftTypes()},
                actions: {addShiftType},
            }),
        );

        render(<WardSettingsPage />);

        await user.click(screen.getByRole('button', {name: '근무 유형 추가하기'}));
        await user.click(screen.getByRole('button', {name: '저장하기'}));

        expect(addShiftType).toHaveBeenCalledWith(expect.objectContaining({classification: 'OTHER_WORK', rotationSystem: 'NONE'}));
    });

    it('does not show the success toast when saving a shift setting fails', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(false);

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: requiredShiftTypes(),
                },
                actions: {
                    updateShiftType,
                },
            }),
        );

        render(<WardSettingsPage />);

        await user.click(screen.getByRole('button', {name: '저장하기'}));

        await waitFor(() => {
            expect(updateShiftType).toHaveBeenCalled();
        });
        expect(toast.success).not.toHaveBeenCalled();
    });

    it('선택한 설정을 제목으로 표시하고 본문 탭은 반복하지 않는다', () => {
        mockUseWardSettings.mockReturnValue(createValue({}));
        render(<WardSettingsPage />);
        expect(screen.getByRole('heading', {level: 1, name: '근무 유형'})).toBeInTheDocument();
        expect(screen.queryByRole('group', {name: '근무 설정'})).not.toBeInTheDocument();
    });

    it('신청근무 접수 설정을 저장한다', async () => {
        const user = userEvent.setup();
        const updateRequestReceptionSettings = vi.fn().mockResolvedValue(true);

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    currentTab: 'requestReception',
                },
                actions: {
                    updateRequestReceptionSettings,
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('다음 달 신청근무 접수 기간')).toBeInTheDocument();
        expect(screen.queryByText('시작 시간')).not.toBeInTheDocument();
        expect(screen.queryByText('마감 시간')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', {name: '3일'}));
        await user.click(screen.getByRole('button', {name: '10일'}));

        await user.click(screen.getByRole('button', {name: '저장하기'}));

        await waitFor(() => {
            expect(updateRequestReceptionSettings).toHaveBeenCalledWith({
                enabled: true,
                startDay: 3,
                startTime: '00:00',
                endDay: 10,
                endTime: '23:59',
                notifyOnOpen: true,
                notifyBeforeDeadline: true,
                notifyBeforeDeadlineHours: 24,
            });
        });
        expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/신청.*설정을 저장했어요/));
    });

    it('휴무일 계산 탭에서 실제 휴무일로 계산할 근무 유형을 고른다', async () => {
        const user = userEvent.setup();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    currentTab: 'restLeavePolicy',
                    shiftTypes: [
                        baseValue().state.shiftTypes[0],
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 2,
                            name: '오프',
                            shortName: 'O',
                            color: '#465B7A',
                            isOff: true,
                            isCounted: false,
                            classification: 'OFF',
                        },
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 3,
                            name: '휴가',
                            shortName: 'A',
                            color: '#7C8AF2',
                            isDefault: false,
                            isOff: true,
                            isCounted: false,
                            classification: 'OTHER_LEAVE',
                        },
                    ],
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('휴무일로 계산할 근무 유형')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: /오프.*휴무일 계산/})).toBeInTheDocument();

        await user.click(screen.getByRole('button', {name: /휴가.*휴무일 계산/}));
        await user.click(screen.getByRole('button', {name: '저장하기'}));

        await waitFor(() => {
            expect(mockSaveRestPolicy).toHaveBeenCalledWith(expect.objectContaining({countedRestShiftTypeIds: [2]}), 1);
        });
    });

    it('휴무일 계산 미리보기에 실제 주말과 겹치지 않는 공휴일을 합산한다', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 8, 13));
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    currentTab: 'restLeavePolicy',
                },
            }),
        );

        try {
            render(<WardSettingsPage />);

            expect(screen.getByText('주 2일 기준 · 실제 달력 8일')).toBeInTheDocument();
            expect(screen.getByText('공휴일 포함 +2일')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('화면 언어를 바꿔도 병동에 저장한 국가로 미리보기를 계산한다', async () => {
        await i18n.changeLanguage('ja');
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 8, 13));
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    currentTab: 'restLeavePolicy',
                },
            }),
        );

        try {
            render(<WardSettingsPage />);

            expect(screen.getByText('週2日基準・暦上8日')).toBeInTheDocument();
            expect(screen.getByText('祝日を含める +2日')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('휴무일 계산 탭에서 기본 휴무만 있어도 포함 항목에 표시한다', () => {
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    currentTab: 'restLeavePolicy',
                    shiftTypes: [
                        baseValue().state.shiftTypes[0],
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 2,
                            name: '휴무',
                            shortName: 'O',
                            color: '#465B7A',
                            isOff: true,
                            isCounted: false,
                            classification: 'OFF',
                        },
                    ],
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('휴무일로 계산할 근무 유형')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: /휴무.*휴무일 계산/})).toBeInTheDocument();
        expect(screen.queryByText('아직 휴무 유형이 없어요.')).not.toBeInTheDocument();
    });

    it('휴무일 계산 탭에서 기능을 끄면 세부 설정을 접고 저장한다', async () => {
        const user = userEvent.setup();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    currentTab: 'restLeavePolicy',
                    shiftTypes: [
                        baseValue().state.shiftTypes[0],
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 2,
                            name: '휴가',
                            shortName: 'A',
                            color: '#7C8AF2',
                            isDefault: false,
                            isOff: true,
                            isCounted: false,
                            classification: 'OTHER_LEAVE',
                        },
                    ],
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('휴무일로 계산할 근무 유형')).toBeInTheDocument();

        const restPolicySwitch = screen.getByRole('switch', {name: '휴무일 계산 사용'});

        expect(restPolicySwitch).toHaveAttribute('aria-checked', 'true');

        await user.click(restPolicySwitch);

        expect(restPolicySwitch).toHaveAttribute('aria-checked', 'false');
        expect(screen.queryByText('휴무일로 계산할 근무 유형')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', {name: '저장하기'}));

        await waitFor(() => {
            expect(mockSaveRestPolicy).toHaveBeenCalledWith(expect.objectContaining({enabled: false}), 1);
        });
    });

    it('휴무일 계산 탭에서 변경 후 다른 탭으로 나가려 하면 확인 모달을 띄운다', async () => {
        const user = userEvent.setup();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    currentTab: 'restLeavePolicy',
                    shiftTypes: [
                        baseValue().state.shiftTypes[0],
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 2,
                            name: '휴가',
                            shortName: 'A',
                            color: '#7C8AF2',
                            isDefault: false,
                            isOff: true,
                            isCounted: false,
                            classification: 'OTHER_LEAVE',
                        },
                    ],
                },
            }),
        );

        render(
            <>
                <button data-navigation-path="/ward-settings?tab=requestReception">신청근무 접수</button>
                <WardSettingsPage />
            </>,
        );

        await user.click(screen.getByRole('switch', {name: '휴무일 계산 사용'}));
        await waitFor(() => {
            expect(screen.getByRole('button', {name: '저장하기'})).toBeEnabled();
        });

        await user.click(screen.getByRole('button', {name: /신청근무 접수|근무 신청/}));

        expect(mockNavigate).not.toHaveBeenCalled();
        expect(screen.getByText('저장하지 않고 나갈까요?')).toBeInTheDocument();

        await user.click(screen.getByRole('button', {name: '저장 안 함'}));

        expect(mockNavigate).toHaveBeenCalledWith('/ward-settings?tab=requestReception');
    });

    it('근무 유형 추가하기를 누르면 새 근무 유형 행을 추가한다', async () => {
        const user = userEvent.setup();

        mockUseWardSettings.mockReturnValue(createValue());

        render(<WardSettingsPage />);

        await user.click(screen.getByRole('button', {name: '근무 유형 추가하기'}));

        expect(screen.getByDisplayValue('W')).toBeInTheDocument();
    });

    it('2교대 근무 유형에서 야간 후반부를 선택해 저장한다', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn().mockResolvedValue(true);
        const customShiftType = {
            ...twoShiftTypes()[0]!,
            wardShiftTypeId: 9,
            name: '새 근무',
            shortName: 'NC',
            startTime: '09:00',
            endTime: '18:00',
            classification: 'OTHER_WORK' as const,
            rotationSystem: 'NONE' as const,
        };

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {shiftTypes: [...twoShiftTypes(), customShiftType]},
                actions: {updateShiftType},
            }),
        );

        render(<WardSettingsPage />);

        await user.click(screen.getByRole('combobox', {name: '새 근무 근무 의미 선택'}));
        await user.click(screen.getByRole('option', {name: '야간 후반부(퇴근날)'}));
        await user.click(screen.getByRole('button', {name: '저장하기'}));

        await waitFor(() => {
            expect(updateShiftType).toHaveBeenCalledWith(
                9,
                expect.objectContaining({
                    classification: 'NIGHT_CONTINUATION',
                    rotationSystem: 'TWO',
                    isOff: false,
                    isCounted: false,
                    paidMinutes: 0,
                    startTime: '00:00',
                    endTime: '07:00',
                }),
            );
        });
    });

    it('기본 근무 유형도 삭제할 수 있다', async () => {
        const user = userEvent.setup();

        mockUseWardSettings.mockReturnValue(createValue());

        render(<WardSettingsPage />);

        await user.click(screen.getByRole('button', {name: '데이 삭제'}));

        expect(screen.queryByDisplayValue('데이')).not.toBeInTheDocument();
    });

    it('사용된 고유 근무 유형은 약자를 바꾸고 분류와 삭제는 막을 수 있다', async () => {
        const user = userEvent.setup();
        const deleteShiftType = vi.fn();
        const updateShiftType = vi.fn().mockResolvedValue(true);

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: requiredShiftTypes().map((shiftType, index) => (index === 0 ? {...shiftType, isUsed: true} : shiftType)),
                },
                actions: {
                    deleteShiftType,
                    updateShiftType,
                },
            }),
        );

        render(<WardSettingsPage />);

        const shortNameInput = screen.getByDisplayValue('D');

        expect(shortNameInput).not.toHaveAttribute('readonly');
        await user.clear(shortNameInput);
        await user.type(shortNameInput, 'X');
        await user.click(screen.getByRole('combobox', {name: '데이 근무 의미 선택'}));
        await user.click(screen.getByRole('button', {name: '데이 색상 선택'}));
        await user.click(screen.getByRole('button', {name: '#63C8B8 선택'}));
        await user.click(screen.getByRole('button', {name: '데이 삭제'}));
        await user.click(screen.getByRole('button', {name: '저장하기'}));

        expect(shortNameInput).toHaveValue('X');
        expect(screen.getByRole('button', {name: '데이 색상 선택'}).firstElementChild).toHaveStyle({backgroundColor: '#63C8B8'});
        expect(deleteShiftType).not.toHaveBeenCalled();
        expect(updateShiftType).toHaveBeenCalledWith(1, expect.objectContaining({shortName: 'X', color: '#63C8B8'}));
        expect(toast.error).toHaveBeenCalledWith('근무표에 사용된 근무유형은 삭제하거나 비활성화할 수 없어요.');
        expect(toast.error).toHaveBeenCalledWith('근무표에 사용된 근무유형은 유형을 변경할 수 없으며 기타근무는 약자도 변경할 수 없어요.');
    });

    it('사용된 기타근무 유형은 약자를 바꿀 수 없다', async () => {
        const user = userEvent.setup();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: [
                        ...requiredShiftTypes(),
                        {
                            ...baseValue().state.shiftTypes[0],
                            wardShiftTypeId: 5,
                            name: '교육',
                            shortName: 'T',
                            isDefault: false,
                            classification: 'OTHER_WORK',
                            rotationSystem: 'NONE',
                            isUsed: true,
                        },
                    ],
                },
            }),
        );

        render(<WardSettingsPage />);

        const shortNameInput = screen.getByDisplayValue('T');

        expect(shortNameInput).toHaveAttribute('readonly');
        await user.click(shortNameInput);
        await user.keyboard('X');

        expect(shortNameInput).toHaveValue('T');
        expect(toast.error).toHaveBeenCalledWith('근무표에 사용된 근무유형은 유형을 변경할 수 없으며 기타근무는 약자도 변경할 수 없어요.');
    });

    it('새 근무 유형도 운영 방식에 허용된 전체 근무 의미를 선택할 수 있다', async () => {
        const user = userEvent.setup();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: requiredShiftTypes(),
                },
            }),
        );

        render(<WardSettingsPage />);

        await user.click(screen.getByRole('button', {name: '근무 유형 추가하기'}));
        await user.click(screen.getByRole('combobox', {name: '새 근무 근무 의미 선택'}));

        expect(screen.getAllByRole('option')).toHaveLength(7);
        expect(screen.getByRole('option', {name: '기타 근무'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '연차 (유급휴가)'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '기타 휴무'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '주간 근무 (Day)'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '저녁 근무 (Evening)'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '야간 근무 (Night)'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '휴무 (Off)'})).toBeInTheDocument();
    });

    it('3교대만 운영하는 병동은 근무유형의 교대제 칼럼을 숨긴다', () => {
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: requiredShiftTypes(),
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.queryByText('교대제')).not.toBeInTheDocument();
        expect(screen.queryByRole('combobox', {name: /교대제 선택/})).not.toBeInTheDocument();
    });

    it('2교대만 운영하는 병동은 근무유형의 교대제 칼럼을 숨긴다', () => {
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {shiftTypes: twoShiftTypes()},
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.queryByText('교대제')).not.toBeInTheDocument();
        expect(screen.queryByRole('combobox', {name: /교대제 선택/})).not.toBeInTheDocument();
    });

    it('3교대와 2교대를 함께 운영하는 병동은 근무유형의 교대제 칼럼을 표시한다', () => {
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {shiftTypes: mixedShiftTypes()},
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('교대제')).toBeInTheDocument();
        expect(screen.getByRole('combobox', {name: '데이 교대제 선택'})).toBeInTheDocument();
        expect(screen.getByRole('combobox', {name: '2교대 주간 교대제 선택'})).toBeInTheDocument();
    });

    it('혼합 교대에서 기타 근무는 해당 없음으로 고정하고 D/E/N에만 교대제 드롭다운을 표시한다', async () => {
        const user = userEvent.setup();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {shiftTypes: mixedShiftTypes()},
            }),
        );

        render(<WardSettingsPage />);

        await user.click(screen.getByRole('button', {name: '근무 유형 추가하기'}));

        expect(screen.queryByRole('combobox', {name: '새 근무 교대제 선택'})).not.toBeInTheDocument();
        expect(screen.getAllByText('해당 없음')).toHaveLength(2);

        await user.click(screen.getByRole('combobox', {name: '새 근무 근무 의미 선택'}));
        await user.click(screen.getByRole('option', {name: '야간 근무 (Night)'}));
        await user.click(screen.getByRole('combobox', {name: '새 근무 교대제 선택'}));

        expect(screen.getByRole('option', {name: '3교대'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '2교대'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '해당 없음'})).toBeInTheDocument();
    });

    it('근무 의미 드롭다운은 저장 시 검증을 위해 선택지를 숨기지 않는다', async () => {
        const user = userEvent.setup();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: requiredShiftTypes(),
                },
            }),
        );

        render(<WardSettingsPage />);

        await user.click(screen.getByRole('combobox', {name: '데이 근무 의미 선택'}));

        expect(screen.getAllByRole('option')).toHaveLength(7);
        expect(screen.getByRole('option', {name: '주간 근무 (Day)'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '저녁 근무 (Evening)'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '야간 근무 (Night)'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '휴무 (Off)'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '기타 근무'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '연차 (유급휴가)'})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: '기타 휴무'})).toBeInTheDocument();
    });

    it('색상 버튼을 누르면 색상 팔레트를 연다', async () => {
        const user = userEvent.setup();

        mockUseWardSettings.mockReturnValue(createValue());

        render(<WardSettingsPage />);

        await user.click(screen.getByRole('button', {name: '데이 색상 선택'}));

        expect(screen.getByRole('button', {name: '#63C8B8 선택'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '#5B6470 선택'})).toBeInTheDocument();
        expect(screen.getAllByRole('button', {name: /#[0-9A-F]{6} 선택/})).toHaveLength(15);
    });

    it('기타근무에서 기타휴무를 선택하면 draft만 휴무 상태로 바꾼다', async () => {
        const user = userEvent.setup();
        const updateShiftType = vi.fn();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    shiftTypes: [
                        {
                            ...baseValue().state.shiftTypes[0],
                            name: '교육',
                            shortName: 'W',
                            isDefault: false,
                            classification: 'OTHER_WORK',
                            rotationSystem: 'NONE',
                        },
                    ],
                },
                actions: {
                    updateShiftType,
                },
            }),
        );

        render(<WardSettingsPage />);

        const classificationSelect = screen.getByRole('combobox', {name: '교육 근무 의미 선택'});

        await user.click(classificationSelect);
        await user.click(screen.getByRole('option', {name: '기타 휴무'}));

        expect(updateShiftType).not.toHaveBeenCalled();
        expect(screen.getAllByDisplayValue('-')).toHaveLength(2);
        expect(screen.queryByText('edit-modal:데이')).not.toBeInTheDocument();
    });

    it('제약 조건 탭에서 팀이 없으면 안내 상태를 보여준다', () => {
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    currentTab: 'constraints',
                    shiftTeams: [],
                    currentShiftTeamId: null,
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('등록된 근무팀이 없어요')).toBeInTheDocument();
        expect(screen.getByText('제약 조건을 관리하려면 먼저 근무팀을 만들어 주세요.')).toBeInTheDocument();
    });

    it('제약 조건 탭에서 팀이 하나이면 팀 탭 없이 제약조건 UI를 보여준다', () => {
        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    currentTab: 'constraints',
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.queryByText('대상 팀')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '중환자실 A팀'})).not.toBeInTheDocument();
        expect(screen.getByTestId('shift-constraint-rules')).toHaveTextContent('rules:1:1:settings');
    });

    it('제약 조건 탭에서 다른 팀으로 전환할 수 있다', async () => {
        const user = userEvent.setup();
        const selectShiftTeam = vi.fn();

        mockUseWardSettings.mockReturnValue(
            createValue({
                state: {
                    currentTab: 'constraints',
                    shiftTeams: [
                        {shiftTeamId: 1, name: '중환자실 A팀', nurseCnt: 0, nurses: []},
                        {shiftTeamId: 2, name: '중환자실 B팀', nurseCnt: 0, nurses: []},
                    ],
                    currentShiftTeamId: 1,
                },
                actions: {
                    selectShiftTeam,
                },
            }),
        );

        render(<WardSettingsPage />);

        expect(screen.getByText('대상 팀')).toBeInTheDocument();
        await user.click(screen.getByRole('button', {name: '중환자실 B팀'}));

        expect(selectShiftTeam).toHaveBeenCalledWith(2);
    });
});
