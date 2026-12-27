import type {TMonthlyRestRequirement} from '@dutying/api/ward';
import type {
    TAutofillResponse,
    TScheduleAdjustInterpretRes,
    TScheduleMonthRequestItem,
    TScheduleObservation,
    TSnapshotCellDTO,
    TSnapshotRowOrderDTO,
} from '@dutying/api/ward';
import client from '@/shared/api/client';
import {hasSemanticReviewContent} from './conversation-presentation';
import {observeConversationResult, observeScheduleRequest} from './schedule-telemetry';

export type TConversation = {
    conversationId: number;
    year: number;
    month: number;
    revision: number;
    currentVersionId: string;
    latestInterpretationId: string | null;
    createdAt: string;
};
export type TResultVersion = {
    versionId: string;
    parentVersionId: string | null;
    year: number;
    month: number;
    cells: TSnapshotCellDTO[];
    rowOrder: TSnapshotRowOrderDTO[];
    carryOverCells: TSnapshotCellDTO[];
    constraintsJson: string;
    inputDigest: string;
    createdAt: string;
};
export type TConditionGroup = {
    conditionId: string;
    sourceSpan: {start: number; end: number; quote: string};
    intentIds: string[];
    status: 'SUPPORTED' | 'UNSUPPORTED' | 'UNRESOLVED';
    reasonCodes: string[];
    selectable: boolean;
};
export type TSelectionAudit = {
    sourcePreviewId: string;
    originalText: string;
    conditionGroups: TConditionGroup[];
    selectedConditionIds: string[];
    excludedConditionIds: string[];
};
export type TSemanticPlan = {
    generationIntent?: {start: number; end: number; quote: string} | null;
    conditionGroups?: TConditionGroup[] | null;
    selectionAudit?: TSelectionAudit | null;
    authoringContractVersion?: 'intent-first-v1';
    interactionId?: string;
    deadlineAt?: string;
    planExpiresAt?: string;
    autoExecutable?: boolean;
    lifetime?: 'OPERATION' | 'ROSTER';
    requestClauses?: {
        clauseId: string;
        kind: 'EXACT' | 'DIRECTIONAL' | 'REVIEW';
        sourceSpan: {start: number; end: number; quote: string};
        scope: {nurseIds: number[]; dateRanges: {startDate: string; endDate: string}[]; shiftIds: number[]};
        intentIds: string[];
        qualitativeText?: string;
        metricKey?: string;
        direction?: 'INCREASE' | 'DECREASE';
    }[];
    planId: string;
    refreshedFromPlanId?: string | null;
    retrySourceOperationId?: string | null;
    planHash: string;
    sourceVersionId: string;
    state: string;
    summary: string;
    confirmationAllowed: boolean;
    modalityEditableIntentIds?: string[] | null;
    reasonCodes: string[];
    unresolvedStoredConditionIds?: string[];
    deferredRequests?: string[];
    conditions: {
        intentId: string;
        action: 'ASSIGN' | 'FORBID' | 'COUNT' | 'MAX_CONSECUTIVE_WORK' | 'CATALOG_RULE';
        rule?: {templateCode: string; params: Record<string, unknown>} | null;
        displayText?: string | null;
        nurseIds: number[];
        dates: string[];
        shiftCodes: string[];
        quantifier: 'EACH' | 'GROUP_TOTAL';
        modality: 'HARD' | 'SOFT';
        operator: 'MIN' | 'MAX' | 'EXACT' | null;
        count: number | null;
        sourceSpan: {quote: string};
    }[];
};
export type TConversationTurn = {
    observation?: TScheduleObservation;
    eventId: number;
    sequence: number;
    actor: string;
    type: string;
    text: string | null;
    interpretationId: string | null;
    baseRevision: number;
    contextHash: string | null;
    interpretation: TScheduleAdjustInterpretRes | null;
    semanticPlan?: TSemanticPlan | null;
    createdAt: string;
};
export type TConversationOperation = {
    staffingExceptionApproved?: true;
    operationId: string;
    sequence: number;
    operationType: 'GENERATE' | 'ADJUST';
    fillPolicy: string | null;
    sourceVersionId: string;
    resultVersionId: string | null;
    interpretationId: string | null;
    baseRevision: number;
    executionStatus: 'RUNNING' | 'RESULT_READY' | 'UNKNOWN' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
    progress?: {phase: 'QUEUED' | 'COMPUTING' | 'VALIDATING'; elapsedMs: number} | null;
    applyStatus: string;
    failureReason: string | null;
    failureMessage?: string | null;
    rateLimitedAdjustmentRetry?: boolean;
    result: TAutofillResponse | null;
    createdAt: string;
};
export type TConversationState = {
    version: number;
    sourceVersionId: string;
    contextHash: string | null;
    expiresAt: string | null;
    executionPlanExpiresAt?: string | null;
    conditions: {conditionId: string; text: string; preview: {status: string}}[];
    pendingQuestion: {
        conditionId: string;
        question: string;
        originalText?: string | null;
        acceptedAnswers?: string[];
        acceptedQuestions?: string[];
    } | null;
};
export type TConversationDetail = {
    teamPreference?: TAutofillResponse['teamPreference'];
    conversationState?: TConversationState | null;
    contextHash: string;
    activeConditionLabels: string[];
    conversation: TConversation;
    draft: TResultVersion;
    turns: TConversationTurn[];
    operations: TConversationOperation[];
};
export type TConversationPreference = {
    id: number;
    category: 'REQUEST_TEXT' | 'DETAIL_LEVEL';
    value: string;
    provenance: string;
    confirmedAt: string;
};
export type TConversationClientContext = {
    surfaceVersion: 'conversation-minimal-v1';
    entryChoice?: 'regenerate' | 'modify';
    inputMode: 'request' | 'clarification' | 'revision';
    typedText?: string;
};
export type TConversationExecute = {
    referenceSnapshotId?: number;
    ignoreTeamPreferences?: boolean;
    clientContext?: TConversationClientContext;
    authoringContractVersion?: 'intent-first-v1';
    interactionId?: string;
    candidateDigest?: string;
    sourceOperationId?: string;
    conflictReviewToken?: string;
    conflictConfirmed?: boolean;
    monthlyRestRequirement?: TMonthlyRestRequirement;
    expectedRevision: number;
    idempotencyKey: string;
    operationType: 'GENERATE' | 'ADJUST';
    fillPolicy?: 'EMPTY_ONLY' | 'REBUILD_UNLOCKED';
    rebuildConfirmed?: boolean;
    interpretationId?: string;
    planHash?: string;
    sourceVersionId?: string;
    retryOperationId?: string;
    failureSourceOperationId?: string;
    failureSuggestionId?: string;
    failureSuggestionDigest?: string;
    suggestionConfirmed?: boolean;
};

function postTimeout(path: string, data: unknown) {
    const intentFirst = (data as {authoringContractVersion?: string})?.authoringContractVersion === 'intent-first-v1';

    if (path.endsWith('/operations') || !intentFirst) return 330000;

    return path.endsWith('/interpretations') ? 45000 : 30000;
}

// A failed record can still be enriched by the worker. Never reuse an incomplete history.
function stableHistoryThrough(current: TConversationDetail): number | undefined {
    if (current.operations.some((op) => op.executionStatus !== 'SUCCEEDED' && op.executionStatus !== 'CANCELLED')) return;

    const events = [...current.turns, ...current.operations];
    const sequences = new Set(events.map((event) => event.sequence));

    if (!events.length || sequences.size !== events.length || events.some((_, i) => !sequences.has(i + 1))) return;

    return events.length;
}

type TDraftResponse = Omit<TConversationDetail, 'turns' | 'operations'> &
    Partial<Pick<TConversationDetail, 'turns' | 'operations'>> & {unchangedHistoryThrough?: number};

export function conversationApi(wardId: number, teamId: number) {
    const base = `/wards/${wardId}/shift-teams/${teamId}/schedule`;
    const get = async <T>(path: string) => (await client.get<T>(`${base}${path}`, {suppressErrorToast: true, timeout: 15000})).data;
    const post = async <T>(path: string, data: unknown) =>
        (await client.post<T>(`${base}${path}`, data, {suppressErrorToast: true, timeout: postTimeout(path, data)})).data;
    const put = async <T>(path: string, data: unknown) => (await client.put<T>(`${base}${path}`, data, {suppressErrorToast: true})).data;

    return {
        list: (year: number, month: number) => get<TConversation[]>(`/conversations?year=${year}&month=${month}`),
        create: (year: number, month: number) => post<TConversation>('/conversations', {year, month}),
        detail: (id: number) => get<TConversationDetail>(`/conversations/${id}`),
        sync: async (
            id: number,
            draft: {
                expectedRevision: number;
                cells: TSnapshotCellDTO[];
                rowOrder: TSnapshotRowOrderDTO[];
                carryOverCells?: TSnapshotCellDTO[];
            },
            current?: TConversationDetail,
        ): Promise<TConversationDetail> => {
            const through =
                current?.conversation.conversationId === id && current.conversation.revision === draft.expectedRevision
                    ? stableHistoryThrough(current)
                    : undefined;
            const suffix = through === undefined ? '' : `?historyThrough=${through}`;
            const response = await put<TDraftResponse>(`/conversations/${id}/draft${suffix}`, draft);

            if (response.conversation.conversationId === id) {
                const {turns, operations, unchangedHistoryThrough, ...saved} = response;

                if (turns && operations) return {...saved, turns, operations};

                if (current && through !== undefined && unchangedHistoryThrough === through && !turns && !operations)
                    return {...saved, turns: current.turns, operations: current.operations};
            }

            // A write may have committed. Reconcile by reading, never repeat the PUT.
            return get<TConversationDetail>(`/conversations/${id}`);
        },
        interpret: (
            id: number,
            request: {
                clientContext?: TConversationClientContext;
                authoringContractVersion?: 'intent-first-v1';
                expectedRevision: number;
                text: string;
                language: string;
                previousInterpretationId?: string;
                change?: 'ADD' | 'UPDATE' | 'REPLACE' | 'REMOVE' | 'RESET' | 'AUTO';
                answerToOperationId?: string;
                reviewBeforeExecution?: boolean;
                expectedStateVersion?: number;
                targetConditionIds?: string[];
                removeLabels?: string[];
            },
        ) => observeScheduleRequest('INTERPRET', () => post<TConversationTurn>(`/conversations/${id}/interpretations`, request)),
        confirm: (id: number, interpretationId: string, expectedRevision: number, items: TScheduleMonthRequestItem[]) =>
            put<TConversationTurn>(`/conversations/${id}/interpretations/${encodeURIComponent(interpretationId)}`, {
                expectedRevision,
                items,
            }),
        selectConditions: (id: number, planId: string, expectedRevision: number, planHash: string, selectedConditionIds: string[]) =>
            post<TConversationTurn>(`/conversations/${id}/plans/${encodeURIComponent(planId)}/selections`, {
                expectedRevision,
                planHash,
                selectedConditionIds,
            }),
        changeModalities: (
            id: number,
            interpretationId: string,
            expectedRevision: number,
            planHash: string,
            modalityOverrides: Record<string, 'HARD' | 'SOFT'>,
        ) =>
            put<TConversationTurn>(`/conversations/${id}/interpretations/${encodeURIComponent(interpretationId)}`, {
                expectedRevision,
                planHash,
                modalityOverrides,
            }),
        confirmPlan: (id: number, interpretationId: string, expectedRevision: number, planHash: string) =>
            put<TConversationTurn>(`/conversations/${id}/interpretations/${encodeURIComponent(interpretationId)}`, {
                expectedRevision,
                planHash,
            }),
        refreshPlan: (id: number, planId: string, expectedRevision: number, planHash: string) =>
            post<TConversationTurn>(`/conversations/${id}/plans/${encodeURIComponent(planId)}/refresh`, {
                expectedRevision,
                planHash,
            }),
        report: (id: number, operationId: string, note: string, idempotencyKey?: string) =>
            post<{incidentId: string}>(`/conversations/${id}/reports`, {
                operationId,
                note,
                ...(idempotencyKey === undefined ? {} : {idempotencyKey}),
            }),
        execute: async (id: number, request: TConversationExecute) =>
            observeScheduleRequest(request.operationType, async () =>
                observeConversationResult(
                    (
                        await client.post<TConversationOperation>(`${base}/conversations/${id}/operations`, request, {
                            suppressErrorToast: true,
                            // Servers without async support still need the current synchronous calculation window.
                            timeout: 330000,
                            headers: {Prefer: 'respond-async'},
                        })
                    ).data,
                ),
            ),
        cancelOperation: async (id: string) =>
            observeConversationResult(
                (
                    await client.delete<TConversationOperation>(`${base}/conversation-operations/${encodeURIComponent(id)}`, {
                        suppressErrorToast: true,
                        timeout: 15000,
                    })
                ).data,
            ),
        operation: async (id: string) =>
            observeConversationResult(await get<TConversationOperation>(`/conversation-operations/${encodeURIComponent(id)}`)),
        version: (id: string) => get<TResultVersion>(`/result-versions/${encodeURIComponent(id)}`),
        branch: (id: number, versionId: string, expectedRevision: number) =>
            post<TConversation>(`/conversations/${id}/branches`, {versionId, expectedRevision}),
        startSegment: (id: number, versionId: string, expectedRevision: number) =>
            post<TConversationDetail>(`/conversations/${id}/segments`, {versionId, expectedRevision}),
        preferences: () => get<TConversationPreference[]>('/conversation-preferences'),
        savePreference: (value: string, provenance: string) =>
            post<TConversationPreference>('/conversation-preferences', {category: 'REQUEST_TEXT', value, provenance, confirmed: true}),
        replacePreference: (id: number, value: string) =>
            put<TConversationPreference>(`/conversation-preferences/${id}`, {
                category: 'REQUEST_TEXT',
                value,
                provenance: 'EXPLICIT_USER_EDIT',
                confirmed: true,
            }),
        deletePreference: (id: number) => client.delete(`${base}/conversation-preferences/${id}`, {suppressErrorToast: true}),
    };
}

export function conversationEvents(detail: TConversationDetail) {
    return [
        ...detail.turns.map((turn) => ({kind: 'turn' as const, sequence: turn.sequence, id: `turn:${turn.eventId}`, turn})),
        ...detail.operations.map((operation) => ({
            kind: 'operation' as const,
            sequence: operation.sequence,
            id: operation.operationId,
            operation,
        })),
    ].sort((a, b) => a.sequence - b.sequence);
}
export function isConversationConfirmationCurrent(detail: TConversationDetail, turn: TConversationTurn, localDirty: boolean) {
    return (
        !localDirty &&
        turn.interpretationId === detail.conversation.latestInterpretationId &&
        turn.baseRevision === detail.conversation.revision &&
        turn.contextHash === detail.contextHash
    );
}

/** ADJUST shares its interaction window; reviewed GENERATE starts its existing compute budget after preparation. */
export function hasCurrentIntentFirstExecutionWindow(plan: TSemanticPlan, now = Date.now()) {
    return (
        plan.authoringContractVersion === 'intent-first-v1' &&
        Boolean(plan.interactionId) &&
        (Boolean(plan.generationIntent) ||
            Boolean(plan.retrySourceOperationId) ||
            (Boolean(plan.deadlineAt) && Date.parse(plan.deadlineAt!) > now)) &&
        Boolean(plan.planExpiresAt) &&
        Date.parse(plan.planExpiresAt!) > now
    );
}

export function isSemanticExecutionCurrent(detail: TConversationDetail, turn: TConversationTurn, localDirty: boolean) {
    const plan = turn.semanticPlan;

    if (
        !plan ||
        !hasSemanticReviewContent(plan) ||
        !isConversationConfirmationCurrent(detail, turn, localDirty) ||
        plan.sourceVersionId !== detail.conversation.currentVersionId
    )
        return false;

    const confirmed = turn.type === 'SEMANTIC_PLAN_CONFIRMED' && plan.state === 'CONFIRMED';

    if (!plan.authoringContractVersion) return confirmed;

    return (
        hasCurrentIntentFirstExecutionWindow(plan) &&
        ['PREVIEW_READY', 'CONFIRMED'].includes(plan.state) &&
        (confirmed || plan.autoExecutable === true)
    );
}
