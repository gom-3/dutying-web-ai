import type {TAutofillResponse, TScheduleConflict, TScheduleObservation} from '@dutying/api/ward';
import {aiChatAdjustmentNotice} from '@/features/commercial/ai-chat-adjustment';
import i18n from '@/i18n';

export type TPersonalRestConflict = {
    nurseId?: number;
    nurseName?: string;
    shiftCodes: string[];
    expected: number;
    minimumAssignments: number;
    maximumAssignments: number;
};

export type TAiConversationFailure = {
    /** Display evidence only; candidate tokens stay in the execution result. */
    conflictDetails?: Pick<NonNullable<TAutofillResponse['conflictReview']>, 'explanation' | 'violations' | 'ruleLabels'>;
    restConflicts?: TPersonalRestConflict[];
    settingsTarget?: 'rest' | 'member';
    conflicts?: TScheduleConflict[];
    sourceRevision?: number;
    sourceRulesHash?: string;
    observation?: TScheduleObservation;
    title?: string;
    message: string;
    confirmationRequired?: boolean;
    conditionConflict?: boolean;
    /** A generic infeasible generation can return to explicit fixed-shift review. */
    reviewFixed?: boolean;
    blocked: boolean;
    /** Only commercial denials can offer an upgrade; traffic and access errors cannot. */
    commercialReason?: 'quota' | 'chat-adjust' | 'generation-quota' | 'chat-quota';
    /** A local input issue does not need an execution-history lookup. */
    checkOutcome?: boolean;
    /** Only a local guard before execute POST may offer a new action instead of receipt lookup. */
    unsentOperation?: 'GENERATE' | 'ADJUST';
    canRetryGeneration?: boolean;
    /** Present only for a completed execution that did not produce an applicable result. */
    recovery?: 'retry' | 'revise' | 'review' | 'settings';
};

/** Trusted UI failures carry a fixed reason, never arbitrary server/exception text. */
export class AiConversationInputError extends Error {
    constructor(
        readonly reason:
            | 'loading'
            | 'pendingExecution'
            | 'staleRequest'
            | 'requestTooLong'
            | 'expiredSuggestion'
            | 'draftChanged'
            | 'draftConflict'
            | 'expiredPlan',
        readonly unsentOperation?: 'GENERATE' | 'ADJUST',
        readonly canRetryGeneration = false,
    ) {
        super(reason);
    }
}

/** Only a definitive rejection from the draft revision check is safe to replay. */
export function isDraftRevisionConflict(error: unknown): boolean {
    const source = error as {code?: number; serverCode?: string; responseBody?: {message?: string}} | null;

    return (
        source?.serverCode === 'SCHEDULE_STALE_DRAFT_REVISION' ||
        // Older Spring builds return the exact revision guard message as server text.
        (source?.code === 400 &&
            source.serverCode === 'INVALID_PARAMETER' &&
            source.responseBody?.message === '작업표가 변경되었습니다. 최신 작업표를 불러와 주세요.')
    );
}

// Local, translated UI explanations may be shown; arbitrary API/exception text may not.
function isUiExplanation(message: string, value: unknown): boolean {
    if (typeof value === 'string') return value === message;

    return Boolean(value && typeof value === 'object' && Object.values(value).some((entry) => isUiExplanation(message, entry)));
}

function waitMessage(message?: string): string | undefined {
    const match = message?.match(/(\d{1,5})\s*(초|분|시간|seconds?|minutes?|hours?)\s*(?:후|뒤)?/i);

    if (!match || Number(match[1]) < 1) return undefined;

    const unit = match[2].toLowerCase();
    const key = /^(초|second)/.test(unit) ? 'waitSeconds' : /^(분|minute)/.test(unit) ? 'waitMinutes' : 'waitHours';

    return i18n.t(`aiAdjust.failure.${key}`, {count: Number(match[1])});
}

/** Keep server wait times, but do not describe access/allowance limits as draft conflicts. */
export function aiConversationFailure(error: unknown, fallback = i18n.t('aiAdjust.failed')): TAiConversationFailure {
    const failure = conversationFailureMessage(error, fallback);
    const source = error as {responseBody?: {scheduleObservation?: TScheduleObservation}} | null;
    const observation = source?.responseBody?.scheduleObservation;

    return observation ? {...failure, observation} : failure;
}

/** A trusted execution context distinguishes independent Free meters without parsing server prose. */
export function withAiQuotaContext(
    failure: TAiConversationFailure,
    operationType: 'GENERATE' | 'ADJUST',
    separateAiAllowances = false,
): TAiConversationFailure {
    if (!separateAiAllowances || failure.commercialReason !== 'quota') return failure;

    return {
        ...failure,
        commercialReason: operationType === 'ADJUST' ? 'chat-quota' : 'generation-quota',
        message: i18n.t(
            operationType === 'ADJUST'
                ? 'page.plusBilling.freeSeparate.chatExhausted'
                : 'page.plusBilling.freeSeparate.generationExhausted',
        ),
    };
}

function conversationFailureMessage(error: unknown, fallback: string): TAiConversationFailure {
    if (error instanceof AiConversationInputError)
        return {
            message: i18n.t(`aiAdjust.localError.${error.reason}`),
            blocked: false,
            checkOutcome: error.reason === 'pendingExecution' || error.reason === 'loading',
            ...(['staleRequest', 'expiredPlan'].includes(error.reason) && error.unsentOperation
                ? {
                      unsentOperation: error.unsentOperation,
                      ...(error.unsentOperation === 'GENERATE' && error.canRetryGeneration ? {canRetryGeneration: true} : {}),
                  }
                : {}),
        };

    const source = error as {message?: string; serverCode?: string; code?: number} | null;
    const code = source?.serverCode;
    const message = typeof source?.message === 'string' && source.message.trim().length > 0 ? source.message : undefined;

    if (code === 'BACKGROUND_QUEUE_FULL')
        return {message: i18n.t('aiAdjust.executionFailure.busy'), blocked: false, checkOutcome: false, recovery: 'retry'};

    if (code === 'SCHEDULE_INTERPRET_UNAVAILABLE' || code === 'SCHEDULE_INTERPRET_REJECTED')
        return {
            title: i18n.t('aiAutofillUi.interpretFailureTitle'),
            message: i18n.t(
                code === 'SCHEDULE_INTERPRET_REJECTED' ? 'aiAutofillUi.interpretRejected' : 'aiAutofillUi.interpretUnavailable',
            ),
            blocked: false,
            checkOutcome: false,
            recovery: 'revise',
        };

    if (code === 'SCHEDULE_AUTOFILL_ADJUST_NOT_ALLOWED') return {message: i18n.t('aiAdjust.failure.adjustAccess'), blocked: true};

    if (['AI_QUOTA_EXCEEDED', 'AI_QUOTA_EXHAUSTED'].includes(code ?? ''))
        return {message: i18n.t('aiAdjust.failure.quota'), blocked: true, commercialReason: 'quota', checkOutcome: false};

    if (code === 'SCHEDULE_AUTOFILL_RATE_LIMIT_EXCEEDED' || source?.code === 429) {
        if (message?.includes('병동 사용량을 확인할 수 없습니다.'))
            return {message: i18n.t('aiAdjust.failure.usageUnavailable'), blocked: false, recovery: 'retry'};

        const hourly = message?.match(/이번 시간 (?:AI 자동채우기|조절) 사용량\((\d{1,5})회\)/);
        const daily = message?.match(/오늘 AI 자동채우기 사용량\((\d{1,5})회\)/);
        const wait = waitMessage(message);
        const limit = hourly ?? daily;

        if (limit) {
            const description = i18n.t(hourly ? 'aiAdjust.failure.hourlyLimit' : 'aiAdjust.failure.dailyLimit', {limit: Number(limit[1])});

            return {message: [description, wait].filter(Boolean).join('\n'), blocked: true};
        }

        return {message: wait ?? i18n.t('aiAdjust.failure.rateLimit'), blocked: true};
    }

    if (code === 'AI_CHAT_ADJUST_NOT_ALLOWED')
        return {
            message: aiChatAdjustmentNotice((i18n.resolvedLanguage ?? i18n.language).startsWith('ko')),
            blocked: true,
            checkOutcome: false,
            commercialReason: 'chat-adjust',
        };

    if (source?.code === 403 || ['ACCESS_DENIED', 'SCOPE_ACCESS_DENIED', 'WARD_ADMIN_MEMBERSHIP_REQUIRED'].includes(code ?? ''))
        return {message: i18n.t('aiAdjust.failure.access'), blocked: true};

    if (code === 'CANDIDATE_EXPIRED')
        return {message: i18n.t('aiConversationSidebar.authoring.expired'), blocked: false, checkOutcome: false, recovery: 'revise'};

    if (source?.code === 409) return {message: i18n.t('aiAdjust.stale'), blocked: false};

    const localExplanation =
        !source?.serverCode &&
        !source?.code &&
        message &&
        (isUiExplanation(message, i18n.getResource(i18n.language, 'translation', 'aiAdjust')) ||
            isUiExplanation(message, i18n.getResource(i18n.language, 'translation', 'page.makeShift.aiRefill')));

    return {message: localExplanation ? message : fallback, blocked: false};
}
