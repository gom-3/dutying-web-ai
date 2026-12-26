vi.mock('../../../../model/monthly-rest-requirement', () => ({loadMonthlyRestRequirement: vi.fn().mockResolvedValue(undefined)}));
vi.mock('../ai-conversation-image', () => ({
    AiConversationImage: ({onOpen, disabled}: {onOpen: (trigger: HTMLButtonElement) => void; disabled?: boolean}) => (
        <button
            type="button"
            data-testid="conversation-result-preview"
            disabled={disabled}
            onClick={(event) => onOpen(event.currentTarget)}
        >
            근무표 살펴보기
        </button>
    ),
}));
import {webcrypto} from 'node:crypto';
import type {ComponentProps, Ref} from 'react';
import toast from 'react-hot-toast';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {TShift} from '@/entities/shift';
import useAuthStore from '@/features/auth/model/store';
import type * as ShiftEditorModule from '@/features/shift-editor';
import {useShiftEditorStore} from '@/features/shift-editor/model/store';
import i18n from '@/i18n';
import {adminAxiosInstance} from '@/shared/api/client';
import type * as WardApiModule from '@/shared/api/ward';
import {act, fireEvent, render, screen, userEvent, waitFor, within} from '@/shared/util/test-utils';
import {
    response as intentResponse,
    outcome as intentOutcome,
    candidate as intentCandidate,
} from '../../../../model/__tests__/fixtures/intent-first';
import type * as ConversationApiModule from '../../../../model/schedule-conversation-api';
import type {
    TConversationDetail,
    TConversationOperation,
    TConversationTurn,
    TResultVersion,
} from '../../../../model/schedule-conversation-api';
import AiConversationSidebar from '../ai-conversation-sidebar';

const mocks = vi.hoisted(() => ({
    list: vi.fn(),
    create: vi.fn(),
    detail: vi.fn(),
    sync: vi.fn(),
    operation: vi.fn(),
    interpret: vi.fn(),
    execute: vi.fn(),
    cancelOperation: vi.fn(),
    version: vi.fn(),
    branch: vi.fn(),
    startSegment: vi.fn(),
    preferences: vi.fn(),
    savePreference: vi.fn(),
    replacePreference: vi.fn(),
    deletePreference: vi.fn(),
    applyAdjustedDoc: vi.fn(),
    clearScheduleValidationFromApi: vi.fn(),
    setScheduleValidationFromApi: vi.fn(),
    confirm: vi.fn(),
    confirmPlan: vi.fn(),
    refreshPlan: vi.fn(),
    selectConditions: vi.fn(),
    changeModalities: vi.fn(),
    report: vi.fn(),
    reportClientFailure: vi.fn(),
    getShiftConstraintRules: vi.fn(),
    applyConstraints: vi.fn(),
    getScheduleMonthRequests: vi.fn(),
    updateScheduleMonthRequest: vi.fn(),
    draftRowOrder: [] as {shiftNurseId: number; displayOrder: number; priority?: number; divisionNum: number}[],
    draftFixed: false,
    draftShiftTypeId: 4,
    readDraftFromEditor: false,
}));

vi.mock('../../constraints', async () => {
    const {useEffect, useImperativeHandle, useState} = await import('react');

    return {
        Constraints: ({
            editorRef,
            onEditorStateChange,
            onApplied,
            disabled,
            wardId,
            shiftTeamId,
            year,
            month,
        }: {
            editorRef?: Ref<{apply: () => Promise<boolean>}>;
            onEditorStateChange?: (state: {dirty: boolean; saving: boolean; ready: boolean; count: number}) => void;
            onApplied?: () => Promise<void> | void;
            disabled?: boolean;
            wardId: number;
            shiftTeamId: number;
            year: number;
            month: number;
        }) => {
            const [dirty, setDirty] = useState(false);
            const [saving, setSaving] = useState(false);

            useEffect(() => {
                onEditorStateChange?.({dirty, saving, ready: true, count: 1});
            }, [dirty, saving, onEditorStateChange]);
            useImperativeHandle(
                editorRef,
                () => ({
                    apply: async () => {
                        setSaving(true);

                        try {
                            if (!(await mocks.applyConstraints())) return false;

                            await onApplied?.();
                            setDirty(false);

                            return true;
                        } catch {
                            return false;
                        } finally {
                            setSaving(false);
                        }
                    },
                }),
                [onApplied],
            );

            return (
                <section aria-label="테스트 제약조건 편집기" data-context={`${wardId}:${shiftTeamId}:${year}-${month}`}>
                    <button type="button" disabled={disabled} onClick={() => setDirty(true)}>
                        제약조건 수정
                    </button>
                </section>
            );
        },
    };
});

vi.mock('@/shared/api/ward', async (original) => {
    const actual = await original<typeof WardApiModule>();

    return {
        ...actual,
        default: {
            ...actual.default,
            getShiftConstraintRules: mocks.getShiftConstraintRules,
            getScheduleMonthRequests: mocks.getScheduleMonthRequests,
            updateScheduleMonthRequest: mocks.updateScheduleMonthRequest,
        },
    };
});
vi.mock('../../../../model/schedule-client-failure', () => ({reportScheduleClientFailure: mocks.reportClientFailure}));
vi.mock('../../../../model/schedule-conversation-api', async (original) => ({
    ...(await original<typeof ConversationApiModule>()),
    conversationApi: () => mocks,
}));
vi.mock('@/features/shift-editor', async (original) => ({
    ...(await original<typeof ShiftEditorModule>()),
    useShiftEditorCommands: () => ({
        applyAdjustedDoc: mocks.applyAdjustedDoc,
        restoreSnapshotDoc: mocks.applyAdjustedDoc,
        clearScheduleValidationFromApi: mocks.clearScheduleValidationFromApi,
        setScheduleValidationFromApi: mocks.setScheduleValidationFromApi,
    }),
}));
vi.mock('@/features/shift-editor/model/schedule-authoring', () => ({
    buildAutofillDTO: ({doc}: {doc: {rows: {cells: (string | null)[]}[]}}) => ({
        year: 2026,
        month: 11,
        cells: [
            {
                shiftNurseId: 1,
                date: '2026-11-01',
                wardShiftTypeId: mocks.readDraftFromEditor && doc.rows[0]?.cells[0] === 'D' ? 1 : mocks.draftShiftTypeId,
                fixed: mocks.draftFixed,
            },
        ],
        rowOrder: mocks.draftRowOrder,
        carryOverCells: [],
    }),
}));

const cell = {shiftNurseId: 1, date: '2026-11-01', wardShiftTypeId: 4, shiftCode: 'O', fixed: false};
const source: TResultVersion = {
    versionId: 'source:1',
    parentVersionId: null,
    year: 2026,
    month: 11,
    cells: [cell],
    rowOrder: [],
    carryOverCells: [],
    constraintsJson: '{}',
    inputDigest: 'a',
    createdAt: '2026-10-03T10:00:00',
};
const operation: TConversationOperation = {
    operationId: 'operation:1',
    sequence: 1,
    operationType: 'GENERATE',
    fillPolicy: 'EMPTY_ONLY',
    sourceVersionId: source.versionId,
    resultVersionId: 'result:1',
    interpretationId: null,
    baseRevision: 0,
    executionStatus: 'SUCCEEDED',
    applyStatus: 'APPLIED',
    failureReason: null,
    result: null,
    createdAt: '2026-10-03T10:00:00',
};
const successfulResult: NonNullable<TConversationOperation['result']> = {
    operationType: 'GENERATE',
    applicable: true,
    draftRevision: 0,
    resultType: 'PATCH',
    changedCells: [cell],
    unmetInstructions: [],
    sameAsPrevious: false,
    validation: {draftRevision: 0, rulesHash: 'rules:1', summary: {valid: true, hardCount: 0, softCount: 0, totalCount: 0}, violations: []},
};
const expectNoLocalApplicationClaim = () => {
    expect(screen.queryByText(/만들 당시의 결과예요/)).not.toBeInTheDocument();
    expect(screen.getByRole('complementary')).not.toHaveTextContent('현재 근무표를 확인한 뒤 확정해 주세요.');
    expect(screen.getByRole('complementary')).not.toHaveTextContent(/현재 (표|근무표)에 (반영|적용)(했|됐|되었)/);
};

let current: TConversationDetail;

const startFreshSection = () => {
    const sequence = Math.max(0, ...current.turns.map((turn) => turn.sequence), ...current.operations.map((op) => op.sequence)) + 1;

    current = {
        ...current,
        conversation: {...current.conversation, revision: current.conversation.revision + 1, latestInterpretationId: null},
        conversationState: current.conversationState
            ? {
                  ...current.conversationState,
                  version: current.conversationState.version + 1,
                  sourceVersionId: current.draft.versionId,
                  contextHash: null,
                  expiresAt: null,
                  conditions: [],
                  pendingQuestion: null,
              }
            : current.conversationState,
        turns: [
            ...current.turns,
            {
                eventId: Math.max(0, ...current.turns.map((turn) => turn.eventId)) + 1,
                sequence,
                actor: 'SYSTEM',
                type: 'SEGMENT_START',
                text: 'CURRENT_DRAFT',
                interpretationId: null,
                interpretation: null,
                baseRevision: current.conversation.revision + 1,
                contextHash: null,
                createdAt: source.createdAt,
            },
        ],
    };

    return current;
};
const sidebarElement = (overrides: Partial<ComponentProps<typeof AiConversationSidebar>> = {}) => (
    <AiConversationSidebar
        open
        onClose={vi.fn()}
        wardId={1}
        teamId={2}
        year={2026}
        month={11}
        shift={
            {
                lastDays: [],
                days: [{day: 1, dayType: 'workday'}],
                wardShiftTypes: [
                    {
                        wardShiftTypeId: 1,
                        shortName: 'D',
                        name: 'Day',
                        color: '#44c4b0',
                        isDefault: true,
                        isOff: false,
                        isCounted: true,
                        startTime: '07:00',
                        endTime: '15:00',
                        classification: 'DAY',
                    },
                    {
                        wardShiftTypeId: 4,
                        shortName: 'O',
                        name: 'Off',
                        color: '#455a7a',
                        isDefault: true,
                        isOff: true,
                        isCounted: true,
                        startTime: '',
                        endTime: '',
                        classification: 'OFF',
                    },
                ],
                divisionShiftNurses: [
                    [
                        {
                            shiftNurse: {
                                shiftNurseId: 1,
                                name: '김 간호사',
                                nurseId: 1,
                                isWorker: true,
                                divisionNum: 0,
                                priority: 0,
                                carried: 0,
                            },
                            lastWardShiftList: [],
                            lastWardReqShiftList: [],
                            wardShiftList: [4],
                            wardReqShiftList: [null],
                        },
                    ],
                ],
            } as TShift
        }
        adjustEnabled
        generationRequest={0}
        rebuildRequest={0}
        onApplied={vi.fn()}
        {...overrides}
    />
);
const renderSidebar = (overrides: Partial<ComponentProps<typeof AiConversationSidebar>> = {}) => render(sidebarElement(overrides));
const selectScheduleChanges = async () =>
    userEvent.click(await screen.findByRole('button', {name: '지금 근무표에서 바꾸고 싶은 부분이 있어요'}));
const openPreviousChanges = async () => {
    const name = i18n.t('aiConversationSidebar.authoring.previousChanges');

    await userEvent.click(await screen.findByRole('button', {name}));

    return screen.findByRole('dialog', {name});
};

beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    vi.stubGlobal('crypto', webcrypto);
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({matches: false}));
    useAuthStore.setState({
        accountId: 4,
        accessToken: null,
        accountMe: {
            accountId: 4,
            nurseId: null,
            wardId: 1,
            shiftTeamId: 2,
            email: '',
            name: '합성 계정',
            profileImgUrl: '',
            isManager: true,
            status: 'LINKED',
        },
    });
    mocks.report.mockReset().mockResolvedValue({incidentId: 'accepted:1'});
    mocks.getShiftConstraintRules.mockReset().mockResolvedValue({schemaVersion: 1, wardId: 1, shiftTeamId: 2, rules: []});
    mocks.getScheduleMonthRequests.mockReset().mockResolvedValue({year: 2026, month: 11, requests: []});
    mocks.updateScheduleMonthRequest.mockReset();
    mocks.applyConstraints.mockReset().mockResolvedValue(true);
    mocks.draftRowOrder = [];
    mocks.draftFixed = false;
    mocks.draftShiftTypeId = 4;
    mocks.readDraftFromEditor = false;
    sessionStorage.clear();
    current = {
        contextHash: 'rules:1',
        activeConditionLabels: [],
        conversation: {
            conversationId: 1,
            year: 2026,
            month: 11,
            revision: 0,
            currentVersionId: source.versionId,
            latestInterpretationId: null,
            createdAt: source.createdAt,
        },
        draft: source,
        turns: [],
        operations: [operation],
    };
    useShiftEditorStore.getState().reset();
    useShiftEditorStore.getState().setDoc({
        columns: ['2026-11-01'],
        rows: [{workerId: '1', cells: ['O']}],
        workerMeta: {'1': {name: '김 간호사', nurseId: 1}},
        fixedCells: {},
        requestCells: {},
    });
    mocks.list.mockResolvedValue([current.conversation]);
    mocks.detail.mockImplementation(async () => current);
    mocks.operation.mockImplementation(async (id: string) => current.operations.find((op) => op.operationId === id));
    mocks.preferences.mockResolvedValue([]);
    mocks.version.mockResolvedValue({...source, versionId: 'result:1', cells: [{...cell, wardShiftTypeId: 1, shiftCode: 'D'}]});
    mocks.execute.mockResolvedValue({...operation, executionStatus: 'FAILED', resultVersionId: null});
});
afterEach(() => {
    act(() => toast.remove());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    useAuthStore.getState().resetState();
    vi.clearAllTimers();
});

describe('persistent schedule sidebar', () => {
    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])(
        'keeps normal chat entry in %s despite a cached Korean plan restriction',
        async (language) => {
            current.operations = [];
            await i18n.changeLanguage(language);
            renderSidebar({chatAdjustmentAllowed: false});

            const modify = await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.entry.modify')});

            expect(modify).toBeEnabled();
            await userEvent.click(modify);
            expect(await screen.findByRole('textbox')).toBeEnabled();
            expect(screen.queryByRole('note')).not.toBeInTheDocument();
            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );

    it('restores the current chat draft when switching from Korean billing to a free language', async () => {
        current.operations = [];
        renderSidebar({chatAdjustmentAllowed: false});
        expect(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.entry.modify')})).toBeEnabled();
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        await act(async () => void (await i18n.changeLanguage('en')));
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.entry.modify')}));

        const input = await screen.findByRole('textbox');

        await userEvent.type(input, 'Move the night shift');
        expect(input).toHaveValue('Move the night shift');
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('offers an upgrade only after choosing restricted adjustment without interpreting or executing it', async () => {
        current.operations = [];

        const prepare = vi.fn();

        renderSidebar({chatAdjustmentAllowed: false, onPrepareGeneration: prepare});

        const modify = await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.entry.modify')});

        expect(modify).toBeEnabled();
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        await userEvent.click(modify);
        expect(await screen.findByRole('note')).toHaveTextContent('현재 요금제에서는 채팅으로 AI 조절을 사용할 수 없어요.');
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(prepare).not.toHaveBeenCalled();
        // Declining the upgrade must leave the separate generation choice usable.
        expect(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.entry.regenerate')})).toBeEnabled();
    });

    it('hides an unsent adjustment when an administrator disables chat access', async () => {
        current.operations = [];

        const view = renderSidebar();

        await selectScheduleChanges();
        await userEvent.type(await screen.findByRole('textbox'), '휴무를 고르게 맞춰줘');
        view.rerender(sidebarElement({chatAdjustmentAllowed: false}));
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('keeps initial generation preparation available without chat access', async () => {
        const prepare = vi.fn();
        const doc = useShiftEditorStore.getState().doc;

        current.operations = [];
        useShiftEditorStore.getState().setDoc({...doc, rows: [{...doc.rows[0], cells: [null]}]});
        renderSidebar({chatAdjustmentAllowed: false, onPrepareGeneration: prepare});

        const generate = await screen.findByRole('button', {name: i18n.t('aiAdjust.chat.regenerate')});

        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        await userEvent.click(generate);
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        expect(prepare).toHaveBeenCalledOnce();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('does not promote Plus while initial generation is loading or ready', async () => {
        let resolveList!: (value: TConversationDetail['conversation'][]) => void;

        current.operations = [];

        const doc = useShiftEditorStore.getState().doc;

        useShiftEditorStore.getState().setDoc({...doc, rows: [{...doc.rows[0], cells: [null]}]});
        mocks.list.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    resolveList = resolve;
                }),
        );
        renderSidebar({chatAdjustmentAllowed: false});
        expect(await screen.findByText(i18n.t('aiConversationSidebar.loadingConversation'))).toBeVisible();
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        await act(async () => resolveList([current.conversation]));
        expect(await screen.findByRole('button', {name: i18n.t('aiAdjust.chat.regenerate')})).toBeEnabled();
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it.each(['list', 'create', 'detail'] as const)('keeps %s boot failures retryable without a Free chat upsell', async (stage) => {
        current.operations = [];

        if (stage === 'create') mocks.list.mockResolvedValueOnce([]);

        mocks[stage].mockRejectedValueOnce(new Error('offline'));
        renderSidebar({chatAdjustmentAllowed: false});

        expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('aiConversationSidebar.conversationLoadFailed'));
        expect(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.reloadConversation')})).toBeEnabled();
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        expect(screen.queryByText('3개월 무료로 계속하기')).not.toBeInTheDocument();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('does not treat an allowance code from boot loading as a confirmed generation rejection', async () => {
        mocks.list.mockRejectedValueOnce({code: 403, serverCode: 'AI_QUOTA_EXHAUSTED'});
        renderSidebar({chatAdjustmentAllowed: false});

        expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('aiConversationSidebar.conversationLoadFailed'));
        expect(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.reloadConversation')})).toBeEnabled();
        expect(screen.queryByText(i18n.t('aiAdjust.failure.quota'))).not.toBeInTheDocument();
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('preserves a confirmed generation quota denial when chat adjustment is restricted', async () => {
        current.operations = [];
        mocks.execute.mockRejectedValueOnce({code: 409, serverCode: 'AI_QUOTA_EXHAUSTED'});
        renderSidebar({chatAdjustmentAllowed: false, generationRequest: 1});

        const alert = await screen.findByRole('alert');

        for (const line of i18n.t('aiAdjust.failure.quota').split('\n')) expect(alert).toHaveTextContent(line);

        expect(screen.queryByText(i18n.t('aiConversationSidebar.conversationLoadFailed'))).not.toBeInTheDocument();
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        expect(mocks.execute).toHaveBeenCalledOnce();
        expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({operationType: 'GENERATE'});
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it('keeps a generic request failure visible instead of replacing it with a plan upgrade', async () => {
        current.operations = [];
        mocks.interpret.mockRejectedValueOnce({code: 502});

        const view = renderSidebar();

        await selectScheduleChanges();
        await userEvent.type(await screen.findByRole('textbox'), '휴무를 고르게 맞춰줘');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));

        const alert = await screen.findByRole('alert');
        const message = i18n.t('aiAdjust.failed').replace(/\s/g, '');

        expect(alert.textContent?.replace(/\s/g, '')).toContain(message);
        view.rerender(sidebarElement({chatAdjustmentAllowed: false}));
        expect(screen.getByRole('alert').textContent?.replace(/\s/g, '')).toContain(message);
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        expect(mocks.interpret).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('answers a standalone failure question without scheduling when no failure is recorded', async () => {
        current.operations = [];
        renderSidebar();

        await selectScheduleChanges();

        const input = await screen.findByRole('textbox');

        await userEvent.type(input, '왜 실패했어?');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));

        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(await screen.findByText(i18n.t('aiAdjust.preparation.failureEvidenceUnavailable'))).toBeVisible();
        expect(input).toHaveValue('');
    });

    it('sends a compound failure question and scheduling request for interpretation', async () => {
        current.operations = [];
        mocks.interpret.mockResolvedValueOnce({interpretationId: 'compound:1'});
        renderSidebar();

        await selectScheduleChanges();

        const request = '왜 실패했어? 휴무를 고르게 맞춰줘';

        await userEvent.type(await screen.findByRole('textbox'), request);
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));

        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret).toHaveBeenCalledWith(1, expect.objectContaining({text: request}));
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('accepts a new ordinary request after the previous adjustment clears its interpretation ID', async () => {
        const firstText = '합성간호사 5일 E 빼줘';
        const nextText = '다른합성간호사 E 근무 줄여줘';

        mocks.interpret.mockImplementationOnce(async (_id, request) => {
            const raw: TConversationTurn = {
                eventId: 1,
                sequence: 2,
                actor: 'USER',
                type: 'MESSAGE',
                text: request.text,
                interpretationId: null,
                interpretation: null,
                baseRevision: 0,
                contextHash: null,
                createdAt: source.createdAt,
            };
            const result = {
                ...raw,
                eventId: 2,
                sequence: 3,
                actor: 'ASSISTANT',
                type: 'INTERPRETATION',
                text: null,
                interpretationId: 'completed:1',
            };

            current = {
                ...current,
                turns: [raw, result],
                conversation: {...current.conversation, revision: 1, latestInterpretationId: null},
                operations: [
                    ...current.operations,
                    {...operation, operationId: 'adjust:1', sequence: 4, operationType: 'ADJUST', interpretationId: 'completed:1'},
                ],
            };

            return result;
        });
        mocks.interpret.mockResolvedValueOnce({interpretationId: 'next:1'});
        renderSidebar();
        await screen.findByRole('textbox');
        await userEvent.type(screen.getByRole('textbox'), firstText);
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
        expect(screen.getAllByText(firstText)).toHaveLength(1);
        await userEvent.type(screen.getByRole('textbox'), nextText);
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledTimes(2));
        expect(mocks.interpret.mock.calls[1]![1]).toMatchObject({text: nextText, expectedRevision: 1});
        expect(mocks.interpret.mock.calls[1]![1]).not.toHaveProperty('previousInterpretationId');
        expect(mocks.interpret.mock.calls[1]![1]).not.toHaveProperty('change');
        expect(mocks.reportClientFailure).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('replays an interpretation once with the refreshed revision after the production stale-draft response', async () => {
        const request = '연속 근무를 줄여줘';

        mocks.interpret
            .mockImplementationOnce(async () => {
                current = {...current, conversation: {...current.conversation, revision: 1}};
                throw {
                    code: 400,
                    serverCode: 'INVALID_PARAMETER',
                    responseBody: {message: '작업표가 변경되었습니다. 최신 작업표를 불러와 주세요.'},
                };
            })
            .mockResolvedValueOnce({interpretationId: 'retry:1'});
        renderSidebar();

        const textbox = await screen.findByRole('textbox');

        await userEvent.type(textbox, request);
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));

        await waitFor(() => expect(textbox).toHaveValue(''));
        expect(mocks.interpret).toHaveBeenCalledTimes(2);
        expect(mocks.interpret.mock.calls[0][1]).toMatchObject({expectedRevision: 0, text: request});
        expect(mocks.interpret.mock.calls[1][1]).toEqual({...mocks.interpret.mock.calls[0][1], expectedRevision: 1});
        expect(mocks.sync).not.toHaveBeenCalled();
        expect(mocks.reportClientFailure).not.toHaveBeenCalled();
        expect(screen.getAllByText(request)).toHaveLength(1);
    });

    it('loads a server-only edit into the grid and replays the request against that draft', async () => {
        mocks.readDraftFromEditor = true;
        mocks.applyAdjustedDoc.mockImplementationOnce((doc) => useShiftEditorStore.getState().setDoc(doc));
        mocks.interpret
            .mockImplementationOnce(async () => {
                current = {
                    ...current,
                    conversation: {...current.conversation, revision: 1},
                    draft: {...source, cells: [{...cell, wardShiftTypeId: 1, shiftCode: 'D'}]},
                };
                throw {code: 409, serverCode: 'SCHEDULE_STALE_DRAFT_REVISION'};
            })
            .mockResolvedValueOnce({interpretationId: 'retry:1'});

        const onApplied = vi.fn();

        renderSidebar({onApplied});

        const textbox = await screen.findByRole('textbox');

        await userEvent.type(textbox, '연속 근무를 줄여줘');
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));

        await waitFor(() => expect(textbox).toHaveValue(''));
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells[0]).toBe('D');
        expect(mocks.applyAdjustedDoc).toHaveBeenCalledTimes(1);
        expect(onApplied).not.toHaveBeenCalled();
        expect(mocks.interpret).toHaveBeenCalledTimes(2);
        expect(mocks.interpret.mock.calls[1][1]).toMatchObject({expectedRevision: 1});
        expect(mocks.sync).not.toHaveBeenCalled();
    });

    it('preserves and saves local-only edits when draft sync detects a revision conflict', async () => {
        const request = '연속 근무를 줄여줘';

        mocks.sync
            .mockImplementationOnce(async () => {
                current = {...current, conversation: {...current.conversation, revision: 1}};
                throw {code: 409, serverCode: 'SCHEDULE_STALE_DRAFT_REVISION'};
            })
            .mockImplementationOnce(async (_id, draft) => {
                current = {
                    ...current,
                    conversation: {...current.conversation, revision: 2},
                    draft: {...current.draft, cells: draft.cells},
                };

                return current;
            });
        mocks.interpret.mockResolvedValueOnce({interpretationId: 'retry:1'});
        renderSidebar();

        const textbox = await screen.findByRole('textbox');

        await userEvent.type(textbox, request);
        mocks.draftShiftTypeId = 1;
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));

        await waitFor(() => expect(textbox).toHaveValue(''));
        expect(mocks.sync).toHaveBeenCalledTimes(2);
        expect(mocks.sync.mock.calls[1][1]).toEqual({...mocks.sync.mock.calls[0][1], expectedRevision: 1});
        expect(mocks.interpret).toHaveBeenCalledTimes(1);
        expect(mocks.interpret.mock.calls[0][1]).toMatchObject({expectedRevision: 2, text: request});
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it('keeps concurrent server and local edits intact and leaves the request ready for review', async () => {
        const request = '연속 근무를 줄여줘';

        mocks.interpret.mockImplementationOnce(async () => {
            mocks.draftShiftTypeId = 1;
            current = {
                ...current,
                conversation: {...current.conversation, revision: 1},
                draft: {...source, cells: [{...cell, wardShiftTypeId: 2, shiftCode: 'E'}]},
            };
            throw {code: 409, serverCode: 'SCHEDULE_STALE_DRAFT_REVISION'};
        });
        renderSidebar();

        const textbox = await screen.findByRole('textbox');

        await userEvent.type(textbox, request);
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));

        await screen.findByText('수정 내용은 이 화면에 남겨 두었어요.');
        expect(screen.getByRole('button', {name: '저장된 근무표 보기'})).toBeEnabled();
        expect(textbox).toHaveValue(request);
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 450));
        });
        expect(mocks.interpret).toHaveBeenCalledTimes(1);
        expect(mocks.sync).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it('stops after a second definitive revision rejection', async () => {
        const request = '연속 근무를 줄여줘';

        mocks.interpret.mockImplementation(async () => {
            current = {...current, conversation: {...current.conversation, revision: current.conversation.revision + 1}};
            throw {code: 409, serverCode: 'SCHEDULE_STALE_DRAFT_REVISION'};
        });
        renderSidebar();

        const textbox = await screen.findByRole('textbox');

        await userEvent.type(textbox, request);
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));

        await screen.findByText('입력한 요청은 남아 있어요.');
        expect(mocks.interpret).toHaveBeenCalledTimes(2);
        expect(textbox).toHaveValue(request);
        expect(mocks.sync).not.toHaveBeenCalled();
    });

    it('keeps a locally blocked request visible across remount and reports the guard stage', async () => {
        localStorage.setItem(
            'dutying:schedule-chat:v2:account:4:1:2:2026:11:server-transcript',
            JSON.stringify({
                conversationId: 1,
                events: [],
                recoveredFailures: [],
                composer: {previousId: 'pending:old', change: 'ADD'},
            }),
        );
        current.conversation.latestInterpretationId = 'pending:new';

        const request = '합성간호사 E 근무 싫대';
        const before = structuredClone(useShiftEditorStore.getState().doc);
        const first = renderSidebar();

        await screen.findByRole('textbox');
        await userEvent.type(screen.getByRole('textbox'), request);
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        expect(await screen.findByRole('alert')).toHaveTextContent('근무표나 조건이 바뀌었어요.');
        expect(screen.getByText(request, {selector: ':not(textarea)'})).toBeVisible();
        expect(mocks.reportClientFailure).toHaveBeenCalledWith(
            {wardId: 1, teamId: 2, conversationId: 1},
            'GUARD',
            expect.objectContaining({reason: 'staleRequest'}),
            expect.any(String),
        );
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(useShiftEditorStore.getState().doc).toEqual(before);
        first.unmount();
        renderSidebar();
        expect(await screen.findByText(request, {selector: ':not(textarea)'})).toBeVisible();
        expect(screen.getByRole('textbox')).toHaveValue(request);
    });

    it('shows the sent message while interpretation is pending and retains each rejected attempt', async () => {
        let reject!: (cause: unknown) => void;

        mocks.interpret.mockImplementationOnce(
            () =>
                new Promise((_resolve, fail) => {
                    reject = fail;
                }),
        );
        mocks.interpret.mockRejectedValueOnce({code: 502, serverCode: 'SCHEDULE_INTERPRET_UNAVAILABLE'});
        renderSidebar();
        await screen.findByRole('textbox');

        const request = '합성간호사 E를 줄여줘';

        await userEvent.type(screen.getByRole('textbox'), request);
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        expect(await screen.findByText(request, {selector: ':not(textarea)'})).toBeVisible();
        await act(async () => reject({code: 502, serverCode: 'SCHEDULE_INTERPRET_UNAVAILABLE'}));
        await screen.findByRole('alert');
        expect(screen.getByRole('textbox')).toHaveValue(request);
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(screen.getAllByText(request, {selector: ':not(textarea)'})).toHaveLength(2));
        expect(mocks.reportClientFailure).toHaveBeenCalledTimes(2);
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('shows one user bubble when polling finds the saved message before interpretation finishes', async () => {
        const request = '신규간호사 5는 화요일에 D근무를 하게해줘';
        const receipt: TConversationTurn = {
            eventId: 10,
            sequence: 2,
            actor: 'USER',
            type: 'MESSAGE',
            text: request,
            interpretationId: null,
            interpretation: null,
            baseRevision: 0,
            contextHash: null,
            createdAt: source.createdAt,
        };

        let finishInterpretation!: (value: TConversationTurn) => void;

        mocks.interpret.mockImplementationOnce(
            () =>
                new Promise<TConversationTurn>((resolve) => {
                    finishInterpretation = resolve;
                }),
        );

        renderSidebar();
        await userEvent.type(await screen.findByRole('textbox'), request);
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(screen.getAllByText(request, {selector: '[data-conversation-bubble="user"] span'})).toHaveLength(1);

        current = {...current, turns: [receipt]};
        expect(await screen.findByText(request, {selector: '[data-conversation-bubble="user"] p'}, {timeout: 5000})).toBeVisible();
        expect(screen.getAllByText(request, {selector: '[data-conversation-bubble="user"] *'})).toHaveLength(1);

        const status = screen.getByRole('status', {name: i18n.t('aiConversationSidebar.reviewingRequest')});

        expect(status.closest('[data-conversation-bubble="assistant"]')).toBeVisible();
        await act(async () => finishInterpretation(receipt));
        expect(screen.getAllByText(request, {selector: '[data-conversation-bubble="user"] *'})).toHaveLength(1);
        expect(status).not.toBeInTheDocument();
    });

    it('uses the server user message once after a lost interpretation response', async () => {
        const request = '합성간호사 E 근무 조절해줘';

        mocks.interpret.mockImplementationOnce(async () => {
            current = {
                ...current,
                turns: [
                    {
                        eventId: 1,
                        sequence: 2,
                        actor: 'USER',
                        type: 'MESSAGE',
                        text: request,
                        interpretationId: null,
                        interpretation: null,
                        baseRevision: 0,
                        contextHash: null,
                        createdAt: source.createdAt,
                    },
                ],
            };
            throw {code: -1};
        });
        renderSidebar();
        await screen.findByRole('textbox');
        await userEvent.type(screen.getByRole('textbox'), request);
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        await screen.findByRole('alert');
        expect(screen.getAllByText(request, {selector: ':not(textarea)'})).toHaveLength(1);
        expect(mocks.interpret).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it.each(['SCHEDULE_INTERPRET_REJECTED', 'SCHEDULE_INTERPRET_UNAVAILABLE'])(
        'preserves the request and offers editing without rerunning after %s',
        async (serverCode) => {
            const onClose = vi.fn();

            mocks.interpret.mockRejectedValueOnce({serverCode, code: 502, message: 'private upstream response'});
            renderSidebar({onClose});
            await waitFor(() => expect(screen.getByRole('complementary')).toHaveAttribute('data-loading', 'false'));

            const request = '김 선생님 나이트를 줄여줘';

            await userEvent.type(screen.getByRole('textbox'), request);
            await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
            await screen.findByText(i18n.t('aiAutofillUi.interpretFailureTitle'));
            expect(screen.getByRole('textbox')).toHaveValue(request);
            expect(screen.queryByText(/private upstream/)).not.toBeInTheDocument();
            expect(screen.queryByRole('button', {name: i18n.t('aiConversationSidebar.checkExecutionHistory')})).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.reviseUnsentRequest')}));
            expect(screen.getByRole('textbox')).toHaveFocus();
            expect(screen.getByRole('textbox')).toHaveValue(request);
            expect(mocks.interpret).toHaveBeenCalledOnce();
            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );

    it('keeps prompt adjustment in the current schedule without a generation switch or losing unsent text', async () => {
        const prepare = vi.fn();
        const props = {onPrepareGeneration: prepare};
        const view = renderSidebar(props);

        await screen.findByRole('textbox');
        await userEvent.type(screen.getByRole('textbox'), '휴무 일수를 더 공평하게 맞춰줘');
        expect(screen.queryByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.switchToAutofill')})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: i18n.t('aiAdjust.chat.regenerate')})).not.toBeInTheDocument();
        view.rerender(sidebarElement({...props, open: false}));
        view.rerender(sidebarElement(props));
        expect(await screen.findByRole('textbox')).toHaveValue('휴무 일수를 더 공평하게 맞춰줘');
        expect(prepare).not.toHaveBeenCalled();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('keeps conflict evidence and recovery after settings edits, without confirming or executing automatically', async () => {
        const prepare = vi.fn();
        const confirm = vi.fn();
        const review = {
            token: 'synthetic-review-token',
            expiresAt: '2099-01-01T00:00:00Z',
            explanation: '야간 필요 인원과 월 야간 횟수 조건이 맞지 않아요.',
            violations: [
                {
                    violationId: 'v1',
                    ruleId: 9,
                    templateCode: 'SHIFT_COUNT_PER_PERIOD',
                    severity: 'HARD' as const,
                    message: '합성 간호사 야간 횟수',
                    messageArgs: {operator: 'MAX', expected: 2, actual: 4},
                    affectedCells: [],
                    fixable: true,
                },
            ],
        };

        current.operations = [
            {
                ...operation,
                executionStatus: 'FAILED',
                applyStatus: 'NOT_APPLIED',
                resultVersionId: null,
                result: {
                    ...successfulResult,
                    applicable: false,
                    changedCells: [],
                    engineResult: {status: 'CONFLICT_REVIEW'},
                    conflictReview: review,
                },
            },
        ];

        const props = {
            onPrepareGeneration: prepare,
            generationFillPolicy: 'REBUILD_UNLOCKED' as const,
            resultActions: {canConfirm: true, onConfirm: confirm},
        };
        const sidebar = renderSidebar(props);

        expect(await screen.findByText(review.explanation)).toBeVisible();
        expect(screen.getByText('설정한 횟수: 최대 2회 / 배정된 횟수: 4회')).toBeVisible();
        expect(screen.queryByRole('button', {name: i18n.t('aiAdjust.chat.confirmSchedule')})).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAutofillUi.conflictReview.editSettings')}));
        await userEvent.click(await screen.findByRole('button', {name: '제약조건 수정'}));
        await userEvent.click(screen.getByRole('button', {name: '변경사항 반영'}));
        await waitFor(() => expect(screen.queryByRole('dialog', {name: '근무 조건'})).not.toBeInTheDocument());
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(prepare).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.executionFailure.retryConditions')}));
        expect(prepare).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(confirm).not.toHaveBeenCalled();
        // The page finishes its existing preparation before requesting a fresh run.
        mocks.sync.mockImplementation(async () => current);
        sidebar.rerender(sidebarElement({...props, generationRequest: 1}));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]![1]).toMatchObject({operationType: 'GENERATE', fillPolicy: 'REBUILD_UNLOCKED'});
        expect(mocks.execute.mock.calls[0]![1]).not.toHaveProperty('conflictReviewToken');
    });

    it('shares the roster opt-out between adjustment and generation without saved knobs', async () => {
        useShiftEditorStore.getState().setIntentFirstAuthoringEnabled(true);
        const shift = {...sidebarElement().props.shift, previousConfirmedSnapshotId: 321} as TShift;
        const sidebar = renderSidebar({shift});
        const toggle = await screen.findByRole('checkbox', {name: i18n.t('aiConversationSidebar.autoRosterReference')});

        expect(toggle).toBeChecked();
        await userEvent.click(toggle);
        expect(toggle).not.toBeChecked();
        sidebar.rerender(sidebarElement({shift, preparation: <span>준비</span>}));
        expect(await screen.findByRole('combobox', {name: i18n.t('aiConversationSidebar.rosterReference')})).toHaveValue('skip');
    });

    it.each(['auto', 'previous', 'skip'])('sends only the selected reference mode on generation (%s)', async (mode) => {
        useShiftEditorStore.getState().setIntentFirstAuthoringEnabled(true);
        current.operations = [];

        const shift = {...sidebarElement().props.shift, previousConfirmedSnapshotId: 321} as TShift;
        const sidebar = renderSidebar({shift, preparation: <span>준비</span>});
        const picker = await screen.findByRole('combobox', {name: i18n.t('aiConversationSidebar.rosterReference')});

        expect(picker).toHaveValue('auto');
        expect(screen.getByText(i18n.t('aiConversationSidebar.previousRosterPreferenceDetails'))).toHaveAttribute(
            'id',
            picker.getAttribute('aria-describedby'),
        );
        await waitFor(() => expect(picker).toBeEnabled());
        fireEvent.change(screen.getByRole('combobox', {name: i18n.t('aiConversationSidebar.rosterReference')}), {target: {value: mode}});
        expect(screen.getByRole('combobox', {name: i18n.t('aiConversationSidebar.rosterReference')})).toHaveValue(mode);
        mocks.sync.mockImplementation(async () => current);
        sidebar.rerender(sidebarElement({shift, generationRequest: 1}));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());

        const request = mocks.execute.mock.calls[0]![1];

        expect(request.referenceSnapshotId).toBe(mode === 'previous' ? 321 : undefined);
        expect(request.ignoreTeamPreferences).toBe(mode === 'skip' ? true : undefined);
    });

    it('answers a question about the last failed execution without sending another schedule request', async () => {
        current.operations = [{...operation, executionStatus: 'FAILED', resultVersionId: null, failureReason: 'AI_QUOTA_EXHAUSTED'}];
        renderSidebar();

        const input = await screen.findByRole('textbox');

        await userEvent.type(input, '왜 근무표가 수정이 안되었는지 알려줘');
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        await waitFor(() => expect(input).toHaveValue(''));
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('keeps confirmation hidden after a conflict is dismissed to change the request', async () => {
        current.operations = [
            {
                ...operation,
                executionStatus: 'FAILED',
                applyStatus: 'NOT_APPLIED',
                resultVersionId: null,
                result: {
                    ...successfulResult,
                    applicable: false,
                    changedCells: [],
                    engineResult: {status: 'CONFLICT_REVIEW'},
                    conflictReview: {token: 'synthetic', expiresAt: '2000-01-01T00:00:00Z', violations: []},
                },
            },
        ];
        renderSidebar({resultActions: {canConfirm: true, onConfirm: vi.fn()}});
        expect(await screen.findAllByText(i18n.t('aiAdjust.executionFailure.conflictDetailsMissing').split('\n')[0])).not.toHaveLength(0);
        expect(screen.getByRole('button', {name: i18n.t('aiAutofillUi.conflictReview.proceed')})).toBeDisabled();
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAutofillUi.conflictReview.revise')}));
        expect(await screen.findByRole('textbox')).toHaveFocus();
        expect(screen.queryByRole('button', {name: i18n.t('aiAdjust.chat.confirmSchedule')})).not.toBeInTheDocument();
        await userEvent.type(screen.getByRole('textbox'), '야간은 최대 4회로 바꿔 주세요');
        expect(screen.getByRole('textbox')).toHaveValue('야간은 최대 4회로 바꿔 주세요');
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('opens personal rest conflict settings in the same sidebar and refreshes the condition context without executing', async () => {
        const get = vi.spyOn(adminAxiosInstance, 'get');
        const put = vi.spyOn(adminAxiosInstance, 'put');

        mocks.applyConstraints.mockImplementationOnce(async () => {
            current = {...current, contextHash: 'rest:updated'};

            return true;
        });

        current = {
            ...current,
            contextHash: 'rest:old',
            operations: [
                {
                    ...operation,
                    executionStatus: 'FAILED',
                    applyStatus: 'NOT_APPLIED',
                    result: {
                        ...successfulResult,
                        applicable: false,
                        changedCells: [],
                        engineResult: {
                            status: 'INFEASIBLE',
                            violations: [
                                {
                                    type: 'PERSONAL_MONTHLY_REST_CAPACITY_CONFLICT',
                                    nurseId: 1,
                                    nurseName: '김 간호사',
                                    shiftCodes: ['O'],
                                    expected: 9,
                                    minimumAssignments: 0,
                                    maximumAssignments: 8,
                                },
                            ],
                        },
                    },
                },
            ],
        };

        const external = vi.fn();
        const prepareGeneration = vi.fn();

        renderSidebar({onOpenConstraints: external, onPrepareGeneration: prepareGeneration});
        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiAutofillUi.conflictReview.editSettings')}));

        expect(await screen.findByRole('dialog', {name: '근무 조건'})).toBeVisible();
        expect(screen.queryByRole('dialog', {name: '휴무 설정 충돌'})).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: '제약조건 수정'}));

        const previousDoc = structuredClone(useShiftEditorStore.getState().doc);

        await userEvent.click(screen.getByRole('button', {name: '변경사항 반영'}));
        await waitFor(() => expect(screen.queryByRole('dialog', {name: '근무 조건'})).not.toBeInTheDocument());
        expect(put).not.toHaveBeenCalled();
        expect(get.mock.calls.some(([url]) => String(url).includes('monthly-rest-policy'))).toBe(false);
        expect(mocks.detail).toHaveBeenCalledTimes(2);
        expect(current.contextHash).toBe('rest:updated');
        expect(useShiftEditorStore.getState().doc).toEqual(previousDoc);
        expect(external).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(await screen.findByText(i18n.t('aiConversationSidebar.conditionsSaved'))).toBeVisible();
        expect(prepareGeneration).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.retryWithUpdatedConditions')}));
        expect(prepareGeneration).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it.each(['unknown-rest', 'availability'] as const)(
        'links %s evidence to the existing member settings instead of guessing a nurse',
        async (kind) => {
            current.operations = [
                {
                    ...operation,
                    executionStatus: 'FAILED',
                    applyStatus: 'NOT_APPLIED',
                    result: {
                        ...successfulResult,
                        applicable: false,
                        changedCells: [],
                        engineResult: {
                            status: 'INFEASIBLE',
                            violations:
                                kind === 'unknown-rest'
                                    ? [
                                          {
                                              type: 'PERSONAL_MONTHLY_REST_CAPACITY_CONFLICT',
                                              nurseId: 999,
                                              nurseName: '김 간호사',
                                              shiftCodes: ['O'],
                                              expected: 9,
                                              minimumAssignments: 0,
                                              maximumAssignments: 8,
                                          },
                                      ]
                                    : [
                                          {
                                              type: 'WORK_REST_AVAILABILITY_CONFLICT',
                                              nurseName: '김 간호사',
                                              forcedWorkDays: 19,
                                              maximum: 5,
                                              startDate: '2026-11-01',
                                              endDate: '2026-11-19',
                                          },
                                      ],
                        },
                    },
                },
            ];

            const get = vi.spyOn(adminAxiosInstance, 'get');

            renderSidebar();

            if (kind === 'availability') {
                const link = await screen.findByRole('link', {name: i18n.t('aiAdjust.executionFailure.memberSettings')});

                expect(link).toHaveAttribute('href', '/member?shiftTeamId=2');
                expect(link).toHaveAttribute('target', '_blank');
            } else {
                await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiAutofillUi.conflictReview.editSettings')}));
                expect(screen.getByRole('dialog', {name: '근무 조건'})).toBeVisible();
                expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
            }

            expect(get.mock.calls.some(([url]) => String(url).includes('monthly-rest-policy'))).toBe(false);
            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );

    it('keeps permanent condition and saved-request tools out of the conversation', async () => {
        renderSidebar();
        await screen.findByRole('region', {name: '근무표 결과'});
        expect(screen.queryByRole('button', {name: '제약조건 수정'})).not.toBeInTheDocument();
        expect(screen.queryByRole('combobox', {name: '요청을 바꾸는 방법'})).not.toBeInTheDocument();
        expect(screen.queryByText(i18n.t('aiConversationSidebar.savedRequests'))).not.toBeInTheDocument();
        expect(screen.queryByTestId('conversation-result-preview')).not.toBeInTheDocument();
        expect(mocks.preferences).not.toHaveBeenCalled();
    });

    it('restores the selected composer and unfinished text without adding another introduction or sending it', async () => {
        current.operations = [];
        current.turns = [];

        const props = {autofillFlow: {id: 99, status: 'completed' as const, messages: []}};
        const first = renderSidebar(props);

        await selectScheduleChanges();
        await userEvent.type(screen.getByRole('textbox'), '12일 휴무를 유지해줘');
        expect(screen.queryByText(i18n.t('aiAdjust.chat.askChanges'))).not.toBeInTheDocument();
        first.unmount();
        renderSidebar(props);
        expect(await screen.findByRole('textbox')).toHaveValue('12일 휴무를 유지해줘');
        await waitFor(() =>
            expect(screen.getByRole('complementary', {name: i18n.t('aiAdjust.title')})).toHaveAttribute('data-loading', 'false'),
        );
        expect(screen.queryByText(i18n.t('aiAdjust.chat.askChanges'))).not.toBeInTheDocument();
        expect(screen.getAllByText(i18n.t('aiAdjust.chat.welcome'))).toHaveLength(1);
        expect(screen.queryByRole('group', {name: '근무표를 어떻게 할까요?'})).not.toBeInTheDocument();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('fills only empty cells for the preserved-wanted request in one submission', async () => {
        const original = '원티드 한거 그대로 두고 빈칸을 채워줘';
        const {unmount} = renderSidebar();

        await userEvent.type(await screen.findByRole('textbox'), original);
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]![1]).toMatchObject({
            operationType: 'GENERATE',
            fillPolicy: 'EMPTY_ONLY',
            rebuildConfirmed: false,
            clientContext: {typedText: original},
        });
        expect(screen.getAllByText(original)).toHaveLength(1);
        expect(mocks.interpret).not.toHaveBeenCalled();

        unmount();
        renderSidebar();
        expect(await screen.findByText(original)).toBeVisible();
        expect(mocks.execute).toHaveBeenCalledOnce();
    });

    it('routes a standalone autofill command directly to the existing preparation without model work', async () => {
        const onPrepareGeneration = vi.fn();

        renderSidebar({onPrepareGeneration});

        const input = await screen.findByRole('textbox');

        await userEvent.type(input, '자동완성 해줘');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));
        expect(onPrepareGeneration).toHaveBeenCalledOnce();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('reports request review separately from generation and releases the lock on failure', async () => {
        const onRequestBusyChange = vi.fn();
        const onBusyChange = vi.fn();

        let reject!: (reason: Error) => void;

        mocks.interpret.mockImplementationOnce(
            () =>
                new Promise((_resolve, fail) => {
                    reject = fail;
                }),
        );

        const view = renderSidebar({onRequestBusyChange, onBusyChange});

        await userEvent.type(await screen.findByRole('textbox'), '하루짜리 OFF를 줄여줘');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(onRequestBusyChange).toHaveBeenLastCalledWith(true);
        expect(onBusyChange).not.toHaveBeenCalledWith(true, expect.anything());
        await act(async () => reject(new Error('offline')));
        await waitFor(() => expect(onRequestBusyChange).toHaveBeenLastCalledWith(false));
        view.unmount();
        expect(onRequestBusyChange).toHaveBeenLastCalledWith(false);
    });

    it('replaces the conversation loading state with a usable retry after initialization fails', async () => {
        let rejectList!: (reason: Error) => void;

        mocks.list.mockImplementationOnce(
            () =>
                new Promise((_resolve, reject) => {
                    rejectList = reject;
                }),
        );
        renderSidebar();
        expect(await screen.findByText('대화 불러오는 중')).toBeVisible();
        await act(async () => rejectList(new Error('offline')));
        expect(await screen.findByRole('alert')).toHaveTextContent('AI 채우기 화면을 불러오지 못했어요');
        expect(screen.queryByText('대화 불러오는 중')).not.toBeInTheDocument();

        const retry = screen.getByRole('button', {name: '다시 불러오기'});

        expect(retry).toBeEnabled();
        await userEvent.click(retry);
        expect(await screen.findByRole('region', {name: '근무표 결과'})).toBeVisible();
        expect(mocks.list).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByText('대화 불러오는 중')).not.toBeInTheDocument();
        expect(screen.queryByText('이전 요청 미반영')).not.toBeInTheDocument();
    });

    it.each([false, true])('reports execution completion without transient idle notifications (success: %s)', async (succeeded) => {
        current.operations = [];

        const onBusyChange = vi.fn();

        let finish!: (operation: TConversationOperation) => void;

        mocks.execute.mockImplementation(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );
        renderSidebar({generationRequest: 1, onBusyChange});
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(true, false));
        onBusyChange.mockClear();

        const result: TConversationOperation = {
            ...operation,
            executionStatus: succeeded ? 'SUCCEEDED' : 'FAILED',
            applyStatus: succeeded ? 'APPLIED' : 'NOT_APPLIED',
            resultVersionId: succeeded ? 'result:1' : null,
            result: succeeded ? successfulResult : null,
        };

        current = {...current, operations: [result]};
        await act(async () => finish(result));

        await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(false, succeeded));
        expect(onBusyChange.mock.calls.filter(([busy]) => !busy)).toEqual([[false, succeeded]]);
    });

    it('keeps execution busy when an accepted request continues through polling', async () => {
        current.operations = [];

        const onBusyChange = vi.fn();

        mocks.execute.mockImplementation(async () => {
            const pending: TConversationOperation = {
                ...operation,
                executionStatus: 'RUNNING',
                applyStatus: 'NOT_APPLIED',
                resultVersionId: null,
            };

            current = {...current, operations: [pending]};

            return pending;
        });

        const view = renderSidebar({generationRequest: 1, onBusyChange});

        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(true, false));

        const firstBusy = onBusyChange.mock.calls.findIndex(([busy]) => busy);

        expect(onBusyChange.mock.calls.slice(firstBusy).every(([busy]) => busy)).toBe(true);
        view.unmount();
        expect(onBusyChange).toHaveBeenLastCalledWith(false);
    });

    it('cancels an acknowledged background operation and removes cancellation after the server confirms', async () => {
        let confirmCancel!: () => void;

        const cancelResponse = new Promise<void>((resolve) => {
            confirmCancel = resolve;
        });

        current.operations = [
            {
                ...operation,
                executionStatus: 'RUNNING',
                applyStatus: 'NOT_APPLIED',
                resultVersionId: null,
                progress: {phase: 'COMPUTING', elapsedMs: 45000},
            },
        ];
        mocks.cancelOperation.mockImplementationOnce(async (operationId: string) => {
            expect(operationId).toBe(operation.operationId);
            await cancelResponse;

            const cancelled = {...current.operations[0], executionStatus: 'CANCELLED' as const, progress: null};

            current = {...current, operations: [cancelled]};

            return cancelled;
        });
        renderSidebar();

        const cancel = await screen.findByRole('button', {name: '계산 취소'});
        const status = screen.getByRole('status', {name: '계산이 조금 더 걸려요'});
        const bubble = status.closest('[data-conversation-bubble="assistant"]');

        expect(bubble).toContainElement(cancel);
        await userEvent.click(cancel);
        expect(bubble).toContainElement(screen.getByRole('status', {name: '계산을 취소하고 있어요'}));
        expect(cancel).toBeDisabled();
        await act(async () => confirmCancel());

        const cancelled = await screen.findByText('계산을 취소했어요. 근무표는 그대로예요.');

        expect(cancelled.closest('[data-conversation-bubble="assistant"]')).toBeVisible();
        expect(mocks.cancelOperation).toHaveBeenCalledExactlyOnceWith(operation.operationId);
        expect(screen.queryByRole('button', {name: '계산 취소'})).not.toBeInTheDocument();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it.each(['RUNNING', 'RESULT_READY', 'UNKNOWN', 'SUCCEEDED', 'FAILED', 'CANCELLED'] as const)(
        'does not offer unsupported or terminal cancellation: %s',
        async (executionStatus) => {
            current.operations = [
                {
                    ...operation,
                    executionStatus,
                    resultVersionId: null,
                    progress: executionStatus === 'RUNNING' ? null : {phase: 'COMPUTING', elapsedMs: 45000},
                },
            ];
            renderSidebar();
            await waitFor(() => expect(mocks.detail).toHaveBeenCalled());
            await waitFor(() => expect(screen.queryByText('대화 불러오는 중')).not.toBeInTheDocument());
            expect(screen.queryByRole('button', {name: '계산 취소'})).not.toBeInTheDocument();
        },
    );

    it.each([
        {status: 'RUNNING', title: '근무표를 다시 채우고 있어요', animated: true},
        {status: 'RESULT_READY', title: '근무표를 마무리하고 있어요', animated: true},
        {status: 'UNKNOWN', title: '결과를 확인하지 못했어요', animated: false},
    ] as const)('presents a quiet, readable pending status: $status', async ({status, title, animated}) => {
        current.operations = [
            operation,
            {
                ...operation,
                operationId: 'generate:2',
                sequence: 2,
                executionStatus: status,
                applyStatus: 'NOT_APPLIED',
                resultVersionId: null,
            },
        ];
        renderSidebar();

        const statusMessage = await screen.findByRole('status', {name: /근무표를|결과를/});

        expect(statusMessage).toHaveTextContent(title);
        expect(statusMessage).not.toHaveTextContent(/2026|11월|번째/);
        expect(statusMessage).not.toHaveTextContent(/실행 중|대상:|오전|오후/);
        expect(statusMessage.querySelectorAll('.ai-adjust-review-dot')).toHaveLength(animated ? 3 : 0);
        expect(screen.queryByText(/^AI 채우기 2회차 ·/)).not.toBeInTheDocument();

        if (status === 'RUNNING') expect(statusMessage).toHaveTextContent('신청·고정 근무는 유지해요.');

        if (status === 'UNKNOWN') {
            expect(statusMessage).toHaveTextContent('다시 계산하지 않아요.');
            expect(statusMessage.closest('[data-conversation-bubble="assistant"]')).toContainElement(
                screen.getByRole('button', {name: '다시 확인'}),
            );
        }

        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('shows adjustment progress in a live assistant bubble', async () => {
        current.operations = [
            operation,
            {
                ...operation,
                operationId: 'adjust:1',
                sequence: 2,
                operationType: 'ADJUST',
                executionStatus: 'RUNNING',
                resultVersionId: null,
            },
        ];
        renderSidebar();

        const status = await screen.findByRole('status', {name: '근무표를 수정하고 있어요'});

        expect(status.closest('[data-conversation-bubble="assistant"]')).toBeVisible();
        expect(screen.queryByRole('log')).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it.each(['RUNNING', 'RESULT_READY', 'UNKNOWN'] as const)('keeps rejected results out of the pending treatment: %s', async (status) => {
        current.operations = [
            {
                ...operation,
                executionStatus: status,
                resultVersionId: null,
                result: {...successfulResult, applicable: false, engineResult: {status: 'REJECTED'}},
            },
        ];
        renderSidebar();

        expect(await screen.findByText('현재 근무표를 유지했어요.')).toBeVisible();
        expect(screen.getAllByRole('alert')).toHaveLength(1);
        expect(screen.getByRole('img', {name: '현재 근무표를 유지했어요.'})).toBeVisible();
        expect(screen.queryByText(/^AI 채우기 1회차 ·/)).not.toBeInTheDocument();
        expect(screen.queryByRole('img', {name: 'AI 채우기 성공'})).not.toBeInTheDocument();
        expect(document.querySelector('.ai-conversation-operation-dots')).not.toBeInTheDocument();
        expect(screen.queryByRole('status', {name: /근무표를|결과를 확인/})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '다시 확인'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '계산 결과 다시 확인하기'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '이 결과에 의견 보내기'})).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('can recheck an unknown result without starting a new calculation', async () => {
        current.operations = [{...operation, executionStatus: 'UNKNOWN', resultVersionId: null}];
        renderSidebar();

        const status = await screen.findByRole('status', {name: '결과를 확인하지 못했어요'});
        const retry = screen.getByRole('button', {name: '다시 확인'});

        let finishRecheck!: (detail: TConversationDetail) => void;

        const response = new Promise<TConversationDetail>((resolve) => {
            finishRecheck = resolve;
        });

        mocks.detail.mockClear();
        mocks.detail.mockReturnValueOnce(response);
        await userEvent.click(retry);

        expect(status).toHaveAccessibleName('결과 확인 중…');
        expect(retry).toBeDisabled();
        expect(mocks.detail).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
        await act(async () => finishRecheck(current));
        expect(retry).toBeEnabled();
    });

    it('opens assignment review for a completed generation with no applicable draft', async () => {
        current.operations = [
            {
                ...operation,
                executionStatus: 'SUCCEEDED',
                applyStatus: 'NOT_APPLIED_REVIEW',
                resultVersionId: null,
                result: intentResponse({
                    operationType: 'GENERATE',
                    applicable: false,
                    changedCells: [],
                    engineResult: {status: 'INFEASIBLE'},
                    authoringOutcome: intentOutcome({
                        solveState: 'INFEASIBLE_PROVEN',
                        draftState: 'NONE',
                        requestState: 'NEEDS_REVIEW',
                        reasonCodes: ['SEARCH_MODEL_INFEASIBLE'],
                    }),
                }),
            },
        ];

        const onRecoverGeneration = vi.fn();

        renderSidebar({onRecoverGeneration});
        expect(await screen.findByText(i18n.t('aiAdjust.executionFailure.conflictTitle'))).toBeVisible();
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.preparation.reviewFixed')}));
        expect(onRecoverGeneration).toHaveBeenCalledOnce();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it('opens fixed review only when chosen and preserves its failure history', async () => {
        current.operations = [
            {
                ...operation,
                executionStatus: 'FAILED',
                resultVersionId: null,
                result: {...successfulResult, applicable: false, changedCells: [], engineResult: {status: 'INFEASIBLE'}},
            },
        ];

        const onRecoverGeneration = vi.fn();
        const sidebar = renderSidebar({onRecoverGeneration});

        expect(await screen.findByText('현재 근무표를 유지했어요.')).toBeVisible();
        expect(onRecoverGeneration).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.preparation.reviewFixed')}));
        expect(onRecoverGeneration).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        sidebar.rerender(
            sidebarElement({
                onRecoverGeneration,
                preparation: <div>고정한 근무 재확인</div>,
                autofillFlow: {
                    id: 73,
                    status: 'preparing',
                    messages: [
                        {role: 'assistant', text: '이전 고정 질문'},
                        {role: 'user', text: '이전 준비 응답'},
                    ],
                },
            }),
        );
        expect(screen.getByText('고정한 근무 재확인')).toBeVisible();
        expect(screen.getByText('현재 근무표를 유지했어요.')).toBeVisible();
        sidebar.rerender(sidebarElement({onRecoverGeneration, open: false}));
        sidebar.rerender(sidebarElement({onRecoverGeneration}));
        expect(onRecoverGeneration).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
        sidebar.unmount();
        renderSidebar({onRecoverGeneration});
        expect(await screen.findByRole('alert')).toBeVisible();
        expect(screen.getByText('이전 고정 질문')).toBeVisible();
        expect(screen.getByText('이전 준비 응답')).toBeVisible();
        expect(onRecoverGeneration).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('keeps recovery explicit after the page finishes generation', async () => {
        current.operations = [
            {
                ...operation,
                executionStatus: 'FAILED',
                resultVersionId: null,
                result: {...successfulResult, applicable: false, changedCells: [], engineResult: {status: 'INFEASIBLE'}},
            },
        ];

        const onRecoverGeneration = vi.fn();
        const sidebar = renderSidebar({onRecoverGeneration, loading: true});

        await screen.findByRole('alert');
        expect(onRecoverGeneration).not.toHaveBeenCalled();
        sidebar.rerender(sidebarElement({onRecoverGeneration, loading: false}));
        expect(onRecoverGeneration).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.preparation.reviewFixed')}));
        expect(onRecoverGeneration).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it.each(['adjustment', 'newer_request', 'settings', 'consent', 'specific_conflict', 'suggestion'])(
        'preserves the existing recovery route for %s',
        async (kind) => {
            const failed: TConversationOperation = {
                ...operation,
                executionStatus: 'FAILED',
                resultVersionId: null,
                result: {...successfulResult, applicable: false, changedCells: [], engineResult: {status: 'INFEASIBLE'}},
            };

            if (kind === 'adjustment') failed.operationType = 'ADJUST';

            if (kind === 'newer_request')
                current.turns = [
                    {
                        eventId: 2,
                        sequence: 2,
                        actor: 'USER',
                        type: 'REQUEST_SUBMITTED',
                        text: '새 요청',
                        baseRevision: 0,
                        interpretationId: null,
                        contextHash: null,
                        interpretation: null,
                        createdAt: source.createdAt,
                    },
                ];

            if (kind === 'settings') failed.result!.failure = {reasonCode: 'NURSE_OFF_NOT_ALLOWED', message: ''};

            if (kind === 'consent') failed.result!.conflictReview = {token: 'token', expiresAt: '2099-01-01T00:00:00Z', violations: []};

            if (kind === 'specific_conflict')
                failed.result!.engineResult!.violations = [
                    {
                        type: 'WORK_REST_AVAILABILITY_CONFLICT',
                        nurseName: '합성 간호사',
                        forcedWorkDays: 6,
                        maximum: 5,
                        startDate: '2026-11-01',
                        endDate: '2026-11-06',
                    },
                ];

            if (kind === 'suggestion')
                failed.result!.failure = {
                    reasonCode: 'INFEASIBLE',
                    message: '',
                    suggestions: [
                        {
                            suggestionId: 's',
                            verificationStatus: 'VERIFIED_FEASIBLE',
                            applyEnabled: true,
                            expiresAt: '2099-01-01T00:00:00Z',
                            baseRevision: 0,
                            inputDigest: 'digest',
                            changes: [],
                        },
                    ],
                };

            current.operations = [failed];

            const onRecoverGeneration = vi.fn();

            renderSidebar({onRecoverGeneration});
            await screen.findByRole('alert');
            expect(mocks.execute).not.toHaveBeenCalled();
            expect(onRecoverGeneration).not.toHaveBeenCalled();
        },
    );

    it('uses natural English while refilling', async () => {
        await i18n.changeLanguage('en');
        current.operations = [
            operation,
            {...operation, operationId: 'generate:2', sequence: 2, executionStatus: 'RUNNING', resultVersionId: null},
        ];
        renderSidebar();

        const statusMessage = await screen.findByRole('status', {
            name: i18n.t('aiAutofillUi.conversationOperationStatus.refillingYourSchedule'),
        });

        expect(statusMessage).toHaveTextContent('Requested and fixed shifts stay in place.');
        expect(statusMessage).toHaveTextContent(i18n.t('aiAutofillUi.conversationOperationStatus.refillingYourSchedule'));
        expect(statusMessage).not.toHaveTextContent('2026-11');
    });

    it.each([
        {scenario: 'an older execution', createdAt: '2026-10-03T09:59:00', hasReceipt: false, status: 'SUCCEEDED', warns: true},
        {scenario: 'a matching legacy execution', createdAt: '2026-10-03T10:00:08', hasReceipt: false, status: 'SUCCEEDED', warns: false},
        {scenario: 'a matching recorded execution', createdAt: '2026-10-03T09:59:00', hasReceipt: true, status: 'SUCCEEDED', warns: false},
        {scenario: 'an execution still running', createdAt: '2026-10-03T10:00:08', hasReceipt: false, status: 'RUNNING', warns: false},
    ] as const)('checks $scenario before displaying a restored interruption warning', async ({createdAt, hasReceipt, status, warns}) => {
        if (status === 'SUCCEEDED') current.conversation.currentVersionId = 'result:1';

        current.operations = [
            {
                ...operation,
                createdAt,
                executionStatus: status,
                ...(status === 'RUNNING'
                    ? {applyStatus: 'PENDING', resultVersionId: null}
                    : {result: {...successfulResult, changedCells: [{...cell, wardShiftTypeId: 1, shiftCode: 'D'}]}}),
            },
        ];

        const warning = i18n.t('aiAdjust.preparation.interruptedHistory');
        const warningTitle = warning.split('\n')[0]!;

        renderSidebar({
            autofillFlow: {
                id: 1,
                kind: 'generation',
                status: 'completed',
                execution: hasReceipt
                    ? {conversationId: 1, afterSequence: 0, operationType: 'GENERATE', baseRevision: 0, interpretationId: null}
                    : undefined,
                messages: [
                    {role: 'user', text: '이대로 진행할게요', createdAt: '2026-10-03T01:00:00Z'},
                    {role: 'assistant', text: warning, createdAt: '2026-10-03T01:00:54Z'},
                ],
            },
        });

        expect(screen.queryByText(warningTitle)).not.toBeInTheDocument();
        expect(await screen.findByText('이대로 진행할게요')).toBeVisible();

        if (warns) expect(screen.getByText(warningTitle)).toBeVisible();
        else expect(screen.queryByText(warningTitle)).not.toBeInTheDocument();

        if (status === 'SUCCEEDED') expect(await screen.findByText('근무표가 완성되었어요!')).toBeVisible();
    });

    it('keeps the bubble compact and opens changes and result actions in one dialog', async () => {
        current.conversation.currentVersionId = 'result:1';
        current.operations = [{...operation, result: {...successfulResult, changedCells: [{...cell, wardShiftTypeId: 1, shiftCode: 'D'}]}}];
        mocks.version.mockImplementation(async (id: string) =>
            id === source.versionId ? source : {...source, versionId: 'result:1', cells: [{...cell, wardShiftTypeId: 1, shiftCode: 'D'}]},
        );
        renderSidebar();

        const result = await screen.findByRole('region', {name: '근무표 결과'});

        expect(within(result).getByText('근무표가 완성되었어요!')).toBeVisible();
        expect(within(result).getByRole('button', {name: '변경 내역'})).not.toHaveTextContent('회차');
        expect(within(result).getByRole('img', {name: 'AI 채우기 성공'})).toBeVisible();
        expect(within(result).queryByTestId('conversation-result-preview')).not.toBeInTheDocument();
        expect(within(result).queryByText(/^1명 · 1칸$/)).not.toBeInTheDocument();
        expect(
            within(result).queryByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.returnToSchedule')}),
        ).not.toBeInTheDocument();

        const disclosure = within(result).getByRole('button', {name: '변경 내역'});

        expect(disclosure).toHaveAttribute('aria-expanded', 'false');
        expect(disclosure).toHaveAttribute('aria-haspopup', 'dialog');
        expect(within(result).queryByRole('region', {name: '실제 변경 내역'})).not.toBeInTheDocument();
        await userEvent.click(disclosure);
        expect(disclosure).toHaveAttribute('aria-expanded', 'true');

        const dialog = await screen.findByRole('dialog', {name: '근무표 상세'});

        expect(within(dialog).getByText(/^1명 · 1칸$/)).toBeVisible();

        const nurseName = await within(dialog).findByText('김 간호사', {exact: true});
        const changes = within(dialog).getByRole('region', {name: '실제 변경 내역'});
        const nurseDisclosure = nurseName.closest('details')!;

        expect(nurseDisclosure).not.toHaveAttribute('open');
        expect(nurseDisclosure.querySelector('summary')).toHaveTextContent('김 간호사');
        await userEvent.click(nurseDisclosure.querySelector('summary')!);
        expect(nurseDisclosure).toHaveAttribute('open');
        expect(changes).toHaveTextContent('11/1');
        expect(within(changes).getByRole('cell', {name: 'O'})).toBeVisible();
        expect(within(changes).getByRole('cell', {name: 'D'})).toBeVisible();
        expect(
            within(dialog).queryByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.returnToSchedule')}),
        ).not.toBeInTheDocument();
        expect(within(dialog).getByRole('button', {name: i18n.t('aiConversationSidebar.authoring.undo')})).toBeEnabled();
        await userEvent.keyboard('{Escape}');
        await waitFor(() => expect(screen.queryByRole('dialog', {name: '근무표 상세'})).not.toBeInTheDocument());
        await waitFor(() => expect(disclosure).toHaveFocus());
        expect(disclosure).toHaveAttribute('aria-expanded', 'false');
        expect(changes).not.toBeInTheDocument();
        expect(within(result).queryByText('1칸이 달라졌어요.')).not.toBeInTheDocument();
        expect(within(result).queryByText(/만들 당시의 결과예요/)).not.toBeInTheDocument();
        expect(within(result).queryByRole('button', {name: '근무표 살펴보기'})).not.toBeInTheDocument();
        expect(within(result).queryByRole('button', {name: '변경 비교'})).not.toBeInTheDocument();
        expect(within(result).queryByRole('button', {name: '이 결과에 의견 보내기'})).not.toBeInTheDocument();
        expect(screen.getAllByText('듀팅 AI')).toHaveLength(1);
        expect(screen.queryByText('바꾸고 싶은 부분이 있나요?')).not.toBeInTheDocument();
        expect(
            within(result).queryByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.returnToSchedule')}),
        ).not.toBeInTheDocument();
    });

    it('keeps the unmet condition visible and opens the applied changes and request evidence together', async () => {
        const changed = {...cell, wardShiftTypeId: 1, shiftCode: 'D'};
        const request = '두 간호사를 같은 근무에 배정하지 말아줘';
        const result = intentResponse({
            changedCells: [changed],
            authoringOutcome: intentOutcome({
                requestState: 'UNSATISFIED',
                clauses: [
                    {
                        clauseId: 'pair:1',
                        kind: 'EXACT',
                        status: 'UNSATISFIED',
                        before: 0,
                        after: 0,
                        affectedCells: [],
                        displayText: request,
                    },
                ],
            }),
        });

        current = {
            ...current,
            conversation: {...current.conversation, currentVersionId: 'result:1'},
            draft: {...source, versionId: 'result:1', cells: [changed]},
            operations: [{...operation, operationType: 'ADJUST', result}],
        };
        mocks.draftShiftTypeId = 1;
        useShiftEditorStore.getState().setDoc({...useShiftEditorStore.getState().doc, rows: [{workerId: '1', cells: ['D']}]});
        mocks.version.mockResolvedValue(source);
        renderSidebar();

        const bubble = within(await screen.findByRole('region', {name: '근무표 결과'}));

        expect(bubble.getByText('1칸을 바꿨어요.')).toBeVisible();
        expect(bubble.getByText('아직 맞추지 못한 조건이 있어요.')).toBeVisible();
        expect(bubble.queryByText(request)).not.toBeInTheDocument();
        expect(bubble.queryByRole('region', {name: '실제 변경 내역'})).not.toBeInTheDocument();
        expect(bubble.queryByRole('button', {name: '이번 변경 되돌리기'})).not.toBeInTheDocument();
        expect(mocks.version).not.toHaveBeenCalled();
        await userEvent.click(bubble.getByRole('button', {name: '변경 내역'}));

        const dialog = within(await screen.findByRole('dialog', {name: '근무표 상세'}));
        const changes = dialog.getByRole('region', {name: '실제 변경 내역'});
        const requestResults = dialog.getByRole('region', {name: '요청별 결과'});

        expect(await within(changes).findByText('김 간호사', {exact: true})).toBeVisible();
        expect(requestResults).toHaveTextContent(request);
        expect(requestResults).toHaveTextContent('맞추지 못한 조건');
        expect(dialog.getByRole('button', {name: '이번 변경 되돌리기'})).toBeEnabled();
    });

    it('keeps next choices in the saved result without a duplicate schedule confirmation', async () => {
        const onConfirm = vi.fn();
        const onPrepareGeneration = vi.fn();

        current.operations = [{...operation, result: successfulResult}];
        renderSidebar({resultActions: {canConfirm: true, onConfirm}, onPrepareGeneration});

        const result = await screen.findByRole('region', {name: '근무표 결과'});

        expect(screen.queryByRole('button', {name: i18n.t('aiAdjust.chat.confirmSchedule')})).not.toBeInTheDocument();

        expect(within(result).queryByTestId('conversation-result-preview')).not.toBeInTheDocument();
        expect(within(result).getByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.editSchedule')})).toBeEnabled();
        expect(screen.getByRole('textbox')).toBeVisible();
        expect(screen.getAllByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.editSchedule')})).toHaveLength(1);
        expect(screen.queryByRole('button', {name: i18n.t('aiAdjust.chat.modify')})).not.toBeInTheDocument();
        expect(onConfirm).not.toHaveBeenCalled();
        expect(onPrepareGeneration).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('keeps a follow-up request while opening and closing completed-result details', async () => {
        current.operations = [{...operation, result: successfulResult}];
        current.conversation.currentVersionId = 'result:1';
        current.draft = {...source, versionId: 'result:1'};
        renderSidebar();

        const label = i18n.t('aiAutofillUi.conversationEntry.returnToSchedule');

        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiAutofillUi.conversationResult.viewDetails')}));
        expect(screen.getByRole('dialog', {name: i18n.t('aiAutofillUi.conversationResult.detailsTitle')})).toBeVisible();
        expect(screen.queryByRole('button', {name: label})).not.toBeInTheDocument();
        await userEvent.keyboard('{Escape}');
        await userEvent.type(screen.getByRole('textbox'), '김 간호사 1일 D로 바꿔줘');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAutofillUi.conversationResult.viewDetails')}));
        expect(screen.queryByRole('button', {name: label})).not.toBeInTheDocument();
        await userEvent.keyboard('{Escape}');
        expect(screen.getByRole('textbox')).toHaveValue('김 간호사 1일 D로 바꿔줘');
        expect(screen.queryByText('계속 수정하기')).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('offers a fresh change from an executed semantic result while keeping its reviewed conditions read-only', async () => {
        const {proposal} = semanticRequest();

        proposal.type = 'SEMANTIC_PLAN_CONFIRMED';
        proposal.semanticPlan!.state = 'CONFIRMED';
        proposal.semanticPlan!.confirmationAllowed = false;
        current.operations = [
            {
                ...operation,
                sequence: 3,
                operationType: 'ADJUST',
                interpretationId: proposal.interpretationId,
                result: {...successfulResult, operationType: 'ADJUST'},
            },
        ];
        renderSidebar();

        const result = await screen.findByRole('region', {name: '근무표 결과'});
        const reviewed = screen.queryByRole('region', {name: '요청 조건 확인'});

        expect(reviewed).not.toBeInTheDocument();
        expect(screen.getByRole('textbox')).toBeVisible();
        expect(screen.getByRole('textbox')).toHaveValue('');
        expect(within(result).queryByRole('button', {name: i18n.t('aiAdjust.chat.modify')})).not.toBeInTheDocument();
        expect(within(result).queryByRole('button', {name: i18n.t('aiAdjust.chat.regenerate')})).not.toBeInTheDocument();
        expect(within(result).queryByTestId('conversation-result-preview')).not.toBeInTheDocument();
        expect(reviewed).not.toBeInTheDocument();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('closes the latest applied result details without changing or recalculating the schedule', async () => {
        const onEditSchedule = vi.fn();
        const onPrepareGeneration = vi.fn();

        current.operations = [
            {...operation, result: successfulResult},
            {...operation, operationId: 'generate:latest', sequence: 2, resultVersionId: 'result:latest', result: successfulResult},
        ];
        current.conversation.currentVersionId = 'result:latest';
        current.draft = {...source, versionId: 'result:latest'};

        const before = structuredClone(useShiftEditorStore.getState().doc);

        renderSidebar({onEditSchedule, onPrepareGeneration});

        const results = await screen.findAllByRole('region', {name: '근무표 결과'});

        expect(
            within(results[0]).queryByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.editSchedule')}),
        ).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: i18n.t('aiAdjust.chat.regenerate')})).not.toBeInTheDocument();
        expect(within(results[1]).queryByText(i18n.t('aiConversationSidebar.authoring.currentResult'))).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.editSchedule')})).not.toBeInTheDocument();
        await userEvent.click(within(results[1]).getByRole('button', {name: i18n.t('aiAutofillUi.conversationResult.viewDetails')}));

        const detailsDialog = screen.getByRole('dialog', {name: i18n.t('aiAutofillUi.conversationResult.detailsTitle')});

        expect(within(detailsDialog).getByRole('button', {name: i18n.t('aiConversationSidebar.authoring.undo')})).toBeEnabled();

        expect(screen.queryByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.returnToSchedule')})).not.toBeInTheDocument();
        await userEvent.click(within(detailsDialog).getByRole('button', {name: i18n.t('aiAdjust.snapshot.close')}));
        expect(onEditSchedule).not.toHaveBeenCalled();
        expect(screen.queryByRole('dialog', {name: i18n.t('aiAutofillUi.conversationResult.detailsTitle')})).not.toBeInTheDocument();
        expect(screen.getByRole('textbox')).toBeVisible();
        expect(onPrepareGeneration).not.toHaveBeenCalled();
        expect(mocks.sync).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(useShiftEditorStore.getState().doc).toEqual(before);
    });
    it('shows historical rejected review drafts as failures', async () => {
        const docBefore = useShiftEditorStore.getState().doc;

        current.operations = [
            {
                ...operation,
                result: {
                    ...successfulResult,
                    approvable: false,
                    validationTarget: 'RESULT',
                    engineResult: {status: 'REJECTED', candidateVisible: true, reviewRequired: true},
                    validation: {...successfulResult.validation!, summary: {valid: false, hardCount: 1, softCount: 0, totalCount: 1}},
                },
            },
        ];
        renderSidebar();

        expect(await screen.findByText(/계산한 근무표가 필요한 조건을 모두 지켰는지 확인하지 못해 반영하지 않았어요/)).toBeVisible();
        expect(screen.getByRole('alert')).toHaveTextContent('조건끼리 함께 지킬 수 없는 상황인지는 아직 알 수 없어요.');
        expect(screen.queryByRole('region', {name: '근무표 결과'})).not.toBeInTheDocument();
        expect(screen.queryByText(/근무표를 채웠어요\.|근무표가 완성되었어요/)).not.toBeInTheDocument();
        expect(useShiftEditorStore.getState().doc).toBe(docBefore);
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('does not claim local application after refreshing a saved APPLIED result', async () => {
        current.operations = [{...operation, result: successfulResult}];
        useShiftEditorStore.getState().setDoc({...useShiftEditorStore.getState().doc, rows: [{workerId: '1', cells: ['E']}]});

        const first = renderSidebar();

        await screen.findByRole('region', {name: '근무표 결과'});
        expect(screen.getByText(i18n.t('aiConversationSidebar.authoring.previousResult'))).toBeVisible();
        expect(screen.queryByText('1명 · 1칸')).not.toBeInTheDocument();

        const history = await openPreviousChanges();

        expect(within(history).getByText('1명 · 1칸')).toBeVisible();
        expect(within(history).getByText(i18n.t('aiConversationSidebar.authoring.savedResult'))).toBeVisible();
        await userEvent.keyboard('{Escape}');
        expectNoLocalApplicationClaim();
        first.unmount();
        renderSidebar();
        await screen.findByRole('region', {name: '근무표 결과'});
        expect(screen.getByText(i18n.t('aiConversationSidebar.authoring.previousResult'))).toBeVisible();
        expect(screen.queryByText(i18n.t('aiConversationSidebar.authoring.changesUndone'))).not.toBeInTheDocument();
        expectNoLocalApplicationClaim();
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['E']);
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it.each([true, false])('offers staffing exception review only for the current approved roster (%s)', async (currentRoster) => {
        const onConfirmStaffingException = vi.fn();
        const onRestoreStaffingException = vi.fn();

        current.conversation.currentVersionId = currentRoster ? operation.resultVersionId! : 'manually-edited';
        current.draft = {...source, versionId: current.conversation.currentVersionId};
        current.operations = [{...operation, staffingExceptionApproved: true, result: successfulResult}];
        renderSidebar({onConfirmStaffingException, onRestoreStaffingException, canConfirmStaffingException: true});

        await screen.findByRole('region', {name: '근무표 결과'});

        const review = screen.queryByRole('button', {name: i18n.t('scheduleFinalValidation.reviewStaffingException')});

        if (currentRoster) {
            expect(review).toBeEnabled();
            expect(onRestoreStaffingException).toHaveBeenCalledWith(operation.operationId);
            await userEvent.click(review!);
            expect(onConfirmStaffingException).toHaveBeenCalledWith(operation.operationId);
        } else {
            expect(review).not.toBeInTheDocument();
            expect(onRestoreStaffingException).not.toHaveBeenCalled();
        }
    });

    it('does not describe historical semantic APPLIED as current browser application after a saved manual edit', async () => {
        current.conversation.currentVersionId = 'manual-latest';
        current.conversation.latestInterpretationId = 'confirmed:1';
        current.draft = {...source, versionId: 'manual-latest'};
        current.operations = [{...operation, interpretationId: 'confirmed:1', result: successfulResult}];
        current.turns = [
            {
                eventId: 1,
                sequence: 1,
                actor: 'ASSISTANT',
                type: 'SEMANTIC_PLAN_CONFIRMED',
                text: null,
                interpretationId: 'confirmed:1',
                baseRevision: 0,
                contextHash: 'rules:1',
                interpretation: null,
                createdAt: source.createdAt,
                semanticPlan: {
                    planId: 'plan:1',
                    planHash: 'a'.repeat(64),
                    sourceVersionId: source.versionId,
                    state: 'CONFIRMED',
                    summary: 'D 배정',
                    confirmationAllowed: false,
                    reasonCodes: [],
                    conditions: [
                        {
                            intentId: 'intent:1',
                            action: 'ASSIGN',
                            nurseIds: [1],
                            dates: ['2026-11-01'],
                            shiftCodes: ['D'],
                            quantifier: 'EACH',
                            modality: 'HARD',
                            operator: null,
                            count: null,
                            sourceSpan: {quote: 'D 배정'},
                        },
                    ],
                },
            },
        ];
        renderSidebar();
        await screen.findByRole('region', {name: '근무표 결과'});
        expect(screen.getByText(i18n.t('aiConversationSidebar.authoring.previousResult'))).toBeVisible();
        expect(screen.queryByText(i18n.t('aiConversationSidebar.authoring.changesUndone'))).not.toBeInTheDocument();

        const history = await openPreviousChanges();

        expect(within(history).getByText(i18n.t('aiConversationSidebar.authoring.savedResult'))).toBeVisible();
        expect(within(history).getByRole('region', {name: i18n.t('aiConversationSidebar.savedChanges')})).toBeVisible();
        expect(screen.queryByText('이 요청을 반영했어요.')).not.toBeInTheDocument();
        expect(screen.queryByText('이 요청의 계산을 마쳤어요.')).not.toBeInTheDocument();
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['O']);
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it('does not report a saved and locally applied result as failed when its conversation refresh times out', async () => {
        mocks.detail.mockResolvedValueOnce(current).mockRejectedValueOnce(new Error('Conversation lookup timed out'));
        mocks.execute.mockResolvedValueOnce(operation);

        renderSidebar({generationRequest: 1});

        await waitFor(() => expect(mocks.applyAdjustedDoc).toHaveBeenCalledOnce());
        await waitFor(() => expect(mocks.detail).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(screen.getByRole('textbox')).toBeEnabled());
        expect(screen.queryByText('이번 요청은 아직 근무표에 반영되지 않았어요.')).not.toBeInTheDocument();
    });

    it('distinguishes autofill and adjustment attempt boundaries without calling a solver', async () => {
        current.conversation.currentVersionId = 'result:1';
        current.operations = [
            {...operation, result: successfulResult},
            {
                ...operation,
                operationId: 'adjust:1',
                sequence: 2,
                operationType: 'ADJUST',
                result: {...successfulResult, operationType: 'ADJUST'},
            },
            {...operation, operationId: 'generate:2', sequence: 3, executionStatus: 'FAILED', resultVersionId: null},
        ];
        renderSidebar();
        expect((await screen.findByText(/근무표를 채웠어요\.|근무표가 완성되었어요/)).parentElement).not.toHaveTextContent('회차');
        expect(screen.queryByText('2026년 11월 · 1번째 AI 채우기')).not.toBeInTheDocument();
        expect(screen.getByText(/요청하신 내용으로 \d+칸 변경했어요\.|근무표를 수정했어요!/).parentElement).not.toHaveTextContent('회차');
        expect(screen.getByText('현재 근무표를 유지했어요.')).toBeVisible();
        expect(screen.queryByText(/^AI 채우기 2회차 ·/)).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it.each([true, false])('explains an applied unchanged adjustment without claiming optimality: %s', async (unchanged) => {
        current.conversation.currentVersionId = 'result:1';
        current.operations = [
            {
                ...operation,
                operationType: 'ADJUST',
                result: {
                    operationType: 'ADJUST',
                    applicable: true,
                    draftRevision: 0,
                    resultType: 'PATCH',
                    changedCells: unchanged ? [] : [cell],
                    unmetInstructions: [],
                    sameAsPrevious: unchanged,
                    validation: {
                        draftRevision: 0,
                        rulesHash: 'rules:1',
                        summary: {valid: true, hardCount: 0, softCount: 0, totalCount: 0},
                        violations: [],
                    },
                    engineResult: {status: 'ACCEPTED'},
                },
            },
        ];
        renderSidebar();

        const resultTitle = await screen.findByText(
            unchanged ? '이번에는 바뀐 근무가 없어요.' : /요청하신 내용으로 \d+칸 변경했어요\.|근무표를 수정했어요!/,
        );

        expect(resultTitle.parentElement).not.toHaveTextContent('회차');

        const message = screen.queryByText(/이번에는 바뀐 근무가 없어요|No shifts changed this time/);

        if (unchanged) expect(message).toBeVisible();
        else expect(message).not.toBeInTheDocument();

        expect(screen.getAllByText('듀팅 AI')).toHaveLength(1);
        expect(screen.queryByText('더 바꾸고 싶은 점이 있나요?')).not.toBeInTheDocument();

        expect(screen.queryByText(/최적|optimal/i)).not.toBeInTheDocument();
    });

    it('[HISTORY-FAILURE] keeps an earlier failure explanation in chat without offering another execution', async () => {
        const older: TConversationDetail = {
            ...current,
            conversation: {...current.conversation, conversationId: 9},
            operations: [
                {
                    ...operation,
                    executionStatus: 'FAILED',
                    applyStatus: 'NOT_APPLIED',
                    resultVersionId: null,
                    failureReason: 'TIME_LIMIT_NO_SOLUTION',
                    result: {
                        operationType: 'GENERATE',
                        applicable: false,
                        draftRevision: 0,
                        resultType: 'PATCH',
                        changedCells: [],
                        unmetInstructions: [],
                        sameAsPrevious: true,
                        validation: {
                            draftRevision: 0,
                            rulesHash: 'rules:1',
                            summary: {valid: false, hardCount: 0, softCount: 0, totalCount: 0},
                            violations: [],
                        },
                        engineResult: {status: 'TIME_LIMIT', solver: {reason: 'TIME_LIMIT_NO_SOLUTION'}},
                    },
                },
            ],
        };

        mocks.list.mockResolvedValue([current.conversation, older.conversation]);
        mocks.detail.mockImplementation(async (id: number) => (id === 9 ? older : current));

        const before = useShiftEditorStore.getState().doc;

        renderSidebar();

        const summary = await screen.findByText(/이전 대화 기록|Earlier conversation/);

        await userEvent.click(summary);

        const history = within(summary.closest('details')!);

        expect(await history.findByRole('alert')).toHaveTextContent(/시간 안에 조건에 맞는 근무표를 찾지 못했어요|within the time limit/);
        expect(history.getByRole('img', {name: '현재 근무표를 유지했어요.'})).toBeVisible();
        expect(history.queryByRole('button', {name: /다시 계산하기|Calculate again/})).not.toBeInTheDocument();
        expect(history.queryByRole('button', {name: /근무표 살펴보기|Explore schedule/})).not.toBeInTheDocument();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(useShiftEditorStore.getState().doc).toEqual(before);
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('keeps older monthly conversations reachable without changing the current plan or schedule', async () => {
        const older = {
            ...current,
            conversation: {...current.conversation, conversationId: 9},
            turns: [
                {
                    eventId: 91,
                    sequence: 1,
                    actor: 'USER',
                    type: 'MESSAGE',
                    text: '지난 대화 요청',
                    interpretationId: null,
                    baseRevision: 0,
                    contextHash: null,
                    interpretation: null,
                    createdAt: source.createdAt,
                },
            ],
            operations: [{...operation, operationId: 'older:result', sequence: 2}],
        };

        mocks.list.mockResolvedValue([current.conversation, older.conversation]);
        mocks.detail.mockImplementation(async (id: number) => (id === 9 ? older : current));

        const docBefore = useShiftEditorStore.getState().doc;

        renderSidebar();

        const summary = await screen.findByText(/이전 대화 기록|Earlier conversation/);

        await userEvent.click(summary);
        expect(await screen.findByText('지난 대화 요청')).toBeVisible();

        const history = within(summary.closest('details')!);

        await userEvent.click(history.getByRole('button', {name: /근무표 살펴보기|Explore schedule/}));

        const dialog = await screen.findByRole('dialog');

        expect(mocks.version).not.toHaveBeenCalledWith('source:1');
        await userEvent.click(within(dialog).getByRole('button', {name: '변경 전'}));
        expect(mocks.version).toHaveBeenCalledWith('source:1');
        expect(useShiftEditorStore.getState().doc).toEqual(docBefore);
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.create).not.toHaveBeenCalled();
    });
    it.each(['solver_result_failed_final_gate', 'solver_result_validation_unavailable'])(
        'shows a rejected result as a failure with recovery choices: %s',
        async (reason) => {
            const onGenerated = vi.fn();
            const onPrepareGeneration = vi.fn();
            const docBefore = useShiftEditorStore.getState().doc;

            current.operations = [
                {
                    ...operation,
                    applyStatus: 'NOT_APPLIED',
                    result: {
                        operationType: 'GENERATE',
                        applicable: false,
                        draftRevision: 0,
                        resultType: 'PATCH',
                        changedCells: [{shiftNurseId: 1, date: '2026-11-01', wardShiftTypeId: 2}],
                        validation: {
                            draftRevision: 0,
                            rulesHash: 'rules:1',
                            summary: {valid: false, hardCount: 1, softCount: 0, totalCount: 1},
                            violations: [],
                        },
                        unmetInstructions: ['승인 조건을 충족하지 못한 근무표 후보를 검토용으로 반환합니다.'],
                        sameAsPrevious: false,
                        engineResult: {status: 'REJECTED', solver: {reason}},
                    },
                },
            ];
            renderSidebar({onGenerated, onPrepareGeneration});
            expect(await screen.findByRole('alert')).toHaveTextContent(/근무표는 변경되지 않았어요|previous schedule is unchanged/);
            expect(screen.getByRole('img', {name: '현재 근무표를 유지했어요.'})).toBeVisible();
            expect(
                screen.queryByText(/근무표를 채웠어요.|근무표가 완성되었어요|Your schedule is ready|Schedule ready/),
            ).not.toBeInTheDocument();
            expect(screen.getByRole('textbox')).toBeEnabled();
            expect(onGenerated).not.toHaveBeenCalled();

            if (reason === 'solver_result_failed_final_gate')
                expect(screen.getByRole('alert')).toHaveTextContent('조건끼리 함께 지킬 수 없는 상황인지는 아직 알 수 없어요.');

            expect(screen.getByRole('button', {name: /요청 수정하기|Edit request/})).toBeEnabled();
            await userEvent.click(screen.getByRole('button', {name: /다시 계산하기|Calculate again/}));
            expect(onPrepareGeneration).toHaveBeenCalledOnce();
            expect(useShiftEditorStore.getState().doc).toBe(docBefore);
            expect(onGenerated).not.toHaveBeenCalled();

            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );

    it.each([false, true])('does not offer duplicate confirmation even when every shift is fixed: %s', async (canConfirm) => {
        const onConfirm = vi.fn();
        const doc = useShiftEditorStore.getState().doc;

        useShiftEditorStore.getState().setDoc({...doc, fixedCells: {'1|2026-11-01': true}});
        renderSidebar({resultActions: {canConfirm, onConfirm}});

        await waitFor(() => expect(mocks.detail).toHaveBeenCalled());
        expect(screen.queryByRole('button', {name: /^근무표 확정$|^Confirm schedule$/})).not.toBeInTheDocument();
        expect(onConfirm).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('blocks an execution request when the schedule is fully protected', async () => {
        const doc = useShiftEditorStore.getState().doc;

        useShiftEditorStore.getState().setDoc({...doc, fixedCells: {'1|2026-11-01': true}});
        renderSidebar({generationRequest: 1});
        await screen.findByText(/모든 근무가 고정|All shifts are fixed/);
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('keeps a paused previous-month conversation instead of showing the edit welcome', async () => {
        renderSidebar({
            autofillFlow: {
                id: 1,
                status: 'paused',
                resumeStep: 'previous',
                messages: [
                    {role: 'assistant', text: '전달 근무에 빈칸이 있어요.'},
                    {role: 'user', text: '지난달 근무를 입력할게요'},
                ],
            },
        });
        await screen.findByText('지난달 근무를 입력할게요');
        expect(screen.getByText('전달 근무에 빈칸이 있어요.')).toBeVisible();
        expect(screen.queryByRole('group', {name: /근무표를 어떻게 바꿀까요|How would you like to change/})).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', {
                name: /^원하는 변경을 적어 조절하기$|^Describe the changes to adjust$/,
            }),
        ).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('returns the initial autofill on an empty roster to preparation', async () => {
        const prepare = vi.fn();
        const doc = useShiftEditorStore.getState().doc;

        current.operations = [];
        useShiftEditorStore.getState().setDoc({...doc, rows: [{...doc.rows[0], cells: [null]}]});
        renderSidebar({onPrepareGeneration: prepare});
        await userEvent.click(
            await screen.findByRole('button', {
                name: /^다시 채우기$|^Refill$|^한 번 더 채워볼게요$|^Try filling it again$|^같은 조건으로 다시 채울게요$|^Refill with the same conditions$/,
            }),
        );
        expect(prepare).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('keeps local preparation and selected replies before server results without persisting extra turns', async () => {
        current = {...current, operations: []};
        mocks.execute.mockImplementation(async () => {
            current = {...current, conversation: {...current.conversation, currentVersionId: 'result:1'}, operations: [operation]};

            return operation;
        });

        const props = {
            open: true,
            onClose: vi.fn(),
            wardId: 1,
            teamId: 2,
            year: 2026,
            month: 11,
            shift: {days: [], wardShiftTypes: [], divisionShiftNurses: []} as unknown as TShift,
            adjustEnabled: true,
            generationRequest: 0,
            rebuildRequest: 0,
            onApplied: vi.fn(),
            onPrepareGeneration: vi.fn(),
        };
        const firstFlow = {
            id: 1,
            status: 'preparing' as const,
            messages: [{role: 'assistant' as const, text: '전달 근무에 빈칸이 있어요.'}],
        };
        const view = render(<AiConversationSidebar {...props} autofillFlow={firstFlow} preparation={<p>준비 선택지</p>} />);

        await screen.findByText('전달 근무에 빈칸이 있어요.');

        const confirmedFlow = {
            ...firstFlow,
            status: 'running' as const,
            messages: [
                ...firstFlow.messages,
                {role: 'user' as const, text: '이대로 진행할게요'},
                {role: 'assistant' as const, text: 'AI가 바꾸면 안 되는 근무가 있나요?'},
                {role: 'user' as const, text: '이대로 AI 채우기'},
            ],
        };

        view.rerender(<AiConversationSidebar {...props} generationRequest={1} autofillFlow={confirmedFlow} />);
        await screen.findByText(/계산 결과를 확인해 주세요.|Your schedule is ready/);
        expect(screen.getByText('전달 근무에 빈칸이 있어요.')).toBeVisible();
        expect(screen.getByText('이대로 진행할게요')).toBeVisible();
        expect(screen.getByText('이대로 AI 채우기')).toBeVisible();

        const panel = screen.getByRole('complementary');

        expect(panel.textContent).toMatch(
            /전달 근무에 빈칸이 있어요.[\s\S]*이대로 진행할게요[\s\S]*이대로 AI 채우기[\s\S]*(계산 결과를 확인해 주세요.|Your schedule is ready)/,
        );
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.confirm).not.toHaveBeenCalled();
        expect(mocks.create).not.toHaveBeenCalled();

        expect(screen.queryByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.editSchedule')})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: i18n.t('aiAdjust.chat.regenerate')})).not.toBeInTheDocument();
        expect(props.onPrepareGeneration).not.toHaveBeenCalled();
        expect(mocks.execute).toHaveBeenCalledOnce();
    });

    it('waits for preparation before dispatching a confirmed rebuild only once', async () => {
        const props = {
            open: true,
            onClose: vi.fn(),
            wardId: 1,
            teamId: 2,
            year: 2026,
            month: 11,
            shift: {} as TShift,
            adjustEnabled: true,
            generationRequest: 1,
            rebuildRequest: 0,
            generationFillPolicy: 'REBUILD_UNLOCKED' as const,
            onApplied: vi.fn(),
        };
        const view = render(<AiConversationSidebar {...props} preparation={<p>Choose fixed shifts</p>} />);

        await waitFor(() =>
            expect(screen.getByRole('complementary', {name: i18n.t('aiAdjust.title')})).toHaveAttribute('data-loading', 'false'),
        );
        expect(mocks.execute).not.toHaveBeenCalled();
        view.rerender(<AiConversationSidebar {...props} />);
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]![1]).toMatchObject({
            operationType: 'GENERATE',
            fillPolicy: 'REBUILD_UNLOCKED',
            rebuildConfirmed: true,
        });
        view.rerender(<AiConversationSidebar {...props} preparation={<p>New attempt</p>} />);
        view.rerender(<AiConversationSidebar {...props} />);
        expect(mocks.execute).toHaveBeenCalledOnce();
    });

    it.each([
        [409, 'AI_QUOTA_EXHAUSTED'],
        [403, 'SCHEDULE_AUTOFILL_ADJUST_NOT_ALLOWED'],
        [429, 'SCHEDULE_AUTOFILL_RATE_LIMIT_EXCEEDED'],
    ])('shows blocked execution in chat without an unresolved pending request: %s / %s', async (code, serverCode) => {
        mocks.execute.mockRejectedValue(Object.assign(new Error('약 10분 후 다시 시도해 주세요.'), {code, serverCode}));
        renderSidebar({generationRequest: 1});

        const alert = await screen.findByRole('alert');

        expect(alert).toBeVisible();
        expect(screen.queryByRole('button', {name: /결과 다시 확인하기|Check execution history/})).not.toBeInTheDocument();
        expect(sessionStorage.length).toBe(0);
        expect(mocks.execute).toHaveBeenCalledOnce();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it('explains a stored quota failure when the conversation is reopened', async () => {
        current = {
            ...current,
            operations: [{...operation, executionStatus: 'FAILED', failureReason: 'AI_QUOTA_EXHAUSTED', resultVersionId: null}],
        };
        renderSidebar();
        expect(await screen.findByRole('alert')).toHaveTextContent(/횟수를 모두|all your AI attempts/);
        expect(screen.queryByText('AI_QUOTA_EXHAUSTED')).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('retains the typed request and shows permission errors in the conversation', async () => {
        mocks.interpret.mockRejectedValue(Object.assign(new Error('forbidden'), {code: 403}));

        const first = renderSidebar();

        await waitFor(() =>
            expect(screen.getByRole('complementary', {name: i18n.t('aiAdjust.title')})).toHaveAttribute('data-loading', 'false'),
        );
        await screen.findByRole('textbox');
        await userEvent.type(screen.getByRole('textbox'), '오프 균형을 맞춰줘');
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        expect(await screen.findByRole('alert')).toHaveTextContent(/권한|access/);
        expect(screen.getByRole('textbox')).toHaveValue('오프 균형을 맞춰줘');
        expect(mocks.execute).not.toHaveBeenCalled();

        const message = i18n.t('aiAdjust.failure.access');

        first.unmount();
        renderSidebar();
        await waitFor(() =>
            expect(screen.getByRole('complementary', {name: i18n.t('aiAdjust.title')})).toHaveAttribute('data-loading', 'false'),
        );
        expect(screen.getByRole('textbox')).toHaveValue('오프 균형을 맞춰줘');

        const history = await screen.findByRole('region', {name: i18n.t('aiConversationSidebar.previousRequestFailed')});

        for (const line of message.split('\n')) expect(within(history).getByText(line)).toBeVisible();

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(mocks.interpret).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('interprets a message without executing the solver before confirmation', async () => {
        mocks.interpret.mockImplementation(async () => {
            const turn = {
                eventId: 2,
                sequence: 2,
                actor: 'ASSISTANT',
                type: 'INTERPRETATION',
                text: null,
                interpretationId: 'i:1',
                baseRevision: 0,
                contextHash: 'rules:1',
                interpretation: {items: [], llmPrompt: '연속 근무를 줄여줘', strength: 'NORMAL' as const, unmapped: []},
                createdAt: source.createdAt,
            };

            current = {...current, turns: [turn], conversation: {...current.conversation, latestInterpretationId: 'i:1'}};

            return turn;
        });
        renderSidebar();
        await waitFor(() =>
            expect(screen.getByRole('complementary', {name: i18n.t('aiAdjust.title')})).toHaveAttribute('data-loading', 'false'),
        );
        await screen.findByRole('textbox');
        await userEvent.type(screen.getByRole('textbox'), '연속 근무를 줄여줘');
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        await screen.findByText(i18n.t('aiAdjust.understood'));
        expect(mocks.interpret).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('does not overwrite a manual edit made while downloading the calculated result', async () => {
        current.operations = [{...operation, result: successfulResult}];

        let finish!: (version: TResultVersion) => void;

        mocks.execute.mockResolvedValue({...operation, result: successfulResult});
        mocks.version.mockImplementation((id: string) =>
            id === source.versionId
                ? Promise.resolve(source)
                : new Promise<TResultVersion>((resolve) => {
                      finish = resolve;
                  }),
        );
        renderSidebar({generationRequest: 1});
        await waitFor(() => expect(mocks.version).toHaveBeenCalledWith('result:1'));
        act(() => {
            useShiftEditorStore.getState().setDoc({...useShiftEditorStore.getState().doc, rows: [{workerId: '1', cells: ['E']}]});
        });
        await act(async () => {
            finish({...source, versionId: 'result:1', cells: [{...cell, wardShiftTypeId: 1, shiftCode: 'D'}]});
        });
        await screen.findByText(
            '계산하는 동안 근무표가 바뀌어 새 결과를 바로 반영하지 않았어요. 수정한 근무표는 유지했고 계산 결과는 기록에 남겼어요.',
        );
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['E']);
        expectNoLocalApplicationClaim();
        expect(
            screen.getByText(
                '계산하는 동안 근무표가 바뀌어 새 결과를 바로 반영하지 않았어요. 수정한 근무표는 유지했고 계산 결과는 기록에 남겼어요.',
            ),
        ).toBeVisible();
    });
    it('rebuilds unlocked assignments once when the same-conditions option is selected', async () => {
        current.operations = [];
        mocks.execute.mockImplementationOnce(async () => {
            const completed = {...operation, fillPolicy: 'REBUILD_UNLOCKED' as const};

            current = {...current, operations: [completed]};

            return completed;
        });
        renderSidebar();

        const choices = await screen.findByRole('group', {name: '근무표를 어떻게 할까요?'});

        expect(within(choices).getAllByRole('button')).toHaveLength(2);
        expect(choices.closest('.ai-adjust-chat-scroll')).toBeInTheDocument();
        expect(choices.closest('footer')).toBeNull();
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
        await userEvent.click(within(choices).getByRole('button', {name: '같은 조건으로 다시 만들고 싶어요'}));
        expect(screen.getByText('같은 조건으로 다시 만들고 싶어요').closest('[data-conversation-bubble="user"]')).toBeVisible();
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({
            operationType: 'GENERATE',
            fillPolicy: 'REBUILD_UNLOCKED',
            rebuildConfirmed: true,
        });
    });
    it('opens and focuses the change composer after choosing to adjust the current schedule', async () => {
        current.operations = [];
        renderSidebar();

        const choices = await screen.findByRole('group', {name: '근무표를 어떻게 할까요?'});
        const composerArea = choices.closest('.ai-adjust-sidebar')?.querySelector('footer');

        expect(choices.closest('.ai-adjust-chat-scroll')).toBeInTheDocument();
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(screen.queryByRole('region', {name: i18n.t('aiAdjust.examples')})).not.toBeInTheDocument();
        await selectScheduleChanges();
        expect(await screen.findByRole('textbox')).toBeVisible();
        expect(composerArea).toContainElement(screen.getByRole('textbox'));
        expect(screen.getByRole('textbox')).toHaveFocus();
        expect(screen.getByText('근무표를 어떻게 할까요?')).toBeVisible();
        expect(screen.getByText('지금 근무표에서 바꾸고 싶은 부분이 있어요').closest('[data-conversation-bubble="user"]')).toBeVisible();
        expect(screen.getByText('근무표를 어떻게 바꿀까요?')).toBeVisible();
        expect(document.querySelector('.ai-adjust-chat-scroll')).toHaveAttribute('data-composer-hidden', 'false');

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        await userEvent.type(screen.getByRole('textbox'), '휴무도 고르게 해줘');

        const examples = screen.getByRole('region', {name: i18n.t('aiAdjust.examples')});

        expect(within(examples).getAllByRole('button')).toHaveLength(3);
        await userEvent.click(within(examples).getByRole('button', {name: '김 간호사 1일 D 근무 빼줘'}));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.getByRole('textbox')).toHaveValue('휴무도 고르게 해줘\n김 간호사 1일 D 근무 빼줘');
        await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus());
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it.each(['RUNNING', 'RESULT_READY', 'UNKNOWN'] as const)(
        'hides change prompts until calculation resolves: %s',
        async (executionStatus) => {
            current.operations = [{...operation, executionStatus, resultVersionId: null}];

            const view = renderSidebar();

            await screen.findByRole('status', {name: /근무표를|결과를/});
            expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
            expect(screen.queryByRole('region', {name: i18n.t('aiAdjust.examples')})).not.toBeInTheDocument();
            current.operations = [operation];
            view.rerender(sidebarElement({open: false}));
            view.rerender(sidebarElement());
            expect(await screen.findByRole('textbox')).toBeVisible();
            expect(screen.getByRole('region', {name: i18n.t('aiAdjust.examples')})).toBeVisible();
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(screen.queryByRole('status', {name: /근무표를|결과를/})).not.toBeInTheDocument();
            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );

    it('keeps examples hidden for follow-ups and restores them only when starting a new request', async () => {
        current.operations = [{...operation, sequence: 2}];
        current.turns = [
            {
                eventId: 1,
                sequence: 1,
                actor: 'USER',
                type: 'REQUEST',
                text: '이전 요청',
                interpretationId: null,
                baseRevision: 0,
                contextHash: null,
                interpretation: null,
                createdAt: source.createdAt,
            },
        ];
        mocks.sync.mockImplementation(async () => current);
        mocks.startSegment.mockImplementation(async () => startFreshSection());

        const view = renderSidebar();
        const input = await screen.findByRole('textbox');

        await userEvent.type(input, '기존 요청도 유지해줘');

        expect(screen.queryByRole('region', {name: i18n.t('aiAdjust.examples')})).not.toBeInTheDocument();
        view.rerender(sidebarElement({open: false}));
        view.rerender(sidebarElement());
        expect(screen.queryByRole('region', {name: i18n.t('aiAdjust.examples')})).not.toBeInTheDocument();
        expect(input).toHaveValue('기존 요청도 유지해줘');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.chat.restart')}));
        await selectScheduleChanges();
        expect(await screen.findByRole('region', {name: i18n.t('aiAdjust.examples')})).toBeVisible();
        expect(screen.getByRole('textbox')).toHaveValue('');
        expect(mocks.startSegment).toHaveBeenCalledOnce();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('limits inline examples to two when preparation already fills the conversation', async () => {
        renderSidebar({
            autofillFlow: {
                id: 99,
                status: 'completed',
                messages: [
                    {role: 'assistant', text: '근무표를 확인했어요.'},
                    {role: 'user', text: '입력한 근무를 유지해줘.'},
                    {role: 'assistant', text: '고정한 근무는 그대로 둘게요.'},
                ],
            },
        });

        await screen.findByText('고정한 근무는 그대로 둘게요.');

        const examples = screen.getByRole('region', {name: i18n.t('aiAdjust.examples')});

        expect(within(examples).getAllByRole('button')).toHaveLength(2);
        expect(screen.getByRole('textbox')).toBeVisible();
    });

    it.each([0, 2])('adjusts only after confirmation using the current draft revision %s', async (revision) => {
        if (revision) {
            mocks.draftShiftTypeId = 3;
            current = {
                ...current,
                draft: {...source, versionId: 'manual:latest', cells: [{...cell, wardShiftTypeId: 3, shiftCode: 'N'}]},
                conversation: {...current.conversation, revision, currentVersionId: 'manual:latest'},
            };

            const doc = useShiftEditorStore.getState().doc;

            useShiftEditorStore.getState().setDoc({...doc, rows: [{...doc.rows[0], cells: ['N']}]});
        }

        const latestCells = structuredClone(current.draft.cells);

        mocks.interpret.mockImplementation(async () => {
            const turn = {
                eventId: 2,
                sequence: 2,
                actor: 'ASSISTANT',
                type: 'INTERPRETATION',
                text: null,
                interpretationId: 'i:1',
                baseRevision: revision,
                contextHash: 'rules:1',
                interpretation: {items: [], llmPrompt: '연속 근무를 줄여줘', strength: 'NORMAL' as const, unmapped: []},
                createdAt: source.createdAt,
            };

            current = {...current, turns: [turn], conversation: {...current.conversation, latestInterpretationId: 'i:1'}};

            return turn;
        });

        mocks.confirm.mockImplementation(async () => {
            const confirmed = {
                ...current.turns[0]!,
                eventId: 3,
                sequence: 3,
                type: 'INTERPRETATION_CONFIRMED',
                interpretationId: 'confirmed:1',
            };

            current = {
                ...current,
                turns: [...current.turns, confirmed],
                conversation: {...current.conversation, latestInterpretationId: 'confirmed:1'},
            };

            return confirmed;
        });

        let finishPreparation!: () => void;

        const prepare = vi.fn(
            () =>
                new Promise<void>((resolve) => {
                    finishPreparation = resolve;
                }),
        );

        renderSidebar({onPrepareAdjustment: prepare});
        await waitFor(() =>
            expect(screen.getByRole('complementary', {name: i18n.t('aiAdjust.title')})).toHaveAttribute('data-loading', 'false'),
        );
        await screen.findByRole('textbox');
        await userEvent.type(screen.getByRole('textbox'), '연속 근무를 줄여줘');
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));

        const apply = await screen.findByRole('button', {name: /수정 내용 반영하기|Apply changes/});

        expect(apply).toBeDisabled();
        await userEvent.click(screen.getByRole('button', {name: /이 내용으로 정하기|Confirm these details/}));
        await waitFor(() => expect(screen.getByRole('button', {name: /수정 내용 반영하기|Apply changes/})).toBeEnabled());
        expect(mocks.execute).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', {name: /수정 내용 반영하기|Apply changes/}));
        expect(prepare).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
        await act(async () => finishPreparation());
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({
            operationType: 'ADJUST',
            expectedRevision: revision,
            interpretationId: 'confirmed:1',
        });
        expect(current.draft.cells).toEqual(latestCells);
        expect(mocks.interpret.mock.calls[0]?.[1]).toMatchObject({expectedRevision: revision, text: '연속 근무를 줄여줘'});
        expect(mocks.execute.mock.calls[0]?.[1]).not.toHaveProperty('fillPolicy');
        expect(mocks.execute.mock.calls[0]?.[1]).not.toHaveProperty('rebuildConfirmed');
    });
    it.each([false, true])(
        'retains reviewed items after preparation edits and requires review if free text changes: %s',
        async (changedPrompt) => {
            const items = [{kind: 'KNOB' as const, knob: 'CLUSTERING' as const, value: 1, displayLabel: '근무 모으기'}];
            const turn = {
                eventId: 2,
                sequence: 2,
                actor: 'ASSISTANT',
                type: 'INTERPRETATION_CONFIRMED',
                text: null,
                interpretationId: 'i:1',
                baseRevision: 0,
                contextHash: 'rules:1',
                interpretation: {items, llmPrompt: '연속 근무를 줄여줘', strength: 'NORMAL' as const, unmapped: []},
                createdAt: source.createdAt,
            };

            current = {...current, turns: [turn], conversation: {...current.conversation, latestInterpretationId: 'i:1'}};
            mocks.sync.mockImplementation(async () => {
                current = {
                    ...current,
                    draft: {...source, cells: [{...cell, fixed: true}]},
                    conversation: {...current.conversation, revision: 1},
                };

                return current;
            });
            mocks.interpret.mockImplementation(async () => {
                const refreshed = {
                    ...turn,
                    eventId: 3,
                    sequence: 3,
                    interpretationId: 'i:2',
                    baseRevision: 1,
                    interpretation: {
                        ...turn.interpretation,
                        items: [],
                        llmPrompt: changedPrompt ? '새로운 조건' : turn.interpretation.llmPrompt,
                    },
                };

                current = {
                    ...current,
                    turns: [...current.turns, refreshed],
                    conversation: {...current.conversation, latestInterpretationId: 'i:2'},
                };

                return refreshed;
            });
            mocks.confirm.mockImplementation(async (_id, _interpretationId, _revision, confirmedItems) => {
                const confirmed = {
                    ...current.turns[current.turns.length - 1]!,
                    eventId: 4,
                    sequence: 4,
                    interpretationId: 'i:3',
                    type: 'INTERPRETATION_CONFIRMED',
                    interpretation: {...current.turns[current.turns.length - 1]!.interpretation!, items: confirmedItems},
                };

                current = {
                    ...current,
                    turns: [...current.turns, confirmed],
                    conversation: {...current.conversation, latestInterpretationId: 'i:3'},
                };

                return confirmed;
            });

            const prepare = vi.fn(async () => {
                mocks.draftFixed = true;
            });

            renderSidebar({onPrepareAdjustment: prepare});
            await userEvent.click(await screen.findByRole('button', {name: /수정 내용 반영하기|Apply changes/}));
            await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith(1, 'i:2', 1, items));

            if (changedPrompt) {
                await screen.findByText(/수정 조건을 한 번 더 확인|review the updated conditions/);
                expect(mocks.execute).not.toHaveBeenCalled();
                await userEvent.click(screen.getByRole('button', {name: /수정 내용 반영하기|Apply changes/}));
            }

            await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
            expect(prepare).toHaveBeenCalledOnce();
            expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({
                expectedRevision: 1,
                interpretationId: 'i:3',
                operationType: 'ADJUST',
            });
        },
    );

    it('starts with a clear conversation while preserving the current schedule and stored history', async () => {
        current = {
            ...current,
            turns: [
                {
                    eventId: 1,
                    sequence: 1,
                    actor: 'USER',
                    type: 'MESSAGE',
                    text: '이전 요청',
                    interpretationId: null,
                    baseRevision: 0,
                    contextHash: 'rules:1',
                    interpretation: null,
                    createdAt: source.createdAt,
                },
            ],
        };
        mocks.startSegment.mockImplementationOnce(startFreshSection);

        const draft = useShiftEditorStore.getState().doc;

        renderSidebar();
        await screen.findByText('이전 요청');
        expect(screen.getByRole('textbox')).toBeVisible();
        await userEvent.click(screen.getByRole('button', {name: /새 요청|New request/}));
        await screen.findByRole('group', {name: '근무표를 어떻게 할까요?'});
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(screen.queryByText(/8cb64676/)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '서버 작업표 불러오기'})).not.toBeInTheDocument();
        expect(mocks.startSegment).toHaveBeenCalledWith(1, 'source:1', 0);
        expect(screen.queryByText('이전 요청')).not.toBeInTheDocument();
        expect(screen.queryByText(/여기서부터 새 요청|New requests/)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: /근무표 살펴보기|Explore schedule/})).not.toBeInTheDocument();
        expect(screen.queryByRole('group', {name: i18n.t('aiAdjust.snapshot.nextAction')})).not.toBeInTheDocument();
        expect(current.turns.some((turn) => turn.text === '이전 요청')).toBe(true);
        expect(current.operations).toEqual([operation]);
        expect(screen.queryByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.editSchedule')})).not.toBeInTheDocument();
        await selectScheduleChanges();
        expect(screen.getByRole('textbox')).toHaveValue('');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.offExample')}));
        expect(screen.getByRole('textbox')).toHaveValue(i18n.t('aiAdjust.offExample'));
        expect(screen.getByText(i18n.t('aiAdjust.chat.welcome'))).toBeVisible();
        expect(screen.queryByRole('button', {name: i18n.t('aiAdjust.chat.regenerate')})).not.toBeInTheDocument();
        expect(useShiftEditorStore.getState().doc).toEqual(draft);
        expect(mocks.branch).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });
    it('keeps a cleared conversation fresh after remount and ignores a late reply from before the reset', async () => {
        current = {
            ...current,
            turns: [
                {
                    eventId: 1,
                    sequence: 1,
                    actor: 'USER',
                    type: 'MESSAGE',
                    text: '이전 요청',
                    interpretationId: null,
                    baseRevision: 0,
                    contextHash: 'rules:1',
                    interpretation: null,
                    createdAt: source.createdAt,
                },
            ],
        };
        mocks.startSegment.mockImplementationOnce(startFreshSection);

        const first = renderSidebar();

        await screen.findByText('이전 요청');
        await userEvent.click(screen.getByRole('button', {name: '새 요청'}));
        await screen.findByRole('group', {name: '근무표를 어떻게 할까요?'});
        first.unmount();

        const segment = current.turns[current.turns.length - 1];
        const expired: TConversationTurn = {
            ...segment,
            eventId: segment.eventId + 1,
            sequence: segment.sequence + 1,
            actor: 'ASSISTANT',
            type: 'SEMANTIC_PLAN_EXPIRED',
            text: '늦게 도착한 이전 요청',
            interpretationId: 'expired:before-reset',
            baseRevision: segment.baseRevision - 1,
            semanticPlan: {
                planId: 'expired:plan',
                planHash: 'a'.repeat(64),
                sourceVersionId: source.versionId,
                state: 'EXPIRED',
                summary: '이전 요청의 만료된 결과예요.',
                confirmationAllowed: false,
                reasonCodes: [],
                conditions: [],
            },
        };

        current = {...current, turns: [...current.turns, expired]};
        mocks.list.mockResolvedValue([current.conversation, {...current.conversation, conversationId: 2}]);
        mocks.interpret.mockImplementationOnce(async (_id: number, request: {text: string; expectedRevision: number}) => {
            const message: TConversationTurn = {
                ...segment,
                eventId: expired.eventId + 1,
                sequence: expired.sequence + 1,
                actor: 'USER',
                type: 'MESSAGE',
                text: request.text,
                baseRevision: request.expectedRevision,
            };
            const reply: TConversationTurn = {
                ...message,
                eventId: message.eventId + 1,
                sequence: message.sequence + 1,
                actor: 'ASSISTANT',
                text: '새 요청을 확인했어요.',
                interpretationId: 'new:1',
            };

            current = {
                ...current,
                turns: [...current.turns, message, reply],
                conversation: {...current.conversation, latestInterpretationId: reply.interpretationId},
            };

            return reply;
        });
        renderSidebar();

        await screen.findByRole('group', {name: '근무표를 어떻게 할까요?'});
        expect(screen.queryByText('이전 요청')).not.toBeInTheDocument();
        expect(screen.queryByText('늦게 도착한 이전 요청')).not.toBeInTheDocument();
        expect(screen.queryByRole('region', {name: '요청 조건 확인'})).not.toBeInTheDocument();
        expect(screen.queryByText(/이전 대화 기록/)).not.toBeInTheDocument();
        expect(screen.queryByTestId('conversation-result-preview')).not.toBeInTheDocument();
        await selectScheduleChanges();
        await userEvent.type(screen.getByRole('textbox'), '이번에는 휴무를 고르게 배정해줘');
        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0][1]).toMatchObject({text: '이번에는 휴무를 고르게 배정해줘', expectedRevision: 1});
        expect(mocks.interpret.mock.calls[0][1]).not.toHaveProperty('previousInterpretationId');
        expect(await screen.findByText('새 요청을 확인했어요.')).toBeVisible();
        expect(screen.getByText('이번에는 휴무를 고르게 배정해줘')).toBeVisible();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(screen.queryByText('이전 요청')).not.toBeInTheDocument();
        expect(screen.queryByText('늦게 도착한 이전 요청')).not.toBeInTheDocument();
    });
    it.each(['running', 'paused'] as const)(
        'clears %s preparation, local choices and unsent input even before the parent removes the old flow',
        async (status) => {
            mocks.startSegment.mockImplementationOnce(startFreshSection).mockImplementationOnce(startFreshSection);

            const onNewConversation = vi.fn();
            const view = renderSidebar({
                onNewConversation,
                autofillFlow: {
                    id: 5,
                    status,
                    messages: [{role: 'assistant', text: '이전 준비 단계 안내'}],
                },
            });

            await screen.findByText('이전 준비 단계 안내');
            await userEvent.click(screen.getByRole('button', {name: '새 요청'}));
            await screen.findByRole('group', {name: '근무표를 어떻게 할까요?'});
            expect(screen.queryByText('이전 준비 단계 안내')).not.toBeInTheDocument();
            expect(onNewConversation).toHaveBeenCalledOnce();
            view.rerender(sidebarElement({onNewConversation}));
            await selectScheduleChanges();
            await userEvent.type(screen.getByRole('textbox'), '보내지 않은 요청');
            expect(screen.queryByText(i18n.t('aiAdjust.chat.askChanges'))).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', {name: '새 요청'}));
            await screen.findByRole('group', {name: '근무표를 어떻게 할까요?'});
            expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
            await selectScheduleChanges();
            expect(screen.getByRole('textbox')).toHaveValue('');
            expect(onNewConversation).toHaveBeenCalledTimes(2);
            expect(mocks.interpret).not.toHaveBeenCalled();
            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );
    it('keeps the conversation and unsent input when starting a new request fails', async () => {
        current.turns = [
            {
                eventId: 1,
                sequence: 1,
                actor: 'USER',
                type: 'MESSAGE',
                text: '지금까지의 요청',
                interpretationId: null,
                baseRevision: 0,
                contextHash: 'rules:1',
                interpretation: null,
                createdAt: source.createdAt,
            },
        ];
        mocks.startSegment.mockRejectedValueOnce(new Error('offline'));

        const onNewConversation = vi.fn();
        const draft = useShiftEditorStore.getState().doc;

        renderSidebar({onNewConversation});
        await screen.findByText('지금까지의 요청');
        await screen.findByRole('textbox');
        await userEvent.type(screen.getByRole('textbox'), '작성 중인 요청');
        await userEvent.click(screen.getByRole('button', {name: '새 요청'}));
        await screen.findByRole('alert');
        expect(screen.getByText('지금까지의 요청')).toBeVisible();
        expect(screen.getByRole('textbox')).toHaveValue('작성 중인 요청');
        expect(screen.queryByTestId('conversation-result-preview')).not.toBeInTheDocument();
        expect(onNewConversation).not.toHaveBeenCalled();
        expect(useShiftEditorStore.getState().doc).toEqual(draft);
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });
    it.each(['RUNNING', 'RESULT_READY', 'UNKNOWN'] as const)('cannot clear an unresolved execution: %s', async (executionStatus) => {
        current.operations = [{...operation, executionStatus, applyStatus: 'PENDING', resultVersionId: null}];
        renderSidebar();

        const reset = await screen.findByRole('button', {name: '새 요청'});

        await waitFor(() => expect(reset).toBeDisabled());
        await userEvent.click(reset);
        expect(mocks.startSegment).not.toHaveBeenCalled();
    });
    it('retains manual edits during a saved-result transition and resumes with the current server revision', async () => {
        mocks.startSegment.mockImplementation(async () => {
            useShiftEditorStore.getState().setDoc({...useShiftEditorStore.getState().doc, rows: [{workerId: '1', cells: ['E']}]});
            mocks.draftShiftTypeId = 2;
            current = {
                ...current,
                conversation: {...current.conversation, revision: 1, latestInterpretationId: null},
                draft: {...source, versionId: 'result:1', cells: [{...cell, wardShiftTypeId: 1, shiftCode: 'D'}]},
            };

            return current;
        });
        mocks.sync.mockImplementation(async (_id: number, request: {expectedRevision: number; cells: typeof source.cells}) => {
            expect(request.expectedRevision).toBe(1);
            current = {...current, conversation: {...current.conversation, revision: 2}, draft: {...current.draft, cells: request.cells}};

            return current;
        });

        const older = {...current, conversation: {...current.conversation, conversationId: 9}};

        mocks.list.mockResolvedValue([current.conversation, older.conversation]);
        mocks.detail.mockImplementation(async (id: number) => (id === 9 ? older : current));
        renderSidebar();
        await userEvent.click(await screen.findByText(/이전 대화 기록|Earlier conversation/));
        await userEvent.click(await screen.findByRole('button', {name: /근무표 살펴보기|Explore schedule/}));

        const continueResult = await screen.findByRole('button', {name: /이 결과로 돌아가기|Restore this earlier result/});

        await waitFor(() => expect(continueResult).toBeEnabled());
        await userEvent.click(continueResult);
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

        const pending = await screen.findByRole('button', {name: /저장된 이전 결과로 복원하기|Restore the saved earlier result/});

        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['E']);
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        await userEvent.click(pending);
        await waitFor(() => expect(mocks.applyAdjustedDoc).toHaveBeenCalledOnce());
        expect(mocks.sync).toHaveBeenCalled();
        expect(current.conversation.revision).toBe(2);
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('keeps newer manual edits when they occur while resuming a saved result', async () => {
        mocks.startSegment.mockImplementation(async () => {
            useShiftEditorStore.getState().setDoc({...useShiftEditorStore.getState().doc, rows: [{workerId: '1', cells: ['E']}]});
            mocks.draftShiftTypeId = 2;
            current = {
                ...current,
                conversation: {...current.conversation, revision: 1, latestInterpretationId: null},
                draft: {...source, versionId: 'result:1', cells: [{...cell, wardShiftTypeId: 1, shiftCode: 'D'}]},
            };

            return current;
        });
        mocks.sync.mockImplementation(async (_id: number, request: {expectedRevision: number; cells: typeof source.cells}) => {
            useShiftEditorStore.getState().setDoc({...useShiftEditorStore.getState().doc, rows: [{workerId: '1', cells: ['N']}]});
            expect(request.expectedRevision).toBe(1);
            current = {...current, conversation: {...current.conversation, revision: 2}, draft: {...current.draft, cells: request.cells}};

            return current;
        });

        const older = {...current, conversation: {...current.conversation, conversationId: 9}};

        mocks.list.mockResolvedValue([current.conversation, older.conversation]);
        mocks.detail.mockImplementation(async (id: number) => (id === 9 ? older : current));
        renderSidebar();
        await userEvent.click(await screen.findByText(/이전 대화 기록|Earlier conversation/));
        await userEvent.click(await screen.findByRole('button', {name: /근무표 살펴보기|Explore schedule/}));

        const continueResult = await screen.findByRole('button', {name: /이 결과로 돌아가기|Restore this earlier result/});

        await waitFor(() => expect(continueResult).toBeEnabled());
        await userEvent.click(continueResult);
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

        const pending = await screen.findByRole('button', {name: /저장된 이전 결과로 복원하기|Restore the saved earlier result/});

        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['E']);
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        await userEvent.click(pending);
        await screen.findByText('작성 중인 근무표가 바뀌어 이전 결과로 돌아가지 않았어요.');
        expect(screen.getByText('현재 내용을 확인한 뒤 다시 선택해 주세요.')).toBeVisible();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['N']);
        expect(mocks.sync).toHaveBeenCalled();
        expect(current.conversation.revision).toBe(2);
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('retains the latest interpretation when continuing an existing conversation', async () => {
        const turn = {
            eventId: 2,
            sequence: 2,
            actor: 'ASSISTANT',
            type: 'INTERPRETATION',
            text: null,
            interpretationId: 'i:1',
            baseRevision: 0,
            contextHash: 'rules:1',
            interpretation: {items: [], llmPrompt: '연속 근무를 줄여줘', unmapped: []},
            createdAt: source.createdAt,
        };

        current = {...current, turns: [turn], conversation: {...current.conversation, latestInterpretationId: 'i:1'}};
        mocks.interpret.mockResolvedValue({...turn, interpretationId: 'i:2'});
        renderSidebar();
        await screen.findByText(i18n.t('aiAdjust.understood'));
        await userEvent.type(screen.getByRole('textbox'), '오프도 고르게 배치해줘');
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0]?.[1]).toMatchObject({previousInterpretationId: 'i:1', change: 'ADD'});
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('uses the first visible nurse and the ward night code in inline examples', async () => {
        useShiftEditorStore.getState().setDoc({
            columns: ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'],
            rows: [
                {workerId: '2', cells: ['O', 'O', 'O', 'O', 'O']},
                {workerId: '1', cells: ['O', 'O', 'O', 'O', 'O']},
            ],
            workerMeta: {'1': {name: '김 간호사', nurseId: 1}, '2': {name: '첫 행 간호사', nurseId: 2}},
            fixedCells: {},
            requestCells: {},
        });
        useShiftEditorStore.getState().setSemanticExecutionEnabled(true);
        renderSidebar({
            shift: {
                lastDays: [],
                days: [{day: 1, dayType: 'workday'}],
                divisionShiftNurses: [],
                wardShiftTypes: [
                    {
                        wardShiftTypeId: 13,
                        shortName: 'N12',
                        name: '2교대 야간',
                        color: '#397dff',
                        isDefault: true,
                        isOff: false,
                        isCounted: true,
                        startTime: '19:00',
                        endTime: '07:00',
                        classification: 'NIGHT',
                    },
                ],
            } as TShift,
        });
        await screen.findByRole('textbox');

        const example = screen.getByRole('button', {name: '첫 행 간호사 1~5일 N12 근무 빼줘'});

        await userEvent.click(example);

        const input = screen.getByRole('textbox');

        expect(input).toHaveAttribute('placeholder', i18n.t('aiConversationSidebar.describeChanges'));
        expect(input).toHaveValue('첫 행 간호사 1~5일 N12 근무 빼줘');
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it.each([
        {language: 'ja', name: '田中花子', request: '1日～5日は田中花子さんにD勤務を入れないでください'},
        {language: 'zh', name: '王小梅', request: '1日至5日不要给王小梅排 D 班'},
        {language: 'zh-TW', name: '陳怡君', request: '1 日至 5 日不要幫陳怡君排 D 班'},
        {language: 'th', name: 'มาลี', request: 'อย่าจัดเวร D ให้ มาลี ในวันที่ 1–5'},
        {language: 'vi', name: 'Linh', request: 'Đừng xếp ca D cho Linh vào ngày 1–5'},
    ])('shows a localized request example and sends the selected $language locale', async ({language, name, request}) => {
        await i18n.changeLanguage(language);
        current.operations = [];
        useShiftEditorStore.getState().setSemanticExecutionEnabled(true);
        useShiftEditorStore.getState().setDoc({
            columns: ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'],
            rows: [{workerId: '1', cells: ['O', 'O', 'O', 'O', 'O']}],
            workerMeta: {'1': {name, nurseId: 1}},
            fixedCells: {},
            requestCells: {},
        });
        mocks.interpret.mockResolvedValueOnce({interpretationId: 'localized:1'});
        renderSidebar();

        expect(screen.getByRole('complementary', {name: i18n.t('aiAdjust.title')})).toBeVisible();
        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.entry.modify')}));

        const input = await screen.findByRole('textbox', {name: i18n.t('aiConversationSidebar.yourChanges')});

        expect(input).toHaveAttribute('placeholder', i18n.t('aiConversationSidebar.describeChanges'));
        await userEvent.click(screen.getByRole('button', {name: request}));
        expect(input).toHaveValue(request);
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret).toHaveBeenCalledWith(1, expect.objectContaining({text: request, language}));
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('binds semantic confirmation and calculation to the reviewed plan without raw items', async () => {
        const proposal = {
            eventId: 2,
            sequence: 2,
            actor: 'ASSISTANT',
            type: 'SEMANTIC_PLAN',
            text: null,
            interpretationId: 'plan:proposal',
            baseRevision: 0,
            contextHash: 'rules:1',
            interpretation: null,
            createdAt: source.createdAt,
            semanticPlan: {
                planId: 'plan:1',
                planHash: 'a'.repeat(64),
                sourceVersionId: source.versionId,
                state: 'PREVIEW_READY',
                summary: '대상·기간·조건을 확인한 뒤 진행해 주세요.',
                confirmationAllowed: true,
                reasonCodes: [],
                conditions: [
                    {
                        intentId: 'i:1',
                        action: 'FORBID' as const,
                        nurseIds: [1],
                        dates: ['2026-11-01', '2026-11-02'],
                        shiftCodes: ['N'],
                        quantifier: 'EACH' as const,
                        modality: 'HARD' as const,
                        operator: null,
                        count: null,
                        sourceSpan: {quote: '김 간호사 1~2일 N 금지'},
                    },
                ],
            },
        };

        current = {
            ...current,
            turns: [proposal],
            conversation: {...current.conversation, latestInterpretationId: proposal.interpretationId},
        };
        mocks.confirmPlan.mockImplementation(async () => {
            const confirmed = {
                ...proposal,
                eventId: 3,
                sequence: 3,
                type: 'SEMANTIC_PLAN_CONFIRMED',
                interpretationId: 'plan:confirmed',
                semanticPlan: {...proposal.semanticPlan, state: 'CONFIRMED', confirmationAllowed: false},
            };

            current = {
                ...current,
                turns: [proposal, confirmed],
                conversation: {...current.conversation, latestInterpretationId: confirmed.interpretationId},
            };

            return confirmed;
        });
        renderSidebar();
        expect(await screen.findByText('11월 1~2일', {exact: false})).toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', {name: /이대로 수정하기|Adjust with these conditions/}));
        await waitFor(() => expect(mocks.confirmPlan).toHaveBeenCalledWith(1, 'plan:proposal', 0, 'a'.repeat(64)));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(screen.getAllByRole('region', {name: /요청 조건 확인|Review request conditions/})).toHaveLength(1);
        expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({
            operationType: 'ADJUST',
            interpretationId: 'plan:confirmed',
            planHash: 'a'.repeat(64),
            sourceVersionId: source.versionId,
        });
    });
    it('saves priority edits as a new review without interpreting or executing', async () => {
        const proposal: TConversationTurn = {
            eventId: 2,
            sequence: 2,
            actor: 'ASSISTANT',
            type: 'SEMANTIC_PLAN',
            text: null,
            interpretationId: 'priority:parent',
            baseRevision: 0,
            contextHash: 'rules:1',
            interpretation: null,
            createdAt: source.createdAt,
            semanticPlan: {
                planId: 'p1',
                planHash: 'a'.repeat(64),
                sourceVersionId: source.versionId,
                state: 'PREVIEW_READY',
                summary: '',
                confirmationAllowed: true,
                reasonCodes: [],
                modalityEditableIntentIds: ['count'],
                conditions: [
                    {
                        intentId: 'count',
                        action: 'COUNT',
                        nurseIds: [1],
                        dates: ['2026-11-01'],
                        shiftCodes: ['D'],
                        quantifier: 'EACH',
                        modality: 'HARD',
                        operator: 'MAX',
                        count: 1,
                        sourceSpan: {quote: '데이 최대 1회'},
                    },
                ],
            },
        };

        current = {
            ...current,
            turns: [proposal],
            conversation: {...current.conversation, latestInterpretationId: proposal.interpretationId},
        };
        mocks.changeModalities.mockImplementation(async () => {
            const child: TConversationTurn = {
                ...proposal,
                eventId: 3,
                sequence: 3,
                interpretationId: 'priority:child',
                semanticPlan: {
                    ...proposal.semanticPlan!,
                    planId: 'p2',
                    planHash: 'b'.repeat(64),
                    conditions: [{...proposal.semanticPlan!.conditions[0]!, modality: 'SOFT'}],
                },
            };

            current = {
                ...current,
                turns: [proposal, child],
                conversation: {...current.conversation, latestInterpretationId: child.interpretationId},
            };

            return child;
        });
        renderSidebar();
        await userEvent.click(await screen.findByRole('radio', {name: '가능하면'}));
        expect(screen.queryByRole('button', {name: '이대로 수정하기'})).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: '변경 내용 확인'}));
        await waitFor(() =>
            expect(mocks.changeModalities).toHaveBeenCalledExactlyOnceWith(1, 'priority:parent', 0, 'a'.repeat(64), {count: 'SOFT'}),
        );
        await waitFor(() => expect(screen.getByRole('button', {name: '이대로 수정하기'})).toBeEnabled());
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(screen.getByRole('radio', {name: '가능하면'})).toBeChecked();
    });
    it('keeps unsupported groups visible without condition checkboxes or execution', async () => {
        const groups = [
            {
                conditionId: 'supported',
                sourceSpan: {start: 0, end: 8, quote: '김 1일 D 배정'},
                intentIds: ['i1'],
                status: 'SUPPORTED' as const,
                reasonCodes: [],
                selectable: true,
            },
            {
                conditionId: 'unsupported',
                sourceSpan: {start: 9, end: 20, quote: '김 입사일부터 N 금지'},
                intentIds: [],
                status: 'UNSUPPORTED' as const,
                reasonCodes: ['UNSUPPORTED_CAPABILITY'],
                selectable: false,
            },
        ];
        const proposal: TConversationTurn = {
            eventId: 2,
            sequence: 2,
            actor: 'ASSISTANT',
            type: 'SEMANTIC_PLAN',
            text: null,
            interpretationId: 'partial:parent',
            baseRevision: 0,
            contextHash: 'rules:1',
            interpretation: null,
            createdAt: source.createdAt,
            semanticPlan: {
                planId: 'parent',
                planHash: 'a'.repeat(64),
                sourceVersionId: source.versionId,
                state: 'UNSUPPORTED',
                summary: '아직 반영할 수 없는 조건',
                confirmationAllowed: false,
                reasonCodes: ['UNSUPPORTED_CAPABILITY'],
                conditions: [],
                conditionGroups: groups,
            },
        };

        current = {
            ...current,
            turns: [proposal],
            conversation: {...current.conversation, latestInterpretationId: proposal.interpretationId},
        };
        renderSidebar();

        expect(await screen.findByText('김 1일 D 배정')).toBeVisible();
        expect(screen.getByText('김 입사일부터 N 금지')).toBeVisible();
        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: /선택한 조건만 다시 검증|Revalidate only selected conditions/})).not.toBeInTheDocument();
        expect(mocks.selectConditions).not.toHaveBeenCalled();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('keeps unsupported semantic conditions visible and disables confirmation', async () => {
        const proposal = {
            eventId: 2,
            sequence: 2,
            actor: 'ASSISTANT',
            type: 'SEMANTIC_PLAN',
            text: null,
            interpretationId: 'plan:unsupported',
            baseRevision: 0,
            contextHash: 'rules:1',
            interpretation: null,
            createdAt: source.createdAt,
            semanticPlan: {
                planId: 'p1',
                planHash: 'a'.repeat(64),
                sourceVersionId: source.versionId,
                state: 'UNSUPPORTED',
                summary: '요청에 아직 처리할 수 없는 조건이 있어요.',
                confirmationAllowed: false,
                reasonCodes: ['UNSUPPORTED_CAPABILITY'],
                conditions: [],
            },
        };

        current = {
            ...current,
            turns: [proposal],
            conversation: {...current.conversation, latestInterpretationId: proposal.interpretationId},
        };
        renderSidebar();
        expect(await screen.findByText(/아직 반영할 수 없는 조건이 있어요|Some conditions are not supported yet/)).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: /이대로 수정하기|Adjust with these conditions/})).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    const semanticRequest = (state = 'PREVIEW_READY', reasonCodes: string[] = []) => {
        const raw = '김 간호사 1~2일 N 금지. 12일 O 배정';
        const user: TConversationTurn = {
            eventId: 1,
            sequence: 1,
            actor: 'USER',
            type: 'MESSAGE',
            text: raw,
            interpretationId: null,
            interpretation: null,
            baseRevision: 0,
            contextHash: 'rules:1',
            createdAt: source.createdAt,
        };
        const proposal: TConversationTurn = {
            eventId: 2,
            sequence: 2,
            actor: 'ASSISTANT',
            type: 'SEMANTIC_PLAN',
            text: null,
            interpretationId: 'proposal:1',
            interpretation: null,
            baseRevision: 0,
            contextHash: 'rules:1',
            createdAt: source.createdAt,
            semanticPlan: {
                planId: 'p1',
                planHash: 'a'.repeat(64),
                sourceVersionId: source.versionId,
                state,
                summary: '요청을 더 확인해야 해요.',
                confirmationAllowed: state === 'PREVIEW_READY',
                reasonCodes,
                conditions: [
                    {
                        intentId: 'i1',
                        action: 'FORBID',
                        nurseIds: [1],
                        dates: ['2026-11-01', '2026-11-02'],
                        shiftCodes: ['N'],
                        quantifier: 'EACH',
                        modality: 'HARD',
                        operator: null,
                        count: null,
                        sourceSpan: {quote: raw},
                    },
                ],
            },
        };

        current = {
            ...current,
            turns: [user, proposal],
            conversation: {...current.conversation, latestInterpretationId: proposal.interpretationId},
        };
        useShiftEditorStore.getState().setSemanticExecutionEnabled(true);

        return {raw, proposal};
    };

    it.each(['MODEL_TIMEOUT', 'INTERPRET_TIMEOUT'])('retries a saved %s without using or clearing the composer', async (reason) => {
        const {raw, proposal} = semanticRequest('FAILED', [reason]);

        mocks.interpret.mockResolvedValueOnce({...proposal, interpretationId: 'retry:1'});
        renderSidebar();

        const composer = await screen.findByRole('textbox');
        const draft = '다음 요청 초안';

        await userEvent.type(composer, draft);
        await userEvent.click(await screen.findByRole('button', {name: '요청 다시 확인하기'}));

        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0]![1]).toMatchObject({
            text: raw,
            previousInterpretationId: proposal.interpretationId,
            change: 'REPLACE',
        });
        await waitFor(() => expect(composer).toBeEnabled());
        expect(composer).toHaveValue(draft);
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    const confirmSemanticRequest = (proposal: TConversationTurn) => {
        const confirmed: TConversationTurn = {
            ...proposal,
            eventId: proposal.eventId + 1,
            sequence: proposal.sequence + 1,
            type: 'SEMANTIC_PLAN_CONFIRMED',
            interpretationId: `${proposal.interpretationId}:confirmed`,
            semanticPlan: {...proposal.semanticPlan!, state: 'CONFIRMED', confirmationAllowed: false},
        };

        mocks.confirmPlan.mockImplementation(async () => {
            current = {
                ...current,
                turns: [...current.turns, confirmed],
                conversation: {...current.conversation, latestInterpretationId: confirmed.interpretationId},
            };

            return confirmed;
        });

        return confirmed;
    };
    const executedSemanticRequest = (executionStatus: TConversationOperation['executionStatus']) => {
        const {raw, proposal} = semanticRequest();
        const confirmed = confirmSemanticRequest(proposal);
        const executed: TConversationOperation = {
            ...operation,
            operationId: 'adjust:1',
            sequence: confirmed.sequence + 1,
            operationType: 'ADJUST',
            interpretationId: confirmed.interpretationId,
            executionStatus,
            applyStatus: executionStatus === 'SUCCEEDED' ? 'APPLIED' : executionStatus === 'FAILED' ? 'NOT_APPLIED' : 'PENDING',
            resultVersionId: null,
        };

        current = {
            ...current,
            turns: [...current.turns, confirmed],
            conversation: {...current.conversation, latestInterpretationId: confirmed.interpretationId},
            operations: [executed],
        };

        return {raw, confirmed, executed};
    };

    it.each(['same settings', 'expired plan', 'changed settings', 'early rate limit', 'late rate limit'])(
        'recovers model failure (%s)',
        async (scenario) => {
            const expired = scenario === 'expired plan';
            const {confirmed, executed} = executedSemanticRequest('FAILED');

            useShiftEditorStore.getState().setIntentFirstAuthoringEnabled(true);
            Object.assign(confirmed.semanticPlan!, {
                authoringContractVersion: 'intent-first-v1',
                interactionId: 'initial-interaction',
                deadlineAt: new Date(Date.now() - 1000).toISOString(),
                planExpiresAt: new Date(Date.now() + (expired ? -1000 : 60000)).toISOString(),
            });
            executed.result = {
                ...successfulResult,
                operationType: 'ADJUST',
                applicable: false,
                changedCells: [],
                engineResult: {status: 'ERROR'},
                failure: {reasonCode: 'MODEL_TIMEOUT', message: ''},
            };

            if (scenario === 'late rate limit') {
                executed.result = null;
                executed.failureReason = 'SCHEDULE_AUTOFILL_RATE_LIMIT_EXCEEDED';
                executed.failureMessage = '약 1초 후 다시 시도해 주세요.';
                executed.rateLimitedAdjustmentRetry = true;
            }

            const needsReview = expired || scenario === 'changed settings';
            const docBefore = useShiftEditorStore.getState().doc;
            const cooldown = scenario === 'early rate limit';

            if (cooldown)
                mocks.execute.mockRejectedValueOnce({
                    code: 429,
                    serverCode: 'SCHEDULE_AUTOFILL_RATE_LIMIT_EXCEEDED',
                    message: '약 1초 후 다시 시도해 주세요.',
                });

            if (scenario === 'changed settings')
                mocks.execute.mockRejectedValueOnce({code: 409, serverCode: 'SCHEDULE_RETRY_INPUT_CHANGED'});
            else if (!expired) mocks.execute.mockResolvedValueOnce({...executed, operationId: 'retry:1', sequence: executed.sequence + 1});

            if (needsReview) mocks.interpret.mockResolvedValueOnce({interpretationId: 'review:1'});

            renderSidebar();

            const retry = await screen.findByRole('button', {name: '다시 계산하기'});
            const detailsBeforeRetry = mocks.detail.mock.calls.length;

            await act(async () => userEvent.click(retry));

            if (cooldown) {
                expect(await screen.findByText(/1초 후 다시 시도/)).toBeVisible();
                await act(async () => userEvent.click(screen.getByRole('button', {name: '다시 계산하기'})));
            }

            if (needsReview) {
                await waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(expired ? 0 : 1));
                await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
                expect(mocks.interpret.mock.calls[0]![1]).toMatchObject({text: '다시 해 주세요', reviewBeforeExecution: true});
            } else {
                await waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(cooldown ? 2 : 1));
                expect(mocks.execute.mock.lastCall![1]).toMatchObject({
                    operationType: 'ADJUST',
                    retryOperationId: executed.operationId,
                    interpretationId: confirmed.interpretationId,
                    planHash: confirmed.semanticPlan!.planHash,
                    interactionId: confirmed.semanticPlan!.interactionId,
                });
                await waitFor(() => expect(mocks.detail.mock.calls.length).toBeGreaterThan(detailsBeforeRetry + 1));
                expect(mocks.interpret).not.toHaveBeenCalled();
                expect(mocks.confirmPlan).not.toHaveBeenCalled();
            }

            expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
            expect(useShiftEditorStore.getState().doc).toBe(docBefore);
        },
    );

    it('restores the saved request when a timed-out adjustment completed without changes', async () => {
        useShiftEditorStore.getState().setIntentFirstAuthoringEnabled(true);
        const {confirmed, executed} = executedSemanticRequest('SUCCEEDED');
        Object.assign(confirmed.semanticPlan!, {
            authoringContractVersion: 'intent-first-v1',
            interactionId: 'initial-interaction',
            planExpiresAt: new Date(Date.now() + 60000).toISOString(),
        });
        executed.applyStatus = 'NOT_APPLIED_NO_CHANGE';
        executed.result = {
            ...successfulResult,
            operationType: 'ADJUST',
            draftRevision: executed.baseRevision,
            applicable: false,
            changedCells: [],
            engineResult: {status: 'TIME_LIMIT'},
            authoringOutcome: intentOutcome({
                solveState: 'UNKNOWN',
                requestState: 'NO_IMPROVEMENT',
                draftState: 'NONE',
                reasonCodes: ['MODEL_TIMEOUT', 'PYTHON_CONTRACT_UNVERIFIED'],
            }),
        };
        mocks.interpret.mockResolvedValueOnce({interpretationId: 'review:timeout'});
        renderSidebar();

        await userEvent.click(await screen.findByRole('button', {name: '다시 계산하기'}));

        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0]![1]).toMatchObject({text: '다시 해 주세요', reviewBeforeExecution: true});
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it.each([false, true])('asks Spring to restore a bare Japanese retry with explicit review (versioned: %s)', async (versioned) => {
        await i18n.changeLanguage('ja');
        useShiftEditorStore.getState().setIntentFirstAuthoringEnabled(true);

        const {raw, confirmed, executed} = executedSemanticRequest('FAILED');
        const retry = 'もう一度やってください';

        if (versioned)
            current.conversationState = {
                version: 7,
                sourceVersionId: source.versionId,
                contextHash: current.contextHash,
                expiresAt: null,
                conditions: [{conditionId: 'old:condition', text: raw, preview: {status: 'PREVIEW_READY'}}],
                pendingQuestion: null,
            };

        mocks.interpret.mockImplementationOnce(async () => {
            const restored: TConversationTurn = {
                ...confirmed,
                eventId: 7,
                sequence: executed.sequence + 2,
                interpretationId: 'restored:1',
                type: 'SEMANTIC_PLAN',
                semanticPlan: {
                    ...confirmed.semanticPlan!,
                    planId: 'restored',
                    state: 'PREVIEW_READY',
                    confirmationAllowed: true,
                    retrySourceOperationId: executed.operationId,
                },
            };

            current = {
                ...current,
                turns: [
                    ...current.turns,
                    {...restored, eventId: 6, sequence: restored.sequence - 1, actor: 'USER', text: retry, semanticPlan: null},
                    restored,
                ],
                conversation: {...current.conversation, latestInterpretationId: restored.interpretationId},
            };

            return restored;
        });
        renderSidebar();

        const composer = await screen.findByRole('textbox');

        await userEvent.type(composer, `${retry}{Enter}`);

        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        const request = mocks.interpret.mock.calls[0]![1];

        expect(request).toMatchObject({text: retry, reviewBeforeExecution: true, authoringContractVersion: 'intent-first-v1'});
        expect(request).not.toHaveProperty('previousInterpretationId');
        expect(request).not.toHaveProperty('answerToOperationId');
        if (versioned) expect(request).toMatchObject({expectedStateVersion: 7, change: 'AUTO'});
        expect(await screen.findByRole('button', {name: i18n.t('aiAutofillUi.semanticReview.adjustWithTheseConditions')})).toBeEnabled();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();

        if (!versioned) {
            await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAutofillUi.semanticReview.editRequest')}));
            expect(composer).toHaveValue(raw);
        }
    });

    it('restarts after an edited failed request without old recovery controls or condition targets', async () => {
        const {raw, executed} = executedSemanticRequest('FAILED');

        current = {
            ...current,
            operations: [{...operation, sequence: 0}, executed],
            conversationState: {
                version: 7,
                sourceVersionId: source.versionId,
                contextHash: current.contextHash,
                expiresAt: null,
                conditions: [{conditionId: 'old:condition', text: raw, preview: {status: 'PREVIEW_READY'}}],
                pendingQuestion: null,
            },
        };
        mocks.startSegment.mockImplementationOnce(startFreshSection);
        mocks.interpret.mockResolvedValueOnce({interpretationId: 'fresh:1'});
        renderSidebar();
        await userEvent.click(await screen.findByRole('button', {name: '요청 수정하기'}));
        expect(screen.queryByRole('combobox', {name: '요청을 바꾸는 방법'})).not.toBeInTheDocument();
        expect(screen.queryByRole('checkbox', {name: raw})).not.toBeInTheDocument();
        await userEvent.type(screen.getByRole('textbox'), '이전에 수정하던 요청');
        await userEvent.click(screen.getByRole('button', {name: '새 요청'}));
        await screen.findByRole('group', {name: '근무표를 어떻게 할까요?'});
        expect(screen.queryByRole('region', {name: '요청 조건 확인'})).not.toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '다시 계산하기'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '요청 수정하기'})).not.toBeInTheDocument();
        expect(screen.queryByTestId('conversation-result-preview')).not.toBeInTheDocument();
        expect(screen.queryByText(raw)).not.toBeInTheDocument();
        await selectScheduleChanges();
        expect(screen.getByRole('textbox')).toHaveValue('');
        expect(screen.queryByRole('combobox', {name: '요청을 바꾸는 방법'})).not.toBeInTheDocument();
        expect(screen.queryByRole('checkbox', {name: raw})).not.toBeInTheDocument();
        await userEvent.type(screen.getByRole('textbox'), '새 요청으로 주말 휴무를 나눠줘');
        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0][1]).toMatchObject({
            text: '새 요청으로 주말 휴무를 나눠줘',
            expectedStateVersion: 8,
            change: 'AUTO',
            targetConditionIds: [],
        });
        expect(mocks.interpret.mock.calls[0][1]).not.toHaveProperty('previousInterpretationId');
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it('keeps a failed adjustment and its recovery actions in one result message', async () => {
        const {executed} = executedSemanticRequest('FAILED');

        current.turns = current.turns.map((turn) => ({...turn, sequence: turn.sequence + 1}));
        current.operations = [
            {
                ...executed,
                operationId: 'adjust:previous',
                sequence: 1,
                interpretationId: null,
                executionStatus: 'SUCCEEDED',
                applyStatus: 'APPLIED',
            },
            {...executed, sequence: executed.sequence + 1},
        ];
        renderSidebar();

        const failure = await screen.findByRole('region', {name: '현재 근무표를 유지했어요.'});
        const alert = within(failure).getByRole('alert');

        expect(within(failure).getByText('현재 근무표를 유지했어요.')).toBeVisible();
        expect(within(failure).getAllByRole('img')).toHaveLength(1);
        expect(within(failure).getByRole('button', {name: '다시 계산하기'})).toBeEnabled();
        expect(within(failure).getByRole('button', {name: '요청 수정하기'})).toBeEnabled();
        expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
        expect(screen.getAllByRole('alert')).toHaveLength(1);
        expect(screen.queryByText(/^수정 2회차 · 미반영/)).not.toBeInTheDocument();
        expect(screen.queryByRole('region', {name: '요청 조건 확인'})).not.toBeInTheDocument();

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it.each(['RUNNING', 'RESULT_READY', 'UNKNOWN', 'SUCCEEDED', 'FAILED'] as const)(
        'keeps executed interpretation details in admin while retaining execution recovery: %s',
        async (executionStatus) => {
            executedSemanticRequest(executionStatus);
            renderSidebar();

            await waitFor(() => expect(screen.getByRole('complementary')).toHaveAttribute('data-loading', 'false'));
            expect(screen.queryByRole('region', {name: '요청 조건 확인'})).not.toBeInTheDocument();
            expect(screen.queryByRole('button', {name: '이대로 수정하기'})).not.toBeInTheDocument();

            if (executionStatus === 'FAILED') {
                expect(screen.getAllByRole('button', {name: '다시 계산하기'})).toHaveLength(1);
                expect(screen.getAllByRole('button', {name: '요청 수정하기'})).toHaveLength(1);
                expect(screen.getByRole('alert')).toHaveTextContent('현재 근무표를 유지했어요.');
            } else if (executionStatus === 'SUCCEEDED') {
                await screen.findByRole('textbox');
                expect(screen.getByRole('textbox')).toBeVisible();
                expect(screen.queryByRole('button', {name: '요청 수정하기'})).not.toBeInTheDocument();
            }

            expect(mocks.confirmPlan).not.toHaveBeenCalled();
            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );

    it('keeps a rejected successful execution and its preview, evidence and recovery in one failure message', async () => {
        const {executed} = executedSemanticRequest('SUCCEEDED');

        current.operations = [
            {
                ...executed,
                applyStatus: 'NOT_APPLIED',
                resultVersionId: 'result:1',
                result: {
                    ...successfulResult,
                    operationType: 'ADJUST',
                    applicable: false,
                    engineResult: {status: 'REJECTED', solver: {reason: 'SOLVER_RESULT_VALIDATION_UNAVAILABLE'}},
                    validation: {...successfulResult.validation!, summary: {valid: false, hardCount: 1, softCount: 0, totalCount: 1}},
                    failure: {
                        reasonCode: 'SOLVER_RESULT_VALIDATION_UNAVAILABLE',
                        message: '',
                        suggestions: [
                            {
                                suggestionId: 'suggestion:merged',
                                inputDigest: 'digest:1',
                                baseRevision: 0,
                                expiresAt: '2099-01-01T00:00:00Z',
                                verificationStatus: 'VERIFIED_FEASIBLE',
                                applyEnabled: true,
                                changes: [{kind: 'NUMERIC_GOAL', oldValue: 12, proposedValue: 11}],
                            },
                        ],
                    },
                },
            },
        ];
        renderSidebar();

        await waitFor(() => expect(screen.getByRole('complementary')).toHaveAttribute('data-loading', 'false'));
        expect(screen.queryByRole('region', {name: '요청 조건 확인'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '이대로 수정하기'})).not.toBeInTheDocument();
        expect(screen.getAllByRole('button', {name: '다시 계산하기'})).toHaveLength(1);
        expect(screen.getAllByRole('button', {name: '요청 수정하기'})).toHaveLength(1);

        const failure = screen.getByRole('region', {name: '현재 근무표를 유지했어요.'});

        expect(within(failure).getByRole('alert')).toHaveTextContent('현재 근무표를 유지했어요.');
        expect(within(failure).queryByTestId('conversation-result-preview')).not.toBeInTheDocument();
        expect(within(failure).queryByText(i18n.t('aiAdjust.resultInfo.title'))).not.toBeInTheDocument();
        expect(within(failure).getByRole('button', {name: '변경 제안 보기'})).toBeVisible();
        expect(within(failure).getByRole('button', {name: '다시 계산하기'})).toBeEnabled();
        expect(within(failure).getByRole('button', {name: '요청 수정하기'})).toBeEnabled();
        expect(within(failure).queryByRole('button', {name: '이 결과에 의견 보내기'})).not.toBeInTheDocument();
        expect(within(failure).getAllByRole('img')).toHaveLength(1);
        expect(within(within(failure).getByRole('alert')).queryByRole('button')).not.toBeInTheDocument();
        expect(screen.queryByText(/^수정 1회차 · 미반영/)).not.toBeInTheDocument();
        expect(screen.getByRole('textbox')).toBeEnabled();
    });

    it('does not retry a scoped generation as a whole-ward generation', async () => {
        const {executed} = executedSemanticRequest('FAILED');

        current = {...current, operations: [{...executed, operationType: 'GENERATE'}]};

        const onPrepareGeneration = vi.fn();

        renderSidebar({onPrepareGeneration});
        await userEvent.click(await screen.findByRole('button', {name: '다시 계산하기'}));
        expect(onPrepareGeneration).not.toHaveBeenCalled();
        expect(mocks.execute.mock.calls.some(([, req]) => req.operationType === 'GENERATE' && !req.interpretationId)).toBe(false);
    });

    it('retries a failed adjustment from its recovery action without restoring old plan buttons', async () => {
        const {confirmed, executed} = executedSemanticRequest('FAILED');
        const prepare = vi.fn().mockResolvedValue(undefined);

        mocks.execute.mockImplementationOnce(async (_id: number, request: {interpretationId?: string}) => {
            const retried = {
                ...executed,
                operationId: 'adjust:retry',
                sequence: executed.sequence + 1,
                interpretationId: request.interpretationId ?? null,
            };

            current = {...current, operations: [...current.operations, retried]};

            return retried;
        });
        renderSidebar({onPrepareAdjustment: prepare});
        await userEvent.dblClick(await screen.findByRole('button', {name: '다시 계산하기'}));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        await waitFor(() => expect(screen.getByRole('button', {name: '다시 계산하기'})).toBeEnabled());
        expect(prepare).toHaveBeenCalledOnce();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({
            operationType: 'ADJUST',
            interpretationId: confirmed.interpretationId,
            planHash: confirmed.semanticPlan!.planHash,
            sourceVersionId: source.versionId,
        });
        expect(screen.queryByRole('region', {name: '요청 조건 확인'})).not.toBeInTheDocument();
        expect(screen.getAllByRole('button', {name: '요청 수정하기'})).toHaveLength(1);
    });

    it('opens the original failed request for editing while the executed conditions remain read-only', async () => {
        const {raw} = executedSemanticRequest('FAILED');
        const first = renderSidebar();

        await userEvent.click(await screen.findByRole('button', {name: '요청 수정하기'}));

        const input = screen.getByRole('textbox', {name: '바꾸고 싶은 내용'});

        expect(input).toHaveValue(raw);
        expect(input).toHaveFocus();
        expect(screen.queryByRole('button', {name: '요청 수정하기'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '근무 조건 수정하기'})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: '수정한 요청 확인'})).toBeEnabled();
        expect(screen.queryByRole('region', {name: '요청 조건 확인'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '이대로 수정하기'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '다시 계산하기'})).not.toBeInTheDocument();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        first.unmount();
        renderSidebar();
        await waitFor(() =>
            expect(screen.getByRole('complementary', {name: i18n.t('aiAdjust.title')})).toHaveAttribute('data-loading', 'false'),
        );
        expect(screen.getByRole('textbox', {name: '바꾸고 싶은 내용'})).toHaveValue(raw);
        expect(screen.getByRole('button', {name: '수정한 요청 확인'})).toBeEnabled();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('replaces plan actions with failure recovery after the accepted request finishes unsuccessfully', async () => {
        const {proposal} = semanticRequest();
        const confirmed = confirmSemanticRequest(proposal);

        mocks.execute.mockImplementationOnce(async () => {
            const failed: TConversationOperation = {
                ...operation,
                operationId: 'adjust:failed',
                sequence: confirmed.sequence + 1,
                operationType: 'ADJUST',
                interpretationId: confirmed.interpretationId,
                executionStatus: 'FAILED',
                applyStatus: 'NOT_APPLIED',
                resultVersionId: null,
            };

            current = {...current, operations: [...current.operations, failed]};

            return failed;
        });
        renderSidebar();
        await userEvent.click(await screen.findByRole('button', {name: '이대로 수정하기'}));
        await screen.findByRole('alert');
        await waitFor(() => expect(screen.getByRole('button', {name: '다시 계산하기'})).toBeEnabled());
        expect(screen.queryByRole('region', {name: '요청 조건 확인'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '이대로 수정하기'})).not.toBeInTheDocument();
        expect(screen.getAllByRole('button', {name: '요청 수정하기'})).toHaveLength(1);
        expect(mocks.confirmPlan).toHaveBeenCalledOnce();
        expect(mocks.execute).toHaveBeenCalledOnce();
    });

    it('does not leave legacy confirmation actions beside recovery for an executed interpretation', async () => {
        const confirmed: TConversationTurn = {
            eventId: 1,
            sequence: 1,
            actor: 'ASSISTANT',
            type: 'INTERPRETATION_CONFIRMED',
            text: null,
            interpretationId: 'legacy:confirmed',
            baseRevision: 0,
            contextHash: 'rules:1',
            interpretation: {items: [], llmPrompt: '연속 근무를 줄여줘', strength: 'NORMAL', unmapped: []},
            createdAt: source.createdAt,
        };

        current = {
            ...current,
            turns: [confirmed],
            conversation: {...current.conversation, latestInterpretationId: confirmed.interpretationId},
            operations: [
                {
                    ...operation,
                    sequence: 2,
                    operationType: 'ADJUST',
                    interpretationId: confirmed.interpretationId,
                    executionStatus: 'FAILED',
                    applyStatus: 'NOT_APPLIED',
                    resultVersionId: null,
                },
            ],
        };
        renderSidebar();
        await screen.findByRole('alert');
        expect(screen.queryByRole('button', {name: '이 내용으로 정하기'})).not.toBeInTheDocument();
        expect(screen.queryByText(i18n.t('aiAdjust.chat.applyQuestion'))).not.toBeInTheDocument();
        expect(screen.getAllByRole('button', {name: '다시 계산하기'})).toHaveLength(1);
        expect(screen.getAllByRole('button', {name: '요청 수정하기'})).toHaveLength(1);
        expect(mocks.confirm).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('reviews a new semantic request before asking which shifts to protect', async () => {
        const {proposal} = semanticRequest();
        const prepare = vi.fn().mockResolvedValue(undefined);

        current = {...current, turns: [], conversation: {...current.conversation, latestInterpretationId: null}};
        mocks.interpret.mockImplementationOnce(async () => {
            current = {
                ...current,
                turns: [proposal],
                conversation: {...current.conversation, latestInterpretationId: proposal.interpretationId},
            };

            return proposal;
        });
        renderSidebar({onPrepareAdjustment: prepare});
        await screen.findByRole('textbox');
        await userEvent.type(screen.getByRole('textbox'), '김 간호사 1~2일 N 금지');
        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));
        expect(await screen.findByRole('button', {name: '이대로 수정하기'})).toBeEnabled();
        expect(prepare).not.toHaveBeenCalled();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('waits for protection preparation and confirms the exact reviewed semantic plan once', async () => {
        const {proposal} = semanticRequest();
        const confirmed = confirmSemanticRequest(proposal);

        let finishPreparation!: () => void;

        const prepare = vi.fn(
            () =>
                new Promise<void>((resolve) => {
                    finishPreparation = resolve;
                }),
        );

        renderSidebar({onPrepareAdjustment: prepare});
        await userEvent.dblClick(await screen.findByRole('button', {name: '이대로 수정하기'}));
        expect(prepare).toHaveBeenCalledOnce();
        expect(screen.getByRole('button', {name: '요청 수정하기'})).toBeDisabled();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        await act(async () => finishPreparation());
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.confirmPlan).toHaveBeenCalledExactlyOnceWith(1, proposal.interpretationId, 0, proposal.semanticPlan!.planHash);
        expect(mocks.refreshPlan).not.toHaveBeenCalled();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({
            operationType: 'ADJUST',
            interpretationId: confirmed.interpretationId,
            expectedRevision: 0,
            planHash: proposal.semanticPlan!.planHash,
            sourceVersionId: source.versionId,
        });
    });

    it('cancels preparation without confirming or calculating and allows another attempt', async () => {
        const {proposal} = semanticRequest();

        confirmSemanticRequest(proposal);

        let cancelPreparation!: (reason: Error) => void;

        const prepare = vi.fn().mockImplementationOnce(
            () =>
                new Promise<void>((_resolve, reject) => {
                    cancelPreparation = reject;
                }),
        );

        renderSidebar({onPrepareAdjustment: prepare});
        await userEvent.click(await screen.findByRole('button', {name: '이대로 수정하기'}));
        expect(prepare).toHaveBeenCalledOnce();
        await act(async () => cancelPreparation(new Error('준비를 취소했어요.')));
        await waitFor(() => expect(screen.getByRole('button', {name: '이대로 수정하기'})).toBeEnabled());
        expect(screen.getByRole('button', {name: '요청 수정하기'})).toBeEnabled();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        prepare.mockResolvedValueOnce(undefined);
        await userEvent.click(screen.getByRole('button', {name: '이대로 수정하기'}));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(prepare).toHaveBeenCalledTimes(2);
        expect(mocks.confirmPlan).toHaveBeenCalledOnce();
    });

    const storeHistoricalError = (sequence = 2.001, copies = 1) => {
        localStorage.setItem(
            'dutying:schedule-chat:v2:account:4:1:2:2026:11:server-transcript',
            JSON.stringify({
                conversationId: 1,
                events: Array.from({length: copies}, (_, index) => ({
                    kind: 'local',
                    id: `feedback:error:old:${index}`,
                    sequence: sequence + index * 0.001,
                    messages: [
                        {
                            role: 'assistant',
                            text: '요청을 처리하지 못했어요. 근무표와 요청 내용을 확인해 주세요.',
                            createdAt: '2026-10-30T02:03:00Z',
                        },
                    ],
                })),
                recoveredFailures: [],
            }),
        );
    };

    it('restores a persisted error request after remount and submits review against the latest draft without calculating', async () => {
        const {raw, proposal} = semanticRequest();

        current.conversation.latestInterpretationId = null;
        storeHistoricalError(2.001, 2);

        const onConfirm = vi.fn();
        const props = {resultActions: {canConfirm: true, onConfirm}};
        const first = renderSidebar(props);
        const recoveryLabel = i18n.t('aiConversationSidebar.reviewSavedRequest');

        await screen.findByRole('button', {name: recoveryLabel});
        first.unmount();
        renderSidebar(props);

        const recovery = await screen.findByRole('button', {name: recoveryLabel});

        expect(screen.getAllByRole('region', {name: '이전 요청 미반영'})).toHaveLength(1);
        expect(screen.queryByText('이번 요청은 아직 근무표에 반영되지 않았어요.')).not.toBeInTheDocument();
        await userEvent.click(recovery);
        expect(screen.getByRole('textbox')).toHaveValue(raw);
        expect(screen.queryByRole('button', {name: i18n.t('aiAdjust.chat.confirmSchedule')})).not.toBeInTheDocument();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(onConfirm).not.toHaveBeenCalled();
        mocks.interpret.mockResolvedValueOnce(proposal);
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.reviewChanges')}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0]?.[1]).toMatchObject({text: raw, expectedRevision: 0});
        expect(mocks.interpret.mock.calls[0]?.[1].previousInterpretationId).toBeUndefined();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(current.turns.map((turn) => turn.eventId)).toEqual([1, 2]);
    });
    it('does not offer schedule confirmation below an unresolved saved error', async () => {
        semanticRequest();
        current.conversation.latestInterpretationId = null;
        storeHistoricalError();
        renderSidebar({resultActions: {canConfirm: true, onConfirm: vi.fn()}});
        await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.reviewSavedRequest')});
        expect(screen.queryByRole('button', {name: i18n.t('aiAdjust.chat.confirmSchedule')})).not.toBeInTheDocument();
    });
    it.each(['SUCCEEDED', 'FAILED', 'RUNNING', 'UNKNOWN'] as const)(
        'does not recover a saved error as a new request after an accepted %s calculation',
        async (executionStatus) => {
            const {proposal} = semanticRequest();

            storeHistoricalError(4);
            current.operations = [{...operation, sequence: 3, interpretationId: proposal.interpretationId, executionStatus}];
            renderSidebar();
            await waitFor(() => expect(mocks.detail).toHaveBeenCalled());
            expect(screen.queryByRole('button', {name: i18n.t('aiConversationSidebar.reviewSavedRequest')})).not.toBeInTheDocument();
            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );
    it('preserves typed input and keeps the earlier rewrite read-only while reviewing a saved error', async () => {
        const {raw, proposal} = semanticRequest();

        proposal.semanticPlan!.generationIntent = {start: 0, end: raw.length, quote: raw};
        current.conversation.revision += 1;
        storeHistoricalError();
        localStorage.setItem(
            'dutying:schedule-chat:v2:account:4:1:2:2026:11:composer',
            JSON.stringify({text: '입력 중인 추가 요청', entryChoice: null}),
        );
        renderSidebar();

        const recoveryLabel = i18n.t('aiConversationSidebar.reviewSavedRequest');
        const earlierPlan = () => within(screen.getByRole('region', {name: i18n.t('aiAutofillUi.semanticReview.reviewRequestConditions')}));

        await userEvent.click(await screen.findByRole('button', {name: recoveryLabel}));
        expect(screen.getByRole('textbox')).toHaveValue('입력 중인 추가 요청');
        expect(screen.getByRole('textbox')).toHaveFocus();
        expect(earlierPlan().getByText('이전 요청 내용')).toBeVisible();
        expect(earlierPlan().queryByRole('button')).not.toBeInTheDocument();
        expect(earlierPlan().queryByRole('status')).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', {name: '취소'}));
        expect(screen.getByRole('button', {name: recoveryLabel})).toBeVisible();
        expect(earlierPlan().getByText('이전 요청 내용')).toBeVisible();
        expect(earlierPlan().queryByRole('button')).not.toBeInTheDocument();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('returns an expired preparation plan to request review without refreshing or executing it', async () => {
        const {proposal} = semanticRequest();

        Object.assign(proposal.semanticPlan!, {
            authoringContractVersion: 'intent-first-v1',
            interactionId: 'interaction:expired-preparation',
            deadlineAt: new Date(Date.now() + 60000).toISOString(),
            planExpiresAt: new Date(Date.now() + 300000).toISOString(),
        });

        const prepare = vi.fn(async () => {
            proposal.semanticPlan!.planExpiresAt = '2000-01-01T00:00:00Z';
        });

        renderSidebar({onPrepareAdjustment: prepare});
        await userEvent.click(await screen.findByRole('button', {name: '이대로 수정하기'}));
        await screen.findByText(/요청을 확인한 뒤 시간이 지났어요/);
        expect(mocks.refreshPlan).not.toHaveBeenCalled();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(screen.queryByRole('button', {name: '계산 결과 다시 확인하기'})).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.adjustCurrentSchedule')}));
        expect(screen.getByRole('textbox')).toHaveValue('김 간호사 1~2일 N 금지. 12일 O 배정');
    });
    it.each([400, 409, 422])('returns a rejected preparation refresh (%s) to the original request without receipt lookup', async (code) => {
        semanticRequest();

        const prepare = vi.fn(async () => {
            mocks.draftFixed = true;
        });

        mocks.sync.mockImplementationOnce(async () => {
            current = {
                ...current,
                draft: {...source, versionId: 'source:prepared', cells: [{...cell, fixed: true}]},
                conversation: {...current.conversation, revision: 1, currentVersionId: 'source:prepared', latestInterpretationId: null},
            };

            return current;
        });
        mocks.refreshPlan.mockRejectedValueOnce({code});
        renderSidebar({onPrepareAdjustment: prepare});
        await userEvent.click(await screen.findByRole('button', {name: '이대로 수정하기'}));
        await screen.findByText(/표나 조건이 바뀌었어요/);
        expect(mocks.refreshPlan).toHaveBeenCalledOnce();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(screen.queryByRole('button', {name: '계산 결과 다시 확인하기'})).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.adjustCurrentSchedule')}));
        expect(screen.getByRole('textbox')).toHaveValue('김 간호사 1~2일 N 금지. 12일 O 배정');
    });
    it.each(['PREVIEW_READY', 'LOCKED_CONFLICT'])(
        'revalidates the same conditions against newly protected shifts before execution: %s',
        async (state) => {
            const {proposal} = semanticRequest();
            const refreshed: TConversationTurn = {
                ...proposal,
                eventId: 3,
                sequence: 3,
                interpretationId: 'proposal:prepared',
                baseRevision: 1,
                semanticPlan: {
                    ...proposal.semanticPlan!,
                    planId: 'p:prepared',
                    sourceVersionId: 'source:prepared',
                    state,
                    confirmationAllowed: state === 'PREVIEW_READY',
                },
            };
            const confirmed = confirmSemanticRequest(refreshed);
            const prepare = vi.fn(async () => {
                mocks.draftFixed = true;
            });

            mocks.sync.mockImplementationOnce(async () => {
                current = {
                    ...current,
                    draft: {...source, versionId: 'source:prepared', cells: [{...cell, fixed: true}]},
                    conversation: {
                        ...current.conversation,
                        revision: 1,
                        currentVersionId: 'source:prepared',
                        latestInterpretationId: null,
                    },
                };

                return current;
            });
            mocks.refreshPlan.mockImplementationOnce(async () => {
                current = {
                    ...current,
                    turns: [...current.turns, refreshed],
                    conversation: {...current.conversation, latestInterpretationId: refreshed.interpretationId},
                };

                return refreshed;
            });
            renderSidebar({onPrepareAdjustment: prepare});
            await userEvent.click(await screen.findByRole('button', {name: '이대로 수정하기'}));
            await waitFor(() =>
                expect(mocks.refreshPlan).toHaveBeenCalledExactlyOnceWith(
                    1,
                    proposal.semanticPlan!.planId,
                    1,
                    proposal.semanticPlan!.planHash,
                ),
            );
            expect(prepare).toHaveBeenCalledOnce();
            expect(mocks.interpret).not.toHaveBeenCalled();

            if (state === 'LOCKED_CONFLICT') {
                expect(await screen.findByText('요청한 내용이 고정한 근무와 맞지 않아요')).toBeVisible();
                expect(mocks.confirmPlan).not.toHaveBeenCalled();
                expect(mocks.execute).not.toHaveBeenCalled();
            } else {
                await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
                expect(mocks.confirmPlan).toHaveBeenCalledExactlyOnceWith(
                    1,
                    refreshed.interpretationId,
                    1,
                    proposal.semanticPlan!.planHash,
                );
                expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({
                    operationType: 'ADJUST',
                    interpretationId: confirmed.interpretationId,
                    expectedRevision: 1,
                    planHash: proposal.semanticPlan!.planHash,
                    sourceVersionId: 'source:prepared',
                });
            }
        },
    );

    it.each(['context', 'newer-plan'])(
        'does not reuse the reviewed plan if the conversation changes during preparation: %s',
        async (changed) => {
            semanticRequest();

            let finishPreparation!: () => void;

            const prepare = vi.fn(
                () =>
                    new Promise<void>((resolve) => {
                        finishPreparation = resolve;
                    }),
            );

            mocks.sync.mockImplementationOnce(async () => {
                current = {
                    ...current,
                    contextHash: changed === 'context' ? 'rules:changed' : current.contextHash,
                    draft: {...source, versionId: 'source:prepared', cells: [{...cell, fixed: true}]},
                    conversation: {
                        ...current.conversation,
                        revision: 1,
                        currentVersionId: 'source:prepared',
                        latestInterpretationId: changed === 'newer-plan' ? 'proposal:newer' : null,
                    },
                };

                return current;
            });
            renderSidebar({onPrepareAdjustment: prepare});
            await userEvent.click(await screen.findByRole('button', {name: '이대로 수정하기'}));
            mocks.draftFixed = true;
            await act(async () => finishPreparation());
            await waitFor(() => expect(screen.getByRole('alert')).toBeVisible());
            expect(mocks.refreshPlan).not.toHaveBeenCalled();
            expect(mocks.confirmPlan).not.toHaveBeenCalled();
            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );

    it.each(['PREVIEW_READY', 'NEEDS_CLARIFICATION'])(
        'shows one request-review status until interpretation finishes: %s',
        async (state) => {
            const {proposal} = semanticRequest(state);
            const prepare = vi.fn().mockResolvedValue(undefined);

            let finishInterpretation!: (value: TConversationTurn) => void;

            mocks.interpret.mockImplementationOnce(
                () =>
                    new Promise<TConversationTurn>((resolve) => {
                        finishInterpretation = resolve;
                    }),
            );
            renderSidebar({onPrepareAdjustment: prepare});
            await screen.findByRole('button', {name: state === 'NEEDS_CLARIFICATION' ? '입력창에서 요청 바꾸기' : '요청 수정하기'});

            if (state === 'PREVIEW_READY') {
                await userEvent.click(screen.getByRole('button', {name: '요청 수정하기'}));
            }

            const input = screen.getByRole('textbox', {name: '바꾸고 싶은 내용'});

            await userEvent.clear(input);
            await userEvent.type(input, '김 간호사 1~5일 N 금지');
            await userEvent.click(screen.getByRole('button', {name: state === 'PREVIEW_READY' ? '수정한 요청 확인' : '요청 보내기'}));
            await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
            expect(prepare).not.toHaveBeenCalled();
            expect(screen.getAllByText(i18n.t('aiConversationSidebar.reviewingRequest'))).toHaveLength(1);
            expect(screen.queryByText('요청을 확인하고 있어요.')).not.toBeInTheDocument();
            expect(screen.queryByText('대화 불러오는 중')).not.toBeInTheDocument();
            expect(input).toBeDisabled();
            expect(mocks.execute).not.toHaveBeenCalled();
            await act(async () => finishInterpretation(proposal));
            await waitFor(() => expect(screen.queryByText(i18n.t('aiConversationSidebar.reviewingRequest'))).not.toBeInTheDocument());
            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );

    const invalidatePreviewOnDraftSync = () => {
        mocks.sync.mockImplementationOnce(async (_id, draft) => {
            current = {
                ...current,
                draft: {...current.draft, versionId: 'edited:1', cells: draft.cells},
                conversation: {...current.conversation, revision: 1, currentVersionId: 'edited:1', latestInterpretationId: null},
            };

            return current;
        });
    };

    it('interprets an edited request against the newly saved draft when sync invalidates its preview', async () => {
        const {raw, proposal} = semanticRequest();
        const edited = raw.replace('1~2일', '1~5일');

        invalidatePreviewOnDraftSync();
        mocks.interpret.mockResolvedValueOnce(proposal);
        renderSidebar();

        await userEvent.click(await screen.findByRole('button', {name: '요청 수정하기'}));

        const input = screen.getByRole('textbox');

        await userEvent.clear(input);
        await userEvent.type(input, edited);
        mocks.draftFixed = true;
        await userEvent.click(screen.getByRole('button', {name: '수정한 요청 확인'}));

        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.sync).toHaveBeenCalledWith(
            1,
            expect.objectContaining({cells: [expect.objectContaining({fixed: true})]}),
            expect.objectContaining({conversation: expect.objectContaining({conversationId: 1})}),
        );

        const [, request] = mocks.interpret.mock.calls[0]!;

        expect(request).toMatchObject({expectedRevision: 1, text: edited, clientContext: {inputMode: 'request'}});
        expect(request).not.toHaveProperty('previousInterpretationId');
        expect(request).not.toHaveProperty('change');
        expect(screen.getByText(raw)).toBeVisible();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.reportClientFailure).not.toHaveBeenCalled();
    });

    it('accepts a new request when the restored composer still points at an invalidated, unexecuted preview', async () => {
        const {raw, proposal} = semanticRequest();
        const nextText = '변경한 근무표 기준으로 다시 짜줘';

        current.conversation = {...current.conversation, latestInterpretationId: null, revision: 1};
        localStorage.setItem(
            'dutying:schedule-chat:v2:account:4:1:2:2026:11:server-transcript',
            JSON.stringify({
                conversationId: 1,
                events: [],
                recoveredFailures: [],
                composer: {previousId: proposal.interpretationId, change: 'ADD'},
            }),
        );
        mocks.interpret.mockResolvedValueOnce(proposal);
        renderSidebar();

        await userEvent.type(await screen.findByRole('textbox'), nextText);
        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));

        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());

        const [, request] = mocks.interpret.mock.calls[0]!;

        expect(request).toMatchObject({expectedRevision: 1, text: nextText});
        expect(request).not.toHaveProperty('previousInterpretationId');
        expect(screen.getByText(raw)).toBeVisible();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.reportClientFailure).not.toHaveBeenCalled();
    });

    it('keeps the question context editable when draft sync invalidates it before interpreting the answer', async () => {
        const {raw, proposal} = semanticRequest('NEEDS_CLARIFICATION');
        const answer = 'O로 배정해줘.';
        const reviewedText = `${raw}\n추가 답변: ${answer}`;

        invalidatePreviewOnDraftSync();
        mocks.interpret.mockResolvedValueOnce(proposal);
        renderSidebar();

        await userEvent.type(await screen.findByRole('textbox'), answer);
        mocks.draftFixed = true;
        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));

        await screen.findByRole('alert');
        expect(screen.getByRole('textbox')).toHaveValue(reviewedText);
        expect(mocks.interpret).not.toHaveBeenCalled();

        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());

        const [, request] = mocks.interpret.mock.calls[0]!;

        expect(request).toMatchObject({expectedRevision: 1, text: reviewedText});
        expect(request).not.toHaveProperty('previousInterpretationId');
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('lets the user edit just the date while retaining every other original condition', async () => {
        const {raw, proposal} = semanticRequest();

        mocks.interpret.mockResolvedValue(proposal);
        renderSidebar();
        await screen.findByRole('button', {name: '요청 수정하기'});
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: '요청 수정하기'}));

        const input = screen.getByRole('textbox', {name: '바꾸고 싶은 내용'});

        expect(input).toHaveValue(raw);
        expect(screen.getByRole('button', {name: '이대로 수정하기'})).toBeDisabled();
        await userEvent.clear(input);
        await userEvent.type(input, raw.replace('1~2일', '1~5일'));
        await userEvent.click(screen.getByRole('button', {name: '수정한 요청 확인'}));
        await waitFor(() =>
            expect(mocks.interpret).toHaveBeenCalledWith(
                1,
                expect.objectContaining({
                    text: '김 간호사 1~5일 N 금지. 12일 O 배정',
                    previousInterpretationId: 'proposal:1',
                    change: 'REPLACE',
                }),
            ),
        );
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('retires the old preview after saving a monthly rest target without regenerating or changing cells', async () => {
        semanticRequest();
        current = {
            ...current,
            operations: [
                {
                    ...operation,
                    sequence: 3,
                    executionStatus: 'FAILED',
                    applyStatus: 'NOT_APPLIED',
                    interpretationId: null,
                    result: {
                        ...successfulResult,
                        applicable: false,
                        changedCells: [],
                        engineResult: {
                            status: 'INFEASIBLE',
                            violations: [
                                {
                                    type: 'PERSONAL_MONTHLY_REST_CAPACITY_CONFLICT',
                                    nurseId: 1,
                                    shiftCodes: ['O'],
                                    expected: 9,
                                    minimumAssignments: 0,
                                    maximumAssignments: 8,
                                },
                            ],
                        },
                    },
                },
            ],
        };
        mocks.applyConstraints.mockImplementationOnce(async () => {
            current = {...current, contextHash: 'rules:after-rest-edit'};

            return true;
        });

        const initialDoc = useShiftEditorStore.getState().doc;

        renderSidebar();

        const oldPreview = await screen.findByRole('button', {name: '이대로 수정하기'});

        await waitFor(() => expect(oldPreview).toBeEnabled());
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAutofillUi.conflictReview.editSettings')}));

        await userEvent.click(await screen.findByRole('button', {name: '제약조건 수정'}));
        await userEvent.click(screen.getByRole('button', {name: '변경사항 반영'}));
        await waitFor(() => expect(screen.queryByRole('dialog', {name: '근무 조건'})).not.toBeInTheDocument());
        expect(oldPreview).toBeDisabled();
        await userEvent.click(oldPreview);
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(useShiftEditorStore.getState().doc).toBe(initialDoc);
    });
    it('finishes removing the final semantic condition without a clarification loop or discarding conversation history', async () => {
        const {raw, proposal} = semanticRequest();
        const label = '김 간호사 1일 N 금지';

        current.conversationState = {
            version: 7,
            sourceVersionId: source.versionId,
            contextHash: current.contextHash,
            expiresAt: null,
            conditions: [{conditionId: 'condition:last', text: label, preview: {status: 'PREVIEW_READY'}}],
            pendingQuestion: null,
        };
        mocks.interpret.mockImplementationOnce(async () => {
            const removed: TConversationTurn = {
                ...proposal,
                eventId: 3,
                sequence: 3,
                interpretationId: 'proposal:empty',
                semanticPlan: {
                    ...proposal.semanticPlan!,
                    planId: 'plan:empty',
                    state: 'NEEDS_CLARIFICATION',
                    conditions: [],
                    reasonCodes: ['EMPTY_CONDITIONS'],
                    confirmationAllowed: false,
                },
            };

            current = {
                ...current,
                conversation: {...current.conversation, latestInterpretationId: removed.interpretationId},
                conversationState: {...current.conversationState!, version: 8, conditions: [], pendingQuestion: null},
                turns: [...current.turns, removed],
            };

            return removed;
        });

        const initialDoc = useShiftEditorStore.getState().doc;

        renderSidebar();
        await userEvent.click(await screen.findByRole('button', {name: '요청 수정하기'}));
        await userEvent.type(await screen.findByRole('textbox'), '방금 요청 취소해');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.reviewChanges')}));

        const completion = await screen.findByRole('region', {name: '조건 삭제 완료'});

        expect(completion).toHaveTextContent('요청 조건을 삭제했어요.');
        expect(completion).toHaveTextContent('새 요청을 입력해 주세요.');
        expect(within(completion).queryByRole('button')).not.toBeInTheDocument();
        expect(screen.getByRole('complementary')).toHaveTextContent(raw);
        expect(screen.getByRole('textbox', {name: '바꾸고 싶은 내용'})).toBeVisible();
        expect(screen.queryByRole('button', {name: '이대로 수정하기'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '요청 수정하기'})).not.toBeInTheDocument();
        expect(mocks.interpret).toHaveBeenCalledOnce();
        expect(mocks.interpret.mock.calls[0][1]).toMatchObject({
            expectedStateVersion: 7,
            change: 'AUTO',
            targetConditionIds: [],
        });
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(useShiftEditorStore.getState().doc).toBe(initialDoc);
    });
    it('keeps generation clarification available while chat adjustments are disabled', async () => {
        const {raw, proposal} = semanticRequest('NEEDS_CLARIFICATION');

        proposal.semanticPlan!.generationIntent = {start: 0, end: raw.length, quote: raw};
        current.conversationState = {
            version: 7,
            sourceVersionId: current.conversation.currentVersionId,
            contextHash: current.contextHash,
            expiresAt: null,
            conditions: [{conditionId: 'condition:waiting', text: raw, preview: {status: 'NEEDS_CLARIFICATION'}}],
            pendingQuestion: {conditionId: 'condition:waiting', question: '전체에게 적용할까요?'},
        };
        mocks.interpret.mockResolvedValue(proposal);
        renderSidebar({chatAdjustmentAllowed: false});
        await userEvent.type(await screen.findByRole('textbox'), '전체에게 적용해줘.{Enter}');
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('sends a clarification answer with the server state version for automatic resolution', async () => {
        const {raw, proposal} = semanticRequest();
        const context = '12. 6. 근무를 바꿀 대상을 확인할게요.';
        const question = '신규 간호사 전체에게 적용할까요?';
        const clarification = `${context} ${question}`;

        proposal.semanticPlan!.state = 'NEEDS_CLARIFICATION';
        proposal.semanticPlan!.confirmationAllowed = false;
        proposal.semanticPlan!.summary = clarification;
        current.conversationState = {
            version: 7,
            sourceVersionId: current.conversation.currentVersionId,
            contextHash: current.contextHash,
            expiresAt: null,
            conditions: [{conditionId: 'condition:waiting', text: raw, preview: {status: 'NEEDS_CLARIFICATION'}}],
            pendingQuestion: {conditionId: 'condition:waiting', question: clarification},
        };
        mocks.interpret.mockResolvedValue(proposal);
        renderSidebar();

        const prompt = await screen.findByText(question);
        const input = screen.getByRole('textbox');

        expect(screen.getAllByText(question)).toHaveLength(1);
        expect(screen.getByText(context).parentElement).toContainElement(prompt);
        expect(prompt.closest('[data-conversation-bubble="assistant"]')).toBeVisible();
        expect(input).toHaveAccessibleDescription(clarification);
        expect(input).toHaveAttribute('placeholder', '답변을 적어 주세요.');
        expect(screen.queryByRole('region', {name: i18n.t('aiAdjust.examples')})).not.toBeInTheDocument();
        await userEvent.type(input, 'O로 배정해줘.');
        fireEvent.keyDown(input, {key: 'Enter', isComposing: true});
        fireEvent.keyDown(input, {key: 'Enter', keyCode: 229});
        await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
        expect(input).toHaveValue('O로 배정해줘.\n');
        expect(mocks.interpret).not.toHaveBeenCalled();
        await userEvent.keyboard('전체에게 적용해줘.{Enter}');
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0][1]).toMatchObject({
            text: 'O로 배정해줘.\n전체에게 적용해줘.',
            expectedStateVersion: 7,
            change: 'AUTO',
            targetConditionIds: [],
        });
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('keeps all acknowledged answers editable when syncing a changed draft removes the outstanding question', async () => {
        const {raw, proposal} = semanticRequest('NEEDS_CLARIFICATION');

        current.conversationState = {
            version: 7,
            sourceVersionId: current.conversation.currentVersionId,
            contextHash: current.contextHash,
            expiresAt: null,
            conditions: [],
            pendingQuestion: {
                conditionId: '',
                question: '나이트만 바꿀까요?',
                originalText: raw,
                acceptedAnswers: ['네', '네'],
                acceptedQuestions: ['전체 간호사인가요?', '월말부터 적용할까요?'],
            },
        };
        proposal.semanticPlan!.summary = '나이트만 바꿀까요?';
        mocks.sync.mockImplementationOnce(async (_id, request) => {
            current = {
                ...current,
                conversationState: null,
                conversation: {...current.conversation, revision: current.conversation.revision + 1, latestInterpretationId: null},
                draft: {...current.draft, cells: request.cells},
            };

            return current;
        });
        renderSidebar();

        const input = await screen.findByRole('textbox', {name: '바꾸고 싶은 내용'});

        await userEvent.type(input, '네');
        mocks.draftShiftTypeId = 1;
        await userEvent.click(screen.getByRole('button', {name: /요청 보내기|Send request/}));
        await screen.findByRole('alert');
        expect(input).toHaveValue(
            raw +
                '\n확인 질문: 전체 간호사인가요?\n추가 답변: 네\n확인 질문: 월말부터 적용할까요?\n추가 답변: 네' +
                '\n확인 질문: 나이트만 바꿀까요?\n추가 답변: 네',
        );
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('keeps a failed clarification answer editable and resends it with the refreshed state', async () => {
        const {raw, proposal} = semanticRequest('NEEDS_CLARIFICATION');
        const question = '전체 간호사에게 적용할까요?';
        const answer = '전체간호사';
        const state = {
            version: 7,
            sourceVersionId: current.conversation.currentVersionId,
            contextHash: current.contextHash,
            expiresAt: null,
            conditions: [],
            pendingQuestion: {conditionId: '', question, originalText: raw},
        };

        proposal.semanticPlan!.summary = question;
        current.conversationState = state;

        const reply: TConversationTurn = {
            ...current.turns[0],
            eventId: 3,
            sequence: 3,
            text: answer,
        };
        const failed: TConversationTurn = {
            ...proposal,
            eventId: 4,
            sequence: 4,
            interpretationId: 'proposal:failed',
            semanticPlan: {
                ...proposal.semanticPlan!,
                state: 'FAILED',
                reasonCodes: ['INVALID_CONDITION_EDIT'],
                conditions: [],
            },
        };
        const ready: TConversationTurn = {
            ...proposal,
            eventId: 6,
            sequence: 6,
            interpretationId: 'proposal:ready',
            semanticPlan: {...proposal.semanticPlan!, state: 'PREVIEW_READY', confirmationAllowed: true},
        };

        mocks.interpret
            .mockImplementationOnce(async () => {
                current = {
                    ...current,
                    conversation: {...current.conversation, latestInterpretationId: failed.interpretationId},
                    turns: [...current.turns, reply, failed],
                    conversationState: {...state, version: 8},
                };

                return failed;
            })
            .mockImplementationOnce(async () => {
                current = {
                    ...current,
                    conversation: {...current.conversation, latestInterpretationId: ready.interpretationId},
                    turns: [...current.turns, {...reply, eventId: 5, sequence: 5}, ready],
                    conversationState: {...state, version: 9, pendingQuestion: null},
                };

                return ready;
            });

        renderSidebar();
        await userEvent.type(await screen.findByRole('textbox'), answer);
        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));

        const restoredInput = await screen.findByRole('textbox');

        expect(restoredInput).toBeVisible();
        expect(restoredInput).toBeEnabled();
        expect(restoredInput).toHaveValue(answer);
        expect(restoredInput).toHaveAccessibleDescription(question);

        const send = screen.getByRole('button', {name: '요청 보내기'});

        expect(send).toBeEnabled();
        await userEvent.click(send);
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledTimes(2));
        expect(mocks.interpret.mock.calls[1][1]).toMatchObject({
            text: answer,
            expectedStateVersion: 8,
            change: 'AUTO',
            clientContext: {inputMode: 'clarification', typedText: answer},
        });
        expect(await screen.findByRole('button', {name: '이대로 수정하기'})).toBeEnabled();
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('lets the server distinguish a separate request while a question is waiting', async () => {
        const {raw, proposal} = semanticRequest();

        proposal.semanticPlan!.state = 'NEEDS_CLARIFICATION';
        proposal.semanticPlan!.confirmationAllowed = false;
        current.turns = current.turns.filter((turn) => turn !== proposal);
        current.conversation.latestInterpretationId = null;
        current.conversationState = {
            version: 7,
            sourceVersionId: current.conversation.currentVersionId,
            contextHash: current.contextHash,
            expiresAt: null,
            conditions: [{conditionId: 'condition:waiting', text: raw, preview: {status: 'NEEDS_CLARIFICATION'}}],
            pendingQuestion: {conditionId: 'condition:waiting', question: 'O로 배정할까요?'},
        };

        let finishInterpretation!: (value: TConversationTurn) => void;

        mocks.interpret.mockImplementationOnce(
            () =>
                new Promise<TConversationTurn>((resolve) => {
                    finishInterpretation = resolve;
                }),
        );
        renderSidebar();
        expect((await screen.findByText('O로 배정할까요?')).closest('[data-conversation-bubble="assistant"]')).toBeVisible();
        expect(screen.queryByRole('combobox', {name: '요청을 바꾸는 방법'})).not.toBeInTheDocument();
        await userEvent.type(await screen.findByRole('textbox'), '박 간호사 10일 N 금지');
        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(screen.queryByText('O로 배정할까요?')).not.toBeInTheDocument();
        expect(screen.getByRole('status', {name: i18n.t('aiConversationSidebar.reviewingRequest')})).toBeVisible();
        expect(mocks.interpret.mock.calls[0][1]).toMatchObject({
            text: '박 간호사 10일 N 금지',
            expectedStateVersion: 7,
            change: 'AUTO',
            targetConditionIds: [],
        });
        await act(async () => finishInterpretation(proposal));
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it.each([false, true])(
        'shows which request blocks understood conditions and removes only it (saved review: %s)',
        async (savedReview) => {
            const {proposal} = semanticRequest('NEEDS_CLARIFICATION');
            const unresolved = {
                conditionId: 'old-request',
                text: '모든 간호사 OFF 9개씩',
                preview: {status: savedReview ? 'PREVIEW_READY' : 'NEEDS_CLARIFICATION'},
            };
            const understood = {
                conditionId: 'new-request',
                text: '전체간호사 모든날에 OFF를 0개씩해줘',
                preview: {status: 'PREVIEW_READY'},
            };
            const genericSummary = '요청의 대상·기간·조건을 더 확인해야 해요.';

            proposal.semanticPlan!.summary = genericSummary;

            if (savedReview) {
                proposal.semanticPlan!.unresolvedStoredConditionIds = [unresolved.conditionId];
                useShiftEditorStore.getState().setIntentFirstAuthoringEnabled(true);
            }

            current.conversationState = {
                version: 7,
                sourceVersionId: current.conversation.currentVersionId,
                contextHash: current.contextHash,
                expiresAt: null,
                conditions: [unresolved, understood],
                pendingQuestion: savedReview ? null : {conditionId: unresolved.conditionId, question: genericSummary},
            };

            const ready: TConversationTurn = {
                ...proposal,
                eventId: 3,
                sequence: 3,
                interpretationId: 'retained-request',
                semanticPlan: {
                    ...proposal.semanticPlan!,
                    planId: 'retained-plan',
                    state: 'PREVIEW_READY',
                    confirmationAllowed: true,
                    autoExecutable: savedReview,
                    ...(savedReview
                        ? {
                              authoringContractVersion: 'intent-first-v1',
                              interactionId: 'retained-interaction',
                              deadlineAt: new Date(Date.now() + 15000).toISOString(),
                              planExpiresAt: new Date(Date.now() + 300000).toISOString(),
                          }
                        : {}),
                },
            };

            mocks.interpret.mockImplementationOnce(async () => {
                current = {
                    ...current,
                    conversation: {...current.conversation, latestInterpretationId: ready.interpretationId},
                    conversationState: {...current.conversationState!, version: 8, conditions: [understood], pendingQuestion: null},
                    turns: [...current.turns, ready],
                };

                return ready;
            });
            renderSidebar();

            expect(await screen.findByText(unresolved.text)).toBeVisible();
            expect(screen.getByRole('list', {name: 'AI가 이해한 조건'})).toBeVisible();
            await userEvent.click(screen.getByRole('button', {name: '이 요청만 빼기'}));

            if (savedReview) {
                await waitFor(() =>
                    expect(mocks.execute).toHaveBeenCalledWith(
                        1,
                        expect.objectContaining({operationType: 'ADJUST', interpretationId: ready.interpretationId}),
                    ),
                );
            } else {
                expect(await screen.findByRole('button', {name: '이대로 수정하기'})).toBeEnabled();
                expect(mocks.execute).not.toHaveBeenCalled();
            }

            expect(mocks.interpret.mock.calls[0][1]).toMatchObject({
                expectedStateVersion: 7,
                change: 'REMOVE',
                targetConditionIds: [unresolved.conditionId],
            });
            expect(mocks.confirmPlan).not.toHaveBeenCalled();
        },
    );
    it('sends a cancellation as natural text without browser selected condition IDs', async () => {
        const {raw, proposal} = semanticRequest();

        proposal.semanticPlan!.state = 'NEEDS_CLARIFICATION';
        proposal.semanticPlan!.confirmationAllowed = false;
        current.conversationState = {
            version: 3,
            sourceVersionId: current.conversation.currentVersionId,
            contextHash: current.contextHash,
            expiresAt: null,
            conditions: [{conditionId: 'condition:1', text: raw, preview: {status: 'PREVIEW_READY'}}],
            pendingQuestion: null,
        };
        mocks.interpret.mockResolvedValue(proposal);
        renderSidebar();

        expect(screen.queryByRole('combobox', {name: '요청을 바꾸는 방법'})).not.toBeInTheDocument();
        await userEvent.type(await screen.findByRole('textbox'), '방금 요청 취소해');
        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0][1]).toMatchObject({
            text: '방금 요청 취소해',
            expectedStateVersion: 3,
            change: 'AUTO',
            targetConditionIds: [],
        });
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('lets the user answer a count question in their own words without offering answer buttons', async () => {
        const {raw, proposal} = semanticRequest('NEEDS_CLARIFICATION', ['AGGREGATION_NOT_GROUNDED']);
        const question = '간호사마다 각각인가요, 대상 간호사 전체 합계인가요?';
        const answer = '각 간호사에게 같은 횟수를 배정해 주세요.';

        proposal.semanticPlan!.summary = question;
        proposal.semanticPlan!.conditions = [];
        mocks.interpret.mockResolvedValue(proposal);
        renderSidebar();

        const input = await screen.findByRole('textbox');

        expect(screen.getByText(question)).toBeVisible();
        expect(input).toHaveAccessibleDescription(question);
        expect(screen.queryByRole('button', {name: '간호사마다 각각'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '대상 간호사 전체 합계'})).not.toBeInTheDocument();
        await userEvent.type(input, answer);
        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0][1]).toMatchObject({
            text: `${raw}\n추가 답변: ${answer}`,
            previousInterpretationId: proposal.interpretationId,
            change: 'REPLACE',
            clientContext: {inputMode: 'clarification', typedText: answer},
        });
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('shows the understood conditions without priority labels and opens the original request for editing', async () => {
        const {raw, proposal} = semanticRequest('NEEDS_CLARIFICATION');
        const genericSummary = '요청의 대상·기간·조건을 더 확인해야 해요.';

        proposal.semanticPlan!.conditionGroups = [];
        proposal.semanticPlan!.summary = genericSummary;
        renderSidebar();

        const conditions = await screen.findByRole('list', {name: 'AI가 이해한 조건'});

        expect(within(conditions).getByRole('listitem')).toBeVisible();
        expect(conditions).not.toHaveTextContent(/필수|가능하면/);
        expect(screen.getByText(/아래 입력창에 누구의 근무를 언제, 어떻게 바꿀지/)).toBeVisible();
        expect(screen.queryByText(genericSummary)).not.toBeInTheDocument();
        expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', '원하는 근무 조건을 적어 주세요.');
        await userEvent.click(screen.getByRole('button', {name: '입력창에서 요청 바꾸기'}));
        expect(screen.getByRole('textbox')).toHaveValue(raw);
        expect(screen.getByRole('textbox')).toHaveFocus();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('retains the applied plan when the user changes only one period in a follow-up', async () => {
        const {raw, proposal} = semanticRequest();

        proposal.semanticPlan!.state = 'APPLIED';
        proposal.semanticPlan!.confirmationAllowed = false;
        current = {
            ...current,
            conversation: {...current.conversation, revision: 1},
            operations: [{...operation, interpretationId: proposal.interpretationId, operationType: 'ADJUST', sequence: 3}],
        };
        mocks.interpret.mockResolvedValue({...proposal, semanticPlan: {...proposal.semanticPlan!, state: 'PREVIEW_READY'}});
        renderSidebar();
        await screen.findByRole('textbox');

        const input = await screen.findByRole('textbox');

        await userEvent.type(input, '기간만 7일까지로 바꿔줘.');
        await userEvent.click(screen.getByRole('button', {name: '요청 보내기'}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0][1]).toMatchObject({
            text: `${raw}\n추가 요청: 기간만 7일까지로 바꿔줘.`,
            previousInterpretationId: proposal.interpretationId,
            change: 'REPLACE',
        });
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('cancels an edit without changing the plan or executing', async () => {
        semanticRequest();
        renderSidebar();
        await userEvent.click(await screen.findByRole('button', {name: '요청 수정하기'}));
        expect(screen.getByText('근무표를 어떻게 바꿀까요?')).toBeVisible();
        await userEvent.clear(screen.getByRole('textbox', {name: '바꾸고 싶은 내용'}));
        await userEvent.click(screen.getByRole('button', {name: '취소'}));
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(screen.queryByText('근무표를 어떻게 바꿀까요?')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: '이대로 수정하기'})).toBeEnabled();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it.each(['', '야간 근무를 줄여줘'])('reopens a new section after a cached edit with draft %j', async (draft) => {
        semanticRequest();

        const first = renderSidebar();

        await userEvent.click(await screen.findByRole('button', {name: '요청 수정하기'}));

        const input = screen.getByRole('textbox');

        await userEvent.clear(input);

        if (draft) await userEvent.type(input, draft);

        first.unmount();
        startFreshSection();
        renderSidebar();

        if (draft) {
            expect(await screen.findByRole('textbox')).toHaveValue(draft);
            expect(screen.getByText('근무표를 어떻게 바꿀까요?')).toBeVisible();
        } else {
            expect(await screen.findByRole('group', {name: '근무표를 어떻게 할까요?'})).toBeVisible();
            expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        }

        expect(screen.queryByRole('button', {name: '취소'})).not.toBeInTheDocument();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('offers editing after invalid extraction and keeps the original request without resending it', async () => {
        const {raw} = semanticRequest('NEEDS_CLARIFICATION', ['INVALID_SOURCE_SPAN']);
        const prepare = vi.fn().mockResolvedValue(undefined);

        renderSidebar({onPrepareAdjustment: prepare});
        await userEvent.click(await screen.findByRole('button', {name: '요청 수정하기'}));
        expect(screen.getByRole('textbox')).toHaveValue(raw);
        expect(screen.queryByRole('button', {name: '다시 계산하기'})).not.toBeInTheDocument();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(prepare).not.toHaveBeenCalled();
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it.each(['lost-confirmation', 'changed-revision'])('does not calculate when confirmation is unsafe: %s', async (failure) => {
        const {proposal} = semanticRequest();

        mocks.confirmPlan.mockImplementation(async () => {
            if (failure === 'lost-confirmation') throw new Error('응답이 지연됐어요.');

            const confirmed = {
                ...proposal,
                eventId: 3,
                sequence: 3,
                type: 'SEMANTIC_PLAN_CONFIRMED',
                interpretationId: 'confirmed:1',
                semanticPlan: {...proposal.semanticPlan!, state: 'CONFIRMED', confirmationAllowed: false},
            };

            current = {
                ...current,
                turns: [...current.turns, confirmed],
                conversation: {...current.conversation, revision: 1, latestInterpretationId: 'confirmed:1'},
            };

            return confirmed;
        });
        renderSidebar();
        await userEvent.click(await screen.findByRole('button', {name: '이대로 수정하기'}));
        await waitFor(() => expect(mocks.confirmPlan).toHaveBeenCalledOnce());
        await waitFor(() => expect(screen.getByRole('button', {name: '요청 수정하기'})).toBeEnabled());
        expect(mocks.execute).not.toHaveBeenCalled();
    });
    it('confirms and calculates only once when the action is double-clicked', async () => {
        const {proposal} = semanticRequest();

        let finish!: (turn: TConversationTurn) => void;

        mocks.confirmPlan.mockImplementation(
            () =>
                new Promise<TConversationTurn>((resolve) => {
                    finish = resolve;
                }),
        );
        renderSidebar();
        await userEvent.dblClick(await screen.findByRole('button', {name: '이대로 수정하기'}));
        expect(mocks.confirmPlan).toHaveBeenCalledOnce();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(screen.getByRole('button', {name: '요청 수정하기'})).toBeDisabled();
        await act(async () => {
            const confirmed = {
                ...proposal,
                eventId: 3,
                sequence: 3,
                type: 'SEMANTIC_PLAN_CONFIRMED',
                interpretationId: 'confirmed:1',
                semanticPlan: {...proposal.semanticPlan!, state: 'CONFIRMED', confirmationAllowed: false},
            };

            current = {
                ...current,
                turns: [...current.turns, confirmed],
                conversation: {...current.conversation, latestInterpretationId: 'confirmed:1'},
            };
            finish(confirmed);
        });
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
    });
});

describe('interrupted execution recovery', () => {
    it.each(['SUCCEEDED', 'FAILED'] as const)(
        'clears only the matching recovered operation when it finishes: %s',
        async (executionStatus) => {
            mocks.execute.mockRejectedValueOnce(new Error('Network error'));
            mocks.startSegment.mockImplementation(async () => current);
            renderSidebar({generationRequest: 1});
            await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());

            const key = Object.keys(sessionStorage).find((k) => k.startsWith('dutying.conversation:'))!;

            expect(key).toBeTruthy();

            const pending: TConversationOperation = {
                ...operation,
                operationId: 'recover:2',
                sequence: 2,
                executionStatus: 'RUNNING',
                applyStatus: 'PENDING',
                resultVersionId: null,
            };

            mocks.execute.mockImplementationOnce(async () => {
                current = {...current, operations: [operation, pending]};

                return pending;
            });
            await userEvent.click(await screen.findByRole('button', {name: '계산 결과 다시 확인하기'}));
            await waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(2));
            expect(sessionStorage.getItem(key)).not.toBeNull();
            expect(await screen.findByText('아직 근무표를 작성하고 있어요. 잠시만 기다려 주세요.')).toBeVisible();
            expect(mocks.execute.mock.calls[1]![1].idempotencyKey).toBe(mocks.execute.mock.calls[0]![1].idempotencyKey);
            current = {
                ...current,
                operations: [
                    operation,
                    {
                        ...pending,
                        executionStatus,
                        applyStatus: executionStatus === 'SUCCEEDED' ? 'APPLIED' : 'NOT_APPLIED',
                        resultVersionId: executionStatus === 'SUCCEEDED' ? 'result:2' : null,
                        result: executionStatus === 'SUCCEEDED' ? successfulResult : null,
                    },
                ],
            };
            await waitFor(() => expect(screen.getByRole('button', {name: '새 요청'})).toBeEnabled(), {timeout: 5000});
            expect(screen.queryByText('아직 근무표를 작성하고 있어요. 잠시만 기다려 주세요.')).not.toBeInTheDocument();

            if (executionStatus === 'SUCCEEDED') expectNoLocalApplicationClaim();

            await userEvent.click(screen.getByRole('button', {name: '새 요청'}));
            await waitFor(() => expect(mocks.startSegment).toHaveBeenCalledOnce());
            expect(sessionStorage.getItem(key)).toBeNull();
        },
        12000,
    );
});

describe('intent-first sidebar integration', () => {
    const enable = () => {
        useShiftEditorStore.getState().setIntentFirstAuthoringEnabled(true);
        useShiftEditorStore.getState().setSemanticExecutionEnabled(true);
    };
    const autoTurn = (): TConversationTurn => ({
        eventId: 200,
        sequence: 2,
        actor: 'ASSISTANT',
        type: 'SEMANTIC_PLAN_PREVIEW',
        text: null,
        interpretationId: 'intent:1',
        baseRevision: 0,
        contextHash: 'rules:1',
        interpretation: null,
        semanticPlan: {
            authoringContractVersion: 'intent-first-v1',
            autoExecutable: true,
            interactionId: 'interaction:1',
            deadlineAt: new Date(Date.now() + 15000).toISOString(),
            planExpiresAt: new Date(Date.now() + 300000).toISOString(),
            planId: 'plan:1',
            planHash: 'plan-hash',
            sourceVersionId: source.versionId,
            state: 'PREVIEW_READY',
            summary: '1일 D로 바꿔줘',
            confirmationAllowed: true,
            conditions: [
                {
                    intentId: 'day-one-assignment',
                    action: 'ASSIGN',
                    nurseIds: [1],
                    dates: ['2026-06-01'],
                    shiftCodes: ['D'],
                    quantifier: 'EACH',
                    modality: 'HARD',
                    operator: null,
                    count: null,
                    sourceSpan: {quote: '1일 D로 바꿔줘'},
                },
            ],
            reasonCodes: [],
        },
        createdAt: source.createdAt,
    });
    const installPlan = (turn = autoTurn()) => {
        current = {
            ...current,
            operations: [],
            turns: [turn],
            conversation: {...current.conversation, latestInterpretationId: turn.interpretationId},
        };
    };

    it.each([
        [
            '고정한 것만 남기고 다시 짜줘',
            'REBUILD_UNLOCKED',
            '근무표를 다시 채울까요?',
            '고정한 근무는 유지하고 나머지 근무를 다시 채워요.',
        ],
        ['빈칸만 채워줘', 'EMPTY_ONLY', '빈칸만 채울까요?', '이미 입력한 근무는 그대로 두고 빈칸만 채워요.'],
    ])('routes %s through existing preparation and confirmed GENERATE, once', async (quote, policy, title, description) => {
        enable();

        const turn = autoTurn();

        turn.semanticPlan!.generationIntent = {start: 0, end: quote.length, quote};
        turn.semanticPlan!.deadlineAt = new Date(Date.now() - 30000).toISOString();
        installPlan(turn);

        const prepare = vi.fn().mockResolvedValue(undefined);

        mocks.confirmPlan.mockImplementationOnce(async () => {
            const confirmed = {
                ...turn,
                type: 'SEMANTIC_PLAN_CONFIRMED',
                interpretationId: 'rewrite:confirmed',
                semanticPlan: {...turn.semanticPlan!, state: 'CONFIRMED', confirmationAllowed: false},
            };

            current = {
                ...current,
                turns: [...current.turns, confirmed],
                conversation: {...current.conversation, latestInterpretationId: confirmed.interpretationId},
            };

            return confirmed;
        });
        renderSidebar({onPrepareAdjustment: prepare, chatAdjustmentAllowed: false});
        expect(await screen.findByText(title)).toBeVisible();
        expect(screen.getByText(description)).toBeVisible();
        expect(mocks.execute).not.toHaveBeenCalled();
        await userEvent.dblClick(screen.getByRole('button', {name: 'AI 채우기'}));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(prepare).toHaveBeenCalledExactlyOnceWith('generation');
        expect(mocks.confirmPlan).toHaveBeenCalledOnce();
        expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({
            operationType: 'GENERATE',
            fillPolicy: policy,
            rebuildConfirmed: policy === 'REBUILD_UNLOCKED',
            interpretationId: 'rewrite:confirmed',
            planHash: 'plan-hash',
            sourceVersionId: source.versionId,
        });
        expect(mocks.interpret).not.toHaveBeenCalled();
    });

    it('keeps the table and rewrite request when preparation is cancelled', async () => {
        enable();

        const turn = autoTurn();

        turn.semanticPlan!.generationIntent = {start: 0, end: 19, quote: '고정한 것만 남기고 다시 짜줘'};
        installPlan(turn);

        const before = structuredClone(useShiftEditorStore.getState().doc);
        const prepare = vi.fn().mockRejectedValue(new Error('준비 취소'));

        renderSidebar({onPrepareAdjustment: prepare});
        await userEvent.click(await screen.findByRole('button', {name: 'AI 채우기'}));
        await waitFor(() => expect(prepare).toHaveBeenCalledOnce());
        expect(await screen.findByRole('alert')).toBeVisible();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(useShiftEditorStore.getState().doc).toEqual(before);
        expect(screen.getByText('근무표를 다시 채울까요?')).toBeVisible();
    });

    it('syncs only manually protected cells before interpreting a current-table request', async () => {
        enable();
        current.operations = [];

        const fixedBefore = {...useShiftEditorStore.getState().doc.fixedCells};

        mocks.sync.mockImplementationOnce(async (_id, request) => {
            current = {...current, draft: {...source, cells: request.cells}, conversation: {...current.conversation, revision: 1}};

            return current;
        });
        mocks.interpret.mockResolvedValueOnce({interpretationId: 'request:latest'});
        mocks.sync.mockResolvedValue(current);
        renderSidebar({getProtectedCellKeys: () => ['1:2026-11-01']});
        await selectScheduleChanges();
        await userEvent.type(screen.getByRole('textbox'), '김 선생님 나이트를 줄여줘');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.sync).toHaveBeenCalledWith(
            1,
            expect.objectContaining({cells: [expect.objectContaining({fixed: true})]}),
            expect.objectContaining({conversation: expect.objectContaining({conversationId: 1})}),
        );
        expect(mocks.interpret).toHaveBeenCalledWith(1, expect.objectContaining({expectedRevision: 1, text: '김 선생님 나이트를 줄여줘'}));
        expect(useShiftEditorStore.getState().doc.fixedCells).toEqual(fixedBefore);
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('does not automatically execute a saved adjustment when chat access is disabled', async () => {
        enable();
        installPlan();
        renderSidebar({chatAdjustmentAllowed: false});

        const apply = await screen.findByRole('button', {name: i18n.t('aiAutofillUi.semanticReview.adjustWithTheseConditions')});

        expect(screen.getByText(i18n.t('aiAutofillUi.semanticReview.shallWeAdjustItThisWay'))).toBeVisible();
        expect(apply).toBeDisabled();
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        await userEvent.click(apply);
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.interpret).not.toHaveBeenCalled();
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.sync).not.toHaveBeenCalled();
    });

    it('executes standard generation without chat adjustment access', async () => {
        enable();
        current.operations = [];
        renderSidebar({generationRequest: 1, chatAdjustmentAllowed: false});
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({operationType: 'GENERATE'});
    });

    it('executes generation once when synced draft priorities are normalized without any schedule edit', async () => {
        enable();
        current = {
            ...current,
            operations: [],
            draft: {
                ...source,
                rowOrder: [
                    {shiftNurseId: 1, displayOrder: 1, priority: 1024, divisionNum: 1},
                    {shiftNurseId: 2, displayOrder: 2, priority: 2048, divisionNum: 2},
                ],
            },
        };
        mocks.draftRowOrder = [
            {shiftNurseId: 1, displayOrder: 1, priority: 16384, divisionNum: 1},
            {shiftNurseId: 2, displayOrder: 2, priority: 6144, divisionNum: 2},
        ];

        const before = JSON.stringify(useShiftEditorStore.getState().doc);

        renderSidebar({generationRequest: 1});
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({
            operationType: 'GENERATE',
            expectedRevision: 0,
            authoringContractVersion: 'intent-first-v1',
        });
        expect(mocks.sync).not.toHaveBeenCalled();
        expect(JSON.stringify(useShiftEditorStore.getState().doc)).toBe(before);
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(screen.queryByText(i18n.t('aiAdjust.localError.staleRequest'))).not.toBeInTheDocument();
    });

    it('still blocks a protected-cell edit during asynchronous generation input loading', async () => {
        enable();
        current = {...current, operations: []};

        const {loadMonthlyRestRequirement} = await import('../../../../model/monthly-rest-requirement');

        let complete!: () => void;

        vi.mocked(loadMonthlyRestRequirement).mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    complete = () => resolve(undefined);
                }),
        );
        renderSidebar({generationRequest: 1});
        await waitFor(() => expect(complete).toBeTypeOf('function'));
        mocks.draftFixed = true;
        await act(async () => complete());
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(sessionStorage.getItem('dutying.conversation:account:4:1:2:2026:11')).toBeNull();
        expect(await screen.findByRole('alert')).toHaveTextContent('표나 조건이 바뀌었어요.');
    });

    it('offers explicit fresh generation recovery once after local stale without reusing a prior token', async () => {
        enable();
        current = {...current, operations: []};

        const {loadMonthlyRestRequirement} = await import('../../../../model/monthly-rest-requirement');

        let complete!: () => void;

        vi.mocked(loadMonthlyRestRequirement).mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    complete = () => resolve(undefined);
                }),
        );
        renderSidebar({generationRequest: 1});
        await waitFor(() => expect(complete).toBeTypeOf('function'));
        mocks.draftFixed = true;
        await act(async () => complete());

        const retry = await screen.findByRole('button', {name: '현재 표로 다시 AI 채우기'});

        expect(screen.getByRole('button', {name: '요청 수정하기'})).toBeEnabled();
        expect(screen.getByRole('button', {name: '표에서 직접 수정하기'})).toBeEnabled();
        expect(mocks.execute).not.toHaveBeenCalled();
        current = {...current, conversation: {...current.conversation, revision: 4}, draft: {...source, cells: [{...cell, fixed: true}]}};

        let fresh!: (detail: TConversationDetail) => void;

        mocks.detail.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    fresh = resolve;
                }),
        );
        await userEvent.click(retry);
        await waitFor(() => expect(fresh).toBeTypeOf('function'));
        expect(screen.queryByRole('button', {name: '현재 표로 다시 AI 채우기'})).not.toBeInTheDocument();
        await userEvent.click(retry);
        await act(async () => fresh(current));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]![1]).toMatchObject({operationType: 'GENERATE', expectedRevision: 4, fillPolicy: 'EMPTY_ONLY'});
        expect(mocks.execute.mock.calls[0]![1]).not.toHaveProperty('conflictReviewToken');
        expect(mocks.execute.mock.calls[0]![1]).not.toHaveProperty('candidateDigest');
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it('preserves unsent text and schedule while offering request editing and direct schedule editing', async () => {
        enable();
        current = {...current, operations: []};

        const close = vi.fn();
        const view = renderSidebar({onClose: close});

        await selectScheduleChanges();
        await userEvent.type(screen.getByRole('textbox'), '기존에 입력한 수정 요청');

        const {loadMonthlyRestRequirement} = await import('../../../../model/monthly-rest-requirement');

        let complete!: () => void;

        vi.mocked(loadMonthlyRestRequirement).mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    complete = () => resolve(undefined);
                }),
        );
        view.rerender(sidebarElement({generationRequest: 1, onClose: close}));
        await waitFor(() => expect(complete).toBeTypeOf('function'));
        mocks.draftFixed = true;
        await act(async () => complete());

        const before = JSON.stringify(useShiftEditorStore.getState().doc);

        await userEvent.click(await screen.findByRole('button', {name: '표에서 직접 수정하기'}));
        expect(close).toHaveBeenCalledOnce();
        expect(JSON.stringify(useShiftEditorStore.getState().doc)).toBe(before);
        await userEvent.click(screen.getByRole('button', {name: '요청 수정하기'}));
        expect(screen.getByRole('textbox')).toHaveValue('기존에 입력한 수정 요청');
        expect(screen.getByRole('textbox')).toHaveFocus();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it('returns an unsent adjustment to its normal request editor without offering generation', async () => {
        enable();
        installPlan();

        const {loadMonthlyRestRequirement} = await import('../../../../model/monthly-rest-requirement');

        let complete!: () => void;

        vi.mocked(loadMonthlyRestRequirement).mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    complete = () => resolve(undefined);
                }),
        );
        renderSidebar();
        await waitFor(() => expect(complete).toBeTypeOf('function'));
        mocks.draftFixed = true;
        await act(async () => complete());
        expect(screen.queryByRole('button', {name: '현재 표로 다시 AI 채우기'})).not.toBeInTheDocument();
        await userEvent.click(await screen.findByRole('button', {name: '현재 표에서 수정하기'}));
        expect(screen.getByRole('textbox')).toHaveFocus();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('does not replace an unsent rebuild with an empty-only generation retry', async () => {
        enable();
        current = {...current, operations: []};

        const {loadMonthlyRestRequirement} = await import('../../../../model/monthly-rest-requirement');

        let complete!: () => void;

        vi.mocked(loadMonthlyRestRequirement).mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    complete = () => resolve(undefined);
                }),
        );
        renderSidebar({generationRequest: 1, generationFillPolicy: 'REBUILD_UNLOCKED'});
        await waitFor(() => expect(complete).toBeTypeOf('function'));
        mocks.draftFixed = true;
        await act(async () => complete());
        expect(await screen.findByRole('button', {name: '요청 수정하기'})).toBeEnabled();
        expect(screen.queryByRole('button', {name: '현재 표로 다시 AI 채우기'})).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('keeps server rejection recovery separate from an unsent local generation', async () => {
        enable();
        current = {...current, operations: []};
        mocks.execute.mockRejectedValueOnce({code: 409, serverCode: 'SCHEDULE_STALE_DRAFT_REVISION'});
        renderSidebar({generationRequest: 1});
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(await screen.findByRole('alert')).toHaveTextContent('근무표나 조건이 바뀌었어요.');
        expect(screen.queryByRole('button', {name: '현재 표로 다시 AI 채우기'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '요청 수정하기'})).not.toBeInTheDocument();
    });

    it('automatically executes a current negotiated plan once without a confirm or lifetime questionnaire', async () => {
        enable();

        const turn = autoTurn();
        const deferred = '이전 요청: 미등록 N·S 근무 늘리기';

        turn.semanticPlan!.deferredRequests = [deferred];
        installPlan(turn);

        const unchanged = intentResponse({
            changedCells: [],
            applicable: false,
            authoringOutcome: intentOutcome({requestState: 'NO_IMPROVEMENT', draftState: 'NONE'}),
        });

        mocks.execute.mockImplementationOnce(async () => {
            const next = {
                ...operation,
                operationType: 'ADJUST' as const,
                interpretationId: 'intent:1',
                applyStatus: 'NOT_APPLIED_NO_CHANGE',
                resultVersionId: null,
                result: unchanged,
            };

            current = {...current, operations: [next]};

            return next;
        });

        const rendered = renderSidebar();

        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]?.[1]).toMatchObject({
            authoringContractVersion: 'intent-first-v1',
            interactionId: 'interaction:1',
            interpretationId: 'intent:1',
            planHash: 'plan-hash',
            sourceVersionId: 'source:1',
        });
        expect(mocks.confirmPlan).not.toHaveBeenCalled();
        expect(mocks.confirm).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(await screen.findByText(deferred)).toBeVisible();
        expect(screen.getByText('이전 요청은 확인이 필요해 이번 계산에서 보류했어요.')).toBeVisible();
        expect(screen.queryByRole('button', {name: '이 요청만 빼기'})).not.toBeInTheDocument();
        await screen.findByText(i18n.t('aiConversationSidebar.authoring.NO_IMPROVEMENT'));
        rendered.rerender(sidebarElement({open: false}));
        rendered.rerender(sidebarElement());
        expect(mocks.execute).toHaveBeenCalledOnce();
    });
    it.each(['feature-off', 'expired', 'deadline-expired', 'stale-source', 'not-auto'] as const)(
        'does not automatically execute %s plans',
        async (scenario) => {
            enable();

            const turn = autoTurn();

            if (scenario === 'feature-off') useShiftEditorStore.getState().setIntentFirstAuthoringEnabled(false);

            if (scenario === 'expired') turn.semanticPlan!.planExpiresAt = '2000-01-01T00:00:00Z';

            if (scenario === 'deadline-expired') turn.semanticPlan!.deadlineAt = '2000-01-01T00:00:00Z';

            if (scenario === 'stale-source') turn.semanticPlan!.sourceVersionId = 'another';

            if (scenario === 'not-auto') turn.semanticPlan!.autoExecutable = false;

            installPlan(turn);
            renderSidebar();
            await screen.findByRole('region', {name: i18n.t('aiAutofillUi.semanticReview.reviewRequestConditions')});
            expect(mocks.execute).not.toHaveBeenCalled();
        },
    );
    it.each(['SATISFIED', 'PARTIAL', 'NEEDS_REVIEW', 'UNSATISFIED'] as const)(
        'immediately applies the verified %s draft once without candidate controls',
        async (requestState) => {
            enable();
            installPlan();

            const result = intentResponse({authoringOutcome: intentOutcome({requestState})});

            mocks.execute.mockImplementationOnce(async () => {
                const applied = {...operation, operationType: 'ADJUST' as const, result};

                current = {
                    ...current,
                    operations: [applied],
                    conversation: {...current.conversation, revision: 1, currentVersionId: 'result:1'},
                    draft: {...source, versionId: 'result:1', cells: result.changedCells},
                };

                return applied;
            });
            renderSidebar();
            await waitFor(() => expect(mocks.applyAdjustedDoc).toHaveBeenCalledOnce());
            expect(mocks.execute).toHaveBeenCalledOnce();
            expect(mocks.setScheduleValidationFromApi).toHaveBeenCalledOnce();
            expect(mocks.execute.mock.calls[0]?.[1]).not.toHaveProperty('conflictReviewToken');
            expect(screen.queryByRole('button', {name: i18n.t('aiConversationSidebar.authoring.apply')})).not.toBeInTheDocument();
            expect(screen.queryByRole('button', {name: i18n.t('aiConversationSidebar.authoring.keep')})).not.toBeInTheDocument();
            expect(screen.queryByText(i18n.t('aiConversationSidebar.authoring.expired'))).not.toBeInTheDocument();
        },
    );
    it('shows verified request evidence and applies a concrete candidate through its cached token', async () => {
        enable();

        const result = intentResponse({
            changedCells: [],
            applicable: false,
            validationTarget: 'CANDIDATE',
            candidate: intentCandidate(),
            authoringOutcome: intentOutcome({
                draftState: 'PREVIEW_ONLY',
                requestState: 'NEEDS_REVIEW',
                candidateDigest: 'digest:1',
                clauses: [
                    {
                        clauseId: 'pattern:1',
                        kind: 'DIRECTIONAL',
                        status: 'IMPROVED',
                        before: 5,
                        after: 2,
                        affectedCells: [],
                        displayText: '김 간호사 하루짜리 휴무를 줄여줘',
                        metricKey: 'PATTERN_COUNT',
                    },
                ],
            }),
        });
        const pending = {...operation, operationType: 'ADJUST' as const, resultVersionId: null, applyStatus: 'NOT_APPLIED_REVIEW', result};

        current.operations = [pending];
        mocks.version.mockResolvedValue(source);
        renderSidebar();
        expect(await screen.findByText('김 간호사 하루짜리 휴무를 줄여줘')).toBeVisible();
        expect(await screen.findByText('5회 → 2회')).toBeVisible();

        const apply = await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.authoring.apply')});

        await waitFor(() => expect(apply).toBeEnabled());
        expect(mocks.execute).not.toHaveBeenCalled();
        await userEvent.click(apply);
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]![1]).toMatchObject({
            conflictReviewToken: 'synthetic-token',
            candidateDigest: 'digest:1',
            sourceOperationId: 'operation:1',
            sourceVersionId: 'source:1',
            conflictConfirmed: true,
        });
        expect(mocks.interpret).not.toHaveBeenCalled();
    });

    it('does not restore apply controls for a declined setting candidate after remounting', async () => {
        enable();

        const result = intentResponse({
            changedCells: [],
            applicable: false,
            validationTarget: 'CANDIDATE',
            candidate: intentCandidate(),
            authoringOutcome: intentOutcome({
                draftState: 'CONSENT_REQUIRED',
                requestState: 'SATISFIED',
                candidateDigest: 'digest:1',
                requestPriority: {version: 'request-first-v2', settingChangesRequired: true},
            }),
        });

        current.operations = [{...operation, operationType: 'ADJUST', resultVersionId: null, applyStatus: 'NOT_APPLIED_REVIEW', result}];
        mocks.version.mockResolvedValue(source);

        const first = renderSidebar();
        const keep = await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.authoring.keep')});

        await userEvent.click(keep);
        first.unmount();
        renderSidebar();
        await waitFor(() => expect(mocks.detail).toHaveBeenCalledTimes(2));
        expect(screen.queryByRole('button', {name: i18n.t('aiConversationSidebar.authoring.settingConsentApply')})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: i18n.t('aiConversationSidebar.authoring.keep')})).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });

    it('shows fresh same-grid consent after rejecting an earlier explicit request, while keeping the earlier rejection', async () => {
        enable();

        const result = intentResponse({
            changedCells: [],
            applicable: false,
            validationTarget: 'CANDIDATE',
            candidate: intentCandidate(),
            authoringOutcome: intentOutcome({
                draftState: 'CONSENT_REQUIRED',
                candidateDigest: 'digest:1',
                requestPriority: {version: 'request-first-v2', settingChangesRequired: true},
            }),
        });
        const old = {...operation, operationType: 'ADJUST' as const, resultVersionId: null, applyStatus: 'NOT_APPLIED_REVIEW', result};

        current.operations = [old];
        mocks.version.mockResolvedValue(source);

        const first = renderSidebar();

        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.authoring.keep')}));
        first.unmount();

        const fresh = {
            ...old,
            operationId: 'operation:fresh',
            interpretationId: 'interpretation:fresh',
            sequence: old.sequence + 2,
            result: {...result, candidate: intentCandidate({expiresAt: new Date(Date.now() + 600000).toISOString()})},
        };

        current.operations = [old, fresh];

        const second = renderSidebar();

        expect(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.authoring.settingConsentApply')})).toBeVisible();
        expect(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.authoring.keep')})).toBeVisible();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        second.unmount();
        current.operations = [old];
        renderSidebar();
        await waitFor(() => expect(mocks.detail).toHaveBeenCalledTimes(3));
        expect(screen.queryByRole('button', {name: i18n.t('aiConversationSidebar.authoring.settingConsentApply')})).not.toBeInTheDocument();
    });

    it('does not label an applied earlier setting proposal as a stale pending proposal', async () => {
        enable();

        const old = {
            ...operation,
            operationId: 'proposal:old',
            sequence: 1,
            resultVersionId: null,
            applyStatus: 'NOT_APPLIED_REVIEW',
            result: intentResponse({
                changedCells: [],
                applicable: false,
                candidate: intentCandidate(),
                authoringOutcome: intentOutcome({draftState: 'CONSENT_REQUIRED'}),
            }),
        };

        current.conversation = {...current.conversation, currentVersionId: 'result:applied', revision: 1};
        current.operations = [old, {...operation, operationId: 'operation:applied', sequence: 2, result: intentResponse()}];
        renderSidebar();
        await waitFor(() => expect(mocks.detail).toHaveBeenCalled());
        expect(screen.queryByText(i18n.t('aiConversationSidebar.authoring.candidateSourceChanged'))).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('keeps historical candidates read-only without stale or confirmation controls', async () => {
        enable();
        current.operations = [
            {
                ...operation,
                resultVersionId: null,
                applyStatus: 'NOT_APPLIED_REVIEW',
                result: intentResponse({
                    changedCells: [],
                    applicable: false,
                    validationTarget: 'CANDIDATE',
                    candidate: intentCandidate({expiresAt: '2000-01-01T00:00:00Z'}),
                    authoringOutcome: intentOutcome({draftState: 'PREVIEW_ONLY', requestState: 'NEEDS_REVIEW'}),
                }),
            },
        ];
        renderSidebar();
        await waitFor(() => expect(mocks.detail).toHaveBeenCalled());
        expect(screen.queryByRole('button', {name: i18n.t('aiConversationSidebar.authoring.apply')})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: i18n.t('aiConversationSidebar.authoring.keep')})).not.toBeInTheDocument();
        expect(screen.queryByText(i18n.t('aiConversationSidebar.authoring.expired'))).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });
    it('undoes through a revision-checked draft update while preserving conversation history', async () => {
        enable();

        const result = intentResponse();

        mocks.draftShiftTypeId = 1;
        current = {
            ...current,
            conversation: {...current.conversation, currentVersionId: 'result:1', revision: 1},
            draft: {...source, versionId: 'result:1', cells: result.changedCells},
            operations: [{...operation, operationType: 'ADJUST', result}],
        };
        useShiftEditorStore.getState().setDoc({...useShiftEditorStore.getState().doc, rows: [{workerId: '1', cells: ['D']}]});
        mocks.version.mockImplementation(async (id: string) =>
            id === source.versionId ? source : {...source, versionId: 'result:1', cells: result.changedCells},
        );
        mocks.sync.mockImplementationOnce(async (_id, request) => {
            mocks.draftShiftTypeId = request.cells[0]?.wardShiftTypeId ?? 4;
            current = {
                ...current,
                conversation: {...current.conversation, revision: 2, currentVersionId: 'undo:1'},
                draft: {...source, versionId: 'undo:1', cells: request.cells},
            };

            return current;
        });
        mocks.applyAdjustedDoc.mockImplementationOnce((doc) => useShiftEditorStore.getState().setDoc(doc));

        const view = renderSidebar();

        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiAutofillUi.conversationResult.viewDetails')}));
        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.authoring.undo')}));
        await waitFor(() => expect(mocks.applyAdjustedDoc).toHaveBeenCalledOnce());
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.getByText(i18n.t('aiConversationSidebar.authoring.changesUndone'))).toBeVisible();
        expect(screen.queryByText(/요청하신 내용으로 \d+칸 변경했어요/)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: i18n.t('aiConversationSidebar.authoring.reapply')})).not.toBeInTheDocument();
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['O']);
        expect(mocks.sync.mock.calls[0]?.[1]).toMatchObject({expectedRevision: 1, cells: source.cells});
        expect(current.operations).toHaveLength(1);
        expect(mocks.startSegment).not.toHaveBeenCalled();
        expect(mocks.create).not.toHaveBeenCalled();

        view.unmount();
        renderSidebar();
        expect(await screen.findByText(i18n.t('aiConversationSidebar.authoring.changesUndone'))).toBeVisible();

        const history = await openPreviousChanges();

        expect(within(history).getAllByText('1명 · 1칸')).toHaveLength(1);
        expect(within(history).getByText(i18n.t('aiConversationSidebar.authoring.savedResult'))).toBeVisible();
        expect(within(history).getByRole('button', {name: i18n.t('aiConversationSidebar.authoring.reapply')})).toBeEnabled();
    });
    it.each([
        [false, 'APPLIED'],
        [true, 'APPLIED'],
        [false, 'NOT_APPLIED_SOURCE_CHANGED'],
        [true, 'NOT_APPLIED_SOURCE_CHANGED'],
    ] as const)('restores a saved result and undoes after remount (manual=%s, status=%s)', async (manual, applyStatus) => {
        enable();

        const result = intentResponse();

        current = {...current, operations: [{...operation, operationType: 'ADJUST', result, applyStatus}]};

        const savedVersion = {...source, versionId: 'result:1', cells: result.changedCells};
        const beforeVersion = manual ? {...source, versionId: 'manual:2', cells: [{...cell, wardShiftTypeId: 2, shiftCode: 'E'}]} : source;

        if (manual) {
            mocks.draftShiftTypeId = 2;
            current = {
                ...current,
                conversation: {...current.conversation, currentVersionId: beforeVersion.versionId},
                draft: beforeVersion,
            };
            useShiftEditorStore.getState().setDoc({...useShiftEditorStore.getState().doc, rows: [{workerId: '1', cells: ['E']}]});
        }

        mocks.version.mockImplementation(async (id: string) => (id === beforeVersion.versionId ? beforeVersion : savedVersion));

        const syncDraft = async (_id: number, request: {expectedRevision: number; cells: typeof source.cells}) => {
            mocks.draftShiftTypeId = request.cells[0]?.wardShiftTypeId ?? 4;
            current = {
                ...current,
                conversation: {
                    ...current.conversation,
                    revision: current.conversation.revision + 1,
                    currentVersionId: `sync:${current.conversation.revision + 1}`,
                },
                draft: {...source, versionId: `sync:${current.conversation.revision + 1}`, ...request},
            };

            return current;
        };

        mocks.sync.mockImplementationOnce(syncDraft).mockImplementationOnce(syncDraft);
        mocks.applyAdjustedDoc
            .mockImplementationOnce((doc) => useShiftEditorStore.getState().setDoc(doc))
            .mockImplementationOnce((doc) => useShiftEditorStore.getState().setDoc(doc));

        const view = renderSidebar();
        const reapply = i18n.t(
            applyStatus === 'APPLIED' ? 'aiConversationSidebar.authoring.reapply' : 'aiConversationSidebar.authoring.restore',
        );

        if (applyStatus === 'APPLIED') await openPreviousChanges();
        else await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiAutofillUi.conversationResult.viewDetails')}));

        await userEvent.click(await screen.findByRole('button', {name: reapply}));
        expect(screen.queryByText('현재 표가 바뀌어 반영하지 않았어요.')).not.toBeInTheDocument();

        const dialog = screen.getByRole('dialog', {name: i18n.t('aiConversationSidebar.authoring.reapplyTitle')});

        expect(dialog).toHaveTextContent(i18n.t('aiConversationSidebar.authoring.reapplyDescription'));
        expect(mocks.sync).not.toHaveBeenCalled();
        await userEvent.click(within(dialog).getByRole('button', {name: i18n.t('aiConversationSidebar.authoring.reapply')}));
        await waitFor(() => expect(mocks.applyAdjustedDoc).toHaveBeenCalledOnce());
        expect(mocks.sync.mock.calls[0]?.[1]).toMatchObject({
            expectedRevision: 0,
            cells: savedVersion.cells,
            rowOrder: savedVersion.rowOrder,
            carryOverCells: savedVersion.carryOverCells,
        });
        expect(await screen.findByRole('button', {name: i18n.t('aiAutofillUi.conversationResult.viewDetails')})).toBeVisible();
        expect(screen.queryByRole('button', {name: i18n.t('aiAutofillUi.conversationEntry.editSchedule')})).not.toBeInTheDocument();
        view.unmount();
        renderSidebar();
        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiAutofillUi.conversationResult.viewDetails')}));
        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.authoring.undo')}));
        await waitFor(() => expect(mocks.applyAdjustedDoc).toHaveBeenCalledTimes(2));
        expect(screen.getByText(i18n.t('aiConversationSidebar.authoring.changesUndone'))).toBeVisible();

        const history = await openPreviousChanges();

        expect(within(history).getByRole('button', {name: i18n.t('aiConversationSidebar.authoring.reapply')})).toBeEnabled();
        expect(current.operations).toHaveLength(1);
        expect(mocks.sync.mock.calls[mocks.sync.mock.calls.length - 1]?.[1]).toMatchObject({cells: beforeVersion.cells});
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(mocks.startSegment).not.toHaveBeenCalled();
        expect(mocks.create).not.toHaveBeenCalled();
    });
    it('keeps newly fixed assignments when an older saved result would overwrite them', async () => {
        enable();
        current = {...current, operations: [{...operation, operationType: 'ADJUST', result: intentResponse()}]};

        const doc = useShiftEditorStore.getState().doc;

        useShiftEditorStore.getState().setDoc({...doc, fixedCells: {'1|2026-11-01': true}});
        mocks.version.mockResolvedValue({...source, versionId: 'result:1', cells: [{...cell, wardShiftTypeId: 1, shiftCode: 'D'}]});
        mocks.sync.mockResolvedValue(current);
        renderSidebar({getProtectedCellKeys: () => ['1:2026-11-01']});

        const reapply = i18n.t('aiConversationSidebar.authoring.reapply');

        await openPreviousChanges();
        await userEvent.click(await screen.findByRole('button', {name: reapply}));
        await userEvent.click(
            within(screen.getByRole('dialog', {name: i18n.t('aiConversationSidebar.authoring.reapplyTitle')})).getByRole('button', {
                name: reapply,
            }),
        );
        expect(await screen.findByText(i18n.t('aiConversationSidebar.authoring.protectedRestore'))).toBeVisible();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(useShiftEditorStore.getState().doc.fixedCells['1|2026-11-01']).toBe(true);
    });
    it('keeps the draft and transcript when reapplication is cancelled', async () => {
        enable();
        current = {...current, operations: [{...operation, operationType: 'ADJUST', result: intentResponse()}]};
        renderSidebar();
        await openPreviousChanges();
        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.authoring.reapply')}));
        await userEvent.click(
            within(screen.getByRole('dialog', {name: i18n.t('aiConversationSidebar.authoring.reapplyTitle')})).getByRole('button', {
                name: i18n.t('shared.confirmActionDialog.cancel'),
            }),
        );
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(mocks.sync).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(current.operations).toHaveLength(1);
    });
    it('does not overwrite a manual edit made while the saved result is loading', async () => {
        enable();
        current = {...current, operations: [{...operation, operationType: 'ADJUST', result: intentResponse()}]};

        let resolve!: (value: TResultVersion) => void;

        mocks.version.mockImplementation((id: string) =>
            id === source.versionId
                ? Promise.resolve(source)
                : new Promise<TResultVersion>((done) => {
                      resolve = done;
                  }),
        );
        renderSidebar();

        const reapply = i18n.t('aiConversationSidebar.authoring.reapply');

        await openPreviousChanges();
        await userEvent.click(await screen.findByRole('button', {name: reapply}));
        await userEvent.click(
            within(screen.getByRole('dialog', {name: i18n.t('aiConversationSidebar.authoring.reapplyTitle')})).getByRole('button', {
                name: reapply,
            }),
        );
        await waitFor(() => expect(mocks.version).toHaveBeenCalledWith('result:1'));
        await act(async () => {
            useShiftEditorStore.getState().setDoc({...useShiftEditorStore.getState().doc, rows: [{workerId: '1', cells: ['E']}]});
            resolve({...source, versionId: 'result:1'});
        });
        await screen.findByText(/작성 중인 근무표가 바뀌어 이전 결과로 돌아가지 않았어요/);
        expect(mocks.sync).not.toHaveBeenCalled();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(useShiftEditorStore.getState().doc.rows[0].cells).toEqual(['E']);
    });
    it('recovers a completed application after remount by comparing the source grid rather than a reset revision counter', async () => {
        enable();

        const result = intentResponse();
        const completed = {...operation, operationType: 'ADJUST' as const, result};

        current = {
            ...current,
            conversation: {...current.conversation, currentVersionId: 'result:1', revision: 1},
            draft: {...source, versionId: 'result:1', cells: result.changedCells},
            operations: [completed],
        };
        sessionStorage.setItem(
            'dutying.conversation:account:4:1:2:2026:11',
            JSON.stringify({
                conversationId: 1,
                request: {
                    authoringContractVersion: 'intent-first-v1',
                    sourceVersionId: 'source:1',
                    expectedRevision: 0,
                    idempotencyKey: 'pending:1',
                    operationType: 'ADJUST',
                },
                operationId: 'operation:1',
                uiRevision: 999,
            }),
        );
        mocks.version.mockImplementation(async (id) =>
            id === 'source:1' ? source : {...source, versionId: 'result:1', cells: result.changedCells},
        );
        renderSidebar();
        await waitFor(() => expect(mocks.applyAdjustedDoc).toHaveBeenCalledOnce());
        expect(mocks.version).toHaveBeenCalledWith('source:1');
        expect(mocks.version).toHaveBeenCalledWith('result:1');
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(sessionStorage.getItem('dutying.conversation:account:4:1:2:2026:11')).toBeNull();
    });
    it('preserves manual input instead of recovering an applied result over a changed source grid', async () => {
        enable();
        mocks.draftFixed = true;
        current = {
            ...current,
            conversation: {...current.conversation, currentVersionId: 'result:1', revision: 1},
            draft: {...source, versionId: 'result:1', cells: intentCandidate().changedCells},
            operations: [{...operation, operationType: 'ADJUST', result: intentResponse()}],
        };
        sessionStorage.setItem(
            'dutying.conversation:account:4:1:2:2026:11',
            JSON.stringify({
                conversationId: 1,
                request: {
                    authoringContractVersion: 'intent-first-v1',
                    sourceVersionId: 'source:1',
                    expectedRevision: 0,
                    idempotencyKey: 'pending:1',
                    operationType: 'ADJUST',
                },
                operationId: 'operation:1',
                uiRevision: 999,
            }),
        );
        mocks.version.mockResolvedValueOnce(source);
        renderSidebar();
        await screen.findAllByText(i18n.t('aiConversationSidebar.draftChangedResultSaved'));
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        expect(current.operations).toHaveLength(1);
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it.each([false, true])('resumes a running request after remount without another execution (negotiated=%s)', async (negotiated) => {
        enable();

        const result = negotiated ? intentResponse() : {...successfulResult, operationType: 'ADJUST' as const};
        const pendingOperation = {
            ...operation,
            operationType: 'ADJUST' as const,
            resultVersionId: null,
            executionStatus: 'RUNNING' as const,
            applyStatus: 'NOT_APPLIED',
            result: null,
        };

        current = {...current, operations: [pendingOperation]};
        sessionStorage.setItem(
            'dutying.conversation:account:4:1:2:2026:11',
            JSON.stringify({
                conversationId: 1,
                request: {
                    ...(negotiated ? {authoringContractVersion: 'intent-first-v1'} : {}),
                    sourceVersionId: 'source:1',
                    expectedRevision: 0,
                    idempotencyKey: 'pending:1',
                    operationType: 'ADJUST',
                },
                operationId: 'operation:1',
                uiRevision: 999,
            }),
        );
        mocks.version.mockImplementation(async (id) =>
            id === 'source:1' ? source : {...source, versionId: 'result:1', cells: result.changedCells},
        );
        mocks.operation.mockImplementationOnce(async (id: string) => {
            expect(id).toBe(pendingOperation.operationId);

            const completed = {...operation, operationType: 'ADJUST' as const, result};

            current = {
                ...current,
                conversation: {...current.conversation, currentVersionId: 'result:1', revision: 1},
                draft: {...source, versionId: 'result:1', cells: result.changedCells},
                operations: [completed],
            };

            return completed;
        });
        renderSidebar();
        await waitFor(() => expect(mocks.applyAdjustedDoc).toHaveBeenCalledOnce(), {timeout: 5000});
        expect(mocks.operation).toHaveBeenCalledOnce();
        // Initial load, authoritative completion, and the existing post-apply reconciliation.
        expect(mocks.detail).toHaveBeenCalledTimes(3);
        expect(mocks.operation.mock.invocationCallOrder[0]).toBeLessThan(mocks.detail.mock.invocationCallOrder[1]!);
        expect(mocks.applyAdjustedDoc.mock.invocationCallOrder[0]).toBeLessThan(mocks.detail.mock.invocationCallOrder[2]!);
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(sessionStorage.getItem('dutying.conversation:account:4:1:2:2026:11')).toBeNull();
    });
    it('QA rejects expired confirmed negotiated plans before automatic execution', async () => {
        enable();

        const turn = autoTurn();

        turn.type = 'SEMANTIC_PLAN_CONFIRMED';
        turn.semanticPlan!.state = 'CONFIRMED';
        turn.semanticPlan!.planExpiresAt = '2000-01-01T00:00:00Z';
        installPlan(turn);
        renderSidebar();
        await waitFor(() => expect(mocks.detail).toHaveBeenCalled());
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 30));
        });
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    const preparedCandidate = () => {
        enable();
        installPlan();
    };

    it.each(['CANDIDATE_STALE', 'PLAN_EXPIRED', 'SCHEDULE_STALE_DRAFT_REVISION', 'SCHEDULE_ADJUST_CONTEXT_CHANGED'])(
        'reconciles a definitive %s rejection and releases only the unaccepted request',
        async (serverCode) => {
            preparedCandidate();
            mocks.execute.mockRejectedValueOnce({code: 409, serverCode});
            renderSidebar();
            await waitFor(() => expect(mocks.detail).toHaveBeenCalledTimes(2));
            await waitFor(() => expect(sessionStorage.getItem('dutying.conversation:account:4:1:2:2026:11')).toBeNull());
            expect(mocks.execute).toHaveBeenCalledOnce();
            expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        },
    );
    it.each(['OPERATION_KEY_CONFLICT', 'IDEMPOTENCY_KEY_REUSED', 'AI_RECONCILING', 'UNRECOGNIZED_CONFLICT', undefined])(
        'retains recovery for a possibly accepted or unknown 409: %s',
        async (serverCode) => {
            preparedCandidate();
            mocks.execute.mockRejectedValueOnce({code: 409, serverCode});
            renderSidebar();
            await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
            expect(sessionStorage.getItem('dutying.conversation:account:4:1:2:2026:11')).not.toBeNull();
            expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
        },
    );
    it('retains the original key when the definitive-conflict lookup is unavailable', async () => {
        preparedCandidate();
        mocks.execute.mockRejectedValueOnce({code: 409, serverCode: 'CANDIDATE_STALE'});
        mocks.detail.mockImplementation(async () => {
            if (mocks.detail.mock.calls.length === 2) throw new Error('unavailable');

            return current;
        });
        renderSidebar();
        await waitFor(() => expect(mocks.detail).toHaveBeenCalledTimes(2));
        expect(sessionStorage.getItem('dutying.conversation:account:4:1:2:2026:11')).not.toBeNull();
        expect(mocks.execute).toHaveBeenCalledOnce();
    });
    it('retains an ambiguous matching new operation instead of discarding a possible accepted result', async () => {
        preparedCandidate();
        mocks.execute.mockImplementationOnce(async () => {
            current = {
                ...current,
                operations: [
                    ...current.operations,
                    {
                        ...operation,
                        operationId: 'possibly-accepted',
                        sequence: 2,
                        operationType: 'ADJUST',
                        interpretationId: 'intent:1',
                        executionStatus: 'RUNNING',
                        applyStatus: 'NOT_APPLIED',
                        resultVersionId: null,
                    },
                ],
            };
            throw {code: 409, serverCode: 'CANDIDATE_STALE'};
        });
        renderSidebar();
        await waitFor(() => expect(mocks.detail).toHaveBeenCalledTimes(2));
        expect(sessionStorage.getItem('dutying.conversation:account:4:1:2:2026:11')).not.toBeNull();
        expect(mocks.execute).toHaveBeenCalledOnce();
        expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
    });
    it('checks the calculation window again after asynchronous input loading', async () => {
        enable();

        const turn = autoTurn();

        turn.type = 'SEMANTIC_PLAN_CONFIRMED';
        turn.semanticPlan!.state = 'CONFIRMED';
        installPlan(turn);

        const {loadMonthlyRestRequirement} = await import('../../../../model/monthly-rest-requirement');

        let complete!: () => void;

        vi.mocked(loadMonthlyRestRequirement).mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    complete = () => resolve(undefined);
                }),
        );
        renderSidebar();
        await waitFor(() => expect(complete).toBeTypeOf('function'));
        vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 400000);
        await act(async () => complete());
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(sessionStorage.getItem('dutying.conversation:account:4:1:2:2026:11')).toBeNull();
    });
    it('sends an execution follow-up with the stored question and original request', async () => {
        const question = '일별 인원을 맞출까요, 개인별 횟수까지 맞출까요?';
        const original = '저장한 나이트 횟수대로 맞춰줘';
        const outcome = intentOutcome({
            solveState: 'NOT_RUN',
            requestState: 'NEEDS_REVIEW',
            draftState: 'NONE',
            reasonCodes: ['STORED_NIGHT_COUNT_SCOPE_REQUIRED'],
            requestPriority: {
                version: 'request-first-v2',
                nextAction: 'ANSWER_SPECIFIC_QUESTION',
                userSummary: question,
                inputBlocker: {type: 'STORED_NIGHT_COUNT_SCOPE', retainedRequest: original, question},
            },
        });
        const result = intentResponse({operationType: 'ADJUST', changedCells: [], applicable: false, authoringOutcome: outcome});

        current.operations = [{...operation, operationType: 'ADJUST', resultVersionId: null, applyStatus: 'NOT_APPLIED_REVIEW', result}];
        renderSidebar();

        const reply = await screen.findByRole('textbox');

        await userEvent.type(reply, '일별 인원만');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0]![1]).toMatchObject({
            text: `${original}\n질문: ${question}\n추가 답변: 일별 인원만`,
            clientContext: {inputMode: 'clarification', typedText: '일별 인원만'},
        });
    });
    it('binds a partial fill answer to the latest execution without resending question text', async () => {
        const question = '기존 배정을 유지하고 빈칸을 채울까요?';
        const original = '저장한 나이트 횟수대로 맞춰줘';
        const outcome = intentOutcome({
            solveState: 'NOT_RUN',
            requestState: 'NEEDS_REVIEW',
            draftState: 'NONE',
            reasonCodes: ['REQUEST_INPUT_INSUFFICIENT'],
            requestPriority: {
                version: 'request-first-v2',
                nextAction: 'COMPLETE_UNKNOWN_INPUT',
                userSummary: question,
                inputBlocker: {type: 'PARTIAL_REVIEW_EDIT_SCOPE', retainedRequest: original, question},
            },
        });
        const result = intentResponse({operationType: 'ADJUST', changedCells: [], applicable: false, authoringOutcome: outcome});

        current.operations = [{...operation, operationType: 'ADJUST', resultVersionId: null, applyStatus: 'NOT_APPLIED_REVIEW', result}];
        renderSidebar();

        const reply = await screen.findByRole('textbox');

        await userEvent.type(reply, '빈칸만 채워 줘');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0]![1]).toMatchObject({
            text: '빈칸만 채워 줘',
            answerToOperationId: operation.operationId,
            clientContext: {inputMode: 'clarification', typedText: '빈칸만 채워 줘'},
        });
    });
    it('binds a draft pin answer to the latest execution without resending question text', async () => {
        const question = '초안 고정을 풀까요?';
        const original = '저장한 나이트 횟수대로 맞춰줘';
        const outcome = intentOutcome({
            solveState: 'NOT_RUN',
            requestState: 'NEEDS_REVIEW',
            draftState: 'NONE',
            reasonCodes: ['DRAFT_PIN_CONFLICT'],
            requestPriority: {
                version: 'request-first-v2',
                nextAction: 'ANSWER_SPECIFIC_QUESTION',
                userSummary: question,
                inputBlocker: {type: 'DRAFT_PIN_CONFLICT', retainedRequest: original, question},
            },
        });
        const result = intentResponse({operationType: 'ADJUST', changedCells: [], applicable: false, authoringOutcome: outcome});

        current.operations = [{...operation, operationType: 'ADJUST', resultVersionId: null, applyStatus: 'NOT_APPLIED_REVIEW', result}];
        renderSidebar();

        const reply = await screen.findByRole('textbox');

        await userEvent.type(reply, '고정 2칸만 해제');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));
        await waitFor(() => expect(mocks.interpret).toHaveBeenCalledOnce());
        expect(mocks.interpret.mock.calls[0]![1]).toMatchObject({
            text: '고정 2칸만 해제',
            answerToOperationId: operation.operationId,
            clientContext: {inputMode: 'clarification', typedText: '고정 2칸만 해제'},
        });
    });
    it('shows the missing schedule input question and leaves the reply composer open', async () => {
        const result = intentResponse({
            operationType: 'ADJUST',
            changedCells: [],
            applicable: false,
            authoringOutcome: intentOutcome({
                solveState: 'NOT_RUN',
                requestState: 'NEEDS_REVIEW',
                draftState: 'NONE',
                reasonCodes: ['REQUEST_INPUT_INSUFFICIENT', 'PYTHON_CONTRACT_UNVERIFIED'],
                requestPriority: {version: 'request-first-v2', userSummary: '기존 배정을 유지하고 빈 칸을 먼저 채울까요?'},
            }),
        });

        current.operations = [{...operation, operationType: 'ADJUST', resultVersionId: null, applyStatus: 'NOT_APPLIED_REVIEW', result}];
        renderSidebar();
        expect(await screen.findByText('기존 배정을 유지하고 빈 칸을 먼저 채울까요?')).toBeVisible();

        const reply = screen.getByPlaceholderText(i18n.t('aiConversationSidebar.describeChanges'));

        expect(reply).toBeEnabled();
        expect(mocks.execute).not.toHaveBeenCalled();

        await userEvent.type(reply, '기존 배정은 유지하고 이번 달 전체의 빈 칸을 채워 줘');
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]![1]).toMatchObject({
            operationType: 'GENERATE',
            fillPolicy: 'EMPTY_ONLY',
            rebuildConfirmed: false,
        });
        expect(mocks.interpret).not.toHaveBeenCalled();
    });
});

describe('independent Free generation and chat allowances', () => {
    const split = {separateAiAllowances: true, generationQuotaExhausted: false, chatQuotaExhausted: false};

    it('keeps chat entry available after generation is exhausted', async () => {
        current.operations = [];
        renderSidebar({...split, generationQuotaExhausted: true});
        await selectScheduleChanges();
        expect(await screen.findByRole('textbox')).toBeEnabled();
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
        expect(mocks.execute).not.toHaveBeenCalled();
    });

    it('explains only generation exhaustion after selecting generation', async () => {
        current.operations = [];

        const prepare = vi.fn();

        renderSidebar({...split, generationQuotaExhausted: true, onPrepareGeneration: prepare});
        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.entry.regenerate')}));
        expect(await screen.findByRole('note')).toHaveTextContent(i18n.t('page.plusBilling.freeSeparate.generationExhausted'));
        expect(mocks.execute).not.toHaveBeenCalled();
        expect(prepare).not.toHaveBeenCalled();
        expect(mocks.interpret).not.toHaveBeenCalled();
    });

    it('explains only chat exhaustion and keeps the independent generation preparation available', async () => {
        current.operations = [];

        const prepare = vi.fn();

        renderSidebar({...split, chatQuotaExhausted: true, chatAdjustmentAllowed: false, onPrepareGeneration: prepare});
        await selectScheduleChanges();
        expect(await screen.findByRole('note')).toHaveTextContent(i18n.t('page.plusBilling.freeSeparate.chatExhausted'));
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: i18n.t('aiConversationSidebar.entry.regenerate')}));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]![1].operationType).toBe('GENERATE');
    });

    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])('ignores stale Korean split exhaustion for %s generation', async (language) => {
        current.operations = [];
        await i18n.changeLanguage(language);

        const prepare = vi.fn();

        renderSidebar({
            ...split,
            generationQuotaExhausted: true,
            chatQuotaExhausted: true,
            chatAdjustmentAllowed: false,
            onPrepareGeneration: prepare,
        });
        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.entry.regenerate')}));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());
        expect(mocks.execute.mock.calls[0]![1].operationType).toBe('GENERATE');
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
    });

    it('replays the exact submitted request after quota, policy and source change without charging a new key', async () => {
        mocks.execute.mockRejectedValueOnce(new Error('Network error'));

        const view = renderSidebar({...split, generationRequest: 1});

        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());

        const original = mocks.execute.mock.calls[0]!;

        current = {...current, draft: {...current.draft, versionId: 'changed-after-submit'}};
        view.rerender(
            sidebarElement({
                ...split,
                generationQuotaExhausted: true,
                chatQuotaExhausted: true,
                chatAdjustmentAllowed: false,
                generationRequest: 1,
            }),
        );
        await userEvent.click(await screen.findByRole('button', {name: '계산 결과 다시 확인하기'}));
        await waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(2));
        expect(mocks.execute.mock.calls[1]).toEqual(original);
    });

    it('does not replay a saved request for another conversation', async () => {
        mocks.execute.mockRejectedValueOnce(new Error('Network error'));

        const view = renderSidebar({...split, generationRequest: 1});

        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());

        const key = Object.keys(sessionStorage).find((key) => key.startsWith('dutying.conversation:'))!;
        const saved = JSON.parse(sessionStorage.getItem(key)!);

        sessionStorage.setItem(key, JSON.stringify({...saved, conversationId: 99}));
        view.rerender(sidebarElement({...split, generationQuotaExhausted: true, generationRequest: 1}));
        await userEvent.click(await screen.findByRole('button', {name: '계산 결과 다시 확인하기'}));
        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('근무표나 조건이 바뀌었어요.'));
        expect(mocks.execute).toHaveBeenCalledOnce();
    });

    it('does not use another ward pending record to bypass a fresh exhausted generation', async () => {
        mocks.execute.mockRejectedValueOnce(new Error('Network error'));

        const view = renderSidebar({...split, generationRequest: 1});

        await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());

        const original = mocks.execute.mock.calls[0]!;

        view.unmount();
        renderSidebar({...split, wardId: 99, generationQuotaExhausted: true, generationRequest: 1});
        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent(i18n.t('page.plusBilling.freeSeparate.generationExhausted')),
        );
        expect(mocks.execute.mock.calls).toEqual([original]);
    });
});

it('recovers the saved same-key operation after a transient initial detail failure despite exhausted allowance', async () => {
    mocks.execute.mockRejectedValueOnce(new Error('Network error'));

    const initial = renderSidebar({separateAiAllowances: true, generationRequest: 1});

    await waitFor(() => expect(mocks.execute).toHaveBeenCalledOnce());

    const originalRequest = mocks.execute.mock.calls[0]!;

    initial.unmount();
    mocks.detail.mockRejectedValueOnce(new Error('Temporary lookup failure'));
    renderSidebar({separateAiAllowances: true, generationQuotaExhausted: true, chatQuotaExhausted: true, chatAdjustmentAllowed: false});
    await screen.findByRole('alert');
    await userEvent.click(await screen.findByRole('button', {name: '계산 결과 다시 확인하기'}));
    await waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(2));
    expect(mocks.execute.mock.calls[1]).toEqual(originalRequest);
});

it('polls only the running operation and keeps draft history untouched while work continues', async () => {
    current.operations = [{...operation, executionStatus: 'RUNNING', applyStatus: 'PENDING', resultVersionId: null}];
    renderSidebar();
    await waitFor(() => expect(mocks.detail).toHaveBeenCalled());

    const initialReads = mocks.detail.mock.calls.length;

    await waitFor(() => expect(mocks.operation).toHaveBeenCalledWith(operation.operationId), {timeout: 5000});
    expect(mocks.detail).toHaveBeenCalledTimes(initialReads);
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.applyAdjustedDoc).not.toHaveBeenCalled();
});

it('refreshes a refunded allowance when a background operation settles without replaying AI', async () => {
    current.operations = [{...operation, executionStatus: 'RUNNING', applyStatus: 'PENDING', resultVersionId: null}];

    const changed = vi.fn();

    window.addEventListener('dutying:commercial-usage-changed', changed);

    try {
        renderSidebar({separateAiAllowances: true});
        await waitFor(() => expect(mocks.detail).toHaveBeenCalled());
        expect(changed).not.toHaveBeenCalled();
        current = {
            ...current,
            operations: [
                {...current.operations[0]!, executionStatus: 'FAILED', applyStatus: 'NOT_APPLIED', failureReason: 'MODEL_CALL_FAILED'},
            ],
        };
        await waitFor(() => expect(changed).toHaveBeenCalledOnce(), {timeout: 5000});
        expect(mocks.execute).not.toHaveBeenCalled();
    } finally {
        window.removeEventListener('dutying:commercial-usage-changed', changed);
    }
});
