import type {TAutofillResponse} from '@dutying/api/ward';
import i18n from '@/i18n';
import {
    aiConversationFailure,
    withAiQuotaContext,
    type TAiConversationFailure,
    type TPersonalRestConflict,
} from './ai-conversation-failure';
import {authoringOutcome, canApplyAuthoringResult, authoringMessageKey} from './intent-first-authoring';
import {readScheduleConflicts} from './schedule-conflicts';
import type {TConversationOperation} from './schedule-conversation-api';

const validCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100000;
const validDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function pairedNightStaffingMessage(response: TAutofillResponse): string | null {
    const evidence = response.engineResult?.conflictEvidence;
    const issue = evidence?.find((entry) => entry?.type === 'PAIRED_NIGHT_STAFFING_CONFLICT');

    if (!issue) return null;

    const {date, nextDate, night, continuation, minimumNight, maximumContinuation, minimumRepeats} = issue;

    if (
        !validDate(date) ||
        !validDate(nextDate) ||
        typeof night !== 'string' ||
        !night.trim() ||
        typeof continuation !== 'string' ||
        !continuation.trim() ||
        !validCount(minimumNight) ||
        !validCount(maximumContinuation) ||
        !validCount(minimumRepeats) ||
        minimumRepeats === 0 ||
        minimumNight - maximumContinuation !== minimumRepeats
    )
        return null;

    return i18n.t('aiAdjust.executionFailure.pairedNightStaffingEvidence', {
        date,
        nextDate,
        night: night.slice(0, 80),
        continuation: continuation.slice(0, 80),
        minimumNight,
        maximumContinuation,
        minimumRepeats,
    });
}

function nightRunBoundsMessage(issue: Record<string, unknown>): string | null {
    if (
        issue.type !== 'NIGHT_RUN_BOUNDS_CONFLICT' ||
        !validCount(issue.minimum) ||
        !validCount(issue.maximum) ||
        issue.minimum <= issue.maximum
    )
        return null;

    const name =
        typeof issue.nurseName === 'string' && issue.nurseName.trim()
            ? issue.nurseName.trim().slice(0, 80)
            : i18n.t('aiAdjust.executionFailure.affectedNurse');

    let message = i18n.t('aiAdjust.executionFailure.nightRunBoundsEvidence', {name, minimum: issue.minimum, maximum: issue.maximum});

    if (validCount(issue.actual) && issue.actual > 0 && validDate(issue.startDate) && validDate(issue.endDate))
        message +=
            ' · ' +
            i18n.t('aiAdjust.executionFailure.incomingNightEvidence', {start: issue.startDate, end: issue.endDate, actual: issue.actual});

    return message;
}

function monthlyRestTargetMessage(response: TAutofillResponse): string | null {
    const issue = response.engineResult?.conflictEvidence?.find(
        (entry) =>
            entry?.type === 'MONTHLY_REST_TARGET_CONFLICT' &&
            validCount(entry.minimum) &&
            validCount(entry.availableRestDays) &&
            validCount(entry.fixedRestDays) &&
            entry.availableRestDays <= 31 &&
            entry.fixedRestDays <= entry.availableRestDays &&
            entry.availableRestDays < entry.minimum,
    );
    if (!issue) return null;

    const name =
        typeof issue.nurseName === 'string' && issue.nurseName.trim()
            ? issue.nurseName.trim().slice(0, 80)
            : i18n.t('aiAdjust.executionFailure.affectedNurse');
    return i18n.t(
        issue.scopeRestricted === true
            ? 'aiAdjust.executionFailure.scopedMonthlyRestTargetConflict'
            : 'aiAdjust.executionFailure.monthlyRestTargetConflict',
        {
            name,
            minimum: issue.minimum,
            available: issue.availableRestDays,
        },
    );
}

/** Display original-input proof beside an already-authorized consent candidate.
 * Never modifies candidate violations/delta, selection eligibility or the roster.
 */
export function nightRunConflictMessages(response: TAutofillResponse): string[] {
    if (authoringOutcome(response)?.draftState !== 'CONSENT_REQUIRED') return [];

    const evidence = response.engineResult?.conflictEvidence ?? response.engineResult?.solver?.conflictEvidence;

    if (!Array.isArray(evidence)) return [];

    return evidence.flatMap((issue) => {
        if (!issue || typeof issue !== 'object' || Array.isArray(issue)) return [];

        const message = nightRunBoundsMessage(issue as Record<string, unknown>);

        return message ? [message] : [];
    });
}

export function conversationOperationFailure(
    operation: TConversationOperation,
    separateAiAllowances = false,
): TAiConversationFailure | null {
    const original =
        (operation.result ? aiExecutionFailure(operation.result) : null) ??
        (operation.executionStatus === 'FAILED'
            ? aiConversationFailure(
                  {serverCode: operation.failureReason ?? undefined, message: operation.failureMessage ?? undefined},
                  i18n.t('aiAdjust.executionFailure.unknown'),
              )
            : null);

    const failure = original ? withAiQuotaContext(original, operation.operationType, separateAiAllowances) : null;

    if (failure && operation.rateLimitedAdjustmentRetry) return {...failure, blocked: false, recovery: 'retry'};

    if (failure && operation.operationType === 'GENERATE' && operation.applyStatus === 'NOT_APPLIED_REVIEW')
        return {...failure, title: i18n.t('aiAdjust.executionFailure.conflictTitle')};

    return failure && (operation.executionStatus === 'FAILED' || operation.result?.applicable === false)
        ? {
              ...failure,
              title: i18n.t(
                  operation.operationType === 'GENERATE'
                      ? 'aiAdjust.executionFailure.autofillTitle'
                      : 'aiAdjust.executionFailure.adjustTitle',
              ),
          }
        : failure;
}

/** Recognize historical review results for display only; never authorizes applying cells. */
export function isGenerateReviewDraft(response: TAutofillResponse): boolean {
    return (
        response.operationType === 'GENERATE' &&
        response.applicable === true &&
        response.validationTarget === 'RESULT' &&
        ['REJECTED', 'ACCEPTED', 'REPAIRED'].includes(response.engineResult?.status ?? '') &&
        response.approvable === false &&
        response.engineResult?.candidateVisible === true &&
        response.engineResult?.reviewRequired === true &&
        response.changedCells.length > 0 &&
        response.changedCells.every((cell) => cell.wardShiftTypeId != null)
    );
}

function requestedCountConflict(response: TAutofillResponse): TAiConversationFailure | null {
    if (response.applicable || response.changedCells?.length || response.candidate || response.conflictReview) return null;

    const outcome = authoringOutcome(response);
    if (outcome && outcome.draftState !== 'NONE') return null;

    const evidence = response.engineResult?.conflictEvidence ?? response.engineResult?.solver?.conflictEvidence;
    if (!Array.isArray(evidence)) return null;

    const fixedShortfall = outcome?.reasonCodes?.includes('REQUESTED_STAFFING_FIXED_SHORTFALL')
        ? evidence.find(
              (issue) =>
                  issue?.type === 'REQUESTED_STAFFING_FIXED_SHORTFALL' &&
                  validDate(issue.date) &&
                  typeof issue.shiftCode === 'string' &&
                  issue.shiftCode.trim().length > 0 &&
                  validCount(issue.maximumPossible) &&
                  validCount(issue.minimum) &&
                  issue.maximumPossible < issue.minimum,
          )
        : null;
    if (fixedShortfall)
        return {
            message: i18n.t(
                fixedShortfall.operator === 'EXACT'
                    ? 'aiAdjust.executionFailure.requestedStaffingFixedExactShortfall'
                    : 'aiAdjust.executionFailure.requestedStaffingFixedShortfall',
                {
                    date: fixedShortfall.date,
                    shift: String(fixedShortfall.shiftCode).slice(0, 32),
                    maximum: fixedShortfall.maximumPossible,
                    minimum: fixedShortfall.minimum,
                },
            ),
            blocked: false,
            recovery: 'revise',
        };

    const monthly = evidence.find(
        (issue) =>
            issue?.type === 'MONTHLY_SHIFT_BOUNDS_CONFLICT' &&
            validCount(issue.minimum) &&
            validCount(issue.maximum) &&
            issue.minimum > issue.maximum,
    );
    if (!monthly) return null;

    const subject = [monthly.nurseName, monthly.shiftCode]
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim().slice(0, 80))
        .join(' · ');

    return {
        message:
            (subject ? `${subject} · ` : '') +
            i18n.t('aiAdjust.executionFailure.monthlyShiftBoundsConflict', {minimum: monthly.minimum, maximum: monthly.maximum}),
        blocked: false,
        conditionConflict: true,
        recovery: 'revise',
    };
}

/** A provider failure may be retried only when it did not produce a candidate or apply any changes. */
export function isAdjustmentModelFailure(response: TAutofillResponse | null | undefined): boolean {
    if (!response || response.operationType !== 'ADJUST' || response.applicable !== false || response.conflictReview || response.candidate)
        return false;

    return ['MODEL_CALL_FAILED', 'MODEL_TIMEOUT'].some(
        (code) => response.failure?.reasonCode === code || response.authoringOutcome?.reasonCodes?.includes(code),
    );
}

export function isRetryableAdjustmentOperation(operation: TConversationOperation): boolean {
    if (operation.operationType !== 'ADJUST') return false;

    if (operation.executionStatus === 'FAILED')
        return Boolean(operation.rateLimitedAdjustmentRetry) || isAdjustmentModelFailure(operation.result);

    const result = operation.result;
    const outcome = result ? authoringOutcome(result) : null;

    return (
        operation.executionStatus === 'SUCCEEDED' &&
        operation.applyStatus === 'NOT_APPLIED_NO_CHANGE' &&
        !operation.resultVersionId &&
        result?.operationType === 'ADJUST' &&
        result.draftRevision === operation.baseRevision &&
        result.applicable === false &&
        !result.confirmedConstraintException &&
        !result.candidate &&
        !result.conflictReview &&
        !result.changedCells?.length &&
        result.engineResult?.status === 'TIME_LIMIT' &&
        outcome?.solveState === 'UNKNOWN' &&
        outcome.requestState === 'NO_IMPROVEMENT' &&
        outcome.draftState === 'NONE'
    );
}

/** Explain a rejected result without treating an unverified result as proven infeasibility. */
export function aiExecutionFailure(response: TAutofillResponse): TAiConversationFailure | null {
    const failure = readExecutionFailure(response);
    const evidence = response.engineResult?.conflictEvidence ?? [];
    if (failure && !failure.blocked && !response.changedCells?.length) {
        for (const issue of evidence) {
            if (!issue || typeof issue !== 'object') continue;
            if (
                issue.type === 'WORK_REST_AVAILABILITY_CONFLICT' &&
                validCount(issue.forcedWorkDays) &&
                validCount(issue.maximum) &&
                issue.forcedWorkDays > issue.maximum &&
                validDate(issue.startDate) &&
                validDate(issue.endDate)
            ) {
                return {
                    ...failure,
                    conditionConflict: true,
                    message: i18n.t('aiAdjust.executionFailure.workRestEvidence', {
                        name:
                            typeof issue.nurseName === 'string' && issue.nurseName.trim()
                                ? issue.nurseName.slice(0, 80)
                                : i18n.t('aiAdjust.executionFailure.affectedNurse'),
                        days: issue.forcedWorkDays,
                        maximum: issue.maximum,
                        start: issue.startDate,
                        end: issue.endDate,
                    }),
                };
            }
            const {requiredAssignments: required, maximumAssignments: maximum} = issue;
            if (!validCount(required) || !validCount(maximum) || required <= maximum) continue;
            if (issue.type === 'MONTHLY_NIGHT_SEQUENCE_CAPACITY_CONFLICT' && validCount(issue.maxConsecutiveNights)) {
                const name =
                    typeof issue.nurseName === 'string' && issue.nurseName.trim()
                        ? issue.nurseName.slice(0, 80)
                        : i18n.t('aiAdjust.executionFailure.affectedNurse');
                return {
                    ...failure,
                    conditionConflict: true,
                    message: i18n.t('aiAdjust.executionFailure.nightCapacity', {
                        name,
                        required,
                        maximum,
                        run: issue.maxConsecutiveNights,
                    }),
                };
            }
            if (
                issue.type === 'MONTHLY_STAFFING_SHORTAGE' &&
                issue.shortageAssignments === required - maximum &&
                Array.isArray(issue.shiftCodes) &&
                issue.shiftCodes.length > 0 &&
                issue.shiftCodes.every((code) => typeof code === 'string' && code.length <= 80)
            ) {
                return {
                    ...failure,
                    conditionConflict: true,
                    message: i18n.t('aiAdjust.executionFailure.shiftCapacity', {
                        shift: issue.shiftCodes.join('·'),
                        required,
                        maximum,
                        gap: required - maximum,
                    }),
                };
            }
        }
    }
    const issue = evidence.find((entry) => entry?.type === 'MONTHLY_REST_TARGET_STAFFING_SHORTFALL');

    if (!failure || !issue || failure.blocked || response.changedCells?.length) return failure;

    const {requiredAssignments: required, maximumAssignments: maximum, shortageAssignments: shortage, groupCount} = issue;
    if (
        !validCount(required) ||
        !validCount(maximum) ||
        !validCount(shortage) ||
        !validCount(groupCount) ||
        groupCount === 0 ||
        shortage === 0 ||
        required - maximum !== shortage
    )
        return failure;

    const comparison = i18n.t('aiAdjust.executionFailure.monthlyRestTargetStaffingShortfall', {required, maximum, shortage, groupCount});
    return {...failure, message: failure.message ? `${failure.message}\n${comparison}` : comparison};
}

function readExecutionFailure(response: TAutofillResponse): TAiConversationFailure | null {
    if (isAdjustmentModelFailure(response)) {
        const timedOut =
            response.failure?.reasonCode === 'MODEL_TIMEOUT' || response.authoringOutcome?.reasonCodes?.includes('MODEL_TIMEOUT');

        return {
            message: i18n.t(timedOut ? 'aiAdjust.executionFailure.timeout' : 'aiAdjust.executionFailure.response'),
            blocked: false,
            recovery: 'retry',
            ...(response.observation ? {observation: response.observation} : {}),
        };
    }

    const countConflict = requestedCountConflict(response);
    if (countConflict) return countConflict;

    const outcome = authoringOutcome(response);

    if (outcome) {
        const pairedConflict = outcome.reasonCodes?.includes('PAIRED_NIGHT_STAFFING_CONFLICT')
            ? pairedNightStaffingMessage(response)
            : null;

        if (outcome.solveState === 'INFEASIBLE_PROVEN' && pairedConflict)
            return {message: pairedConflict, blocked: false, conditionConflict: true, recovery: 'revise'};

        // A solver candidate is not a successful result when verification withheld the draft.
        if (
            outcome.solveState === 'FEASIBLE' &&
            outcome.draftState === 'NONE' &&
            response.engineResult?.status === 'REJECTED' &&
            ['SATISFIED', 'IMPROVED', 'PARTIAL'].includes(outcome.requestState)
        )
            return {message: i18n.t('aiAdjust.executionFailure.validation'), blocked: false, recovery: 'retry'};

        if (
            canApplyAuthoringResult(response) ||
            (response.changedCells.length === 0 &&
                ['FEASIBLE', 'NOT_RUN'].includes(outcome.solveState) &&
                ['ALREADY_SATISFIED', 'NO_IMPROVEMENT'].includes(outcome.requestState)) ||
            (response.changedCells.length === 0 &&
                outcome.solveState === 'NOT_RUN' &&
                outcome.requestState === 'NEEDS_REVIEW' &&
                outcome.draftState === 'NONE') ||
            (response.changedCells.length === 0 && ['CONSENT_REQUIRED', 'PREVIEW_ONLY'].includes(outcome.draftState))
        )
            return null;

        if (response.operationType === 'GENERATE' && response.applicable === false && outcome.draftState === 'NONE') {
            const engine = response.engineResult;
            const reasonCodes = [...(outcome.reasonCodes ?? []), ...(engine?.authoringOutcome?.reasonCodes ?? [])];

            if (
                reasonCodes.includes('SEARCH_MODEL_INFEASIBLE') ||
                (outcome.solveState === 'INFEASIBLE_PROVEN' && engine?.solver?.reason === 'infeasible')
            ) {
                const detail = outcome.solveState === 'INFEASIBLE_PROVEN' ? monthlyRestTargetMessage(response) : null;
                if (!detail && response.failure && outcome.solveState === 'INFEASIBLE_PROVEN' && engine?.status === 'INFEASIBLE') {
                    const recovery = readEngineFailure(response);
                    if (recovery) return recovery;
                }
                return {
                    message: detail ?? i18n.t('aiAdjust.executionFailure.infeasible'),
                    blocked: false,
                    ...(detail ? {conditionConflict: true} : {reviewFixed: true}),
                    recovery: 'revise',
                };
            }

            if (reasonCodes.includes('CANDIDATE_INCOMPLETE'))
                return {message: i18n.t('aiAdjust.executionFailure.incomplete'), blocked: false, recovery: 'retry'};
        }

        // Verification failures are not proof that the user's conditions conflict.
        if (
            outcome.reasonCodes?.includes('EXACT_REQUEST_UNVERIFIED') ||
            outcome.reasonCodes?.some((code) =>
                [
                    'PYTHON_CONTRACT_UNVERIFIED',
                    'SPRING_COMPARISON_UNAVAILABLE',
                    'PYTHON_CANDIDATE_DIGEST_MISMATCH',
                    'CACHED_CANDIDATE_MISMATCH',
                ].includes(code),
            )
        )
            return {message: i18n.t('aiAdjust.executionFailure.validation'), blocked: false, recovery: 'retry'};

        const messageKey = authoringMessageKey(response) ?? 'UNKNOWN';
        const message = ['SATISFIED', 'IMPROVED'].includes(messageKey)
            ? i18n.t('aiAdjust.executionFailure.summary')
            : i18n.t(`aiConversationSidebar.authoring.${messageKey}`);
        const staffingFloor = outcome.reasonCodes?.includes('PAIRED_NIGHT_STAFFING_FLOOR') ? pairedNightStaffingMessage(response) : null;

        return {
            message: staffingFloor ? `${message}\n${staffingFloor}` : message,
            blocked: false,
            recovery: ['BUSY', 'UNKNOWN', 'ERROR'].includes(outcome.solveState) ? 'retry' : 'revise',
        };
    }

    if (response.authoringOutcome || response.engineResult?.authoringOutcome)
        return {message: i18n.t('aiAdjust.executionFailure.validation'), blocked: false, recovery: 'retry'};

    return readEngineFailure(response);
}

function readEngineFailure(response: TAutofillResponse): TAiConversationFailure | null {
    const conflicts =
        response.engineResult?.status === 'INFEASIBLE' && response.applicable === false
            ? readScheduleConflicts(response.failure?.conflicts)
            : [];

    if (conflicts.length) {
        const first = conflicts[0];

        return {
            message: i18n.t('aiAdjust.executionFailure.propagatedCapacity', {
                date: first.date,
                required: first.required,
                available: first.available,
            }),
            blocked: false,
            conditionConflict: true,
            recovery: 'review',
            conflicts,
            sourceRevision: response.draftRevision,
            sourceRulesHash: response.validation?.rulesHash ?? undefined,
            ...(response.observation ? {observation: response.observation} : {}),
        };
    }

    if (
        response.confirmedConstraintException === true &&
        response.applicable === true &&
        response.approvable === true &&
        response.engineResult?.status === 'ACCEPTED' &&
        response.engineResult.reviewRequired !== true
    )
        return null;

    const capacityEvidence =
        response.conflictReview && Array.isArray(response.engineResult?.solver?.conflictEvidence)
            ? (response.engineResult.solver.conflictEvidence as Record<string, unknown>[])
            : response.engineResult?.violations;
    const monthlyCapacities = ['INFEASIBLE', 'CONFLICT_REVIEW'].includes(response.engineResult?.status ?? '')
        ? capacityEvidence?.filter(
              (issue) =>
                  issue != null &&
                  typeof issue === 'object' &&
                  issue.type === 'MONTHLY_STAFFING_CAPACITY_CONFLICT' &&
                  Array.isArray(issue.shiftCodes) &&
                  issue.shiftCodes.length > 0 &&
                  issue.shiftCodes.length <= 6 &&
                  issue.shiftCodes.every(
                      (code: unknown) =>
                          typeof code === 'string' &&
                          code.length > 0 &&
                          code.length <= 32 &&
                          [...code].every((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127),
                  ) &&
                  typeof issue.minimumAssignments === 'number' &&
                  Number.isInteger(issue.minimumAssignments) &&
                  issue.minimumAssignments <= 100000 &&
                  typeof issue.maximumAssignments === 'number' &&
                  Number.isInteger(issue.maximumAssignments) &&
                  issue.maximumAssignments >= 0 &&
                  issue.minimumAssignments > issue.maximumAssignments &&
                  issue.excessAssignments === issue.minimumAssignments - issue.maximumAssignments,
          )
        : [];
    const explanations = (monthlyCapacities ?? []).map((monthlyCapacity) =>
        i18n.t('aiAdjust.executionFailure.monthlyCapacity', {
            shifts: (monthlyCapacity.shiftCodes as string[]).join('·'),
            minimum: monthlyCapacity.minimumAssignments,
            maximum: monthlyCapacity.maximumAssignments,
            difference: monthlyCapacity.excessAssignments,
        }),
    );
    const restConflicts: TPersonalRestConflict[] = [];

    let availabilityConflict = false;

    if (['INFEASIBLE', 'CONFLICT_REVIEW'].includes(response.engineResult?.status ?? '')) {
        for (const issue of capacityEvidence ?? []) {
            const name =
                typeof issue.nurseName === 'string' && issue.nurseName.trim()
                    ? issue.nurseName.trim().slice(0, 80)
                    : i18n.t('aiAdjust.executionFailure.affectedNurse');
            const nightBounds = nightRunBoundsMessage(issue);

            if (nightBounds) explanations.push(nightBounds);

            if (
                issue.type === 'PERSONAL_MONTHLY_REST_CAPACITY_CONFLICT' &&
                validCount(issue.expected) &&
                validCount(issue.minimumAssignments) &&
                validCount(issue.maximumAssignments) &&
                issue.minimumAssignments <= issue.maximumAssignments &&
                (issue.expected < issue.minimumAssignments || issue.expected > issue.maximumAssignments) &&
                Array.isArray(issue.shiftCodes) &&
                issue.shiftCodes.length > 0 &&
                issue.shiftCodes.length <= 6 &&
                issue.shiftCodes.every(
                    (code: unknown) =>
                        typeof code === 'string' &&
                        code.length > 0 &&
                        code.length <= 32 &&
                        [...code].every((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127),
                )
            ) {
                restConflicts.push({
                    ...(typeof issue.nurseId === 'number' && Number.isSafeInteger(issue.nurseId) && issue.nurseId > 0
                        ? {nurseId: issue.nurseId}
                        : {}),
                    ...(typeof issue.nurseName === 'string' && issue.nurseName.trim() ? {nurseName: issue.nurseName.trim()} : {}),
                    shiftCodes: issue.shiftCodes as string[],
                    expected: issue.expected,
                    minimumAssignments: issue.minimumAssignments,
                    maximumAssignments: issue.maximumAssignments,
                });
                explanations.push(
                    i18n.t('aiAdjust.executionFailure.personalRestEvidence', {
                        name,
                        shifts: issue.shiftCodes.join('·'),
                        target: issue.expected,
                        minimum: issue.minimumAssignments,
                        maximum: issue.maximumAssignments,
                    }),
                );
            }

            if (
                issue.type === 'WORK_REST_AVAILABILITY_CONFLICT' &&
                validCount(issue.forcedWorkDays) &&
                validCount(issue.maximum) &&
                issue.forcedWorkDays > issue.maximum &&
                validDate(issue.startDate) &&
                validDate(issue.endDate)
            ) {
                availabilityConflict = true;
                explanations.push(
                    i18n.t('aiAdjust.executionFailure.workRestEvidence', {
                        name,
                        start: issue.startDate,
                        end: issue.endDate,
                        days: issue.forcedWorkDays,
                        maximum: issue.maximum,
                    }),
                );
            }

            if (
                issue.type === 'MONTHLY_ASSIGNMENT_CAPACITY_CONFLICT' &&
                validCount(issue.minimumAssignments) &&
                validCount(issue.maximumAssignments) &&
                issue.minimumAssignments > issue.maximumAssignments
            ) {
                explanations.push(
                    i18n.t('aiAdjust.executionFailure.monthlyAssignmentEvidence', {
                        name,
                        minimum: issue.minimumAssignments,
                        maximum: issue.maximumAssignments,
                    }),
                );
            }

            if (
                issue.type === 'STAFF_COUNT_BOUNDS_CONFLICT' &&
                validDate(issue.date) &&
                typeof issue.shiftCode === 'string' &&
                issue.shiftCode.length <= 40 &&
                validCount(issue.minimum) &&
                validCount(issue.maximum) &&
                issue.minimum > issue.maximum
            ) {
                explanations.push(
                    i18n.t('aiAdjust.executionFailure.staffingConflict', {
                        date: issue.date,
                        shift: issue.shiftCode,
                        minimum: issue.minimum,
                        maximum: issue.maximum,
                    }),
                );
            }
        }
    }

    const conflictDetails = response.conflictReview
        ? {
              explanation: response.conflictReview.explanation,
              violations: response.conflictReview.violations,
              ruleLabels: response.conflictReview.ruleLabels,
          }
        : undefined;

    if (explanations.length) {
        const review = Boolean(response.conflictReview);

        return {
            message: [...new Set(explanations)].join('\n\n'),
            blocked: false,
            recovery: review ? 'review' : 'revise',
            ...(restConflicts.length ? {restConflicts} : {}),
            ...(availabilityConflict ? {settingsTarget: 'member' as const} : restConflicts.length ? {settingsTarget: 'rest' as const} : {}),
            ...(review ? {confirmationRequired: true, conflictDetails} : {conditionConflict: true}),
            ...(response.observation ? {observation: response.observation} : {}),
        };
    }

    if (response.conflictReview)
        return {
            message: i18n.t(
                conflictDetails?.violations.length || conflictDetails?.explanation?.trim()
                    ? 'aiAdjust.executionFailure.conflictMessage'
                    : 'aiAdjust.executionFailure.conflictDetailsMissing',
            ),
            conflictDetails,
            blocked: false,
            recovery: 'review',
            confirmationRequired: true,
            ...(response.observation ? {observation: response.observation} : {}),
        };

    const status = response.engineResult?.status?.toUpperCase();
    const hardInvalid = (response.validation?.summary?.hardCount ?? 0) > 0;
    const reason = (
        response.failure?.reasonCode ??
        response.engineResult?.solver?.reason ??
        (response.engineResult?.reviewRequired === true || hardInvalid ? 'SPRING_HARD_VALIDATION' : '')
    ).toUpperCase();

    if (
        response.applicable !== false &&
        !hardInvalid &&
        response.engineResult?.reviewRequired !== true &&
        !['REJECTED', 'ERROR', 'INFEASIBLE', 'TIME_LIMIT'].includes(status ?? '') &&
        reason !== 'TIME_LIMIT_NO_SOLUTION'
    )
        return null;

    if (reason === 'SPRING_HARD_VALIDATION' && hardInvalid) {
        const knownNightViolations =
            response.validation?.violations?.filter(
                (v) =>
                    v.severity === 'HARD' &&
                    v.templateCode === 'CORE_MIN_CONTINUOUS_NIGHT' &&
                    v.messageKey === 'schedule.validation.minContinuousNight' &&
                    validCount(v.messageArgs?.actual) &&
                    validCount(v.messageArgs?.expected) &&
                    Number(v.messageArgs?.actual) < Number(v.messageArgs?.expected) &&
                    validDate(v.period?.startDate) &&
                    validDate(v.period?.endDate),
            ) ?? [];
        const details = knownNightViolations.map((v) => {
            const name =
                typeof v.messageArgs?.nurseName === 'string'
                    ? v.messageArgs.nurseName.trim().slice(0, 80)
                    : i18n.t('aiAdjust.executionFailure.affectedNurse');

            return `${v.period!.startDate} ~ ${v.period!.endDate}: ${i18n.t('aiAdjust.executionFailure.minimumNightEvidence', {name, actual: v.messageArgs!.actual, expected: v.messageArgs!.expected})}`;
        });

        if (details.length)
            return {
                message: [...new Set(details)].slice(0, 5).join('\n') + '\n\n' + i18n.t('aiAdjust.executionFailure.nightRunBoundsNext'),
                blocked: false,
                recovery: 'review',
                reviewFixed: true,
                ...(response.observation ? {observation: response.observation} : {}),
            };
    }

    const staffingConflicts =
        status === 'INFEASIBLE'
            ? (response.engineResult?.violations ?? []).filter(
                  (issue) =>
                      issue.type === 'STAFF_COUNT_BOUNDS_CONFLICT' &&
                      typeof issue.date === 'string' &&
                      /^\d{4}-\d{2}-\d{2}$/.test(issue.date) &&
                      typeof issue.shiftCode === 'string' &&
                      issue.shiftCode.length > 0 &&
                      issue.shiftCode.length <= 40 &&
                      typeof issue.minimum === 'number' &&
                      Number.isInteger(issue.minimum) &&
                      typeof issue.maximum === 'number' &&
                      Number.isInteger(issue.maximum) &&
                      issue.maximum >= 0 &&
                      issue.minimum > issue.maximum,
              )
            : [];

    if (staffingConflicts.length) {
        const groups = new Map<string, {issue: Record<string, unknown>; dates: Set<string>}>();

        for (const issue of staffingConflicts) {
            const key = JSON.stringify([issue.shiftCode, issue.minimum, issue.maximum, issue.ruleIds ?? []]);
            const group = groups.get(key) ?? {issue, dates: new Set<string>()};

            group.dates.add(String(issue.date));
            groups.set(key, group);
        }

        return {
            ...(response.observation ? {observation: response.observation} : {}),
            message:
                [...groups.values()]
                    .map(({issue, dates}) =>
                        i18n.t('aiAdjust.executionFailure.staffingConflict', {
                            date: [...dates].sort().join(', '),
                            shift: issue.shiftCode,
                            minimum: issue.minimum,
                            maximum: issue.maximum,
                        }),
                    )
                    .join('\n') +
                '\n\n' +
                i18n.t('aiAdjust.executionFailure.staffingConflictNext'),
            blocked: false,
            recovery: 'revise',
            conditionConflict: true,
        };
    }

    if (reason === 'WORK_REST_AVAILABILITY_CONFLICT' && response.failure?.message?.trim()) {
        return {
            ...(response.observation ? {observation: response.observation} : {}),
            message: response.failure.message,
            blocked: false,
            recovery: 'revise',
        };
    }

    const solverReason = response.engineResult?.solver?.reason?.toUpperCase();

    if (
        reason === 'NURSE_OFF_NOT_ALLOWED' ||
        ['NURSE_HAS_NO_ASSIGNABLE_OFF', 'CONTRACT_NURSE_OFF_NOT_ALLOWED'].includes(solverReason ?? '')
    ) {
        const names =
            response.failure?.affectedNurses
                ?.map((nurse) => (typeof nurse.name === 'string' ? nurse.name.trim().slice(0, 80) : ''))
                .filter(Boolean) ?? [];
        const uniqueNames = [...new Set(names)];
        const displayNames =
            uniqueNames.slice(0, 3).join(', ') +
            (uniqueNames.length > 3 ? i18n.t('aiAdjust.executionFailure.moreNurses', {count: uniqueNames.length - 3}) : '');

        return {
            ...(response.observation ? {observation: response.observation} : {}),
            message: uniqueNames.length
                ? i18n.t('aiAdjust.executionFailure.offNotAllowedNamed', {names: displayNames})
                : i18n.t('aiAdjust.executionFailure.offNotAllowed'),
            blocked: false,
            recovery: 'settings',
        };
    }

    if (reason === 'MONTHLY_REST_TARGET_CONFLICT') {
        const validDays = (value: unknown): value is number =>
            typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 31;
        const details = (response.failure?.restTargetConflicts ?? []).flatMap((item) => {
            if (!item.name?.trim() || !validDays(item.minimum) || !validDays(item.fixedRestDays) || !validDays(item.availableRestDays))
                return [];

            const name = item.name.trim().slice(0, 80);

            if (validDays(item.maximum) && item.fixedRestDays > item.maximum)
                return [i18n.t('aiAdjust.executionFailure.restTargetExcess', {name, fixed: item.fixedRestDays, target: item.maximum})];

            if (item.minimum > item.availableRestDays)
                return [
                    i18n.t('aiAdjust.executionFailure.restTargetShortage', {name, available: item.availableRestDays, target: item.minimum}),
                ];

            return [];
        });

        return {
            ...(response.observation ? {observation: response.observation} : {}),
            message: i18n.t('aiAdjust.executionFailure.restTargetConflict', {details: details.join('\n')}),
            blocked: false,
            recovery: 'review',
        };
    }

    const diagnosis = response.failure?.diagnosis;
    const diagnosedNurse = response.failure?.affectedNurses?.find((nurse) => nurse.shiftNurseId === diagnosis?.shiftNurseId);

    if (
        status === 'INFEASIBLE' &&
        diagnosis?.status === 'VERIFIED_ALTERNATIVE' &&
        diagnosedNurse?.name?.trim() &&
        Number.isInteger(diagnosis.currentMax) &&
        Number.isInteger(diagnosis.proposedMax) &&
        diagnosis.currentMax >= 0 &&
        diagnosis.proposedMax > diagnosis.currentMax &&
        diagnosis.proposedMax <= 31
    ) {
        return {
            ...(response.observation ? {observation: response.observation} : {}),
            message: i18n.t('aiAdjust.executionFailure.verifiedNightCap', {
                name: diagnosedNurse.name.trim().slice(0, 80),
                current: diagnosis.currentMax,
                proposed: diagnosis.proposedMax,
            }),
            blocked: false,
            recovery: 'revise',
        };
    }

    let key:
        | 'connection'
        | 'busy'
        | 'response'
        | 'timeout'
        | 'infeasible'
        | 'unavailable'
        | 'validation'
        | 'incomplete'
        | 'rules'
        | 'resultCheck'
        | 'unsupported'
        | 'lockedEmpty'
        | 'input'
        | 'unknown' = 'unknown';
    let recovery: NonNullable<TAiConversationFailure['recovery']> = 'retry';

    if (reason === 'ENGINE_CONNECTION_FAILED') {
        key = 'connection';
    } else if (reason === 'ENGINE_BUSY') {
        key = 'busy';
    } else if (reason === 'ENGINE_TIMEOUT') {
        key = 'timeout';
    } else if (['ENGINE_INVALID_RESPONSE', 'ENGINE_RESPONSE_ERROR'].includes(reason)) {
        key = 'response';
    } else if (reason.includes('UNSUPPORTED')) {
        key = 'unsupported';
        recovery = 'revise';
    } else if (reason === 'CONTRACT_LOCKED_EMPTY_CELL') {
        key = 'lockedEmpty';
        recovery = 'review';
    } else if (/^(CONTRACT_|INVALID_|MISSING_)/.test(reason)) {
        key = 'input';
        recovery = 'review';
    } else if (['SOLVER_RESULT_FAILED_FINAL_GATE', 'SPRING_HARD_VALIDATION', 'SEMANTIC_RESULT_UNSATISFIED'].includes(reason)) {
        key = 'resultCheck';
    } else if (status === 'INFEASIBLE' || reason === 'HARD_RULE_CONFLICT') {
        key = 'infeasible';
        recovery = 'revise';
    } else if (status === 'TIME_LIMIT' || reason.includes('TIME_LIMIT')) {
        key = 'unavailable';
    } else if (reason === 'SOLVER_RESULT_VALIDATION_UNAVAILABLE') {
        key = 'validation';
    } else if (reason === 'SOLVER_RESULT_INCOMPLETE') {
        key = 'incomplete';
    }

    return {
        ...(response.observation ? {observation: response.observation} : {}),
        message: i18n.t(`aiAdjust.executionFailure.${key}`),
        blocked: false,
        recovery,
        ...(key === 'infeasible' && !response.conflictReview && !response.failure?.suggestions?.length ? {reviewFixed: true} : {}),
    };
}
