import type {
    TOnboardingScheduleInputPreviewDTO,
    TOnboardingScheduleInputPreviewResponse,
    TOnboardingWardDraftResponse,
} from '@dutying/api/ward';
import {type DropResult} from '@hello-pangea/dnd';
import * as Sentry from '@sentry/react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import toast from 'react-hot-toast';
import {useTranslation} from 'react-i18next';
import useRegister from '@/features/register';
import {FileAPI} from '@/shared/api';
import type {TOnboardingWardParseOptions} from '@/shared/api/file/type';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';
import {getDefaultDivisionName} from '@/shared/lib/division-label';
import {HOSPITAL_NAME_MAX_LENGTH, isValidWardIdentityName} from '@/shared/lib/ward-name';
import {captureRosterImportEvent} from '@/shared/util/abto';
import {trackProductOutcome} from '@/shared/util/growth-analytics';
import {
    applyParsedWardData,
    buildCreateWardPayload,
    buildUploadedMonthlySchedulesFromParsedWardData,
    buildUploadedTeamSchedulesFromParsedWardData,
    buildOnboardingParseDraftInjection,
    getOnboardingUploadFailureMessage,
    isOnboardingImageFile,
    isSupportedOnboardingUploadFile,
    type TOnboardingParseDraftInjection,
    type TOnboardingParsedShiftType,
} from './adapter';
import {normalizeOnboardingDivisions} from './divisions';
import {
    addNurseDraft,
    addDivisionAfterNurseDraft,
    addScheduleDivisionAfterRowDraft,
    addShiftTypeDraft,
    addTeamDraft,
    applyScheduleInputDraft,
    applyUploadedScheduleTemplateDraft,
    assignImportedShiftColors,
    canComplete,
    canGoNext,
    canGoPrev,
    createInitialDraft,
    ensureOnboardingAnnualLeave,
    deleteNurseDraft,
    deleteDivisionDraft,
    deleteScheduleDivisionDraft,
    deleteShiftTypeDraft,
    deleteTeamDraft,
    getCompletionValidationIssues,
    getScheduleMonthKey,
    getStepValidation,
    getScheduleInputDraft,
    getScheduleSourceCodes,
    goNextStep as goNextStepDraft,
    goPreviousStep as goPreviousStepDraft,
    hasScheduleInputDraft,
    isOnboardingShiftTypeActive,
    mergeImportedShiftTypeDraft,
    getShiftTypesForNewUpload,
    MAX_ONBOARDING_NURSES,
    MAX_ONBOARDING_TEAMS,
    normalizeOnboardingShiftCode,
    prepareManualEntryDraft,
    reorderShiftTypes,
    resolveOnboardingRotationSystem,
    type TOnboardingDraftLabels,
    type TOnboardingNurseDraft,
    type TOnboardingConstraintDraft,
    type TOnboardingTeamScheduleDraft,
    type TOnboardingWardDraft,
    updateConstraintCandidateDraft,
    updateNurseDraft,
    updateRotationModeDraft,
    updateTwoShiftNightRecoveryDisplayDraft,
    updateShiftTypeDraft,
    updateTeamDivisionNameDraft,
    updateTeamNameDraft,
    withScheduleInputUpdate,
} from './draft';
import {buildAssistedRules, seedAssistedDraft, type TAssistedOnboarding, type TAssistedRules} from './intake';
import {applyRosterAvailability} from './nurse-availability';
import {withOnboardingEdit, withOnboardingImport, normalizeOnboardingSignals} from './onboarding-measurement';
import {applyPhotoBatchPage, orderPhotoBatchDraft, type TPendingPhotoAppend, type TPhotoAppendInput} from './onboarding-photo-batch';
import {prepareOnboardingPhoto, requiresSmallerArchivePhoto} from './prepare-onboarding-photo';
import {prepareOnboardingPhotoAppend, replaceOnboardingScheduleCode, resetOnboardingScheduleMonth} from './schedule-import-recovery';
import {normalizeOnboardingScheduleFile, parseOnboardingScheduleTemplate} from './schedule-template-parser';
import {localizeOnboardingShiftNames} from './shift-type-labels';
import {sortNursesByMode} from './sort';
import {createOnboardingWardCreateExecutor, type TOnboardingWardCreateSubmission} from './submission';
import {getOnboardingSubmissionError} from './submission-error';
import type {TSortMode} from './types';
import {buildOnboardingWardIdentityPayload} from './ward-identity';

const MAX_STEP = 5;
const ONBOARDING_DRAFT_FLOW_VERSION = 2;
const ONBOARDING_DRAFT_AUTOSAVE_DELAY_MS = 600;
const PRECEPTOR_MEMO = '\uD504\uB9AC\uC149\uD130';
const PRECEPTEE_MEMO = '\uD504\uB9AC\uC149\uD2F0';

type TSubmissionStatus = 'idle' | 'submitting' | 'success' | 'error';
type TUploadStatus = 'idle' | 'uploading' | 'success' | 'warning' | 'error';
export type TOnboardingPhotoBatchProgress = {
    current: number;
    total: number;
    fileName: string;
    applied: number;
    failures: {fileName: string; message: string}[];
};
type TPhotoPage = {file: File; archiveId?: string; parsed?: TOnboardingParseDraftInjection; nurseIds?: string[]};
type TPhotoBatch = {
    total: number;
    pages: TPhotoPage[];
    existingNurseIds: string[];
    hasUnidentifiedTeam?: boolean;
    year: number;
    month: number;
    appendTeamId?: string;
    applied: number;
    busy: boolean;
    failedPages: TPhotoPage[];
    resolveConflict?: (decision: boolean | null) => void;
};
type TDraftCreationStatus = 'idle' | 'creating' | 'created' | 'error';
type TDraftRestoreStatus = 'loading' | 'ready' | 'error';
type TDraftSaveResult = {
    success: boolean;
    response?: TOnboardingWardDraftResponse;
};

export type TOnboardingWardWizardActions = Pick<
    ReturnType<typeof useRegister>['actions'],
    | 'createWard'
    | 'createOnboardingWardDraft'
    | 'getOnboardingWardDraft'
    | 'saveOnboardingWardDraft'
    | 'previewOnboardingScheduleInput'
    | 'completeOnboardingWardDraft'
>;

type TOnboardingWardWizardOptions = {
    actions?: TOnboardingWardWizardActions;
    initialHospitalName?: string;
    requireDraftRestore?: boolean;
    firstSaveOnly?: boolean;
    assisted?: TAssistedOnboarding;
};

const parseScheduleTemplateSafely = async (file: File, options?: TOnboardingWardParseOptions) => {
    if (!options?.targetYear || !options.targetMonth) {
        return [];
    }

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
        return [];
    }

    try {
        return await parseOnboardingScheduleTemplate(file, {
            targetYear: options.targetYear,
            targetMonth: options.targetMonth,
        });
    } catch {
        return [];
    }
};

type TPersistedOnboardingWardDraft = {
    draft: TOnboardingWardDraft;
    draftWardId: number | null;
    selectedTeamId: string;
    sortMode: TSortMode;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const shouldResetStepFromHistoryState = () => {
    if (typeof window === 'undefined' || !isRecord(window.history.state)) {
        return false;
    }

    if (window.history.state.resetOnboardingWardCreateStep === true) {
        return true;
    }

    const routerState = window.history.state.usr;

    return isRecord(routerState) && routerState.resetOnboardingWardCreateStep === true;
};
const isOnboardingStep = (value: unknown): value is TOnboardingWardDraft['currentStep'] =>
    value === 1 || value === 2 || value === 3 || value === 4 || value === 5;
const isSortMode = (value: unknown): value is TSortMode => value === 'manual' || value === 'name';
const normalizeRestoredDivisionNum = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 1);
const normalizeRestoredTeams = (
    teams: TOnboardingWardDraft['teams'],
    nurses: TOnboardingWardDraft['nurses'],
): TOnboardingWardDraft['teams'] =>
    teams.map((team) => {
        const divisionByNum = new Map<number, {divisionNum: number; name: string}>();

        team.divisions?.forEach((division) => {
            const divisionNum = normalizeRestoredDivisionNum(division.divisionNum);

            if (!divisionByNum.has(divisionNum)) {
                divisionByNum.set(divisionNum, {
                    divisionNum,
                    name: division.name?.trim() || getDefaultDivisionName(divisionNum),
                });
            }
        });
        nurses
            .filter((nurse) => nurse.teamId === team.id)
            .forEach((nurse) => {
                const divisionNum = normalizeRestoredDivisionNum(nurse.divisionNum);

                if (!divisionByNum.has(divisionNum)) {
                    divisionByNum.set(divisionNum, {divisionNum, name: getDefaultDivisionName(divisionNum)});
                }
            });

        if (!divisionByNum.has(1)) {
            divisionByNum.set(1, {divisionNum: 1, name: getDefaultDivisionName(1)});
        }

        return {
            ...team,
            divisions: Array.from(divisionByNum.values()).sort((left, right) => left.divisionNum - right.divisionNum),
        };
    });
const isScheduleDraft = (value: unknown): value is TOnboardingTeamScheduleDraft =>
    isRecord(value) && typeof value.year === 'number' && typeof value.month === 'number' && Array.isArray(value.rows);
const normalizeRestoredSchedule = (schedule: TOnboardingTeamScheduleDraft): TOnboardingTeamScheduleDraft => ({
    ...schedule,
    rows: schedule.rows.map((row) => ({
        ...row,
        divisionNum: normalizeRestoredDivisionNum(row.divisionNum),
    })),
});
const normalizeScheduleInputs = (value: unknown): TOnboardingWardDraft['scheduleInputs'] => {
    if (!isRecord(value)) {
        return {};
    }

    return Object.fromEntries(
        Object.entries(value).map(([teamId, teamValue]) => {
            if (isScheduleDraft(teamValue)) {
                return [teamId, {[getScheduleMonthKey(teamValue.year, teamValue.month)]: normalizeRestoredSchedule(teamValue)}];
            }

            if (!isRecord(teamValue)) {
                return [teamId, undefined];
            }

            return [
                teamId,
                Object.fromEntries(
                    Object.entries(teamValue)
                        .filter(([, scheduleValue]) => isScheduleDraft(scheduleValue))
                        .map(([scheduleKey, scheduleValue]) => [
                            scheduleKey,
                            normalizeRestoredSchedule(scheduleValue as TOnboardingTeamScheduleDraft),
                        ]),
                ) as TOnboardingWardDraft['scheduleInputs'][string],
            ];
        }),
    );
};
const SKILL_CONSTRAINT_TEMPLATE_CODES = new Set([
    'NURSE_NOT_ALONE_N',
    'NEW_NURSE_NOT_ALONE_N',
    'MIN_PROFICIENCY_STAFF_BY_SHIFT',
    'SOFT_NEWBIE_NO_SOLO_N',
    'SOFT_MIN_SKILL_IN_DUTY',
]);
const isSkillConstraintCategory = (category: string | null | undefined) => category === 'SKILL' || category === 'PROFICIENCY';
const isSkillConstraintTemplateCode = (templateCode: string | null | undefined) => {
    if (!templateCode) return false;

    return SKILL_CONSTRAINT_TEMPLATE_CODES.has(templateCode) || /(?:SKILL|PROFICIENCY)/i.test(templateCode);
};
const normalizeRestoredNurses = (nurses: TOnboardingWardDraft['nurses']): TOnboardingWardDraft['nurses'] =>
    nurses.map((nurse) => {
        const trimmedMemo = nurse.memo.trim();
        const hasPreceptorMemo = trimmedMemo === PRECEPTOR_MEMO;
        const hasPrecepteeMemo = trimmedMemo === PRECEPTEE_MEMO;

        return {
            id: nurse.id,
            teamId: nurse.teamId,
            divisionNum: normalizeRestoredDivisionNum(nurse.divisionNum),
            name: nurse.name,
            memo: hasPreceptorMemo || hasPrecepteeMemo ? '' : nurse.memo,
            isPreceptor: nurse.isPreceptor ?? hasPreceptorMemo,
            isPreceptee: nurse.isPreceptee ?? hasPrecepteeMemo,
            isWorker: nurse.isWorker,
            employmentDate: nurse.employmentDate,
            possibleShiftTypeIds: nurse.possibleShiftTypeIds,
            workShiftOverride: nurse.workShiftOverride,
            initialShifts: nurse.initialShifts,
        };
    });
const normalizeRestoredConstraintCandidates = (
    constraints: TOnboardingWardDraft['constraintCandidates'],
): TOnboardingWardDraft['constraintCandidates'] =>
    constraints
        .filter((constraint) => !isSkillConstraintCategory(constraint.category) && !isSkillConstraintTemplateCode(constraint.templateCode))
        .map((constraint) => ({
            id: constraint.id,
            key: constraint.key,
            templateCode: constraint.templateCode,
            severity: constraint.severity,
            category: constraint.category,
            params: constraint.params,
            ...(constraint.paramsByTeamId ? {paramsByTeamId: constraint.paramsByTeamId} : {}),
            severityRecommendation: constraint.severityRecommendation,
            confidence: constraint.confidence,
            confidenceBand: constraint.confidenceBand,
            evidenceSummary: constraint.evidenceSummary,
            riskNote: constraint.riskNote,
            selected: constraint.selected,
        }));
const normalizePersistedDraft = (draft: TOnboardingWardDraft, labels?: TOnboardingDraftLabels): TOnboardingWardDraft =>
    ensureOnboardingAnnualLeave(
        normalizeOnboardingDivisions({
            assistedRules: draft.assistedRules,
            onboardingSignals: normalizeOnboardingSignals(draft.onboardingSignals),
            currentStep: draft.currentStep,
            uploadedFileName: draft.uploadedFileName,
            importWarnings: Array.isArray(draft.importWarnings) ? draft.importWarnings.filter((item) => typeof item === 'string') : [],
            wardName: draft.wardName,
            hospitalName: draft.hospitalName,
            hospitalId: draft.hospitalId,
            rotationMode: draft.rotationMode ?? 'THREE',
            twoShiftNightRecoveryDisplay:
                draft.rotationMode === 'TWO'
                    ? (draft.twoShiftNightRecoveryDisplay ??
                      (draft.shiftTypes.some(
                          (shiftType) =>
                              shiftType.isActive !== false &&
                              shiftType.rotationSystem === 'TWO' &&
                              shiftType.classification === 'NIGHT_CONTINUATION',
                      )
                          ? 'NIGHT_CONTINUATION'
                          : 'OFF'))
                    : null,
            // Import-color repair belongs to the source page. Once configuration
            // starts, preserve the colors chosen in the shift-type editor.
            shiftTypes: ((draft.scheduleInputState?.initialized ?? draft.currentStep >= 4)
                ? draft.shiftTypes
                : assignImportedShiftColors(draft.shiftTypes)
            ).map((shiftType) => ({
                ...shiftType,
                rotationSystem: resolveOnboardingRotationSystem(shiftType),
                paidMinutes: resolveOnboardingRotationSystem(shiftType) === 'NONE' ? null : (shiftType.paidMinutes ?? null),
            })),
            teams: normalizeRestoredTeams(draft.teams, normalizeRestoredNurses(draft.nurses)),
            nurses: normalizeRestoredNurses(draft.nurses),
            scheduleInputs: normalizeScheduleInputs(draft.scheduleInputs),
            scheduleInputState: {
                shiftTypes: assignImportedShiftColors(
                    Array.isArray(draft.scheduleInputState?.shiftTypes) ? draft.scheduleInputState.shiftTypes : draft.shiftTypes,
                ),
                initialized: draft.scheduleInputState?.initialized ?? draft.currentStep >= 4,
                needsImport: draft.scheduleInputState?.needsImport ?? !(draft.scheduleInputState?.initialized ?? draft.currentStep >= 4),
                replaceOnEntry: draft.scheduleInputState?.replaceOnEntry === true,
            },
            constraintCandidates: normalizeRestoredConstraintCandidates(draft.constraintCandidates),
        }),
        labels,
    );
const migrateLegacyDraftStep = (step: TOnboardingWardDraft['currentStep'], flowVersion: unknown) =>
    flowVersion === ONBOARDING_DRAFT_FLOW_VERSION || step === 1
        ? step
        : (Math.min(MAX_STEP, step + 1) as TOnboardingWardDraft['currentStep']);
const readServerOnboardingWardDraftPayload = (payload: unknown, labels?: TOnboardingDraftLabels): TPersistedOnboardingWardDraft | null => {
    if (!isRecord(payload) || !isRecord(payload.draft)) {
        return null;
    }

    const draft = payload.draft;

    if (
        !isOnboardingStep(draft.currentStep) ||
        typeof draft.wardName !== 'string' ||
        typeof draft.hospitalName !== 'string' ||
        !Array.isArray(draft.shiftTypes) ||
        !Array.isArray(draft.teams) ||
        !Array.isArray(draft.nurses) ||
        !Array.isArray(draft.constraintCandidates)
    ) {
        return null;
    }

    const draftWardId = typeof payload.draftWardId === 'number' ? payload.draftWardId : null;
    const restoredDraft = {
        ...(draft as TOnboardingWardDraft),
        currentStep: migrateLegacyDraftStep(draft.currentStep, payload.flowVersion),
    };
    const normalized = normalizePersistedDraft(restoredDraft, labels);
    const restoreAvailability = normalized.currentStep === 5 || normalized.onboardingSignals?.possibleShiftsEdited;

    return {
        draft: restoreAvailability ? applyRosterAvailability(normalized, {restoreSavedChoices: true}) : normalized,
        draftWardId,
        selectedTeamId: typeof payload.selectedTeamId === 'string' ? payload.selectedTeamId : '',
        sortMode: isSortMode(payload.sortMode) ? payload.sortMode : 'manual',
    };
};
const buildServerOnboardingWardDraftPayload = (
    draft: TOnboardingWardDraft,
    draftWardId: number | null,
    selectedTeamId: string,
    sortMode: TSortMode,
): Record<string, unknown> => ({
    flowVersion: ONBOARDING_DRAFT_FLOW_VERSION,
    draft: normalizePersistedDraft(draft),
    draftWardId,
    selectedTeamId,
    sortMode,
});
const getTeamSchedules = (scheduleInputs: TOnboardingWardDraft['scheduleInputs'][string]) =>
    Object.values(scheduleInputs ?? {})
        .filter((schedule): schedule is TOnboardingTeamScheduleDraft => Boolean(schedule))
        .sort((left, right) => left.year * 12 + left.month - (right.year * 12 + right.month));
const isUsedScheduleRow = (row: TOnboardingTeamScheduleDraft['rows'][number]) =>
    Boolean(row.name.trim()) || Object.values(row.shifts).some((value) => value.trim());
const toScheduleInputPreviewRequest = (
    schedule: TOnboardingTeamScheduleDraft,
): {request: TOnboardingScheduleInputPreviewDTO; schedule: TOnboardingTeamScheduleDraft} | null => {
    const rows = schedule.rows.filter(isUsedScheduleRow);
    const namedRows = rows.filter((row) => row.name.trim());
    const hasDutyValue = namedRows.some((row) => Object.values(row.shifts).some((value) => value.trim()));

    if (namedRows.length === 0 || !hasDutyValue) {
        return null;
    }

    const daysInMonth = new Date(schedule.year, schedule.month, 0).getDate();
    const normalizedSchedule: TOnboardingTeamScheduleDraft = {
        ...schedule,
        rows: namedRows,
    };

    return {
        schedule: normalizedSchedule,
        request: {
            targetYear: schedule.year,
            targetMonth: schedule.month,
            nurseNameBlock: namedRows.map((row) => row.name.trim()).join('\n'),
            dutyBlock: namedRows
                .map((row) => Array.from({length: daysInMonth}, (_, index) => row.shifts[String(index + 1)]?.trim() ?? '').join('\t'))
                .join('\n'),
        },
    };
};
const toParsedShiftType = (shiftType: TOnboardingWardDraft['shiftTypes'][number]): TOnboardingParsedShiftType => ({
    name: shiftType.name,
    shortName: normalizeOnboardingShiftCode(shiftType.shortName),
    startTime: shiftType.startTime,
    endTime: shiftType.endTime,
    color: shiftType.color,
    isDefault: shiftType.isDefault,
    isOff: shiftType.isOff,
    classification: shiftType.classification,
    rotationSystem: shiftType.rotationSystem,
    paidMinutes: shiftType.paidMinutes,
    source: shiftType.source,
    protectedByPreviousSchedule: shiftType.protectedByPreviousSchedule,
    autoSeeded: shiftType.autoSeeded,
    mappingStatus: shiftType.mappingStatus,
    mappingRecommendation: shiftType.mappingRecommendation,
    shortNameAliases: shiftType.shortNameAliases,
});
const toSchedulePreviewShiftTypes = (response: TOnboardingScheduleInputPreviewResponse): TOnboardingParsedShiftType[] =>
    response.wardShiftTypes.map((shiftType) => {
        const shortName = normalizeOnboardingShiftCode(shiftType.shortName);

        return {
            name: shiftType.name?.trim() || shortName,
            shortName,
            startTime: shiftType.startTime ?? undefined,
            endTime: shiftType.endTime ?? undefined,
            color: shiftType.color,
            isDefault: shiftType.isDefault,
            isOff: shiftType.isOff,
            classification: shiftType.classification ?? undefined,
            rotationSystem: shiftType.rotationSystem,
            paidMinutes: shiftType.paidMinutes,
            source: 'schedule-input',
        };
    });
const normalizeShiftTypeMergeKey = (shortName?: string | null) => shortName?.trim().toUpperCase();
const collectScheduleInputObservedShiftTypeKeys = (scheduleInputs: TOnboardingWardDraft['scheduleInputs']) => {
    const shiftTypeKeys = new Set<string>();

    Object.values(scheduleInputs ?? {}).forEach((teamScheduleInputs) => {
        Object.values(teamScheduleInputs ?? {}).forEach((teamSchedule) => {
            teamSchedule?.rows.forEach((row) => {
                Object.values(row.shifts).forEach((shortName) => {
                    const shiftTypeKey = normalizeShiftTypeMergeKey(normalizeOnboardingShiftCode(shortName));

                    if (shiftTypeKey) {
                        shiftTypeKeys.add(shiftTypeKey);
                    }
                });
            });
        });
    });

    return shiftTypeKeys;
};
const setParsedPreviousScheduleProtection = (shiftType: TOnboardingParsedShiftType, shouldProtect: boolean): TOnboardingParsedShiftType => {
    if (shouldProtect) {
        return shiftType.protectedByPreviousSchedule ? shiftType : {...shiftType, protectedByPreviousSchedule: true};
    }

    if (!shiftType.protectedByPreviousSchedule) {
        return shiftType;
    }

    const nextShiftType = {...shiftType};

    delete nextShiftType.protectedByPreviousSchedule;

    return nextShiftType;
};
const mergeSchedulePreviewShiftTypes = (
    draft: TOnboardingWardDraft,
    schedule: TOnboardingTeamScheduleDraft,
    response: TOnboardingScheduleInputPreviewResponse,
): TOnboardingParsedShiftType[] => {
    const draftShiftTypes = draft.shiftTypes.map(toParsedShiftType);
    const currentObservedShortNames = collectScheduleInputObservedShiftTypeKeys(draft.scheduleInputs);
    const observedPreviewShortNames = new Set(
        schedule.rows.flatMap((row) =>
            Object.values(row.shifts)
                .map((shortName) => normalizeOnboardingShiftCode(shortName))
                .map(normalizeShiftTypeMergeKey)
                .filter((shortName): shortName is string => Boolean(shortName)),
        ),
    );
    const previewShiftTypes: TOnboardingParsedShiftType[] = toSchedulePreviewShiftTypes(response)
        .map((shiftType) => ({
            ...shiftType,
            shortName: normalizeOnboardingShiftCode(shiftType.shortName ?? ''),
        }))
        .filter((shiftType) => {
            const shortName = normalizeShiftTypeMergeKey(shiftType.shortName);

            return Boolean(shortName && observedPreviewShortNames.has(shortName));
        });
    const draftByShortName = new Map(
        draftShiftTypes
            .map((shiftType) => [normalizeShiftTypeMergeKey(shiftType.shortName), shiftType] as const)
            .filter((entry): entry is [string, TOnboardingParsedShiftType] => Boolean(entry[0])),
    );
    const previewByShortName = new Map(
        previewShiftTypes
            .map((shiftType) => [normalizeShiftTypeMergeKey(shiftType.shortName), shiftType] as const)
            .filter((entry): entry is [string, TOnboardingParsedShiftType] => Boolean(entry[0])),
    );
    const orderedShortNames: string[] = [];
    const appendShortName = (shiftType: TOnboardingParsedShiftType) => {
        const shortName = normalizeShiftTypeMergeKey(shiftType.shortName);

        if (shortName && !orderedShortNames.includes(shortName)) {
            orderedShortNames.push(shortName);
        }
    };

    draftShiftTypes.forEach(appendShortName);
    previewShiftTypes.forEach(appendShortName);

    return orderedShortNames
        .map((shortName) => {
            const draftShiftType = draftByShortName.get(shortName);
            const previewShiftType = previewByShortName.get(shortName);
            const shouldProtect = currentObservedShortNames.has(shortName) || observedPreviewShortNames.has(shortName);

            if (!previewShiftType) {
                if (draftShiftType?.source === 'schedule-input' && !shouldProtect) {
                    return undefined;
                }

                return draftShiftType ? setParsedPreviousScheduleProtection(draftShiftType, shouldProtect) : undefined;
            }

            if (draftShiftType?.protectedByPreviousSchedule && shouldProtect) {
                return draftShiftType;
            }

            return setParsedPreviousScheduleProtection(
                {...previewShiftType, source: draftShiftType?.source ?? previewShiftType.source},
                shouldProtect,
            );
        })
        .filter((shiftType): shiftType is TOnboardingParsedShiftType => Boolean(shiftType));
};
const createPreviewNurseId = (index: number) => `nurse-preview-${Date.now()}-${index}`;
const normalizeNurseMergeKey = (name: string) => name.trim();
const getScheduleReferencedNurseKeys = (scheduleInputs: TOnboardingWardDraft['scheduleInputs'][string]) => {
    const ids = new Set<string>();
    const names = new Set<string>();

    Object.values(scheduleInputs ?? {}).forEach((teamSchedule) => {
        teamSchedule?.rows.forEach((row) => {
            const name = normalizeNurseMergeKey(row.name);

            if (!name) {
                return;
            }

            names.add(name);

            if (row.nurseId) {
                ids.add(row.nurseId);
            }
        });
    });

    return {ids, names};
};
const mergeInitialShifts = (
    existingShifts: TOnboardingNurseDraft['initialShifts'] | undefined,
    nextShifts: TOnboardingNurseDraft['initialShifts'] | undefined,
): TOnboardingNurseDraft['initialShifts'] => {
    const shiftByDate = new Map<string, string>();

    [...(existingShifts ?? []), ...(nextShifts ?? [])].forEach((shift) => {
        shiftByDate.set(shift.date, shift.shiftShortName);
    });

    return Array.from(shiftByDate.entries())
        .map(([date, shiftShortName]) => ({date, shiftShortName}))
        .sort((left, right) => left.date.localeCompare(right.date));
};
const applySchedulePreviewToDraft = (
    draft: TOnboardingWardDraft,
    teamId: string,
    schedule: TOnboardingTeamScheduleDraft,
    response: TOnboardingScheduleInputPreviewResponse,
    labels?: TOnboardingDraftLabels,
): TOnboardingWardDraft => {
    const draftWithShiftTypes = applyParsedWardData(
        draft,
        {
            shiftTypes: mergeSchedulePreviewShiftTypes(draft, schedule, response),
        },
        labels,
    );
    const fallbackPossibleShiftTypeIds = draftWithShiftTypes.shiftTypes
        .filter(isOnboardingShiftTypeActive)
        .map((shiftType) => shiftType.id);
    const defaultEmploymentDate = new Date().toISOString().slice(0, 10);
    const existingTeamNurses = draftWithShiftTypes.nurses.filter((nurse) => nurse.teamId === teamId);
    const existingNurseByName = new Map(existingTeamNurses.map((nurse) => [normalizeNurseMergeKey(nurse.name), nurse]));
    const scheduleReferencedNurseKeys = getScheduleReferencedNurseKeys(draftWithShiftTypes.scheduleInputs?.[teamId]);
    const touchedNurseIds = new Set<string>();
    const nurseIdByDisplayOrder = new Map<number, string>();
    const nextTeamNurses = response.nurses.map((nurse, index) => {
        const existingNurse = existingNurseByName.get(normalizeNurseMergeKey(nurse.name));
        const id = existingNurse?.id ?? createPreviewNurseId(index + 1);

        nurseIdByDisplayOrder.set(nurse.displayOrder, id);
        touchedNurseIds.add(id);

        return {
            ...existingNurse,
            id,
            teamId,
            divisionNum: schedule.rows[nurse.displayOrder - 1]?.divisionNum ?? existingNurse?.divisionNum ?? 1,
            name: nurse.name,
            memo: existingNurse?.memo ?? '',
            isPreceptor: existingNurse?.isPreceptor ?? false,
            isPreceptee: existingNurse?.isPreceptee ?? false,
            isWorker: existingNurse?.isWorker ?? true,
            employmentDate: existingNurse?.employmentDate ?? defaultEmploymentDate,
            possibleShiftTypeIds: existingNurse?.possibleShiftTypeIds ?? fallbackPossibleShiftTypeIds,
            initialShifts: mergeInitialShifts(
                existingNurse?.initialShifts,
                nurse.initialShifts?.map((shift) => {
                    const day = Number(shift.date.slice(-2));
                    const scheduleShortName = schedule.rows[nurse.displayOrder - 1]?.shifts[String(day)];

                    return {
                        ...shift,
                        shiftShortName: normalizeOnboardingShiftCode(scheduleShortName ?? shift.shiftShortName) ?? shift.shiftShortName,
                    };
                }),
            ),
        };
    });
    const preservedTeamNurses = existingTeamNurses.filter(
        (nurse) =>
            !touchedNurseIds.has(nurse.id) &&
            (scheduleReferencedNurseKeys.ids.has(nurse.id) || scheduleReferencedNurseKeys.names.has(normalizeNurseMergeKey(nurse.name))),
    );
    const monthKey = getScheduleMonthKey(schedule.year, schedule.month);
    const nextSchedule: TOnboardingTeamScheduleDraft = {
        ...schedule,
        rows: schedule.rows.map((row, index) => ({
            ...row,
            nurseId: nurseIdByDisplayOrder.get(index + 1) ?? null,
        })),
    };

    return {
        ...draftWithShiftTypes,
        nurses: [...draftWithShiftTypes.nurses.filter((nurse) => nurse.teamId !== teamId), ...preservedTeamNurses, ...nextTeamNurses],
        scheduleInputs: {
            ...(draftWithShiftTypes.scheduleInputs ?? {}),
            [teamId]: {
                ...(draftWithShiftTypes.scheduleInputs?.[teamId] ?? {}),
                [monthKey]: nextSchedule,
            },
        },
    };
};
const hasServerSavableDraftSignal = (draft: TOnboardingWardDraft) =>
    [draft.wardName.trim(), draft.hospitalName.trim(), draft.uploadedFileName].some(Boolean) || draft.currentStep > 1;
const replaceTeamNurses = (draft: TOnboardingWardDraft, teamId: string, nextTeamNurses: TOnboardingNurseDraft[]): TOnboardingWardDraft => {
    const nextNurses: TOnboardingNurseDraft[] = [];

    let teamCursor = 0;

    draft.nurses.forEach((nurse) => {
        if (nurse.teamId !== teamId) {
            nextNurses.push(nurse);

            return;
        }

        const replacement = nextTeamNurses[teamCursor++];

        if (replacement) {
            nextNurses.push(replacement);
        }
    });

    if (teamCursor < nextTeamNurses.length) {
        nextNurses.push(...nextTeamNurses.slice(teamCursor));
    }

    return {
        ...draft,
        nurses: nextNurses,
    };
};
const parseDivisionDroppableId = (droppableId: string) => {
    const [teamId, divisionNumText] = droppableId.split(',');
    const divisionNum = Number.parseInt(divisionNumText ?? '', 10);

    return {
        teamId,
        divisionNum: Number.isInteger(divisionNum) && divisionNum > 0 ? divisionNum : 1,
    };
};
const enforceWorkerGroupOrder = (teamNurses: TOnboardingNurseDraft[]) => sortNursesByMode(teamNurses, 'manual');
const getWorkerBoundaryIndex = (teamNurses: TOnboardingNurseDraft[]) => {
    const firstOffIndex = teamNurses.findIndex((nurse) => !nurse.isWorker);

    return firstOffIndex === -1 ? teamNurses.length : firstOffIndex;
};
const insertAtWorkerBoundary = (teamNurses: TOnboardingNurseDraft[], nurse: TOnboardingNurseDraft) => {
    const nextTeamNurses = [...teamNurses];

    nextTeamNurses.splice(getWorkerBoundaryIndex(nextTeamNurses), 0, nurse);

    return nextTeamNurses;
};
const removeEmptyTeamsForCompletion = (draft: TOnboardingWardDraft): TOnboardingWardDraft => {
    const nurseCountByTeamId = new Map<string, number>();

    draft.nurses.forEach((nurse) => {
        nurseCountByTeamId.set(nurse.teamId, (nurseCountByTeamId.get(nurse.teamId) ?? 0) + 1);
    });

    const nextTeams = draft.teams.filter((team) => (nurseCountByTeamId.get(team.id) ?? 0) > 0);

    if (nextTeams.length === draft.teams.length) {
        return draft;
    }

    const nextTeamIdSet = new Set(nextTeams.map((team) => team.id));
    const nextNurses = draft.nurses.filter((nurse) => nextTeamIdSet.has(nurse.teamId));

    return {
        ...draft,
        teams: nextTeams,
        nurses: nextNurses,
    };
};
const clampConstraintCount = (count: number) => Math.max(1, Math.min(100, Math.round(count)));
const updateConstraintParamsCount = (constraint: TOnboardingConstraintDraft, count: number): Record<string, unknown> => ({
    ...constraint.params,
    count: clampConstraintCount(count),
});
const updateConstraintParamsStaffingCount = (
    constraint: TOnboardingConstraintDraft,
    staffingIndex: number,
    count: number,
): Record<string, unknown> => {
    const staffing = constraint.params.staffing;

    if (!Array.isArray(staffing)) {
        return constraint.params;
    }

    return {
        ...constraint.params,
        staffing: staffing.map((item, index) =>
            index === staffingIndex && item && typeof item === 'object'
                ? {...(item as Record<string, unknown>), count: clampConstraintCount(count)}
                : item,
        ),
    };
};
const buildDraftWardIdentityPayload = (draft: TOnboardingWardDraft, fallbackWardName: string) => {
    return buildOnboardingWardIdentityPayload(draft, fallbackWardName);
};

function useOnboardingWardWizard(options: TOnboardingWardWizardOptions = {}) {
    const {t} = useTypedTranslation();
    const {i18n} = useTranslation();
    const register = useRegister();
    const {
        createWard,
        createOnboardingWardDraft,
        getOnboardingWardDraft,
        saveOnboardingWardDraft,
        previewOnboardingScheduleInput,
        completeOnboardingWardDraft,
    } = options.actions ?? register.actions;
    const onboardingDraftLabels = useMemo<TOnboardingDraftLabels>(
        () => ({
            teamName: (index) => t('feature.registerWard.shiftTeams.teamName', {index}),
            newNurseName: (index) => t('page.onboardingWardCreate.defaults.newNurseName', {index}),
            sampleNurseNames: {
                first: t('page.onboardingWardCreate.defaults.sampleNurse.first'),
                second: t('page.onboardingWardCreate.defaults.sampleNurse.second'),
                skilled: t('page.onboardingWardCreate.defaults.sampleNurse.skilled'),
                off: t('page.onboardingWardCreate.defaults.sampleNurse.off'),
            },
            shiftNames: {
                day: t('feature.registerWard.defaultShiftType.day'),
                evening: t('feature.registerWard.defaultShiftType.evening'),
                night: t('feature.registerWard.defaultShiftType.night'),
                off: t('feature.registerWard.defaultShiftType.off'),
                annualLeave: t('page.onboardingWardCreate.defaults.annualLeave'),
                twoDay: t('page.onboardingWardCreate.defaults.twoDay'),
                twoNight: t('page.onboardingWardCreate.defaults.twoNight'),
                twoNightContinuation: t('page.onboardingWardCreate.defaults.twoNightContinuation'),
            },
        }),
        [t],
    );
    const draftTouchedRef = useRef(false);
    const skipNextAutosaveRef = useRef(false);
    const shouldResetStepOnRestoreRef = useRef(!options.assisted && shouldResetStepFromHistoryState());
    const [draft, setDraft] = useState<TOnboardingWardDraft>(() => {
        const initialDraft = createInitialDraft(onboardingDraftLabels);

        if (options.assisted) return seedAssistedDraft(initialDraft, options.assisted.review, onboardingDraftLabels);

        const hospitalName = options.initialHospitalName?.trim();

        return hospitalName && isValidWardIdentityName(hospitalName, HOSPITAL_NAME_MAX_LENGTH)
            ? {...initialDraft, hospitalName}
            : initialDraft;
    });
    const [selectedTeamId, setSelectedTeamId] = useState('');
    const [sortMode, setSortModeState] = useState<TSortMode>('manual');
    const [submissionStatus, setSubmissionStatus] = useState<TSubmissionStatus>('idle');
    const [uploadStatus, setUploadStatus] = useState<TUploadStatus>('idle');
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [pendingPhotoAppend, setPendingPhotoAppend] = useState<TPendingPhotoAppend | null>(null);
    const [photoBatch, setPhotoBatch] = useState<TOnboardingPhotoBatchProgress | null>(null);
    const photoBatchRef = useRef<TPhotoBatch | null>(null);
    const latestDraftRef = useRef(draft);

    useEffect(
        () => () => {
            const session = photoBatchRef.current;

            photoBatchRef.current = null;
            session?.resolveConflict?.(null);
        },
        [],
    );

    const [draftWardId, setDraftWardId] = useState<number | null>(null);
    const draftWardIdRef = useRef<number | null>(null);
    const [draftCreationStatus, setDraftCreationStatus] = useState<TDraftCreationStatus>('idle');
    const [draftRestoreStatus, setDraftRestoreStatus] = useState<TDraftRestoreStatus>('loading');
    const [draftRestoreAttempt, setDraftRestoreAttempt] = useState(0);
    const [createdWard, setCreatedWard] = useState<TOnboardingWardCreateSubmission['ward'] | null>(null);
    const [isStepTransitioning, setIsStepTransitioning] = useState(false);
    const stepTransitioningRef = useRef(false);
    const draftSaveChainRef = useRef<Promise<unknown>>(Promise.resolve());
    const fallbackWardName = t('page.onboardingWardCreate.fallback.wardName');
    const onboardingWardCreateExecutor = useMemo(
        () => createOnboardingWardCreateExecutor(createWard, completeOnboardingWardDraft, draftWardId, fallbackWardName),
        [completeOnboardingWardDraft, createWard, draftWardId, fallbackWardName],
    );

    useEffect(() => {
        setDraft((current) => localizeOnboardingShiftNames(current, onboardingDraftLabels));
    }, [draft.shiftTypes, draft.scheduleInputState?.shiftTypes, onboardingDraftLabels]);
    useEffect(() => {
        latestDraftRef.current = draft;
    }, [draft]);

    const markDraftTouched = () => {
        draftTouchedRef.current = true;
    };
    const beginStepTransition = () => {
        if (stepTransitioningRef.current) {
            return false;
        }

        stepTransitioningRef.current = true;
        setIsStepTransitioning(true);

        return true;
    };
    const endStepTransition = () => {
        stepTransitioningRef.current = false;
        setIsStepTransitioning(false);
    };

    useEffect(() => {
        let isActive = true;

        const restoreDraft = async () => {
            setDraftRestoreStatus('loading');

            try {
                const serverDraft = await getOnboardingWardDraft();

                if (!isActive) {
                    return;
                }

                if (serverDraft?.ward?.wardId) {
                    const restoredDraftState = readServerOnboardingWardDraftPayload(serverDraft.draftPayload, onboardingDraftLabels);

                    draftWardIdRef.current = serverDraft.ward.wardId;
                    setDraftWardId(serverDraft.ward.wardId);
                    setDraftCreationStatus('created');

                    if (restoredDraftState) {
                        setDraft(
                            shouldResetStepOnRestoreRef.current
                                ? {
                                      ...restoredDraftState.draft,
                                      currentStep: 1,
                                  }
                                : restoredDraftState.draft,
                        );
                        setSelectedTeamId(restoredDraftState.selectedTeamId);
                        setSortModeState(restoredDraftState.sortMode);
                    } else {
                        setDraft((prev) => ({
                            ...prev,
                            hospitalName: serverDraft.ward.hospitalName ?? prev.hospitalName,
                            hospitalId: serverDraft.ward.hospitalId ?? prev.hospitalId,
                            wardName: serverDraft.ward.name ?? prev.wardName,
                        }));
                    }
                }

                setDraftRestoreStatus('ready');
            } catch (error) {
                Sentry.captureException(error, {
                    tags: {feature: 'onboarding-ward-create'},
                    extra: {phase: 'restore-draft'},
                });

                if (isActive) {
                    setDraftRestoreStatus('error');
                }
            }
        };

        void restoreDraft();

        return () => {
            isActive = false;
        };
    }, [draftRestoreAttempt, getOnboardingWardDraft]);

    useEffect(() => {
        if (!selectedTeamId && draft.teams[0]) {
            setSelectedTeamId(draft.teams[0].id);
        }
    }, [draft.teams, selectedTeamId]);

    const enqueueDraftSave = useCallback((save: () => Promise<TDraftSaveResult>) => {
        const nextSave = draftSaveChainRef.current.catch(() => undefined).then(save);

        draftSaveChainRef.current = nextSave.catch(() => undefined);

        return nextSave;
    }, []);
    const saveDraftSnapshot = useCallback(
        ({
            showErrorToast = false,
            draftOverride,
            isAutosave = false,
            suppressNextAutosave = false,
        }: {
            showErrorToast?: boolean;
            draftOverride?: TOnboardingWardDraft;
            isAutosave?: boolean;
            suppressNextAutosave?: boolean;
        } = {}) => {
            if (options.requireDraftRestore && draftRestoreStatus !== 'ready') {
                return Promise.resolve<TDraftSaveResult>({success: false});
            }

            if (submissionStatus === 'success' || draftCreationStatus === 'creating') {
                return Promise.resolve<TDraftSaveResult>({success: true});
            }

            const targetDraft = draftOverride ?? draft;
            const identityPayload = buildDraftWardIdentityPayload(targetDraft, fallbackWardName);

            return enqueueDraftSave(async () => {
                const currentDraftWardId = draftWardIdRef.current;

                let firstSaveAttempted = false;

                try {
                    if (isAutosave && stepTransitioningRef.current) {
                        return {success: true};
                    }

                    const draftPayload = buildServerOnboardingWardDraftPayload(targetDraft, currentDraftWardId, selectedTeamId, sortMode);

                    if (currentDraftWardId) {
                        const savedDraft = await saveOnboardingWardDraft(currentDraftWardId, {
                            ...identityPayload,
                            draftPayload,
                        });

                        if (suppressNextAutosave) {
                            skipNextAutosaveRef.current = true;
                        }

                        setDraftCreationStatus('created');

                        return {success: true, response: savedDraft};
                    }

                    if (!draftTouchedRef.current || !hasServerSavableDraftSignal(targetDraft)) {
                        return {success: true};
                    }

                    setDraftCreationStatus('creating');
                    firstSaveAttempted = true;

                    const draftWard = await createOnboardingWardDraft({
                        ...identityPayload,
                        draftPayload,
                    });

                    if (!draftWard?.wardId) {
                        throw new Error('Onboarding draft ward id missing.');
                    }

                    draftWardIdRef.current = draftWard.wardId;
                    setDraftWardId(draftWard.wardId);
                    setDraftCreationStatus('created');
                    trackProductOutcome('ward_first_save_succeeded');

                    return {success: true};
                } catch (error) {
                    if (firstSaveAttempted) {
                        trackProductOutcome('ward_first_save_failed');
                    }

                    Sentry.captureException(error, {
                        tags: {feature: 'onboarding-ward-create'},
                        extra: {step: targetDraft.currentStep, phase: currentDraftWardId ? 'save-draft' : 'create-draft'},
                    });
                    setDraftCreationStatus('error');

                    if (showErrorToast) {
                        toast.error(t('page.onboardingWardCreate.toast.saveDraftError'));
                    }

                    return {success: false};
                }
            });
        },
        [
            createOnboardingWardDraft,
            draft,
            draftCreationStatus,
            draftRestoreStatus,
            enqueueDraftSave,
            fallbackWardName,
            options.requireDraftRestore,
            saveOnboardingWardDraft,
            selectedTeamId,
            sortMode,
            submissionStatus,
            t,
        ],
    );

    useEffect(() => {
        if (
            options.firstSaveOnly ||
            draftRestoreStatus === 'loading' ||
            (options.requireDraftRestore && draftRestoreStatus !== 'ready') ||
            submissionStatus === 'success' ||
            submissionStatus === 'submitting' ||
            isStepTransitioning
        ) {
            return;
        }

        if (skipNextAutosaveRef.current) {
            skipNextAutosaveRef.current = false;

            return;
        }

        if (!draftWardId && (!draftTouchedRef.current || !hasServerSavableDraftSignal(draft))) {
            return;
        }

        const autosaveTimer = window.setTimeout(() => {
            void saveDraftSnapshot({isAutosave: true});
        }, ONBOARDING_DRAFT_AUTOSAVE_DELAY_MS);

        return () => window.clearTimeout(autosaveTimer);
    }, [
        draft,
        draftRestoreStatus,
        draftWardId,
        isStepTransitioning,
        options.firstSaveOnly,
        options.requireDraftRestore,
        saveDraftSnapshot,
        submissionStatus,
    ]);

    const selectedTeamExists = draft.teams.some((team) => team.id === selectedTeamId);
    const activeTeamId = selectedTeamExists ? selectedTeamId : (draft.teams[0]?.id ?? '');
    const draftForCompletion = removeEmptyTeamsForCompletion(draft);
    const currentStepValidation = getStepValidation(draft.currentStep === MAX_STEP ? draftForCompletion : draft);
    const completionValidationIssues = getCompletionValidationIssues(draftForCompletion);
    const setSortMode = (nextSortMode: TSortMode) => {
        markDraftTouched();
        setSortModeState(nextSortMode);
    };
    const ensureDraftWard = async () => {
        if (draftWardId) {
            const saveResult = await saveDraftSnapshot({showErrorToast: true});

            return saveResult.success;
        }

        if (draftCreationStatus === 'creating') {
            return false;
        }

        markDraftTouched();

        const saveResult = await saveDraftSnapshot({showErrorToast: !options.firstSaveOnly});

        return saveResult.success;
    };
    const applyRestoredServerDraft = (serverDraft: TOnboardingWardDraftResponse, fallbackDraft: TOnboardingWardDraft) => {
        draftWardIdRef.current = serverDraft.ward.wardId;
        setDraftWardId(serverDraft.ward.wardId);
        setDraftCreationStatus('created');

        const restoredDraftState = readServerOnboardingWardDraftPayload(serverDraft.draftPayload, onboardingDraftLabels);

        if (!restoredDraftState) {
            setDraft(fallbackDraft);

            return;
        }

        setDraft(restoredDraftState.draft);
        setSelectedTeamId(restoredDraftState.selectedTeamId);
        setSortModeState(restoredDraftState.sortMode);
    };
    const saveAndReloadDraft = async (nextDraft: TOnboardingWardDraft) => {
        const saveResult = await saveDraftSnapshot({
            showErrorToast: true,
            draftOverride: nextDraft,
            suppressNextAutosave: true,
        });

        if (!saveResult.success) {
            return false;
        }

        if (saveResult.response?.ward?.wardId) {
            applyRestoredServerDraft(saveResult.response, nextDraft);

            return true;
        }

        try {
            const serverDraft = await getOnboardingWardDraft();

            if (!serverDraft?.ward?.wardId) {
                throw new Error('Onboarding draft reload returned empty response.');
            }

            applyRestoredServerDraft(serverDraft, nextDraft);

            return true;
        } catch (error) {
            Sentry.captureException(error, {
                tags: {feature: 'onboarding-ward-create'},
                extra: {phase: 'reload-draft-after-save', step: nextDraft.currentStep},
            });
            toast.error(t('page.onboardingWardCreate.toast.reloadDraftError'));

            return false;
        }
    };
    const saveScheduleInputAndGoNext = async () => {
        const inputDraft = getScheduleInputDraft(draft);

        if (
            (draft.scheduleInputState?.initialized && !draft.scheduleInputState.needsImport && !draft.scheduleInputState.replaceOnEntry) ||
            inputDraft.shiftTypes.some((type) => type.importedCode) ||
            getScheduleSourceCodes(inputDraft.shiftTypes).has('OFF')
        ) {
            return saveAndReloadDraft(goNextStepDraft(draft));
        }

        const schedulePreviewTargets = inputDraft.teams.flatMap((team) => {
            const schedules = getTeamSchedules(inputDraft.scheduleInputs?.[team.id]);

            return schedules.flatMap((schedule) => {
                const previewInput = toScheduleInputPreviewRequest(schedule);

                return previewInput ? [{teamId: team.id, previewInput}] : [];
            });
        });

        try {
            const previewResults = await Promise.all(
                schedulePreviewTargets.map(async ({teamId, previewInput}) => ({
                    teamId,
                    schedule: previewInput.schedule,
                    response: await previewOnboardingScheduleInput(previewInput.request),
                })),
            );
            const previewDraft = previewResults.reduce(
                (currentDraft, {teamId, schedule, response}) =>
                    applySchedulePreviewToDraft(currentDraft, teamId, schedule, response, onboardingDraftLabels),
                inputDraft,
            );
            const nextDraft = goNextStepDraft(withScheduleInputUpdate(draft, () => previewDraft));

            return saveAndReloadDraft(nextDraft);
        } catch (error) {
            Sentry.captureException(error, {
                tags: {feature: 'onboarding-ward-create'},
                extra: {phase: 'preview-and-save-schedule-input', step: draft.currentStep},
            });
            toast.error(t('page.onboardingWardCreate.toast.saveScheduleError'));

            return false;
        }
    };
    const goNextStep = async () => {
        if (options.firstSaveOnly && (draft.currentStep !== 1 || draftWardIdRef.current)) {
            return false;
        }

        if (!canGoNext(draft) || !beginStepTransition()) {
            return false;
        }

        try {
            if (draft.currentStep === 1) {
                const isDraftReady = await ensureDraftWard();

                if (!isDraftReady || options.firstSaveOnly) {
                    return;
                }
            }

            if (draft.currentStep === 2) {
                markDraftTouched();

                const nextDraft = goNextStepDraft(draft);
                const saveResult = await saveDraftSnapshot({
                    showErrorToast: true,
                    draftOverride: nextDraft,
                    suppressNextAutosave: true,
                });

                if (saveResult.success) {
                    setDraft(nextDraft);
                }

                return;
            }

            if (draft.currentStep === 3) {
                markDraftTouched();
                await saveScheduleInputAndGoNext();

                return;
            }

            markDraftTouched();

            if (draft.currentStep === 4) {
                const nextDraft = goNextStepDraft(draft);
                const saveResult = await saveDraftSnapshot({
                    showErrorToast: true,
                    draftOverride: nextDraft,
                    suppressNextAutosave: true,
                });

                if (saveResult.success) {
                    setDraft(nextDraft);
                }

                return;
            }

            setDraft((prev) => goNextStepDraft(prev));
        } finally {
            endStepTransition();
        }
    };
    const goPreviousStep = () => {
        markDraftTouched();

        setDraft((prev) => goPreviousStepDraft(prev));
    };
    const updateWardIdentity = (updater: Partial<Pick<TOnboardingWardDraft, 'wardName' | 'hospitalName' | 'hospitalId'>>) => {
        markDraftTouched();
        setDraft((prev) => ({...prev, ...updater}));
    };
    const updateRotationMode = (rotationMode: TOnboardingWardDraft['rotationMode']) => {
        markDraftTouched();
        setDraft((prev) => {
            const next = updateRotationModeDraft(prev, rotationMode, onboardingDraftLabels);

            if (!prev.scheduleInputState) return next;

            const source = updateRotationModeDraft(getScheduleInputDraft(prev), rotationMode, onboardingDraftLabels);

            return {...next, scheduleInputState: {...prev.scheduleInputState, shiftTypes: source.shiftTypes, needsImport: true}};
        });
    };
    const updateTwoShiftNightRecoveryDisplay = (display: NonNullable<TOnboardingWardDraft['twoShiftNightRecoveryDisplay']>) => {
        markDraftTouched();
        setDraft((prev) => {
            const next = updateTwoShiftNightRecoveryDisplayDraft(prev, display, onboardingDraftLabels);
            const source = prev.scheduleInputState
                ? updateTwoShiftNightRecoveryDisplayDraft(getScheduleInputDraft(prev), display, onboardingDraftLabels)
                : null;

            return withOnboardingEdit(
                prev,
                source
                    ? {...next, scheduleInputState: {...prev.scheduleInputState!, shiftTypes: source.shiftTypes, needsImport: true}}
                    : next,
                'constraintsEdited',
            );
        });
    };
    const mergeImportedShiftType = (sourceId: string, targetId: string) => {
        markDraftTouched();
        setDraft((prev) => withOnboardingEdit(prev, mergeImportedShiftTypeDraft(prev, sourceId, targetId), 'shiftTypesEdited'));
    };
    const updateShiftType = (shiftTypeId: string, updater: Parameters<typeof updateShiftTypeDraft>[2]) => {
        markDraftTouched();
        setDraft((prev) => withOnboardingEdit(prev, updateShiftTypeDraft(prev, shiftTypeId, updater), 'shiftTypesEdited'));
    };
    const addShiftType = () => {
        markDraftTouched();
        setDraft((prev) => withOnboardingEdit(prev, addShiftTypeDraft(prev), 'shiftTypesEdited'));
    };
    const deleteShiftType = (shiftTypeId: string) => {
        markDraftTouched();
        setDraft((prev) => withOnboardingEdit(prev, deleteShiftTypeDraft(prev, shiftTypeId), 'shiftTypesEdited'));
    };
    const updateNurse = (nurseId: string, updater: Parameters<typeof updateNurseDraft>[2]) => {
        markDraftTouched();
        setDraft((prev) => {
            const targetNurse = prev.nurses.find((nurse) => nurse.id === nurseId);

            if (!targetNurse) {
                return prev;
            }

            const updated = updateNurseDraft(prev, nurseId, updater);
            const isWorkerToggled =
                typeof updater.isWorker === 'boolean' && targetNurse.isWorker !== updater.isWorker && sortMode === 'manual';

            if (!isWorkerToggled) {
                return withOnboardingEdit(prev, updated, 'possibleShiftsEdited');
            }

            const nextNurse = updated.nurses.find((nurse) => nurse.id === nurseId)!;
            const nextTeamNurses = updated.nurses.filter((nurse) => nurse.teamId === targetNurse.teamId && nurse.id !== nurseId);
            const reorderedTeamNurses = insertAtWorkerBoundary(nextTeamNurses, nextNurse);

            return withOnboardingEdit(
                prev,
                replaceTeamNurses(updated, targetNurse.teamId, enforceWorkerGroupOrder(reorderedTeamNurses)),
                'possibleShiftsEdited',
            );
        });
    };
    const addTeam = () => {
        markDraftTouched();

        if (draft.teams.length >= MAX_ONBOARDING_TEAMS) {
            toast.error(t('page.onboardingWardCreate.toast.maxTeams', {count: MAX_ONBOARDING_TEAMS}));

            return;
        }

        const {draft: nextDraft, addedTeamId} = addTeamDraft(draft, onboardingDraftLabels);

        setDraft(nextDraft);

        if (addedTeamId) {
            const addedTeamName =
                nextDraft.teams.find((team) => team.id === addedTeamId)?.name ?? t('page.onboardingWardCreate.fallback.newTeam');

            setSelectedTeamId(addedTeamId);
            toast.success(t('page.onboardingWardCreate.toast.addTeam', {teamName: addedTeamName}), {position: 'bottom-center'});
        }
    };
    const addNurse = () => {
        markDraftTouched();

        const targetTeamId = activeTeamId || draft.teams[0]?.id;

        if (targetTeamId) {
            const teamNurseCount = draft.nurses.filter((nurse) => nurse.teamId === targetTeamId).length;

            if (teamNurseCount >= MAX_ONBOARDING_NURSES) {
                toast.error(t('page.onboardingWardCreate.toast.maxNursesPerTeam', {count: MAX_ONBOARDING_NURSES}));

                return;
            }

            const targetTeamName =
                draft.teams.find((team) => team.id === targetTeamId)?.name ?? t('page.onboardingWardCreate.fallback.selectedTeam');

            setDraft((prev) => addNurseDraft(prev, targetTeamId, onboardingDraftLabels));
            toast.success(t('page.onboardingWardCreate.toast.addNurseToTeam', {teamName: targetTeamName}), {
                position: 'bottom-center',
            });

            return;
        }

        const {draft: withTeamDraft, addedTeamId} = addTeamDraft(draft, onboardingDraftLabels);

        if (!addedTeamId) {
            toast.error(t('page.onboardingWardCreate.toast.maxTeams', {count: MAX_ONBOARDING_TEAMS}));

            return;
        }

        const addedTeamName =
            withTeamDraft.teams.find((team) => team.id === addedTeamId)?.name ?? t('page.onboardingWardCreate.fallback.newTeam');

        setDraft(addNurseDraft(withTeamDraft, addedTeamId, onboardingDraftLabels));
        setSelectedTeamId(addedTeamId);
        toast.success(t('page.onboardingWardCreate.toast.addTeamAndNurse', {teamName: addedTeamName}), {
            position: 'bottom-center',
        });
    };
    const deleteActiveTeam = () => {
        markDraftTouched();

        if (!activeTeamId) {
            return;
        }

        const deletedTeamNurseCount = draft.nurses.filter((nurse) => nurse.teamId === activeTeamId).length;
        const nextDraft = deleteTeamDraft(draft, activeTeamId);

        setDraft(nextDraft);
        setSelectedTeamId(nextDraft.teams[0]?.id ?? '');

        if (deletedTeamNurseCount > 0) {
            toast.success(t('page.onboardingWardCreate.toast.deleteTeamWithNurses'));
        }
    };
    const deleteNurse = (nurseId: string) => {
        markDraftTouched();

        if (!draft.nurses.some((nurse) => nurse.id === nurseId)) {
            return;
        }

        setDraft((prev) => deleteNurseDraft(prev, nurseId));
        toast.success(t('page.onboardingWardCreate.toast.deleteNurse'));
    };
    const updateTeamName = (teamId: string, teamName: string) => {
        markDraftTouched();
        setDraft((prev) => updateTeamNameDraft(prev, teamId, teamName));
    };
    const updateTeamDivisionName = (teamId: string, divisionNum: number, divisionName: string | null) => {
        markDraftTouched();
        setDraft((prev) => updateTeamDivisionNameDraft(prev, teamId, divisionNum, divisionName));
    };
    const addDivisionAfterNurse = (nurseId: string, orderedNurseIds?: string[]) => {
        markDraftTouched();

        const targetNurse = draft.nurses.find((nurse) => nurse.id === nurseId);

        if (!targetNurse) {
            return;
        }

        setDraft((prev) => addDivisionAfterNurseDraft(prev, targetNurse.teamId, nurseId, orderedNurseIds));
    };
    const deleteDivision = (teamId: string, divisionNum: number, orderedNurseIds?: string[]) => {
        markDraftTouched();
        setDraft((prev) => deleteDivisionDraft(prev, teamId, divisionNum, orderedNurseIds));
    };
    const updateScheduleInput = (teamId: string, schedule: TOnboardingTeamScheduleDraft) => {
        markDraftTouched();
        setDraft((prev) =>
            withScheduleInputUpdate(prev, (source) => applyScheduleInputDraft(source, teamId, schedule, onboardingDraftLabels)),
        );
    };
    const addScheduleDivisionAfterRow = (teamId: string, schedule: TOnboardingTeamScheduleDraft, rowId: string) => {
        markDraftTouched();
        setDraft((prev) => withScheduleInputUpdate(prev, (source) => addScheduleDivisionAfterRowDraft(source, teamId, schedule, rowId)));
    };
    const deleteScheduleDivision = (teamId: string, schedule: TOnboardingTeamScheduleDraft, divisionNum: number) => {
        markDraftTouched();
        setDraft((prev) => withScheduleInputUpdate(prev, (source) => deleteScheduleDivisionDraft(source, teamId, schedule, divisionNum)));
    };
    const toggleConstraintCandidate = (constraintId: string, selected: boolean) => {
        markDraftTouched();
        setDraft((prev) => withOnboardingEdit(prev, updateConstraintCandidateDraft(prev, constraintId, {selected}), 'constraintsEdited'));
    };
    const updateConstraintCandidateSeverity = (constraintId: string, severity: TOnboardingConstraintDraft['severity']) => {
        markDraftTouched();
        setDraft((prev) => withOnboardingEdit(prev, updateConstraintCandidateDraft(prev, constraintId, {severity}), 'constraintsEdited'));
    };
    const updateConstraintCandidateCount = (constraintId: string, count: number) => {
        markDraftTouched();
        setDraft((prev) => {
            const constraint = prev.constraintCandidates.find((candidate) => candidate.id === constraintId);

            if (!constraint) {
                return prev;
            }

            return withOnboardingEdit(
                prev,
                updateConstraintCandidateDraft(prev, constraintId, {params: updateConstraintParamsCount(constraint, count)}),
                'constraintsEdited',
            );
        });
    };
    const updateConstraintCandidateStaffingCount = (constraintId: string, staffingIndex: number, count: number) => {
        markDraftTouched();
        setDraft((prev) => {
            const constraint = prev.constraintCandidates.find((candidate) => candidate.id === constraintId);

            if (!constraint) {
                return prev;
            }

            return withOnboardingEdit(
                prev,
                updateConstraintCandidateDraft(prev, constraintId, {
                    params: updateConstraintParamsStaffingCount(constraint, staffingIndex, count),
                }),
                'constraintsEdited',
            );
        });
    };
    const handleNurseDragEnd = ({destination, source}: DropResult) => {
        markDraftTouched();

        if (!destination) {
            return;
        }

        if (source.droppableId === destination.droppableId && source.index === destination.index) {
            return;
        }

        const sourceDrop = parseDivisionDroppableId(source.droppableId);
        const destinationDrop = parseDivisionDroppableId(destination.droppableId);
        const destinationDivisionNum = destinationDrop.divisionNum;

        if (!sourceDrop.teamId || sourceDrop.teamId !== destinationDrop.teamId || destinationDivisionNum == null) {
            return;
        }

        const teamId = sourceDrop.teamId;

        setDraft((prev) => {
            const teamNurses = prev.nurses.filter((nurse) => nurse.teamId === teamId);

            if (teamNurses.length === 0) {
                return prev;
            }

            const displayedTeamNurses = sortNursesByMode(teamNurses, sortMode, i18n.resolvedLanguage ?? i18n.language);
            const sourceDivisionNurses = displayedTeamNurses.filter((nurse) => (nurse.divisionNum ?? 1) === (sourceDrop.divisionNum ?? 1));
            const destinationDivisionNurses = displayedTeamNurses.filter((nurse) => (nurse.divisionNum ?? 1) === destinationDivisionNum);
            const sourceNurse = sourceDivisionNurses[source.index];

            if (!sourceNurse) {
                return prev;
            }

            const onCount = displayedTeamNurses.filter((nurse) => nurse.isWorker).length;
            const lastIndex = displayedTeamNurses.length - 1;
            const globalSourceIndex = displayedTeamNurses.findIndex((nurse) => nurse.id === sourceNurse.id);
            const destinationReferenceNurse = destinationDivisionNurses[destination.index];
            const destinationFallbackIndex =
                destinationDivisionNurses.length > 0
                    ? displayedTeamNurses.findIndex(
                          (nurse) => nurse.id === destinationDivisionNurses[destinationDivisionNurses.length - 1]?.id,
                      ) + 1
                    : displayedTeamNurses.findIndex((nurse) => (nurse.divisionNum ?? 1) > destinationDivisionNum);
            const globalDestinationIndex = destinationReferenceNurse
                ? displayedTeamNurses.findIndex((nurse) => nurse.id === destinationReferenceNurse.id)
                : destinationFallbackIndex === -1
                  ? displayedTeamNurses.length
                  : destinationFallbackIndex;
            const destinationIndex = Math.max(0, Math.min(globalDestinationIndex, lastIndex));

            if (sortMode === 'manual') {
                const crossesWorkerBoundary = sourceNurse.isWorker ? globalDestinationIndex >= onCount : globalDestinationIndex < onCount;

                if (crossesWorkerBoundary) {
                    return prev;
                }
            }

            if (destinationIndex === globalSourceIndex && sourceDrop.divisionNum === destinationDrop.divisionNum) {
                return prev;
            }

            const movedWithDivision = {...sourceNurse, divisionNum: destinationDivisionNum};
            const withoutMovedNurses = displayedTeamNurses.filter((nurse) => nurse.id !== sourceNurse.id);
            const adjustedDestinationIndex =
                globalSourceIndex >= 0 && globalSourceIndex < globalDestinationIndex
                    ? Math.max(0, globalDestinationIndex - 1)
                    : globalDestinationIndex;
            const reorderedTeamNurses = [...withoutMovedNurses];

            reorderedTeamNurses.splice(Math.max(0, Math.min(adjustedDestinationIndex, reorderedTeamNurses.length)), 0, movedWithDivision);

            return replaceTeamNurses(
                prev,
                teamId,
                sortMode === 'manual' ? reorderedTeamNurses : enforceWorkerGroupOrder(reorderedTeamNurses),
            );
        });

        if (sortMode !== 'manual') {
            setSortModeState('manual');
        }
    };
    const handleShiftTypeDragEnd = ({destination, source}: DropResult) => {
        if (!destination || source.index === destination.index || source.droppableId !== destination.droppableId) {
            return;
        }

        markDraftTouched();
        setDraft((prev) => withOnboardingEdit(prev, reorderShiftTypes(prev, {destination, source}), 'shiftTypesEdited'));
    };
    const cancelPhotoAppend = () => {
        photoBatchRef.current?.resolveConflict?.(null);
        setPendingPhotoAppend(null);
    };
    const clearUploadFeedback = () => {
        const session = photoBatchRef.current;

        photoBatchRef.current = null;
        session?.resolveConflict?.(null);
        setPhotoBatch(null);
        setPendingPhotoAppend(null);
        setUploadStatus('idle');
        setUploadError(null);
    };
    const resetScheduleMonth = async (teamId: string, target: {year: number; month: number}) => {
        const current = latestDraftRef.current;
        const nextDraft = resetOnboardingScheduleMonth(current, teamId, target, onboardingDraftLabels);

        if (nextDraft === current) return true;

        if (!beginStepTransition()) return false;

        markDraftTouched();

        try {
            const saved = await saveDraftSnapshot({draftOverride: nextDraft, suppressNextAutosave: true});

            if (saved.success) setDraft(nextDraft);

            return saved.success;
        } finally {
            endStepTransition();
        }
    };
    const replaceScheduleCode = (teamId: string, target: {year: number; month: number}, code: string, replacement: string) => {
        markDraftTouched();
        setDraft((current) => replaceOnboardingScheduleCode(current, teamId, target, code, replacement, onboardingDraftLabels));
    };
    const resolvePhotoAppend = (usePhoto: boolean) => {
        if (!pendingPhotoAppend) return false;

        if (photoBatchRef.current?.resolveConflict) {
            photoBatchRef.current.resolveConflict(usePhoto);
            setPendingPhotoAppend(null);

            return false;
        }

        const {teamId, input, conflicts} = pendingPhotoAppend;
        const result = prepareOnboardingPhotoAppend(latestDraftRef.current, teamId, input, onboardingDraftLabels);

        if (result.status !== 'ready' || JSON.stringify(result.conflicts) !== JSON.stringify(conflicts)) {
            setPendingPhotoAppend(null);
            setUploadError(t('page.onboardingWardCreate.upload.parseFailed'));
            setUploadStatus('error');

            return false;
        }

        markDraftTouched();
        setDraft(withOnboardingImport(usePhoto ? result.usePhoto : result.draft, 'PHOTO'));
        setPendingPhotoAppend(null);
        setUploadStatus('success');

        return true;
    };
    const getUploadError = (error: unknown) =>
        error instanceof Error && 'serverCode' in error && error.serverCode === 'ONBOARDING_IMAGE_TIMEOUT'
            ? t('page.onboardingWardCreate.scheduleEntry.analysisTimeout')
            : getOnboardingUploadFailureMessage(error, {
                  defaultMessage: t('page.onboardingWardCreate.upload.parseFailed'),
                  networkMessage: t('page.onboardingWardCreate.upload.networkFailed'),
              });
    const readOnboardingFile = async (file: File, originalName: string, archiveId: string, options?: TOnboardingWardParseOptions) =>
        buildOnboardingParseDraftInjection(await FileAPI.parseOnboardingWardExcel(file, options, archiveId), originalName, options, {
            failedSheet: (sheetName) => t('page.onboardingWardCreate.upload.failedSheet', {sheetName}),
            failedRow: (rowLabel) => t('page.onboardingWardCreate.upload.failedRow', {rowLabel}),
        });
    const applyUploadedFile = async (
        file: File,
        options?: TOnboardingWardParseOptions,
        replacingFile = false,
        appendTeamId?: string,
    ): Promise<boolean> => {
        markDraftTouched();

        const image = isOnboardingImageFile(file.name);
        const isAppendingPhoto = appendTeamId !== undefined;

        if (!isSupportedOnboardingUploadFile(file.name) || (isAppendingPhoto && !image)) {
            setUploadStatus('error');
            setUploadError(
                t(
                    isAppendingPhoto
                        ? 'page.onboardingWardCreate.scheduleEntry.appendPhotoFormat'
                        : 'page.onboardingWardCreate.upload.unsupportedFile',
                ),
            );

            return false;
        }

        setUploadStatus('uploading');
        setUploadError(null);

        let serverImportFormat: 'PHOTO' | 'EXCEL' | undefined;

        try {
            const targetYear = options?.targetYear;
            const targetMonth = options?.targetMonth;
            const appendTarget =
                appendTeamId && targetYear && targetMonth ? {teamId: appendTeamId, year: targetYear, month: targetMonth} : null;

            if (isAppendingPhoto && !appendTarget) throw new Error(t('page.onboardingWardCreate.scheduleEntry.appendAmbiguous'));

            const archiveFile =
                image && requiresSmallerArchivePhoto(file)
                    ? await prepareOnboardingPhoto(file, t('page.onboardingWardCreate.upload.parseFailed'))
                    : file;
            const archiveId = await FileAPI.archiveOnboardingRoster(archiveFile);
            const fileForParsing = image
                ? await prepareOnboardingPhoto(archiveFile, t('page.onboardingWardCreate.upload.parseFailed'))
                : await normalizeOnboardingScheduleFile(file);
            const scheduleTemplate = image ? [] : await parseScheduleTemplateSafely(fileForParsing, options);

            if (targetYear && targetMonth && scheduleTemplate.length > 0) {
                const schedule = scheduleTemplate.map(({teamName, rows}) => ({
                    teamName,
                    rows: rows.map(({name, shifts, divisionNum, divisionName}) => ({name, shifts, divisionNum, divisionName})),
                }));

                await FileAPI.recordBrowserExcelImport(file, targetYear, targetMonth, archiveId, schedule);

                let nextActiveTeamId: string | null = null;

                setDraft((prev) =>
                    withScheduleInputUpdate(
                        prev,
                        (source) => {
                            const result = applyUploadedScheduleTemplateDraft(
                                {...source, shiftTypes: getShiftTypesForNewUpload(source.shiftTypes)},
                                {
                                    fileName: file.name,
                                    year: targetYear,
                                    month: targetMonth,
                                    teamSchedules: scheduleTemplate,
                                },
                                onboardingDraftLabels,
                            );

                            nextActiveTeamId = result.activeTeamId;

                            return withOnboardingImport({...result.draft, importWarnings: []}, 'EXCEL');
                        },
                        {replace: true},
                    ),
                );

                if (nextActiveTeamId) {
                    setSelectedTeamId(nextActiveTeamId);
                }

                setUploadStatus('success');
                toast.success(t('page.onboardingWardCreate.toast.uploadApplied'));

                return true;
            }

            serverImportFormat = image ? 'PHOTO' : 'EXCEL';
            captureRosterImportEvent('roster_import_requested', serverImportFormat);

            const {parsedWardData, warnings} = await readOnboardingFile(fileForParsing, file.name, archiveId, options);

            if (appendTarget) {
                const {teamId, year, month} = appendTarget;
                const input: TPhotoAppendInput = {
                    year,
                    month,
                    fileName: file.name,
                    teamSchedules: buildUploadedTeamSchedulesFromParsedWardData(parsedWardData, getScheduleMonthKey(year, month)),
                    shiftTypes: parsedWardData.shiftTypes,
                    importedCodes: parsedWardData.importedCodes,
                };
                const result = prepareOnboardingPhotoAppend(latestDraftRef.current, teamId, input, onboardingDraftLabels);

                if (result.status !== 'ready') {
                    throw new Error(
                        t(
                            result.status === 'ambiguous'
                                ? 'page.onboardingWardCreate.scheduleEntry.appendAmbiguous'
                                : 'page.onboardingWardCreate.scheduleEntry.appendInvalid',
                        ),
                    );
                }

                captureRosterImportEvent('roster_import_draft_ready', serverImportFormat);
                setUploadStatus('success');

                if (result.conflicts.length) {
                    setPendingPhotoAppend({teamId, input, conflicts: result.conflicts});

                    return false;
                }

                setDraft(withOnboardingImport(result.draft, 'PHOTO'));

                return true;
            }

            const monthlySchedules = scheduleTemplate.length > 0 ? [] : buildUploadedMonthlySchedulesFromParsedWardData(parsedWardData);
            const detectedMonth =
                monthlySchedules.length > 1 || (targetYear && targetMonth) ? monthlySchedules[monthlySchedules.length - 1] : undefined;
            const teamSchedules =
                scheduleTemplate.length > 0
                    ? scheduleTemplate
                    : (detectedMonth?.teamSchedules ?? buildUploadedTeamSchedulesFromParsedWardData(parsedWardData));
            const year = detectedMonth?.year ?? targetYear;
            const month = detectedMonth?.month ?? targetMonth;

            if (replacingFile && !teamSchedules.length) {
                throw new Error(t('page.onboardingWardCreate.upload.parseFailed'));
            }

            let nextActiveTeamId: string | null = null;

            setDraft((prev) =>
                withScheduleInputUpdate(
                    prev,
                    (source) => {
                        const parsedDraft = applyParsedWardData(
                            {...source, importWarnings: [...new Set(warnings)]},
                            source.assistedRules ? {...parsedWardData, wardName: undefined, hospitalName: undefined} : parsedWardData,
                            onboardingDraftLabels,
                        );

                        if (!year || !month || teamSchedules.length === 0) {
                            return parsedDraft;
                        }

                        const result = applyUploadedScheduleTemplateDraft(
                            parsedDraft,
                            {
                                fileName: file.name,
                                year,
                                month,
                                teamSchedules,
                                monthlySchedules,
                            },
                            onboardingDraftLabels,
                        );

                        nextActiveTeamId = result.activeTeamId;

                        return withOnboardingImport(result.draft, image ? 'PHOTO' : 'EXCEL');
                    },
                    {replace: true},
                ),
            );

            if (nextActiveTeamId) {
                setSelectedTeamId(nextActiveTeamId);
            }

            setUploadStatus(warnings.length > 0 ? 'warning' : 'success');
            toast.success(t(image ? 'page.onboardingWardCreate.upload.reviewImage' : 'page.onboardingWardCreate.toast.uploadApplied'));
            captureRosterImportEvent('roster_import_draft_ready', serverImportFormat);

            return Boolean(year && month && teamSchedules.length);
        } catch (error) {
            if (serverImportFormat) captureRosterImportEvent('roster_import_failed', serverImportFormat);

            setUploadStatus('error');
            setUploadError(getUploadError(error));

            return false;
        }
    };
    const runPhotoBatch = async (session: TPhotoBatch, pages: readonly TPhotoPage[]) => {
        if (session.busy || !pages.length) return false;

        session.busy = true;
        session.failedPages = [];
        setUploadStatus('uploading');
        setUploadError(null);

        const failures: TOnboardingPhotoBatchProgress['failures'] = [];
        const progress = (index: number) => ({
            current: session.total - pages.length + index + 1,
            total: session.total,
            fileName: pages[index]!.file.name,
            applied: session.applied,
            failures: [...failures],
        });

        for (const [index, page] of pages.entries()) {
            setPhotoBatch(progress(index));

            let requested = false;

            try {
                if (!page.parsed) {
                    const archiveFile = requiresSmallerArchivePhoto(page.file)
                        ? await prepareOnboardingPhoto(page.file, t('page.onboardingWardCreate.upload.parseFailed'))
                        : page.file;

                    if (photoBatchRef.current !== session) return false;

                    page.archiveId ??= await FileAPI.archiveOnboardingRoster(archiveFile);

                    if (photoBatchRef.current !== session) return false;

                    const file = await prepareOnboardingPhoto(archiveFile, t('page.onboardingWardCreate.upload.parseFailed'));

                    if (photoBatchRef.current !== session) return false;

                    captureRosterImportEvent('roster_import_requested', 'PHOTO');
                    requested = true;
                    page.parsed = await readOnboardingFile(file, page.file.name, page.archiveId, {
                        targetYear: session.year,
                        targetMonth: session.month,
                    });
                }

                const choices = new Map<string, boolean>();
                const resolveConflict = (pending: TPendingPhotoAppend) => {
                    if (photoBatchRef.current !== session) return Promise.resolve(null);

                    const key = JSON.stringify([pending.teamId, pending.conflicts]);
                    const previous = choices.get(key);

                    if (previous !== undefined) return Promise.resolve(previous);

                    return new Promise<boolean | null>((resolve) => {
                        session.resolveConflict = (choice) => {
                            session.resolveConflict = undefined;

                            if (choice !== null) choices.set(key, choice);

                            resolve(choice);
                        };
                        setPendingPhotoAppend(pending);
                    });
                };

                // While a decision is open, the draft may be restored or edited. Reapply to the latest draft.
                while (photoBatchRef.current === session) {
                    const current = latestDraftRef.current;
                    const result = await applyPhotoBatchPage(
                        current,
                        page.parsed,
                        {
                            year: session.year,
                            month: session.month,
                            fileName: page.file.name,
                            initialize: !session.applied && !session.appendTeamId,
                            hasUnidentifiedTeam: session.hasUnidentifiedTeam,
                            appendTeamId: session.appendTeamId,
                        },
                        onboardingDraftLabels,
                        resolveConflict,
                    );

                    if (photoBatchRef.current !== session) return false;

                    if (result.status !== 'ready') {
                        if (result.status === 'cancelled') {
                            if (requested) captureRosterImportEvent('roster_import_draft_ready', 'PHOTO');

                            requested = false;
                            throw new Error(t('page.onboardingWardCreate.scheduleEntry.photoBatchSkipped'));
                        }

                        page.parsed = undefined;

                        if (result.status === 'teamLimit') {
                            throw new Error(t('page.onboardingWardCreate.toast.maxTeams', {count: MAX_ONBOARDING_TEAMS}));
                        }

                        throw new Error(
                            t(
                                result.status === 'ambiguous'
                                    ? 'page.onboardingWardCreate.scheduleEntry.appendAmbiguous'
                                    : 'page.onboardingWardCreate.scheduleEntry.appendInvalid',
                            ),
                        );
                    }

                    if (latestDraftRef.current !== current) continue;

                    const nurseIds = [
                        ...session.existingNurseIds,
                        ...session.pages.flatMap((sourcePage) => (sourcePage === page ? result.nurseIds : (sourcePage.nurseIds ?? []))),
                    ];
                    const next = withOnboardingImport(orderPhotoBatchDraft(result.draft, nurseIds, session.year, session.month), 'PHOTO');

                    page.nurseIds = result.nurseIds;

                    latestDraftRef.current = next;
                    markDraftTouched();
                    setDraft(next);

                    if (result.activeTeamId) {
                        session.hasUnidentifiedTeam = result.hasUnidentifiedTeam;
                        setSelectedTeamId(result.activeTeamId);
                    }

                    session.applied += 1;

                    if (requested) captureRosterImportEvent('roster_import_draft_ready', 'PHOTO');

                    break;
                }
            } catch (error) {
                if (photoBatchRef.current !== session) return false;

                if (requested) captureRosterImportEvent('roster_import_failed', 'PHOTO');

                failures.push({fileName: page.file.name, message: getUploadError(error)});
                session.failedPages.push(page);
            }

            if (photoBatchRef.current !== session) return false;
        }

        session.busy = false;

        if (failures.length) {
            setPhotoBatch(progress(pages.length - 1));
            setUploadError(failures[0]!.message);
            setUploadStatus('error');

            return false;
        }

        photoBatchRef.current = null;
        setPhotoBatch(null);
        setUploadStatus(latestDraftRef.current.importWarnings?.length ? 'warning' : 'success');

        return true;
    };
    const applyUploadedFiles = async (
        files: readonly File[],
        options?: TOnboardingWardParseOptions,
        replacingFile = false,
        appendTeamId?: string,
    ): Promise<boolean> => {
        if (!files.length || photoBatchRef.current?.busy) return false;

        clearUploadFeedback();

        if (files.length === 1) return applyUploadedFile(files[0]!, options, replacingFile, appendTeamId);

        if (files.some((file) => !isOnboardingImageFile(file.name))) {
            setUploadStatus('error');
            setUploadError(t('page.onboardingWardCreate.scheduleEntry.photoBatchFormat'));

            return false;
        }

        const year = options?.targetYear;
        const month = options?.targetMonth;

        if (!year || !month || !Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
            setUploadStatus('error');
            setUploadError(t('page.onboardingWardCreate.scheduleEntry.appendInvalid'));

            return false;
        }

        const pages = files.map((file) => ({file}));
        const session: TPhotoBatch = {
            total: files.length,
            pages,
            existingNurseIds: appendTeamId ? latestDraftRef.current.nurses.map((nurse) => nurse.id) : [],
            year,
            month,
            appendTeamId,
            applied: 0,
            busy: false,
            failedPages: [],
        };

        photoBatchRef.current = session;

        return runPhotoBatch(session, pages);
    };
    const retryPhotoBatch = () => {
        const session = photoBatchRef.current;

        return session ? runPhotoBatch(session, session.failedPages) : Promise.resolve(false);
    };
    const complete = async () => {
        if (submissionStatus === 'submitting' || (options.requireDraftRestore && draftRestoreStatus !== 'ready')) {
            return;
        }

        const nextDraft = removeEmptyTeamsForCompletion(draft);

        if (nextDraft !== draft) {
            setDraft(nextDraft);

            if (!nextDraft.teams.some((team) => team.id === activeTeamId)) {
                setSelectedTeamId(nextDraft.teams[0]?.id ?? '');
            }
        }

        if (!canComplete(nextDraft)) {
            return;
        }

        setCreatedWard(null);
        setSubmissionStatus('submitting');

        try {
            const submission = options.assisted
                ? {
                      ward: await options.assisted.complete(
                          buildCreateWardPayload(nextDraft, fallbackWardName),
                          buildAssistedRules(nextDraft),
                      ),
                  }
                : await onboardingWardCreateExecutor(nextDraft);

            setCreatedWard(submission.ward ?? null);
            setSubmissionStatus('success');
            toast.success(t('page.onboardingWardCreate.toast.completeSuccess'));
        } catch (error) {
            Sentry.captureException(error, {
                tags: {feature: 'onboarding-ward-create'},
                extra: {step: draft.currentStep},
            });
            setSubmissionStatus('error');

            const submissionError = getOnboardingSubmissionError(error, nextDraft, t);

            if (submissionError.step) {
                setDraft((current) => ({...current, currentStep: submissionError.step!}));
            }

            if (submissionError.teamId) setSelectedTeamId(submissionError.teamId);

            if (submissionError.toastId) toast.error(submissionError.message, {id: submissionError.toastId});
            else toast.error(submissionError.message);
        }
    };
    const skipOrComplete = async () => {
        if (draft.currentStep === MAX_STEP) {
            void complete();

            return;
        }

        if (draft.currentStep === 3 && !draft.uploadedFileName && !hasScheduleInputDraft(draft)) {
            if (!beginStepTransition()) {
                return;
            }

            markDraftTouched();

            try {
                const nextDraft = goNextStepDraft(prepareManualEntryDraft(draft, onboardingDraftLabels));

                await saveAndReloadDraft(nextDraft);
            } finally {
                endStepTransition();
            }

            return;
        }

        await goNextStep();
    };

    return {
        updateAssistedRules: (update: (rules: TAssistedRules) => TAssistedRules) => {
            markDraftTouched();
            setDraft((current) => (current.assistedRules ? {...current, assistedRules: update(current.assistedRules)} : current));
        },
        draft,
        activeTeamId,
        setSelectedTeamId,
        sortMode,
        setSortMode,
        goNextStep,
        goPreviousStep,
        updateWardIdentity,
        updateRotationMode,
        updateTwoShiftNightRecoveryDisplay,
        skipOrComplete,
        addShiftType,
        updateShiftType,
        mergeImportedShiftType,
        deleteShiftType,
        addTeam,
        addNurse,
        deleteActiveTeam,
        deleteNurse,
        updateNurse,
        updateTeamName,
        updateTeamDivisionName,
        addDivisionAfterNurse,
        deleteDivision,
        updateScheduleInput,
        addScheduleDivisionAfterRow,
        deleteScheduleDivision,
        toggleConstraintCandidate,
        updateConstraintCandidateSeverity,
        updateConstraintCandidateCount,
        updateConstraintCandidateStaffingCount,
        handleNurseDragEnd,
        handleShiftTypeDragEnd,
        applyUploadedFile,
        applyUploadedFiles,
        photoBatch,
        retryPhotoBatch,
        cancelPhotoAppend,
        clearUploadFeedback,
        resetScheduleMonth,
        replaceScheduleCode,
        pendingPhotoAppend,
        resolvePhotoAppend,
        uploadStatus,
        uploadError,
        uploadWarnings: draft.importWarnings ?? [],
        draftCreationStatus,
        draftRestoreStatus,
        retryDraftRestore: () => setDraftRestoreAttempt((attempt) => attempt + 1),
        createdWard,
        complete,
        isStepTransitioning,
        canAddTeam: draft.teams.length < MAX_ONBOARDING_TEAMS,
        hasScheduleInput: hasScheduleInputDraft(draft),
        submissionStatus,
        currentStepValidation,
        completionValidationIssues,
        canGoPrev: canGoPrev(draft),
        canGoNext: canGoNext(draft),
        canComplete: canComplete(draftForCompletion),
    };
}

export default useOnboardingWardWizard;
