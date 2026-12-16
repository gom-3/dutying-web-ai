import toast from 'react-hot-toast';
import type * as ToastModule from 'react-hot-toast';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import type * as CommercialApi from '@/features/commercial/api';
import type {Entitlement} from '@/features/commercial/api';
import type * as ShiftEditorModule from '@/features/shift-editor';
import {type TDutyDoc, useShiftEditorStore} from '@/features/shift-editor';
import i18n from '@/i18n';
import purpleWarnIcon from '@/shared/assets/images/purple-warn-icon.webp?inline';
import {ko} from '@/shared/i18n/resources.generated';
import * as growthAnalytics from '@/shared/util/growth-analytics';
import {act, render, screen, userEvent, waitFor, within} from '@/shared/util/test-utils';
import {useSchedulePublishSuccessStore} from '../../../../model/schedule-publish-success-store';
import {AiAutofill} from '../index';

const mocks = vi.hoisted(() => ({
    previousBlank: false,
    entitlement: undefined as Entitlement | undefined,
    editorSourceError: false,
    calendarDocs: [] as TDutyDoc[],
    calendarProps: [] as Array<{
        doc: TDutyDoc;
        fixCellOnContextMenu?: boolean;
        nurseNameMaxChars?: number | null;
        onCellClick?: (rowIndex: number, colIndex: number) => void;
        stickyHeader?: boolean;
    }>,
    requestAiSchedule: vi.fn(),
    invalidateConfirmedScheduleContext: vi.fn(() => Promise.resolve()),
    setStepNavigationBusy: vi.fn(),
    moveScheduleRow: vi.fn(),
    currentTeamNurses: [] as Array<{isConnected: boolean}>,
    wardApi: {
        getSnapshots: vi.fn(),
        validateSnapshot: vi.fn(),
        getSnapshot: vi.fn(),
        saveSnapshot: vi.fn(),
        publishSnapshot: vi.fn(),
        getShiftConstraintRules: vi.fn(),
        getScheduleMonthRequests: vi.fn(),
    },
    shift: {
        days: [],
        wardShiftTypes: [],
        divisionShiftNurses: [],
    },
    dutyDoc: null as TDutyDoc | null,
}));

vi.mock('@/features/commercial/api', async (original) => ({
    ...(await original<typeof CommercialApi>()),
    useWardEntitlement: () => ({data: mocks.entitlement}),
}));

vi.mock('@/features/commercial/entry', () => ({
    AiPlanNotice: () => (
        <aside aria-label="AI 사용량">
            FREE · AI 채우기 0회 남음
            <button>3개월 무료로 계속하기</button>
        </aside>
    ),
}));

vi.mock('react-hot-toast', async (importOriginal) => ({
    ...(await importOriginal<typeof ToastModule>()),
    default: Object.assign(vi.fn(), {
        success: vi.fn(),
        error: vi.fn(),
        loading: vi.fn(),
        dismiss: vi.fn(),
        remove: vi.fn(),
        custom: vi.fn(),
    }),
}));

vi.mock('@/shared/hook/use-typed-translation', () => ({
    useTypedTranslation: () => ({
        t: (key: string, values?: Record<string, unknown>) => (values ? `${key} ${JSON.stringify(values)}` : key),
    }),
}));

vi.mock('@/features/auth', () => ({
    default: () => ({
        state: {
            wardId: 1,
        },
    }),
}));

vi.mock('@/features/shift-editor', async (importOriginal) => {
    const actual = (await importOriginal()) as typeof ShiftEditorModule;

    return {
        ...actual,
        docToShift: () => mocks.shift,
        useAsyncScheduleValidation: () => ({status: 'idle'}),
    };
});

vi.mock('@/shared/api/ward', () => ({
    default: mocks.wardApi,
}));

vi.mock('@/widgets/navigation-bar/navigation-bar-fold-store', () => ({
    useNavigationBarFoldStore: (selector: (state: {collapse: () => void}) => unknown) => selector({collapse: vi.fn()}),
}));

vi.mock('../../../../model/make-shift-store', () => ({
    isMakeShiftTeamReadyForWard: () => true,
    useMakeShiftStore: (selector: (state: unknown) => unknown) =>
        selector({
            year: 2026,
            month: 7,
            currentShiftTeamId: 10,
            wardId: 1,
            shiftTeams: [{shiftTeamId: 10, name: 'A'}],
            shiftTeamsStatus: 'success',
            setStepNavigationBusy: mocks.setStepNavigationBusy,
        }),
}));

vi.mock('../../../../model/make-shift-use-case', () => ({
    useMakeShiftUseCase: () => ({
        confirm: vi.fn(),
    }),
}));

vi.mock('../../../../model/use-make-shift-nurse-order', () => ({
    useMakeShiftNurseOrder: () => ({
        currentTeamNurses: mocks.currentTeamNurses,
        isReorderingRows: false,
        moveScheduleRow: mocks.moveScheduleRow,
    }),
}));

vi.mock('../../../../model/nurse-order-sync', () => ({
    sortScheduleByTeamNurseOrder: (shift: unknown) => shift,
}));

vi.mock('../../../../model/rest-carry-over', () => ({
    syncNextMonthRestCarryOver: vi.fn(),
}));

vi.mock('../../../../model/rest-target-adjustment', () => ({
    useRestTargetAdjustment: () => ({adjustmentDays: 0}),
}));

vi.mock('../../../../model/rest-target-days', () => ({
    calculateRestCheckByShiftNurse: () => ({}),
}));

vi.mock('../../../../model/use-schedule-snapshots', () => ({
    invalidateConfirmedScheduleContext: mocks.invalidateConfirmedScheduleContext,
    normalizeScheduleSnapshots: (snapshots: unknown) => snapshots,
    prependSnapshotToListCache: vi.fn(),
    removeSnapshotFromListCache: vi.fn(),
    scheduleSnapshotsQueryKey: (...args: unknown[]) => ['scheduleSnapshots', ...args],
    updateSnapshotTitleInListCache: vi.fn(),
    useInvalidateScheduleSnapshots: () => vi.fn(),
    useScheduleSnapshots: () => ({
        data: [],
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
    }),
}));

vi.mock('../../../../model/ai-schedule-provider', () => ({
    requestAiSchedule: mocks.requestAiSchedule,
}));

vi.mock('@/pages/ward-settings/model/rest-leave-policy', () => ({
    useRestLeavePolicy: () => ({policy: {enabled: false}, isReady: false, isLoading: false, isSaving: false}),
}));

vi.mock('../../rest-leave-policy-summary-card', () => ({
    RestLeavePolicySummaryButton: () => null,
}));

vi.mock('../../shared/use-duty-editor-step', () => ({
    useDutyEditorStep: () => ({
        dutyQuery: {
            data: mocks.shift,
            isLoading: false,
            isError: false,
            refetch: vi.fn(),
        },
        editorRef: {current: null},
        editorDoc: mocks.dutyDoc,
        onKeyDown: vi.fn(),
        onPasteCapture: vi.fn(),
        violationMap: new Map(),
        teamViolations: [],
        focusEditor: vi.fn(),
        isHydratingEditor: false,
        hasEditorSourceError: mocks.editorSourceError,
        retryEditorSources: vi.fn(),
    }),
}));

vi.mock('../../shared/make-shift-calendar-skeleton', () => ({
    MakeShiftCalendarSkeleton: () => <div data-testid="calendar-skeleton" />,
}));

vi.mock('../../shared/make-shift-calendar', () => ({
    MakeShiftCalendar: (props: {
        doc: TDutyDoc;
        fixCellOnContextMenu?: boolean;
        nurseNameMaxChars?: number | null;
        onCellClick?: (rowIndex: number, colIndex: number) => void;
        stickyHeader?: boolean;
    }) => {
        const {doc} = props;

        mocks.calendarDocs.push(doc);
        mocks.calendarProps.push(props);

        return (
            <div data-testid="calendar">
                <span className="make-shift-calendar__header-label--last" data-testid="last-shift-header" />
                <div className="make-shift-calendar__row-last-shifts" data-testid="last-shift-row">
                    <span className="make-shift-calendar__row-last-shift-badge" />
                </div>
                {doc.rows[0]?.cells.map((cell, index) => (
                    <button key={index} type="button" data-testid={`cell-${index}`} onClick={() => props.onCellClick?.(0, index)}>
                        {cell ?? ''}
                    </button>
                ))}
            </div>
        );
    },
}));

vi.mock('../ai-autofill-toolbar', () => ({
    AiAutofillToolbar: ({
        onAiFill,
        onConfirm,
        onRequestClearUnlockedCells,
        onUndo,
        onRedo,
        canUndo,
        canRedo,
    }: {
        onAiFill: () => void;
        onConfirm: () => void;
        onRequestClearUnlockedCells: () => void;
        onUndo: () => void;
        onRedo: () => void;
        canUndo: boolean;
        canRedo: boolean;
    }) => (
        <>
            <div className="ai-autofill-toolbar" data-testid="preparation-tools">
                <button onClick={onUndo} disabled={!canUndo}>
                    undo
                </button>
                <button onClick={onRedo} disabled={!canRedo}>
                    redo
                </button>
            </div>
            <button type="button" onClick={() => onAiFill()}>
                auto fill
            </button>
            <button type="button" onClick={onRequestClearUnlockedCells}>
                clear unlocked
            </button>
            <button type="button" onClick={onConfirm}>
                confirm
            </button>
        </>
    ),
}));

vi.mock('../ai-autofill-loading-overlay', () => ({
    AiAutofillLoadingOverlay: () => <div data-testid="ai-loading-overlay" />,
}));

vi.mock('../ai-snapshot-sidebar', () => ({
    AiSnapshotSidebar: ({onSelectSnapshot}: {onSelectSnapshot: (snapshot: {snapshotId: number; title: string}) => void}) => (
        <button onClick={() => onSelectSnapshot({snapshotId: 960, title: '저장된 근무표'})}>load saved grid</button>
    ),
}));

vi.mock('../last-shift-warning', () => ({
    findFirstBlankLastShiftCell: () => null,
    getBlankLastShiftCellsWarningKey: () => (mocks.previousBlank ? 'previous:blank' : null),
}));

function makeDoc(): TDutyDoc {
    return {
        columns: ['2026-07-01', '2026-07-02', '2026-07-03'],
        rows: [
            {
                workerId: '10',
                cells: ['D', 'E', 'N'],
            },
        ],
        workerMeta: {'10': {name: 'Kim'}},
        fixedCells: {'10|2026-07-01': true},
        requestCells: {'10|2026-07-02': true},
    };
}

function seedEditor(doc = makeDoc()) {
    act(() => {
        useShiftEditorStore.getState().reset();
        useShiftEditorStore.getState().setDoc(doc);
        useShiftEditorStore.getState().setRulesHash('sha256:test');
    });

    mocks.dutyDoc = doc;
}

describe('AiAutofill blank preview', () => {
    beforeEach(() => {
        vi.mocked(toast.error).mockClear();
        mocks.previousBlank = false;
        mocks.entitlement = undefined;
        mocks.shift.days = [];
        mocks.shift.wardShiftTypes = [];
        mocks.editorSourceError = false;
        localStorage.clear();
        mocks.calendarDocs.length = 0;
        mocks.calendarProps.length = 0;
        mocks.requestAiSchedule.mockReset();
        mocks.invalidateConfirmedScheduleContext.mockClear();
        mocks.setStepNavigationBusy.mockReset();
        mocks.moveScheduleRow.mockReset();
        mocks.currentTeamNurses = [];
        mocks.wardApi.getSnapshots.mockReset().mockResolvedValue({snapshots: []});
        mocks.wardApi.getSnapshot.mockReset();
        mocks.wardApi.validateSnapshot.mockReset().mockImplementation((_ward, _team, dto) =>
            Promise.resolve({
                draftRevision: dto.draftRevision,
                rulesHash: dto.rulesHash,
                summary: {valid: true, hardCount: 0, softCount: 0, totalCount: 0},
                violations: [],
            }),
        );
        mocks.wardApi.saveSnapshot.mockReset().mockResolvedValue({snapshotId: 101});
        mocks.wardApi.publishSnapshot.mockReset().mockResolvedValue(undefined);
        mocks.wardApi.getShiftConstraintRules.mockReset().mockResolvedValue({schemaVersion: 1, wardId: 1, shiftTeamId: 10, rules: []});
        mocks.wardApi.getScheduleMonthRequests.mockReset().mockResolvedValue({year: 2026, month: 7, requests: []});
        useSchedulePublishSuccessStore.getState().close();
        seedEditor();
    });

    it('keeps usage and trial promotion out of the main schedule editor', () => {
        render(<AiAutofill />);

        expect(screen.getByTestId('calendar')).toBeVisible();
        expect(screen.queryByLabelText('AI 사용량')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '3개월 무료로 계속하기'})).not.toBeInTheDocument();
    });

    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])(
        'keeps parent generation free in %s with a stale Korean split zero balance',
        async (language) => {
            await i18n.changeLanguage(language);
            mocks.entitlement = {
                scope: {
                    id: 'scope-1',
                    scopeType: 'WARD',
                    scopeRef: '1',
                    customerId: 'fixture-customer',
                    version: 0,
                    cancelAtPeriodEnd: false,
                },
                billingScopeId: 'scope-1',
                role: 'OWNER',
                plan: 'FREE',
                entitlementSource: 'FREE',
                canManageBilling: true,
                checkoutEnabled: true,
                capacity: {used: 1, purchased: 20, overLimit: false},
                adminSeats: {active: 1, reserved: 0, limit: 10},
                allowedActions: ['FULL_GENERATE', 'PARTIAL_ADJUST'],
                promotion: null,
                separateAiAllowances: true,
                policy: {
                    plan: 'FREE',
                    baseGross: 0,
                    includedStaff: 20,
                    extraStaffGross: 0,
                    generate: 1,
                    adjust: 3,
                    adminSeats: 10,
                    generatePackSize: 0,
                    generatePackGross: 0,
                    adjustPackSize: 0,
                    adjustPackGross: 0,
                    validityDays: 0,
                    setupBase: 0,
                    setupExtra: 0,
                    features: {AI_CHAT_ADJUST: false},
                },
                usage: [
                    {meter: 'FULL_GENERATE', granted: 1, used: 1, reserved: 0, remaining: 0, enforced: true, lots: []},
                    {meter: 'PARTIAL_ADJUST', granted: 3, used: 3, reserved: 0, remaining: 0, enforced: true, lots: []},
                ],
            };
            mocks.previousBlank = true;

            const doc = makeDoc();

            seedEditor({
                ...doc,
                rows: doc.rows.map((row) => ({...row, cells: row.cells.map(() => null)})),
                fixedCells: {},
                requestCells: {},
            });
            mocks.requestAiSchedule.mockImplementation(() => new Promise(() => {}));
            render(<AiAutofill />);
            await userEvent.click(screen.getByRole('button', {name: 'auto fill'}));
            await userEvent.click(await screen.findByRole('button', {name: 'aiAdjust.preparation.continue'}));
            await waitFor(() => expect(mocks.requestAiSchedule).toHaveBeenCalledOnce());
        },
    );

    it('keeps the conversation transport and rules when restoring a history snapshot', async () => {
        Object.assign(mocks.shift, {
            days: [{day: 1, dayType: 'workday'}],
            wardShiftTypes: [{wardShiftTypeId: 2, shortName: 'E', name: 'Evening'}],
        });
        mocks.wardApi.getSnapshot.mockResolvedValue({
            snapshotId: 960,
            title: '저장된 근무표',
            cells: [{shiftNurseId: 10, date: '2026-07-01', wardShiftTypeId: 2, shiftCode: 'E', fixed: false}],
            rowOrder: [{shiftNurseId: 10, displayOrder: 1, divisionNum: 1}],
        });
        render(<AiAutofill />);
        act(() => {
            useShiftEditorStore.getState().setConversationEnabled(true);
            useShiftEditorStore.getState().setSemanticExecutionEnabled(true);
            useShiftEditorStore.getState().setIntentFirstAuthoringEnabled(true);
        });
        await userEvent.click(screen.getByRole('button', {name: 'load saved grid'}));

        const dialog = screen.getByRole('dialog');

        await userEvent.click(within(dialog).getByRole('button', {name: 'page.makeShift.aiRefill.snapshotSidebar.loadConfirm'}));
        await waitFor(() => expect(useShiftEditorStore.getState().doc.rows[0]?.cells[0]).toBe('E'));
        expect(mocks.wardApi.getSnapshot).toHaveBeenCalledWith(1, 10, 960);
        expect(useShiftEditorStore.getState().conversationEnabled).toBe(true);
        expect(useShiftEditorStore.getState().semanticExecutionEnabled).toBe(true);
        expect(useShiftEditorStore.getState().intentFirstAuthoringEnabled).toBe(true);
        expect(useShiftEditorStore.getState().rulesHash).toBe('sha256:test');
    });
    it('enables right-click fixing on the step 4 calendar', () => {
        render(<AiAutofill />);

        expect(mocks.calendarProps[mocks.calendarProps.length - 1]?.fixCellOnContextMenu).toBe(true);
    });

    it('does not start AI generation when previous-month context could not be loaded', async () => {
        mocks.editorSourceError = true;

        const user = userEvent.setup();

        render(<AiAutofill />);
        await user.click(screen.getByRole('button', {name: 'auto fill'}));

        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
        expect(screen.getByText('page.makeShift.aiRefill.error')).toBeVisible();
    });

    it('shows one more name character on the step 4 calendar', () => {
        render(<AiAutofill />);

        expect(mocks.calendarProps[mocks.calendarProps.length - 1]?.nurseNameMaxChars).toBe(5);
    });

    it('pins the step 4 calendar header while scrolling', () => {
        render(<AiAutofill />);

        expect(mocks.calendarProps[mocks.calendarProps.length - 1]?.stickyHeader).toBe(true);
    });

    it('clears every filled editor cell except fixed and requested shifts after confirmation', async () => {
        const user = userEvent.setup();

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'clear unlocked'}));

        expect(await screen.findByRole('dialog', {name: 'page.makeShift.aiRefill.clearUnlockedCellsDialog.title'})).toBeInTheDocument();

        await user.click(screen.getByRole('button', {name: 'page.makeShift.aiRefill.clearUnlockedCellsDialog.confirm'}));

        await waitFor(() =>
            expect(screen.queryByRole('dialog', {name: 'page.makeShift.aiRefill.clearUnlockedCellsDialog.title'})).not.toBeInTheDocument(),
        );
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['D', 'E', null]);
        expect(useShiftEditorStore.getState().doc.fixedCells).toEqual({'10|2026-07-01': true});
        expect(useShiftEditorStore.getState().doc.requestCells).toEqual({'10|2026-07-02': true});
    });

    it('shows the success dialog without a negative delivery message when no nurses are connected', async () => {
        const user = userEvent.setup();

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'confirm'}));

        await waitFor(() =>
            expect(screen.queryByRole('dialog', {name: 'page.makeShift.aiRefill.publishConfirm.title'})).not.toBeInTheDocument(),
        );
        await waitFor(() =>
            expect(useSchedulePublishSuccessStore.getState().notice).toEqual({connectedNurseCount: 0, showConnectionHint: true}),
        );
        expect(ko.page.makeShift.aiRefill.publishSuccessWithoutRecipients).toBe('병동코드를 간호사에게 공유해 주세요.');
        expect(ko.page.makeShift.aiRefill.publishSuccessConnectionDescription).toBe(
            '듀팅 앱에서 확정된 근무표를 자동으로 받아볼 수 있어요!',
        );
        expect(ko.page.makeShift.aiRefill.publishSuccessWithoutRecipients).not.toContain('연동된 인원이 없어');
    });

    it('reviews empty cells at confirmation and allows returning without saving', async () => {
        const doc = makeDoc();

        doc.rows[0]!.cells[2] = null;
        seedEditor(doc);
        render(<AiAutofill />);
        await userEvent.click(screen.getByRole('button', {name: 'confirm'}));

        const dialog = await screen.findByRole('dialog', {name: 'scheduleFinalValidation.title'});

        expect(within(dialog).getByText(/scheduleFinalValidation.summary/)).toHaveTextContent('"emptyCount":1');
        expect(mocks.wardApi.validateSnapshot).toHaveBeenCalledWith(1, 10, expect.objectContaining({validationPhase: 'FINAL'}));
        expect(mocks.wardApi.saveSnapshot).not.toHaveBeenCalled();
        await userEvent.click(within(dialog).getByRole('button', {name: 'scheduleFinalValidation.edit'}));
        await waitFor(() => expect(screen.queryByRole('dialog', {name: 'scheduleFinalValidation.title'})).not.toBeInTheDocument());
        expect(mocks.wardApi.publishSnapshot).not.toHaveBeenCalled();
        expect(useSchedulePublishSuccessStore.getState().notice).toBeNull();
    });

    it('requires review of full staffing warnings before saving and publishing', async () => {
        mocks.wardApi.validateSnapshot.mockImplementation((_ward, _team, dto) =>
            Promise.resolve({
                draftRevision: dto.draftRevision,
                rulesHash: dto.rulesHash,
                summary: {valid: false, hardCount: 1, softCount: 0, totalCount: 1},
                draftViolations: [],
                violations: [
                    {
                        violationId: 'staff-1',
                        ruleId: 1,
                        templateCode: 'MIN_STAFF_BY_SHIFT',
                        severity: 'HARD',
                        message: 'Need more nurses',
                        affectedCells: [],
                        fixable: true,
                    },
                ],
            }),
        );
        render(<AiAutofill />);
        await userEvent.click(screen.getByRole('button', {name: 'confirm'}));

        const dialog = await screen.findByRole('dialog', {name: 'scheduleFinalValidation.title'});

        expect(within(dialog).getByText('Need more nurses')).toBeInTheDocument();
        expect(mocks.wardApi.saveSnapshot).not.toHaveBeenCalled();
        await userEvent.click(within(dialog).getByRole('button', {name: 'scheduleFinalValidation.confirm'}));
        await waitFor(() => expect(mocks.wardApi.publishSnapshot).toHaveBeenCalledTimes(1));
    });

    it.each(['approved', 'unapproved rule', 'stale receipt', 'empty cell'])(
        'handles the staffing exception after snapshot reload with %s',
        async (scenario) => {
            const operationId = 'staffing-exception-operation';
            const approvedIssue = {
                violationId: 'staffing-july-1',
                ruleId: 1,
                templateCode: 'MIN_STAFF_BY_SHIFT',
                severity: 'HARD',
                message: 'Need more nurses',
                affectedCells: [],
                fixable: true,
                staffingExceptionApproved: true,
            };
            const carryOverCells = ['2026-06-27', '2026-06-30'].map((date) => ({
                shiftNurseId: 10,
                date,
                wardShiftTypeId: 2,
                shiftCode: 'E',
            }));

            Object.assign(mocks.shift, {
                days: [{day: 1, dayType: 'workday'}],
                wardShiftTypes: [{wardShiftTypeId: 2, shortName: 'E', name: 'Evening'}],
            });
            mocks.wardApi.getSnapshot.mockResolvedValue({
                snapshotId: 960,
                title: '저장된 근무표',
                staffingExceptionOperationId: operationId,
                staffingExceptionCarryOverCells: carryOverCells,
                cells: [{shiftNurseId: 10, date: '2026-07-01', wardShiftTypeId: scenario === 'empty cell' ? null : 2, fixed: false}],
                rowOrder: [{shiftNurseId: 10, displayOrder: 1, divisionNum: 1}],
            });
            mocks.wardApi.validateSnapshot.mockImplementation((_ward, _team, dto) => {
                const violations =
                    scenario === 'stale receipt'
                        ? [{...approvedIssue, staffingExceptionApproved: undefined}]
                        : scenario === 'unapproved rule'
                          ? [
                                approvedIssue,
                                {
                                    ...approvedIssue,
                                    violationId: 'off-july-1',
                                    message: 'Off day required',
                                    staffingExceptionApproved: undefined,
                                },
                            ]
                          : [approvedIssue];

                return Promise.resolve({
                    draftRevision: dto.draftRevision,
                    rulesHash: dto.rulesHash,
                    staffingExceptionOperationId: scenario === 'stale receipt' ? undefined : operationId,
                    summary: {valid: false, hardCount: violations.length, softCount: 0, totalCount: violations.length},
                    violations,
                });
            });

            render(<AiAutofill />);
            await userEvent.click(screen.getByRole('button', {name: 'load saved grid'}));
            await userEvent.click(screen.getByRole('button', {name: 'page.makeShift.aiRefill.snapshotSidebar.loadConfirm'}));
            await waitFor(() => expect(useShiftEditorStore.getState().doc.rows[0]?.lastCells).toEqual(['E', null, null, 'E']));
            await userEvent.click(screen.getByRole('button', {name: 'confirm'}));

            const dialog = await screen.findByRole('dialog', {name: 'scheduleFinalValidation.title'});
            const finalConfirm = within(dialog).getByRole('button', {name: 'scheduleFinalValidation.confirmStaffingException'});
            const expectedReceipt = expect.objectContaining({
                staffingExceptionOperationId: operationId,
                carryOverCells: expect.arrayContaining(carryOverCells.map((cell) => expect.objectContaining(cell))),
            });

            expect(mocks.wardApi.validateSnapshot).toHaveBeenCalledWith(1, 10, expectedReceipt);

            if (scenario === 'approved') {
                expect(within(dialog).getByText('scheduleFinalValidation.staffingExceptionApproved')).toBeVisible();
                expect(finalConfirm).toBeEnabled();
                await userEvent.click(finalConfirm);
                await waitFor(() => expect(mocks.wardApi.publishSnapshot).toHaveBeenCalledTimes(1));
                expect(mocks.wardApi.saveSnapshot).toHaveBeenCalledWith(1, 10, expectedReceipt);
                expect(mocks.wardApi.publishSnapshot).toHaveBeenCalledWith(
                    1,
                    10,
                    101,
                    expect.objectContaining({staffingExceptionOperationId: operationId}),
                );
            } else {
                expect(finalConfirm).toBeDisabled();
                expect(within(dialog).getByText('scheduleFinalValidation.staffingExceptionBlocked')).toBeVisible();
                expect(mocks.wardApi.saveSnapshot).not.toHaveBeenCalled();
                expect(mocks.wardApi.publishSnapshot).not.toHaveBeenCalled();
            }
        },
    );

    it('does not publish when final validation fails', async () => {
        mocks.wardApi.validateSnapshot.mockRejectedValue(new Error('unavailable'));
        render(<AiAutofill />);
        await userEvent.click(screen.getByRole('button', {name: 'confirm'}));
        await waitFor(() => expect(toast.error).toHaveBeenCalled());
        expect(mocks.wardApi.saveSnapshot).not.toHaveBeenCalled();
        expect(mocks.wardApi.publishSnapshot).not.toHaveBeenCalled();
        expect(useSchedulePublishSuccessStore.getState().notice).toBeNull();
    });

    it('rejects a final validation response after the grid changes', async () => {
        let finish!: () => void;

        mocks.wardApi.validateSnapshot.mockImplementation(
            (_ward, _team, dto) =>
                new Promise((resolve) => {
                    finish = () =>
                        resolve({
                            draftRevision: dto.draftRevision,
                            rulesHash: dto.rulesHash,
                            summary: {valid: true, hardCount: 0, softCount: 0, totalCount: 0},
                            violations: [],
                        });
                }),
        );
        render(<AiAutofill />);
        await userEvent.click(screen.getByRole('button', {name: 'confirm'}));
        await waitFor(() => expect(mocks.wardApi.validateSnapshot).toHaveBeenCalled());
        act(() => {
            const doc = structuredClone(useShiftEditorStore.getState().doc);

            doc.rows[0]!.cells[0] = 'O';
            useShiftEditorStore.getState().setDoc(doc);
            finish();
        });
        await waitFor(() => expect(toast.error).toHaveBeenCalled());
        expect(mocks.wardApi.saveSnapshot).not.toHaveBeenCalled();
        expect(mocks.wardApi.publishSnapshot).not.toHaveBeenCalled();
    });

    it('does not save or publish after leaving while final validation is pending', async () => {
        let finish!: () => void;

        mocks.wardApi.validateSnapshot.mockImplementation(
            (_ward, _team, dto) =>
                new Promise((resolve) => {
                    finish = () =>
                        resolve({
                            draftRevision: dto.draftRevision,
                            rulesHash: dto.rulesHash,
                            summary: {valid: true, hardCount: 0, softCount: 0, totalCount: 0},
                            violations: [],
                        });
                }),
        );

        const view = render(<AiAutofill />);

        await userEvent.click(screen.getByRole('button', {name: 'confirm'}));
        await waitFor(() => expect(mocks.wardApi.validateSnapshot).toHaveBeenCalled());
        view.unmount();
        await act(async () => {
            finish();
        });
        expect(mocks.wardApi.saveSnapshot).not.toHaveBeenCalled();
        expect(mocks.wardApi.publishSnapshot).not.toHaveBeenCalled();
    });

    it('uses the purple previous-shift warning image in the publish confirmation', async () => {
        const user = userEvent.setup();

        mocks.currentTeamNurses = [{isConnected: true}];

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'confirm'}));

        const dialog = await screen.findByRole('dialog', {name: 'page.makeShift.aiRefill.publishConfirm.title'});

        expect(dialog.querySelector('img')).toHaveAttribute('src', purpleWarnIcon);
        expect(purpleWarnIcon).toMatch(/^data:image\/webp;base64,/);
    });

    it('adds the connection hint to the animated success dialog when any nurse is unlinked', async () => {
        const user = userEvent.setup();

        mocks.currentTeamNurses = [{isConnected: true}, {isConnected: false}];

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'confirm'}));
        await user.click(await screen.findByRole('button', {name: 'page.makeShift.aiRefill.publishConfirm.confirm'}));

        await waitFor(() =>
            expect(useSchedulePublishSuccessStore.getState().notice).toEqual({connectedNurseCount: 1, showConnectionHint: true}),
        );
    });

    it('does not show the connection hint when every nurse is connected', async () => {
        const user = userEvent.setup();

        mocks.currentTeamNurses = [{isConnected: true}];

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'confirm'}));
        await user.click(await screen.findByRole('button', {name: 'page.makeShift.aiRefill.publishConfirm.confirm'}));

        await waitFor(() =>
            expect(useSchedulePublishSuccessStore.getState().notice).toEqual({connectedNurseCount: 1, showConnectionHint: false}),
        );
    });

    it('checks previous shifts before skipping fixed preparation for an empty table', async () => {
        mocks.previousBlank = true;

        const doc = makeDoc();

        seedEditor({...doc, rows: doc.rows.map((row) => ({...row, cells: row.cells.map(() => null)})), fixedCells: {}, requestCells: {}});
        mocks.requestAiSchedule.mockImplementation(() => new Promise(() => {}));

        const user = userEvent.setup();

        render(<AiAutofill />);
        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        expect(await screen.findByRole('region', {name: 'page.makeShift.aiRefill.lastShiftBlankDialog.title'})).toBeVisible();
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
        await user.click(screen.getByRole('button', {name: 'aiAdjust.preparation.continue'}));
        await waitFor(() => expect(mocks.requestAiSchedule).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'})).not.toBeInTheDocument();
    });

    it('checks previous shifts in chat before choosing fixed shifts and keeps the grey spotlight', async () => {
        const signal = vi.spyOn(growthAnalytics, 'trackScheduleSignal');

        mocks.previousBlank = true;

        const user = userEvent.setup();

        render(<AiAutofill />);

        // Read-only previous shifts render badges, not editable cell buttons.
        const headerRect = vi
            .spyOn(screen.getByTestId('last-shift-header'), 'getBoundingClientRect')
            .mockReturnValue(new DOMRect(150, 60, 60, 24));
        const rowRect = vi
            .spyOn(screen.getByTestId('last-shift-row'), 'getBoundingClientRect')
            .mockReturnValue(new DOMRect(150, 360, 60, 32));

        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        expect(await screen.findByRole('region', {name: 'page.makeShift.aiRefill.lastShiftBlankDialog.title'})).toBeVisible();
        expect(signal).toHaveBeenCalledWith('preparation_started');
        expect(screen.queryByRole('dialog', {name: 'page.makeShift.aiRefill.lastShiftBlankDialog.title'})).not.toBeInTheDocument();
        expect(document.querySelector('[data-confirmation-spotlight]')).toBeInTheDocument();
        await waitFor(() => expect(document.querySelector('[data-spotlight-blocker]')).toHaveStyle({top: '52px', height: '348px'}));
        // Navigation keeps moving after the old 100ms retry, without a resize/scroll event.
        await act(async () => new Promise((resolve) => window.setTimeout(resolve, 150)));
        headerRect.mockReturnValue(new DOMRect(100, 60, 60, 24));
        rowRect.mockReturnValue(new DOMRect(100, 380, 60, 32));
        await waitFor(() =>
            expect(document.querySelector('[data-spotlight-blocker]')).toHaveStyle({left: '92px', width: '76px', height: '368px'}),
        );
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
        await user.click(screen.getByRole('button', {name: 'aiAdjust.preparation.continue'}));
        expect(await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'})).toBeVisible();
        expect(screen.getByText('aiAdjust.preparation.continue')).toBeVisible();
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
        await user.click(screen.getByRole('button', {name: 'aiAdjust.close'}));
        expect(signal).toHaveBeenCalledWith('preparation_paused');
        expect(signal.mock.calls.filter(([event]) => event === 'preparation_paused')).toHaveLength(1);
        signal.mockRestore();
        expect(document.querySelector('[data-confirmation-spotlight]')).not.toBeInTheDocument();
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['D', 'E', 'N']);
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        expect(await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'})).toBeVisible();
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
    });

    it('keeps the previous-month question and selected reply after preparation finishes', async () => {
        mocks.previousBlank = true;
        mocks.requestAiSchedule.mockRejectedValue({serverCode: 'AI_QUOTA_EXCEEDED'});

        const user = userEvent.setup();

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await user.click(await screen.findByRole('button', {name: 'aiAdjust.preparation.continue'}));
        await user.click(await screen.findByRole('button', {name: 'aiAdjust.preparation.fill'}));
        await waitFor(() => expect(mocks.requestAiSchedule).toHaveBeenCalledOnce());
        await screen.findByRole('alert');
        expect(screen.getByRole('log').textContent).toMatch(
            /aiAdjust.preparation.previous[\s\S]*aiAdjust.preparation.continue[\s\S]*aiAdjust.preparation.fixed[\s\S]*aiAdjust.preparation.fill/,
        );
        expect(screen.getByText('aiAdjust.preparation.continue')).toBeVisible();
        expect(screen.queryByRole('button', {name: 'aiAdjust.preparation.continue'})).not.toBeInTheDocument();
    });

    it.each([
        {adjustEnabled: false, warning: '기존 고정표의 11일은 D가 1명씩 부족해요.'},
        {adjustEnabled: false, warning: undefined},
    ])(
        'blocks legacy review drafts and preserves the table (adjustEnabled=$adjustEnabled, warning=$warning)',
        async ({adjustEnabled, warning}) => {
            const doc = makeDoc();

            seedEditor({
                ...doc,
                rows: doc.rows.map((row) => ({...row, cells: row.cells.map(() => null)})),
                fixedCells: {},
                requestCells: {},
            });
            useShiftEditorStore.getState().setAutofillAdjustEnabled(adjustEnabled);

            const originalDraft = useShiftEditorStore.getState().doc;
            const originalRevision = useShiftEditorStore.getState().draftRevision;

            mocks.requestAiSchedule.mockImplementation(async (request) => ({
                ok: true,
                response: {
                    operationType: 'GENERATE',
                    draftRevision: request.draftRevision,
                    applicable: true,
                    approvable: false,
                    validationTarget: 'RESULT',
                    changedCells: [{cellKey: '10:2026-07-01', shiftNurseId: 10, date: '2026-07-01', wardShiftTypeId: 1, shiftCode: 'D'}],
                    unmetInstructions: warning ? [warning] : [],
                    engineResult: {status: 'REJECTED', candidateVisible: true, reviewRequired: true},
                },
                validation: {
                    draftRevision: request.draftRevision,
                    rulesHash: 'sha256:test',
                    summary: {valid: false, hardCount: 1, softCount: 0, totalCount: 1},
                    violations: [],
                },
            }));

            const user = userEvent.setup();

            render(<AiAutofill />);
            await user.click(screen.getByRole('button', {name: 'auto fill'}));

            if (screen.queryByRole('button', {name: 'aiAdjust.preparation.fill'})) {
                await user.click(screen.getByRole('button', {name: 'aiAdjust.preparation.fill'}));
            }

            const sidebar = await screen.findByRole('dialog', {name: 'aiAdjust.title'});

            expect(useShiftEditorStore.getState().autofillAdjustEnabled).toBe(adjustEnabled);
            expect(
                await within(sidebar).findByText(/계산한 근무표가 필요한 조건을 모두 지켰는지 확인하지 못해 반영하지 않았어요/),
            ).toBeVisible();
            expect(screen.queryByText('초안을 만들었어요 · 확인할 규칙이 있어요')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', {name: '안내 닫기'})).not.toBeInTheDocument();
            expect(within(sidebar).queryByText('aiAdjust.generationCompleted')).not.toBeInTheDocument();
            expect(useShiftEditorStore.getState().doc).toBe(originalDraft);
            expect(useShiftEditorStore.getState().draftRevision).toBe(originalRevision);
            expect(toast.error).not.toHaveBeenCalled();

            const failedRequest = mocks.requestAiSchedule.mock.calls[0]?.[0];

            await user.click(within(sidebar).getByRole('button', {name: 'aiAdjust.failure.retryCalculation'}));
            await waitFor(() => expect(mocks.requestAiSchedule).toHaveBeenCalledTimes(2));

            const retriedRequest = mocks.requestAiSchedule.mock.calls[1]?.[0];

            expect(retriedRequest).toMatchObject({
                doc: failedRequest.doc,
                draftRevision: failedRequest.draftRevision,
                rulesHash: failedRequest.rulesHash,
            });
            expect(useShiftEditorStore.getState().doc).toBe(originalDraft);
            expect(useShiftEditorStore.getState().draftRevision).toBe(originalRevision);
            expect(failedRequest.doc).toEqual(originalDraft);

            await user.click(within(sidebar).getByRole('button', {name: 'aiAdjust.close'}));
            expect(screen.queryByRole('dialog', {name: 'aiAdjust.title'})).not.toBeInTheDocument();
        },
    );

    it('shows every shift cell in the preparation chat before autofill starts', async () => {
        const user = userEvent.setup();

        render(<AiAutofill />);

        expect(screen.getByTestId('cell-0')).toHaveTextContent('D');
        expect(screen.getByTestId('cell-1')).toHaveTextContent('E');
        expect(screen.getByTestId('cell-2')).toHaveTextContent('N');

        await user.click(screen.getByRole('button', {name: 'auto fill'}));

        expect(await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'})).toBeInTheDocument();
        expect(screen.getByTestId('cell-0')).toHaveTextContent('D');
        expect(screen.getByTestId('cell-1')).toHaveTextContent('E');
        expect(screen.getByTestId('cell-2')).toHaveTextContent('N');
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['D', 'E', 'N']);
    });

    it('sends the negotiated authoring contract on the normal generation request without confirming a review candidate', async () => {
        useShiftEditorStore.getState().setIntentFirstAuthoringEnabled(true);
        mocks.requestAiSchedule.mockResolvedValue({
            ok: false,
            message: 'The input needs review',
            conflictReview: {token: 'bound-review-token', expiresAt: '2099-01-01T00:00:00Z', violations: []},
        });

        const user = userEvent.setup();

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await user.click(await screen.findByRole('button', {name: 'aiAdjust.preparation.fill'}));
        await waitFor(() => expect(mocks.requestAiSchedule).toHaveBeenCalledTimes(1));

        expect(mocks.requestAiSchedule.mock.calls[0]?.[0]).toMatchObject({authoringContractVersion: 'intent-first-v1'});
        expect(screen.queryByRole('button', {name: 'aiAutofillUi.conflictReview.proceed'})).not.toBeInTheDocument();
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['D', 'E', 'N']);
    });

    it.each(['confirm', 'edit', 'rules'] as const)('keeps direct conflict consent bound to its input: %s', async (next) => {
        const review = {
            token: 'direct-review-token',
            expiresAt: '2099-01-01T00:00:00Z',
            violations: [
                {
                    violationId: 'shortage',
                    ruleId: 9,
                    templateCode: 'EXACT_STAFF_BY_SHIFT',
                    severity: 'HARD',
                    message: 'D shortage',
                    messageArgs: {shift: 'D', actual: 3, expected: 4},
                    affectedCells: [{shiftNurseId: 10, date: '2026-07-03'}],
                    fixable: true,
                },
            ],
        };

        mocks.requestAiSchedule
            .mockResolvedValueOnce({
                ok: false,
                message: 'conflict',
                conflictReview: review,
                failure: {message: 'conflict', blocked: false, confirmationRequired: true, recovery: 'review'},
            })
            .mockImplementationOnce(async (request) => ({
                ok: true,
                response: {
                    operationType: 'GENERATE',
                    draftRevision: request.draftRevision,
                    applicable: true,
                    approvable: true,
                    confirmedConstraintException: true,
                    engineResult: {status: 'ACCEPTED', reviewRequired: false},
                    changedCells: [{shiftNurseId: 10, date: '2026-07-03', wardShiftTypeId: 4, shiftCode: 'O'}],
                    unmetInstructions: [],
                    validation: {summary: {hardCount: 1, softCount: 0, totalCount: 1}, violations: []},
                },
                validation: {summary: {hardCount: 1, softCount: 0, totalCount: 1}, violations: []},
            }));

        const user = userEvent.setup();

        render(<AiAutofill />);
        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await user.click(await screen.findByRole('button', {name: 'aiAdjust.preparation.fill'}));

        const proceed = await screen.findByRole('button', {name: 'aiAutofillUi.conflictReview.proceed'});

        expect(proceed).toBeEnabled();
        expect(mocks.requestAiSchedule).toHaveBeenCalledTimes(1);
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['D', 'E', 'N']);
        expect(screen.queryByRole('button', {name: 'aiAdjust.executionFailure.retryConditions'})).not.toBeInTheDocument();
        expect(screen.queryByText('aiAutofillUi.adjustIntro.title')).not.toBeInTheDocument();

        const original = mocks.requestAiSchedule.mock.calls[0]![0];

        if (next !== 'confirm') {
            act(() => {
                const state = useShiftEditorStore.getState();

                if (next === 'rules') state.setRulesHash('sha256:changed');
                else state.setDoc({...state.doc, rows: state.doc.rows.map((row) => ({...row, cells: ['D', 'E', 'O']}))});
            });
            expect(proceed).toBeDisabled();
            await user.click(proceed);
            expect(mocks.requestAiSchedule).toHaveBeenCalledTimes(1);

            return;
        }

        await user.click(proceed);
        await waitFor(() => expect(mocks.requestAiSchedule).toHaveBeenCalledTimes(2));
        expect(mocks.requestAiSchedule.mock.calls[1]![0]).toMatchObject({
            doc: original.doc,
            draftRevision: original.draftRevision,
            rulesHash: original.rulesHash,
            conflictReviewToken: review.token,
            conflictConfirmed: true,
        });
        expect(mocks.requestAiSchedule.mock.calls[1]![0].idempotencyKey).not.toBe(original.idempotencyKey);
        await waitFor(() => expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['D', 'E', 'O']));
    });

    it('toggles a non-empty preparation cell between fixed and unfixed', async () => {
        const user = userEvent.setup();

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'});

        expect(useShiftEditorStore.getState().doc.fixedCells['10|2026-07-03']).toBeUndefined();

        await user.click(screen.getByTestId('cell-2'));
        expect(useShiftEditorStore.getState().doc.fixedCells['10|2026-07-03']).toBe(true);

        await user.click(screen.getByTestId('cell-2'));
        expect(useShiftEditorStore.getState().doc.fixedCells['10|2026-07-03']).toBeUndefined();
    });

    it.each([false, true])('allows reviewing protection but only generates when editable cells remain (blank: %s)', async (hasBlank) => {
        const doc = makeDoc();

        seedEditor({
            ...doc,
            fixedCells: {...doc.fixedCells, '10|2026-07-03': true},
            rows: doc.rows.map((row) => ({...row, cells: hasBlank ? ['D', 'E', null] : row.cells})),
        });

        const user = userEvent.setup();

        render(<AiAutofill />);

        const entry = screen.getByRole('button', {name: 'auto fill'});

        if (hasBlank) {
            expect(entry).toBeEnabled();
            await user.click(entry);
            expect(await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'})).toBeVisible();
            expect(screen.getByRole('button', {name: 'aiAdjust.autofill'})).toBeEnabled();
        } else {
            expect(entry).toBeEnabled();
            await user.click(entry);
            expect(await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'})).toBeVisible();
            expect(screen.getByRole('button', {name: 'aiAdjust.autofill'})).toBeDisabled();
        }

        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
    });

    it('fixes every editable filled shift from the preparation chat at once', async () => {
        const user = userEvent.setup();

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'});

        expect(screen.queryByRole('button', {name: 'aiAdjust.undo'})).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', {name: 'aiAdjust.preparation.fixAll'}));

        expect(useShiftEditorStore.getState().doc.fixedCells).toEqual({
            '10|2026-07-01': true,
            '10|2026-07-03': true,
        });
        expect(useShiftEditorStore.getState().doc.requestCells).toEqual({'10|2026-07-02': true});
        expect(screen.queryByRole('button', {name: 'aiAdjust.preparation.fixAll'})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'aiAdjust.autofill'})).toBeDisabled();
        await user.click(screen.getByRole('button', {name: 'aiAdjust.autofill'}));
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
        expect(screen.queryByText('aiAdjust.preparation.fixAll')).not.toBeInTheDocument();
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();

        const undo = screen.getByRole('button', {name: 'aiAdjust.undo'});

        expect(undo).toHaveClass('bg-transparent');
        expect(undo.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
        await user.click(undo);
        expect(useShiftEditorStore.getState().doc.fixedCells).toEqual({'10|2026-07-01': true});
        expect(useShiftEditorStore.getState().doc.requestCells).toEqual({'10|2026-07-02': true});
        expect(screen.queryByRole('button', {name: 'aiAdjust.undo'})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'aiAdjust.preparation.fill'})).toBeEnabled();
        expect(screen.getByRole('button', {name: 'aiAdjust.preparation.fixAll'})).toBeEnabled();
        await user.click(screen.getByRole('button', {name: 'redo'}));
        expect(screen.getByRole('button', {name: 'aiAdjust.undo'})).toBeEnabled();
        expect(screen.getByRole('button', {name: 'aiAdjust.autofill'})).toBeDisabled();
        await user.click(screen.getByRole('button', {name: 'aiAdjust.autofill'}));
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
        await user.click(screen.getByTestId('cell-2'));
        expect(screen.queryByRole('button', {name: 'aiAdjust.undo'})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'aiAdjust.preparation.fill'})).toBeEnabled();
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
    });

    it('opens the toolbar and calendar in the fixed-shift spotlight', async () => {
        const user = userEvent.setup();

        render(<AiAutofill />);
        vi.spyOn(screen.getByTestId('preparation-tools'), 'getBoundingClientRect').mockReturnValue(new DOMRect(80, 40, 600, 84));
        vi.spyOn(document.querySelector('.ai-autofill-preparation-calendar')!, 'getBoundingClientRect').mockReturnValue(
            new DOMRect(80, 160, 600, 350),
        );
        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await waitFor(() =>
            expect(document.querySelector('[data-spotlight-blocker]')).toHaveStyle({
                top: '32px',
                left: '72px',
                height: '486px',
                width: '616px',
            }),
        );
        expect(document.querySelector('[data-spotlight-blocker]')).not.toHaveClass('pointer-events-auto');
    });

    it('restores bulk-fixed shifts when the preparation chat is canceled', async () => {
        const user = userEvent.setup();

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'});
        await user.click(screen.getByRole('button', {name: 'aiAdjust.preparation.fixAll'}));
        await user.click(screen.getByRole('button', {name: 'aiAdjust.close'}));
        await user.click(screen.getByRole('button', {name: 'aiAdjust.preparation.cancelSelection'}));

        await waitFor(() =>
            expect(screen.queryByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'})).not.toBeInTheDocument(),
        );
        expect(useShiftEditorStore.getState().doc.fixedCells).toEqual({'10|2026-07-01': true});
    });

    it('keeps deliberate fixed choices when leaving the page', async () => {
        const user = userEvent.setup();
        const view = render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await user.click(screen.getByRole('button', {name: 'aiAdjust.preparation.fixAll'}));
        expect(useShiftEditorStore.getState().doc.fixedCells['10|2026-07-03']).toBe(true);
        view.unmount();
        expect(useShiftEditorStore.getState().doc.fixedCells['10|2026-07-03']).toBe(true);
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
    });

    it('does not change a requested shift when it is clicked in the preparation chat', async () => {
        const user = userEvent.setup();

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'});

        await user.click(screen.getByTestId('cell-1'));

        expect(useShiftEditorStore.getState().doc.fixedCells['10|2026-07-02']).toBeUndefined();
        expect(useShiftEditorStore.getState().doc.requestCells['10|2026-07-02']).toBe(true);
    });

    it('returns to editing without requesting AI when the initial decision is canceled', async () => {
        const user = userEvent.setup();

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'});

        await user.click(screen.getByTestId('cell-2'));
        expect(useShiftEditorStore.getState().doc.fixedCells['10|2026-07-03']).toBe(true);

        await user.click(screen.getByRole('button', {name: 'aiAdjust.close'}));
        await user.click(screen.getByRole('button', {name: 'aiAdjust.preparation.cancelSelection'}));

        await waitFor(() =>
            expect(screen.queryByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'})).not.toBeInTheDocument(),
        );
        expect(mocks.requestAiSchedule).not.toHaveBeenCalled();
        expect(screen.getByTestId('cell-2')).toHaveTextContent('N');
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['D', 'E', 'N']);
        expect(useShiftEditorStore.getState().doc.fixedCells['10|2026-07-03']).toBeUndefined();
    });

    it('keeps the editable cells visually blank while AI generation is running after the dialog action', async () => {
        const user = userEvent.setup();

        let resolveRequest: ((value: unknown) => void) | undefined;

        mocks.requestAiSchedule.mockImplementation(
            () =>
                new Promise((resolve) => {
                    resolveRequest = resolve;
                }),
        );

        render(<AiAutofill />);

        await user.click(screen.getByRole('button', {name: 'auto fill'}));
        await screen.findByRole('region', {name: 'page.makeShift.aiRefill.prefillDecision.title'});

        await user.click(screen.getByRole('button', {name: 'aiAdjust.preparation.fill'}));

        await waitFor(() => expect(mocks.requestAiSchedule).toHaveBeenCalledTimes(1));
        expect(screen.getByTestId('ai-loading-overlay')).toBeInTheDocument();
        expect(screen.getByTestId('cell-0')).toHaveTextContent('D');
        expect(screen.getByTestId('cell-1')).toHaveTextContent('E');
        expect(screen.getByTestId('cell-2')).toHaveTextContent('');

        await act(async () => {
            resolveRequest?.({
                ok: true,
                response: {
                    operationType: 'GENERATE',
                    draftRevision: useShiftEditorStore.getState().draftRevision,
                    resultType: 'PATCH',
                    changedCells: [],
                    validation: {
                        draftRevision: useShiftEditorStore.getState().draftRevision,
                        rulesHash: 'sha256:test',
                        summary: {valid: true, hardCount: 0, softCount: 0, totalCount: 0},
                        violations: [],
                    },
                    unmetInstructions: [],
                    sameAsPrevious: false,
                },
                validation: {
                    draftRevision: useShiftEditorStore.getState().draftRevision,
                    rulesHash: 'sha256:test',
                    summary: {valid: true, hardCount: 0, softCount: 0, totalCount: 0},
                    violations: [],
                },
            });
        });
    });
});
