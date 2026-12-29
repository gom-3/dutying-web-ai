import {webcrypto} from 'node:crypto';
import {useState} from 'react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {TShift} from '@/entities/shift';
import {useShiftEditorCommands, useShiftEditorStore} from '@/features/shift-editor';
import {snapshotDetailToDoc} from '@/features/shift-editor/model/snapshot-to-doc';
import i18n from '@/i18n';
import type * as WardApiModule from '@/shared/api/ward';
import {act, render, renderHook, screen, userEvent, waitFor} from '@/shared/util/test-utils';
import type * as ConversationApiModule from '../../../../model/schedule-conversation-api';
import type {
    TConversationDetail,
    TConversationExecute,
    TConversationOperation,
    TConversationTurn,
    TResultVersion,
} from '../../../../model/schedule-conversation-api';
import AiConversationSidebar from '../ai-conversation-sidebar';

const server = vi.hoisted(() => ({api: {} as Record<string, unknown>}));

vi.mock('../../constraints', () => ({Constraints: () => null}));
vi.mock('../ai-conversation-image', () => ({AiConversationImage: () => null}));
vi.mock('../../../../model/monthly-rest-requirement', () => ({loadMonthlyRestRequirement: vi.fn().mockResolvedValue(undefined)}));
vi.mock('../../../../model/schedule-conversation-api', async (original) => ({
    ...(await original<typeof ConversationApiModule>()),
    conversationApi: () => server.api,
}));
vi.mock('@/shared/api/ward', async (original) => {
    const actual = await original<typeof WardApiModule>();

    return {
        ...actual,
        default: {
            ...actual.default,
            getShiftConstraintRules: vi.fn().mockResolvedValue({schemaVersion: 1, wardId: 1, shiftTeamId: 2, rules: []}),
            getScheduleMonthRequests: vi.fn().mockResolvedValue({year: 2026, month: 11, requests: []}),
        },
    };
});

const columns = ['2026-11-01', '2026-11-02', '2026-11-03'];
const codes = ['D', 'E', 'N'];
const shift = {
    lastDays: [],
    days: columns.map((_, index) => ({day: index + 1, dayType: 'workday'})),
    wardShiftTypes: codes.map((shortName, index) => ({wardShiftTypeId: index + 1, shortName, name: shortName, color: '#44c4b0'})),
    divisionShiftNurses: [
        [{shiftNurse: {shiftNurseId: 1, nurseId: 11, name: 'A', isWorker: true}, lastWardShiftList: [], wardShiftList: [null, null, null]}],
    ],
} as unknown as TShift;

let detail: TConversationDetail;
let versions: Map<string, TResultVersion>;
let requests: TConversationExecute[];

/** 받은 표에서 잠기지 않은 칸을 모두 다른 근무로 바꾸는 서버. 웹이 잠가 보내지 않은 칸은 남아나지 않는다. */
function startServer() {
    const save = (change: Partial<TResultVersion>) => {
        const draft = {...detail.draft, ...change, parentVersionId: detail.draft.versionId, versionId: `version:${versions.size + 1}`};

        versions.set(draft.versionId, draft);
        detail = {
            ...detail,
            draft,
            conversation: {...detail.conversation, revision: detail.conversation.revision + 1, currentVersionId: draft.versionId},
        };

        return draft;
    };
    const sequence = () => detail.turns.length + detail.operations.length + 1;
    const addTurn = (turn: Partial<TConversationTurn>) => {
        const added = {
            eventId: sequence(),
            sequence: sequence(),
            actor: 'ASSISTANT',
            text: null,
            interpretation: null,
            baseRevision: detail.conversation.revision,
            contextHash: detail.contextHash,
            createdAt: '2026-10-03T10:00:00',
            ...turn,
        } as TConversationTurn;

        detail = {
            ...detail,
            turns: [...detail.turns, added],
            conversation: {...detail.conversation, latestInterpretationId: added.interpretationId},
        };

        return added;
    };

    versions = new Map();
    requests = [];
    detail = {
        contextHash: 'rules:1',
        activeConditionLabels: [],
        conversation: {
            conversationId: 1,
            year: 2026,
            month: 11,
            revision: 0,
            currentVersionId: 'version:0',
            latestInterpretationId: null,
            createdAt: '2026-10-03T10:00:00',
        },
        draft: {
            versionId: 'version:0',
            parentVersionId: null,
            year: 2026,
            month: 11,
            cells: [],
            rowOrder: [],
            carryOverCells: [],
            constraintsJson: '{}',
            inputDigest: 'a',
            createdAt: '2026-10-03T10:00:00',
        },
        turns: [],
        operations: [],
    };
    server.api = {
        list: async () => [detail.conversation],
        detail: async () => detail,
        preferences: async () => [],
        version: async (id: string) => versions.get(id),
        sync: async (_id: number, {cells, rowOrder, carryOverCells}: TResultVersion) => {
            save({cells, rowOrder, carryOverCells});

            return detail;
        },
        interpret: async (_id: number, {text}: {text: string}) =>
            addTurn({
                type: 'SEMANTIC_PLAN_PREVIEW',
                interpretationId: 'intent:1',
                semanticPlan: {
                    planId: 'plan:1',
                    planHash: 'plan-hash',
                    sourceVersionId: detail.draft.versionId,
                    state: 'PREVIEW_READY',
                    summary: text,
                    confirmationAllowed: true,
                    conditions: [],
                    reasonCodes: [],
                    generationIntent: {start: 0, end: text.length, quote: text},
                } as unknown as TConversationTurn['semanticPlan'],
            }),
        confirmPlan: async () => {
            const preview = detail.turns[detail.turns.length - 1]!;

            return addTurn({
                type: 'SEMANTIC_PLAN_CONFIRMED',
                interpretationId: 'intent:1:confirmed',
                semanticPlan: {...preview.semanticPlan!, state: 'CONFIRMED', confirmationAllowed: false},
            });
        },
        execute: async (_id: number, request: TConversationExecute) => {
            const source = detail.draft;
            const changedCells = source.cells
                .filter(({fixed, wardShiftTypeId}) => !fixed && (request.fillPolicy !== 'EMPTY_ONLY' || wardShiftTypeId == null))
                .map((cell) => {
                    const wardShiftTypeId = ((cell.wardShiftTypeId ?? 0) % codes.length) + 1;

                    return {...cell, wardShiftTypeId, shiftCode: codes[wardShiftTypeId - 1], source: 'AI'};
                });
            const result = save({
                cells: source.cells.map((cell) => changedCells.find(({date}) => date === cell.date) ?? cell),
            });
            const operation = {
                operationId: `operation:${requests.length + 1}`,
                sequence: sequence(),
                operationType: request.operationType,
                fillPolicy: request.fillPolicy,
                sourceVersionId: source.versionId,
                resultVersionId: result.versionId,
                interpretationId: request.interpretationId ?? null,
                baseRevision: request.expectedRevision,
                executionStatus: 'SUCCEEDED',
                applyStatus: 'APPLIED',
                failureReason: null,
                createdAt: '2026-10-03T10:00:00',
                result: {
                    operationType: request.operationType,
                    applicable: true,
                    draftRevision: 0,
                    resultType: 'PATCH',
                    changedCells,
                    unmetInstructions: [],
                    sameAsPrevious: false,
                    validation: {
                        draftRevision: 0,
                        rulesHash: 'rules:1',
                        summary: {valid: true, hardCount: 0, softCount: 0, totalCount: 0},
                        violations: [],
                    },
                },
            } as unknown as TConversationOperation;

            requests.push(request);
            detail = {...detail, operations: [...detail.operations, operation]};

            return operation;
        },
    };
}

/** 화면(index.tsx)처럼 도구 막대와 대화창의 채우기가 준비를 마치면 대화창에 실행을 한 번 맡긴다. */
function Conversation() {
    const [generationRequest, setGenerationRequest] = useState(0);
    const generate = () => setGenerationRequest((count) => count + 1);

    return (
        <>
            <button type="button" onClick={generate}>
                도구 막대 채우기
            </button>
            <AiConversationSidebar
                open
                onClose={vi.fn()}
                wardId={1}
                teamId={2}
                year={2026}
                month={11}
                shift={shift}
                adjustEnabled
                generationRequest={generationRequest}
                onPrepareGeneration={generate}
                onApplied={vi.fn()}
            />
        </>
    );
}

const doc = () => useShiftEditorStore.getState().doc;
const cells = () => doc().rows[0]!.cells;
const edit = (change: (commands: ReturnType<typeof useShiftEditorCommands>) => void) => {
    const {result} = renderHook(() => useShiftEditorCommands());

    act(() => change(result.current));
};
const enter = (col: number, value: string | null) => edit((commands) => commands.setCells([{row: 0, col}], value));
const fill = async (request: () => Promise<void>) => {
    const before = requests.length;

    await request();
    await waitFor(() => expect(requests).toHaveLength(before + 1));
    await waitFor(() => expect(screen.getByRole('complementary')).toHaveAttribute('data-loading', 'false'));
};
const byToolbar = () => userEvent.click(screen.getByRole('button', {name: '도구 막대 채우기'}));
const byEntryChoice = async () =>
    userEvent.click(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.entry.regenerate')}));
const bySentence = (text: string) => async () => {
    await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.entry.modify')}));
    await userEvent.type(await screen.findByRole('textbox'), text);
    await userEvent.click(screen.getByRole('button', {name: i18n.t('aiAdjust.send')}));
    await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiAdjust.autofill')}));
};

describe('대화창에서 채워도 사람이 넣은 근무는 바뀌지 않는다', () => {
    beforeEach(() => {
        window.localStorage.clear();
        window.sessionStorage.clear();
        vi.stubGlobal('crypto', webcrypto);
        vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({matches: false}));
        startServer();
        edit((commands) =>
            commands.init({
                columns,
                rows: [{workerId: '1', cells: [null, null, null]}],
                workerMeta: {1: {name: 'A', nurseId: 11}},
                fixedCells: {},
                requestCells: {},
            }),
        );
        act(() => useShiftEditorStore.getState().setSemanticExecutionEnabled(true));
    });
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it.each([
        ['대화창 버튼', byEntryChoice],
        ['도구 막대 버튼', byToolbar],
        ['대화 문장', bySentence('다시 짜줘')],
    ])('%s: 채우기 전에 넣은 칸과 AI 초안 뒤에 고친 칸은 남고, AI가 채운 칸은 다시 채운다', async (_name, request) => {
        enter(0, 'N');
        render(<Conversation />);

        await fill(request);
        await waitFor(() => expect(cells()).toEqual(['N', 'D', 'D']));
        enter(1, 'N');
        await fill(byToolbar);
        await waitFor(() => expect(cells()).toEqual(['N', 'N', 'E']));
        // 지키려고 고정 표시를 찍지 않는다.
        expect(doc().fixedCells).toEqual({});
    });

    it.each([
        [
            '새로고침한 뒤',
            () =>
                edit((commands) => {
                    commands.persistImmediate();

                    const saved = commands.getPersisted()!;

                    useShiftEditorStore.getState().reset();
                    commands.hydrate(saved);
                }),
        ],
        [
            '저장된 표를 다른 기기에서 연 뒤',
            () =>
                edit((commands) => {
                    useShiftEditorStore.getState().reset();
                    window.localStorage.clear();
                    commands.restoreSnapshotDoc(snapshotDetailToDoc(detail.draft, shift, 2026, 11, {fixedCells: {}, requestCells: {}}));
                }),
        ],
    ])('%s에도 사람이 넣은 칸과 AI가 채운 칸을 구분한다', async (_name, reopen) => {
        enter(0, 'N');

        const view = render(<Conversation />);

        await fill(byToolbar);
        await waitFor(() => expect(cells()).toEqual(['N', 'D', 'D']));
        view.unmount();
        window.sessionStorage.clear();
        reopen();
        act(() => useShiftEditorStore.getState().setSemanticExecutionEnabled(true));
        render(<Conversation />);
        await fill(byToolbar);
        await waitFor(() => expect(cells()).toEqual(['N', 'E', 'E']));
    });

    it('사용자가 표를 비우면 전체를 새로 채운다', async () => {
        ['N', 'N', 'N'].forEach((value, col) => enter(col, value));
        render(<Conversation />);

        // 사람이 넣은 근무뿐이면 바꾸지 않고 까닭을 알린다.
        await userEvent.click(await screen.findByRole('button', {name: i18n.t('aiConversationSidebar.entry.regenerate')}));
        expect(await screen.findByText(/새로 채울 칸이 없어요/)).toBeVisible();
        expect(requests).toEqual([]);

        edit((commands) => commands.clearUnlockedCells());
        await fill(byToolbar);
        await waitFor(() => expect(cells()).toEqual(['D', 'D', 'D']));
    });

    it('서버가 요청받은 칸을 바꿔 돌려주면 반영하고, 그 칸은 계속 사람의 칸으로 지킨다', async () => {
        enter(0, 'N');
        render(<Conversation />);
        await fill(byToolbar);
        await waitFor(() => expect(cells()).toEqual(['N', 'D', 'D']));

        const execute = server.api.execute as (id: number, request: TConversationExecute) => Promise<TConversationOperation>;

        // "1일은 E로 바꿔줘"를 받은 서버는 사람의 칸이라도 그 칸은 바꾼다. 출처와 잠금은 받은 그대로 돌려준다.
        server.api.execute = async (id: number, request: TConversationExecute) => {
            detail = {
                ...detail,
                draft: {
                    ...detail.draft,
                    cells: detail.draft.cells.map((cell) =>
                        cell.date === columns[0] ? {...cell, wardShiftTypeId: 2, shiftCode: 'E'} : cell,
                    ),
                },
            };

            return execute(id, request);
        };
        await fill(byToolbar);
        await waitFor(() => expect(cells()).toEqual(['E', 'E', 'E']));
        server.api.execute = execute;
        await fill(byToolbar);
        await waitFor(() => expect(cells()).toEqual(['E', 'N', 'N']));
    });
});
