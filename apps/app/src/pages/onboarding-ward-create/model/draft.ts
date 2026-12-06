import {type TCreateWardDTO, type TOnboardingSignals, type TShiftConstraintSeverity} from '@dutying/api/ward';
import {type DropResult} from '@hello-pangea/dnd';
import {getDefaultDivisionName, getDivisionCustomName} from '@/shared/lib/division-label';
import {getNextNewNurseNumber} from '@/shared/lib/new-nurse-name';
import type {TAssistedRules} from './intake';
import {
    isValidOnboardingNurseName,
    NURSE_NAME_MAX_LENGTH,
    normalizeRosterNurseNameForRequest as normalizeNurseNameForRequest,
} from '@/shared/lib/nurse-name';
import {
    getDefaultTimeRangeForRotation,
    getRequiredRotationClassificationCounts,
    isRequiredRotationClassificationSatisfied,
    getSelectableRotationSystemsForClassification,
} from '@/shared/lib/shift-rotation-selection';
import {
    getShiftShortNameValueKey,
    hasInvalidShiftShortNameEntryKey,
    hasInvalidShiftShortNameLengthInput,
} from '@/shared/lib/shift-short-name';
import {HOSPITAL_NAME_MAX_LENGTH, isValidWardIdentityName, WARD_NAME_MAX_LENGTH} from '@/shared/lib/ward-name';
import {normalizeOnboardingDivisions, shiftOnboardingDivisionTargets} from './divisions';
import {applyRosterAvailability} from './nurse-availability';
import {createScheduleShiftTypeResolver, findConfiguredShiftTypeForSource} from './schedule-shift-reference';
import {
    getAutomaticPreviousScheduleShiftMapping,
    getPreviousScheduleRotationModeCorrection,
    isAmbiguousPreviousScheduleTwoShiftCode,
    isUniqueAutomaticPreviousScheduleShiftMapping,
    isOnboardingShiftMappingResolved,
    normalizePreviousScheduleShiftCode,
    type TOnboardingShiftMappingRecommendation,
    type TOnboardingShiftMappingStatus,
} from './shift-type-mapping';

export {normalizeNurseNameForRequest};

export type TOnboardingStep = 1 | 2 | 3 | 4 | 5;
export type TOnboardingRotationMode = 'THREE' | 'TWO' | 'MIXED';
export type TTwoShiftNightRecoveryDisplay = 'NIGHT_CONTINUATION' | 'OFF';

export type TOnboardingWardShiftType = TCreateWardDTO['wardShiftTypes'][number] & {
    id: string;
    source?: 'schedule-input';
    importedCode?: string;
    shortNameAliases?: string[];
    protectedByPreviousSchedule?: boolean;
    autoSeeded?: boolean;
    isColorCustomized?: boolean;
    mappingStatus?: TOnboardingShiftMappingStatus;
    mappingRecommendation?: TOnboardingShiftMappingRecommendation;
};

export type TOnboardingTeamDraft = {
    id: string;
    name: string;
    divisions?: TOnboardingTeamDivisionDraft[];
};

export type TOnboardingTeamDivisionDraft = {
    divisionNum: number;
    name: string;
};

export type TOnboardingNurseDraft = {
    id: string;
    teamId: string;
    divisionNum?: number;
    name: string;
    memo: string;
    isPreceptor: boolean;
    isPreceptee: boolean;
    isWorker: boolean;
    employmentDate: string;
    possibleShiftTypeIds: string[];
    /** Stable across preview IDs. Null marks an inferred choice, older drafts omit the field. */
    workShiftOverride?: {observed: string[] | null; selected: string[]} | null;
    initialShifts: {
        date: string;
        shiftShortName: string;
    }[];
};

export type TOnboardingScheduleRowDraft = {
    id: string;
    nurseId: string | null;
    divisionNum?: number;
    name: string;
    shifts: Record<string, string>;
};

export type TOnboardingTeamScheduleDraft = {
    year: number;
    month: number;
    rows: TOnboardingScheduleRowDraft[];
};

export type TOnboardingTeamScheduleInputDraft = Record<string, TOnboardingTeamScheduleDraft | undefined>;

export type TOnboardingUploadedScheduleRow = {
    name: string;
    shifts: Record<string, string>;
    // 근무표에 조가 적혀 있으면 그 조를 그대로 살린다. 서식 업로드는 조가 없어 비어 온다.
    divisionNum?: number;
    divisionName?: string;
    nurseSettings?: Partial<Pick<TOnboardingNurseDraft, 'memo' | 'isWorker' | 'employmentDate' | 'isPreceptor' | 'isPreceptee'>> & {
        possibleShiftShortNames?: string[];
    };
};

export type TOnboardingUploadedTeamSchedule = {
    teamName: string;
    rows: TOnboardingUploadedScheduleRow[];
};

// 근무표 파일 한 개에 월별 시트가 여러 장 들어 있을 때, 달마다의 근무표 칸.
export type TOnboardingUploadedMonthlySchedule = {
    year: number;
    month: number;
    teamSchedules: TOnboardingUploadedTeamSchedule[];
};

export type TOnboardingConstraintDraft = {
    id: string;
    key: string;
    templateCode: string;
    severity: TShiftConstraintSeverity;
    category: string | null;
    params: Record<string, unknown>;
    // Imported group targets can map to a different ordinal in each new team.
    paramsByTeamId?: Record<string, Record<string, unknown>>;
    severityRecommendation: string | null;
    confidence: number | null;
    confidenceBand: string | null;
    evidenceSummary: string;
    riskNote: string | null;
    selected: boolean;
};

export type TOnboardingInitialScheduleTarget = {
    teamId: string;
    year: number;
    month: number;
    shiftTeamId?: number;
};

type TOnboardingCreatedWardShiftTeamLike = {
    shiftTeamId?: number;
    name?: string | null;
};

type TOnboardingCreatedWardLike = {
    shiftTeams?: TOnboardingCreatedWardShiftTeamLike[] | null;
};

export type TOnboardingWardDraft = {
    assistedRules?: TAssistedRules;
    onboardingSignals?: TOnboardingSignals;
    importWarnings?: string[];
    currentStep: TOnboardingStep;
    uploadedFileName: string | null;
    wardName: string;
    hospitalName: string;
    /** 병원 카탈로그에서 고른 병원. 목록에 없어 직접 입력한 경우 없다. */
    hospitalId?: number;
    rotationMode: TOnboardingRotationMode;
    twoShiftNightRecoveryDisplay: TTwoShiftNightRecoveryDisplay | null;
    shiftTypes: TOnboardingWardShiftType[];
    teams: TOnboardingTeamDraft[];
    nurses: TOnboardingNurseDraft[];
    scheduleInputs: Record<string, TOnboardingTeamScheduleInputDraft | undefined>;
    /** The import/review page owns this catalog; shift-type edits never write back to it. */
    scheduleInputState?: {
        shiftTypes: TOnboardingWardShiftType[];
        initialized: boolean;
        needsImport?: boolean;
        replaceOnEntry?: boolean;
    };
    constraintCandidates: TOnboardingConstraintDraft[];
};

export type TOnboardingValidationIssueCode =
    | 'missing-hospital-name'
    | 'invalid-ward-name'
    | 'invalid-hospital-name'
    | 'missing-two-shift-night-recovery-display'
    | 'empty-shift-types'
    | 'unmapped-shift-type'
    | 'invalid-shift-rotation'
    | 'missing-required-shift-types'
    | 'duplicate-required-shift-types'
    | 'missing-shift-name'
    | 'invalid-shift-name'
    | 'missing-shift-short-name'
    | 'invalid-shift-short-name'
    | 'duplicate-shift-short-name'
    | 'missing-shift-time'
    | 'invalid-shift-time-format'
    | 'invalid-shift-time-order'
    | 'schedule-row-missing-nurse-name'
    | 'empty-team'
    | 'empty-team-nurses'
    | 'missing-nurse-name'
    | 'invalid-nurse-name';

export type TOnboardingValidationIssue = {
    code: TOnboardingValidationIssueCode;
    step: TOnboardingStep;
    targetId?: string;
};

export type TOnboardingStepValidation = {
    step: TOnboardingStep;
    isValid: boolean;
    issues: TOnboardingValidationIssue[];
};

export type TOnboardingActionState = {
    canGoPrev: boolean;
    canGoNext: boolean;
    canComplete: boolean;
};

export type TOnboardingDivisionGroup<TItem> = {
    divisionNum: number;
    divisionName?: string | null;
    items: TItem[];
};

const MIN_STEP = 1;
const MAX_STEP = 5;

export const MAX_ONBOARDING_TEAMS = 8;
export const ONBOARDING_SHIFT_NAME_MAX_LENGTH = 12;
// Match the maximum active shift catalog accepted by the AI intent context.
export const MAX_ONBOARDING_SHIFT_TYPES = 100;
export const MAX_ONBOARDING_NURSES = 40;
export const MAX_ONBOARDING_NURSE_NAME_LENGTH = NURSE_NAME_MAX_LENGTH;
export const DEFAULT_ONBOARDING_DIVISION_NUM = 1;
export const DEFAULT_SHIFT_TYPE_COLORS = [
    '#4DC2AD',
    '#FF8BA5',
    '#3580FF',
    '#465B7A',
    '#F7B8A8',
    '#F8D878',
    '#B8DC8F',
    '#8ADDE3',
    '#BFA7F3',
    '#F3A6CC',
] as const;
export const DEFAULT_OFF_SHIFT_TYPE_COLOR = DEFAULT_SHIFT_TYPE_COLORS[3];
export const CUSTOM_SHIFT_TYPE_COLORS = DEFAULT_SHIFT_TYPE_COLORS.slice(4);
export const SCHEDULE_SLASH_COLOR = '#555A64';
export const ONBOARDING_OFF_COLOR_WORDS = ['OFF', '오프', '휴', '휴무', '休', '休み', '休日', '公休'] as const;

const DARK_OFF_SHIFT_TERMS = new Set<string>(['/', ...ONBOARDING_OFF_COLOR_WORDS]);
const IMPORTED_SHIFT_COLOR_HINTS = new Map([
    ['N', '#AC94E1'],
    ['D', '#F8D878'],
    ['E', '#F7B8A8'],
    ['O', '#AAB9CA'],
    ['/', SCHEDULE_SLASH_COLOR],
    ['／', '#B5C6D4'],
    ['-', '#A6B4BF'],
]);
const REQUIRED_COMPLETION_STEPS: TOnboardingStep[] = [1, 2, 3, 4, 5];
const SHIFT_TIME_FORMAT_REGEX = /^\d{2}:\d{2}$/;
const CORE_SHIFT_SHORT_NAMES = new Set(['D', 'E', 'N', 'O']);
const THREE_SHIFT_REQUIRED_CLASSIFICATIONS = ['DAY', 'EVENING', 'NIGHT'] as const;
const TWO_SHIFT_CLASSIFICATIONS = ['DAY', 'NIGHT', 'NIGHT_CONTINUATION'] as const;
const DEFAULT_TEAM_NAME_PREFIX = '\uAC04\uD638\uC0AC ';
const DEFAULT_TEAM_NAME_SUFFIX = '\uD300';
const DEFAULT_NEW_NURSE_PREFIX = '\uC2E0\uADDC \uAC04\uD638\uC0AC';
const DEFAULT_SAMPLE_NURSE_NAMES = {
    first: '\uD64D\uAE38\uB3D9',
    second: '\uAE40\uD558\uB298',
    skilled: '\uC774\uC11C\uC724',
    off: '\uBC15\uC5F0\uC6B0',
} as const;
const DEFAULT_OFF_SHIFT_ALIASES = {
    off: '\uC624\uD504',
    rest: '\uD734',
    leave: '\uD734\uBB34',
} as const;
const DEFAULT_SHIFT_NAMES = {
    day: '\uB370\uC774',
    evening: '\uC774\uBE0C\uB2DD',
    night: '\uB098\uC774\uD2B8',
    off: '\uC624\uD504',
    annualLeave: '\uC5F0\uCC28',
    twoDay: '2\uAD50\uB300 \uC8FC\uAC04',
    twoNight: '2\uAD50\uB300 \uC57C\uAC04',
    twoNightContinuation: '\uD1F4\uADFC\uC77C \uADFC\uBB34',
} as const;

export type TOnboardingDraftLabels = {
    teamName: (teamNumber: number) => string;
    newNurseName: (nurseNumber: number) => string;
    sampleNurseNames: Record<keyof typeof DEFAULT_SAMPLE_NURSE_NAMES, string>;
    shiftNames: Record<keyof typeof DEFAULT_SHIFT_NAMES, string>;
};

export const DEFAULT_ONBOARDING_DRAFT_LABELS: TOnboardingDraftLabels = {
    teamName: (teamNumber) => `${DEFAULT_TEAM_NAME_PREFIX}${teamNumber}${DEFAULT_TEAM_NAME_SUFFIX}`,
    newNurseName: (nurseNumber) => `${DEFAULT_NEW_NURSE_PREFIX} ${nurseNumber}`,
    sampleNurseNames: DEFAULT_SAMPLE_NURSE_NAMES,
    shiftNames: DEFAULT_SHIFT_NAMES,
};

export const getDefaultTeamName = (teamNumber: number, labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS) =>
    labels.teamName(teamNumber);

const normalizeColor = (color: string) => color.trim().toUpperCase();

export const normalizeOnboardingShiftCode = normalizePreviousScheduleShiftCode;
export const isOnboardingDarkOffShiftCode = (value: string) => DARK_OFF_SHIFT_TERMS.has(normalizeOnboardingShiftCode(value));
export const isOnboardingShiftTypeActive = (shiftType: TOnboardingWardShiftType) => shiftType.isActive !== false;

export const getScheduleInputDraft = (draft: TOnboardingWardDraft): TOnboardingWardDraft =>
    draft.scheduleInputState ? {...draft, shiftTypes: draft.scheduleInputState.shiftTypes} : draft;

export const withScheduleInputUpdate = (
    draft: TOnboardingWardDraft,
    update: (source: TOnboardingWardDraft) => TOnboardingWardDraft,
    {replace = false}: {replace?: boolean} = {},
): TOnboardingWardDraft => {
    const previousSource = getScheduleInputDraft(draft);
    const updatedSource = update(previousSource);
    const alreadyNeedsImport = !draft.scheduleInputState?.initialized || draft.scheduleInputState.needsImport === true || replace;
    const sourceChanged =
        !alreadyNeedsImport &&
        JSON.stringify([previousSource.shiftTypes, previousSource.scheduleInputs]) !==
            JSON.stringify([updatedSource.shiftTypes, updatedSource.scheduleInputs]);

    return {
        ...updatedSource,
        shiftTypes: draft.shiftTypes,
        scheduleInputState: {
            shiftTypes: updatedSource.shiftTypes,
            initialized: draft.scheduleInputState?.initialized ?? false,
            needsImport: alreadyNeedsImport || sourceChanged,
            replaceOnEntry: replace || draft.scheduleInputState?.replaceOnEntry === true,
        },
    };
};

export const prepareShiftTypesFromScheduleInput = (draft: TOnboardingWardDraft): TOnboardingWardDraft => {
    if (draft.scheduleInputState?.initialized && !draft.scheduleInputState.needsImport && !draft.scheduleInputState.replaceOnEntry) {
        return draft;
    }

    const sourceTypes = assignImportedShiftColors(getScheduleInputDraft(draft).shiftTypes);
    const keepConfiguration = draft.scheduleInputState?.initialized && !draft.scheduleInputState.replaceOnEntry;
    const configured = keepConfiguration ? draft.shiftTypes : [];
    const includedIds = new Set<string>();
    const shiftTypes: TOnboardingWardShiftType[] = [];

    for (const source of sourceTypes) {
        const existing = findConfiguredShiftTypeForSource(source, configured);
        const isReplacedDefault =
            !existing &&
            source.autoSeeded &&
            !source.protectedByPreviousSchedule &&
            configured.some(
                (type) =>
                    isOnboardingShiftTypeActive(type) &&
                    type.classification === source.classification &&
                    resolveOnboardingRotationSystem(type) === resolveOnboardingRotationSystem(source),
            );

        if (isReplacedDefault) continue;

        const next =
            existing && existing.autoSeeded !== true
                ? {...source, ...existing, protectedByPreviousSchedule: source.protectedByPreviousSchedule}
                : source;

        if (!includedIds.has(next.id)) {
            shiftTypes.push(next);
            includedIds.add(next.id);
        }
    }

    for (const type of configured) {
        const isSourceType = type.source === 'schedule-input' || type.protectedByPreviousSchedule === true || Boolean(type.importedCode);

        if (
            !includedIds.has(type.id) &&
            !isSourceType &&
            !type.autoSeeded &&
            (Boolean(type.shortName.trim()) || Boolean(type.name.trim()))
        ) {
            shiftTypes.push(type);
            includedIds.add(type.id);
        }
    }

    const nextDraft = {
        ...draft,
        shiftTypes,
        scheduleInputState: {shiftTypes: sourceTypes, initialized: true, needsImport: false, replaceOnEntry: false},
    };
    const resolveType = createScheduleShiftTypeResolver(nextDraft);
    const configuredIdBySourceId = new Map(
        sourceTypes.map((source) => [source.id, findConfiguredShiftTypeForSource(source, shiftTypes)?.id]),
    );

    return {
        ...nextDraft,
        nurses: draft.nurses.map((nurse) => ({
            ...nurse,
            possibleShiftTypeIds: Array.from(
                new Set(nurse.possibleShiftTypeIds.map((id) => configuredIdBySourceId.get(id) ?? id).filter((id) => includedIds.has(id))),
            ),
            initialShifts: nurse.initialShifts.map((shift) => ({
                ...shift,
                shiftShortName: resolveType(shift.shiftShortName)?.shortName ?? shift.shiftShortName,
            })),
        })),
    };
};

export const getAvailableOnboardingShiftColor = (usedColors: Iterable<string>, fallbackIndex = 0): string => {
    const normalizedUsedColors = new Set(Array.from(usedColors).map(normalizeColor));
    const availableColor = CUSTOM_SHIFT_TYPE_COLORS.find((color) => !normalizedUsedColors.has(normalizeColor(color)));

    if (availableColor) return availableColor;

    // An import may contain more distinct labels than the editable preset palette.
    let seed = Math.max(0, fallbackIndex);

    for (;;) {
        seed = (seed + 0x9e3779) % 0x1000000;

        const channels = [seed >> 16, (seed >> 8) & 255, seed & 255];
        const pastel =
            '#' +
            channels
                .map((channel) => (176 + Math.floor((channel * 80) / 256)).toString(16))
                .join('')
                .toUpperCase();

        if (!normalizedUsedColors.has(pastel)) return pastel;
    }
};

export const assignImportedShiftColors = (types: TOnboardingWardShiftType[]): TOnboardingWardShiftType[] => {
    const pendingTypes = new Set(types.filter((type) => type.importedCode && !isOnboardingShiftMappingResolved(type.mappingStatus)));
    const darkOffTypes = new Set(
        types.filter((type) => type.shortName === '/' || (!type.isColorCustomized && isOnboardingDarkOffShiftCode(type.shortName))),
    );
    const colors = new Map<TOnboardingWardShiftType, string>();
    const claimed = new Set<string>();
    const used = new Set<string>(DEFAULT_SHIFT_TYPE_COLORS.slice(0, 4));
    const coreCodes = ['D', 'E', 'N', 'O'];
    const coreCodeByColor = new Map<string, string>(
        DEFAULT_SHIFT_TYPE_COLORS.slice(0, 4).map((color, index) => [color, coreCodes[index]!]),
    );
    const getTerm = (type: TOnboardingWardShiftType) => (type.importedCode ? type.shortName : normalizeOnboardingShiftCode(type.shortName));
    const representedCoreCodes = new Set(types.filter((type) => !pendingTypes.has(type)).map(getTerm));
    const reserve = (type: TOnboardingWardShiftType, color: string) => {
        colors.set(type, color);
        claimed.add(normalizeColor(color));
        used.add(normalizeColor(color));
    };

    darkOffTypes.forEach((type) => reserve(type, SCHEDULE_SLASH_COLOR));

    // Recognized photo codes can arrive with duplicate colors too. Reserve their
    // distinct saved colors first, keeping the standard D/E/N/O colors for their owners.
    for (const type of types) {
        if (pendingTypes.has(type) || darkOffTypes.has(type) || !type.color) continue;

        const color = normalizeColor(type.color);
        const owner = coreCodeByColor.get(color);
        const term = getTerm(type);
        const canKeepColor = !owner || owner === term || (!coreCodes.includes(term) && !representedCoreCodes.has(owner));

        if (!claimed.has(color) && canKeepColor) reserve(type, type.color);
    }

    // Reserve saved choices before filling gaps so repairing one old label cannot recolor another.
    for (const type of types) {
        if (pendingTypes.has(type) && !colors.has(type) && type.color && !used.has(normalizeColor(type.color))) reserve(type, type.color);
    }

    for (const type of types) {
        if (pendingTypes.has(type) || colors.has(type)) continue;

        const term = getTerm(type);
        const standardColor = coreCodes.includes(term) ? getDefaultShiftTypeColor(term) : undefined;
        const color = standardColor && !claimed.has(standardColor) ? standardColor : getAvailableOnboardingShiftColor(used);

        reserve(type, color);
    }

    for (const type of types) {
        if (colors.has(type)) continue;

        const code = type.importedCode ?? type.shortName;
        const hint = IMPORTED_SHIFT_COLOR_HINTS.get(code) ?? IMPORTED_SHIFT_COLOR_HINTS.get(code.normalize('NFKC').toUpperCase());
        const color = hint && !used.has(hint) ? hint : getAvailableOnboardingShiftColor(used);

        reserve(type, color);
    }

    return types.map((type) => {
        const color = colors.get(type)!;

        return type.color === color ? type : {...type, color};
    });
};

export const getOnboardingShiftCodeColor = (shortName: string): string => {
    const normalized = normalizeOnboardingShiftCode(shortName);

    let hash = 0;

    Array.from(normalized).forEach((char) => {
        hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
    });

    return CUSTOM_SHIFT_TYPE_COLORS[hash % CUSTOM_SHIFT_TYPE_COLORS.length] ?? DEFAULT_SHIFT_TYPE_COLORS[4];
};

let nextId = 7;

const createId = (prefix: string) => `${prefix}-${nextId++}`;
const normalizeDivisionNum = (divisionNum: number | null | undefined) =>
    Number.isInteger(divisionNum) && (divisionNum ?? 0) >= DEFAULT_ONBOARDING_DIVISION_NUM ? divisionNum! : DEFAULT_ONBOARDING_DIVISION_NUM;
const trimToUndefined = (value?: string | null) => {
    const trimmed = value?.trim();

    if (!trimmed) {
        return undefined;
    }

    return trimmed;
};
const createTeamDivision = (divisionNum = DEFAULT_ONBOARDING_DIVISION_NUM, name?: string | null): TOnboardingTeamDivisionDraft => {
    const normalizedDivisionNum = normalizeDivisionNum(divisionNum);
    const normalizedName = trimToUndefined(name);

    return {
        divisionNum: normalizedDivisionNum,
        name: normalizedName ?? getDivisionFallbackLabel(normalizedDivisionNum),
    };
};

export const getDivisionFallbackLabel = (divisionNum: number) => getDefaultDivisionName(normalizeDivisionNum(divisionNum));

const normalizeTeamDivisions = (
    divisions: TOnboardingTeamDivisionDraft[] | undefined,
    itemDivisionNums: Iterable<number | null | undefined> = [],
): TOnboardingTeamDivisionDraft[] => {
    const divisionByNum = new Map<number, TOnboardingTeamDivisionDraft>();

    (divisions ?? []).forEach((division) => {
        const divisionNum = normalizeDivisionNum(division.divisionNum);

        if (!divisionByNum.has(divisionNum)) {
            divisionByNum.set(divisionNum, createTeamDivision(divisionNum, division.name));
        }
    });

    Array.from(itemDivisionNums).forEach((divisionNumValue) => {
        const divisionNum = normalizeDivisionNum(divisionNumValue);

        if (!divisionByNum.has(divisionNum)) {
            divisionByNum.set(divisionNum, createTeamDivision(divisionNum));
        }
    });

    if (!divisionByNum.has(DEFAULT_ONBOARDING_DIVISION_NUM)) {
        divisionByNum.set(DEFAULT_ONBOARDING_DIVISION_NUM, createTeamDivision());
    }

    return Array.from(divisionByNum.values()).sort((left, right) => left.divisionNum - right.divisionNum);
};
const normalizeTeam = (team: TOnboardingTeamDraft, itemDivisionNums: Iterable<number | null | undefined> = []): TOnboardingTeamDraft => ({
    ...team,
    divisions: normalizeTeamDivisions(team.divisions, itemDivisionNums),
});

export const groupItemsByDivision = <TItem extends {divisionNum?: number | null}>(
    items: TItem[],
    divisions: TOnboardingTeamDivisionDraft[] | undefined,
): TOnboardingDivisionGroup<TItem>[] => {
    const normalizedDivisions = normalizeTeamDivisions(
        divisions,
        items.map((item) => item.divisionNum),
    );
    const divisionNameByNum = new Map(normalizedDivisions.map((division) => [division.divisionNum, division.name]));
    const itemsByDivision = new Map<number, TItem[]>();

    items.forEach((item) => {
        const divisionNum = normalizeDivisionNum(item.divisionNum);
        const divisionItems = itemsByDivision.get(divisionNum) ?? [];

        divisionItems.push(item);
        itemsByDivision.set(divisionNum, divisionItems);
    });

    return normalizedDivisions.flatMap((division) => {
        const divisionItems = itemsByDivision.get(division.divisionNum) ?? [];

        if (divisionItems.length === 0) {
            return [];
        }

        return [
            {
                divisionNum: division.divisionNum,
                divisionName: divisionNameByNum.get(division.divisionNum),
                items: divisionItems,
            },
        ];
    });
};

const createShiftType = (
    input: Omit<TOnboardingWardShiftType, 'id'> & {
        id?: string;
    },
): TOnboardingWardShiftType => ({
    id: input.id ?? createId('shift'),
    mappingStatus: input.mappingStatus ?? 'CONFIRMED',
    ...input,
});
const createScheduleInputShiftType = (
    shortName: string,
    color: string,
    rotationMode: TOnboardingRotationMode,
): TOnboardingWardShiftType => {
    const automaticMapping = getAutomaticPreviousScheduleShiftMapping(shortName, rotationMode);
    const rotationModeCorrection = isAmbiguousPreviousScheduleTwoShiftCode(shortName)
        ? ({classification: 'OTHER_WORK', rotationSystem: 'NONE'} as const)
        : getPreviousScheduleRotationModeCorrection({shortName, rotationMode});
    const mapping = automaticMapping ?? rotationModeCorrection;
    const isOff = mapping?.classification === 'OFF';
    const timeRange = automaticMapping
        ? getDefaultTimeRangeForRotation(automaticMapping.rotationSystem, automaticMapping.classification)
        : null;

    return createShiftType({
        name: shortName,
        shortName,
        startTime: timeRange?.startTime ?? '',
        endTime: timeRange?.endTime ?? '',
        color: isOff ? DEFAULT_OFF_SHIFT_TYPE_COLOR : color,
        isDefault: isOff,
        isOff,
        isCounted: !isOff,
        classification: mapping?.classification ?? 'OTHER_WORK',
        rotationSystem: mapping?.rotationSystem ?? 'NONE',
        paidMinutes: null,
        source: 'schedule-input',
        protectedByPreviousSchedule: true,
        mappingStatus: automaticMapping ? 'AUTO_MATCHED' : rotationModeCorrection ? 'CONFIRMED' : 'UNASSIGNED',
    });
};
const createNurse = (
    input: Omit<TOnboardingNurseDraft, 'id' | 'initialShifts' | 'isPreceptor' | 'isPreceptee'> &
        Partial<Pick<TOnboardingNurseDraft, 'isPreceptor' | 'isPreceptee'>> & {
            id?: string;
            initialShifts?: TOnboardingNurseDraft['initialShifts'];
        },
): TOnboardingNurseDraft => ({
    id: input.id ?? createId('nurse'),
    ...input,
    divisionNum: normalizeDivisionNum(input.divisionNum),
    isPreceptor: input.isPreceptor ?? false,
    isPreceptee: input.isPreceptee ?? false,
    initialShifts: input.initialShifts ?? [],
});
const createScheduleRow = (
    input: Partial<Omit<TOnboardingScheduleRowDraft, 'id'>> & {
        id?: string;
    } = {},
): TOnboardingScheduleRowDraft => ({
    id: input.id ?? createId('schedule-row'),
    nurseId: input.nurseId ?? null,
    divisionNum: normalizeDivisionNum(input.divisionNum),
    name: input.name ?? '',
    shifts: input.shifts ?? {},
});
const createBaseShiftTypes = (labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS): TOnboardingWardShiftType[] => [
    createShiftType({
        id: 'shift-0',
        name: labels.shiftNames.day,
        shortName: 'D',
        startTime: '07:00',
        endTime: '15:00',
        color: '#4DC2AD',
        isDefault: true,
        isOff: false,
        isCounted: true,
        classification: 'DAY',
        rotationSystem: 'THREE',
        paidMinutes: null,
        autoSeeded: true,
    }),
    createShiftType({
        id: 'shift-1',
        name: labels.shiftNames.evening,
        shortName: 'E',
        startTime: '15:00',
        endTime: '22:00',
        color: '#FF8BA5',
        isDefault: true,
        isOff: false,
        isCounted: true,
        classification: 'EVENING',
        rotationSystem: 'THREE',
        paidMinutes: null,
        autoSeeded: true,
    }),
    createShiftType({
        id: 'shift-2',
        name: labels.shiftNames.night,
        shortName: 'N',
        startTime: '22:00',
        endTime: '07:00',
        color: '#3580FF',
        isDefault: true,
        isOff: false,
        isCounted: true,
        classification: 'NIGHT',
        rotationSystem: 'THREE',
        paidMinutes: null,
        autoSeeded: true,
    }),
    createShiftType({
        id: 'shift-3',
        name: labels.shiftNames.off,
        shortName: 'O',
        startTime: '',
        endTime: '',
        color: '#465B7A',
        isDefault: true,
        isOff: true,
        isCounted: false,
        classification: 'OFF',
        rotationSystem: 'NONE',
        paidMinutes: null,
        autoSeeded: true,
    }),
    createAnnualLeaveShiftType('A', labels),
];
const createAnnualLeaveShiftType = (shortName: string, labels: TOnboardingDraftLabels): TOnboardingWardShiftType =>
    createShiftType({
        name: labels.shiftNames.annualLeave,
        shortName,
        startTime: '',
        endTime: '',
        color: '#BFA7F3',
        isDefault: false,
        isOff: true,
        isCounted: false,
        classification: 'ANNUAL_LEAVE',
        rotationSystem: 'NONE',
        paidMinutes: null,
        autoSeeded: true,
    });
const isActiveAnnualLeave = (shiftType: TOnboardingWardShiftType) =>
    isOnboardingShiftTypeActive(shiftType) &&
    shiftType.classification === 'ANNUAL_LEAVE' &&
    isOnboardingShiftMappingResolved(shiftType.mappingStatus);

export const isLastOnboardingAnnualLeave = (shiftTypes: TOnboardingWardShiftType[], shiftTypeId: string) =>
    shiftTypes.some((shiftType) => shiftType.id === shiftTypeId && isActiveAnnualLeave(shiftType)) &&
    shiftTypes.filter(isActiveAnnualLeave).length === 1;

export const ensureOnboardingAnnualLeave = (
    draft: TOnboardingWardDraft,
    labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS,
): TOnboardingWardDraft => {
    if (draft.shiftTypes.some(isActiveAnnualLeave)) return draft;

    // Reserve archived codes and aliases too: old schedules must keep their meaning.
    const usedKeys = new Set(
        ['D', 'E', 'N', 'O', ...draft.shiftTypes.flatMap((shiftType) => [shiftType.shortName, ...(shiftType.shortNameAliases ?? [])])].map(
            getShiftShortNameValueKey,
        ),
    );
    const candidates = [
        'A',
        'L',
        'V',
        ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
        ...Array.from({length: 94}, (_, index) => String.fromCharCode(33 + index)),
    ];
    const shortName = candidates.find((code) => !usedKeys.has(getShiftShortNameValueKey(code)));

    if (!shortName) return draft;

    const annualLeave = createAnnualLeaveShiftType(shortName, labels);

    if (draft.shiftTypes.some((shiftType) => normalizeColor(shiftType.color) === normalizeColor(annualLeave.color))) {
        annualLeave.color = getAvailableOnboardingShiftColor(draft.shiftTypes.map((shiftType) => shiftType.color));
    }

    return {
        ...draft,
        shiftTypes: orderOnboardingShiftTypes([...draft.shiftTypes, annualLeave]),
        nurses: draft.nurses.map((nurse) => ({
            ...nurse,
            possibleShiftTypeIds: [...nurse.possibleShiftTypeIds, annualLeave.id],
        })),
    };
};

const createTwoShiftTypes = (
    labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS,
    rotationMode: Extract<TOnboardingRotationMode, 'TWO' | 'MIXED'> = 'MIXED',
): TOnboardingWardShiftType[] => [
    createShiftType({
        id: 'shift-two-day',
        name: rotationMode === 'TWO' ? labels.shiftNames.day : labels.shiftNames.twoDay,
        shortName: rotationMode === 'TWO' ? 'D' : '1',
        startTime: '07:00',
        endTime: '19:00',
        color: '#18B69B',
        isDefault: false,
        isOff: false,
        isCounted: true,
        classification: 'DAY',
        rotationSystem: 'TWO',
        paidMinutes: 630,
        autoSeeded: true,
    }),
    createShiftType({
        id: 'shift-two-night',
        name: rotationMode === 'TWO' ? labels.shiftNames.night : labels.shiftNames.twoNight,
        shortName: rotationMode === 'TWO' ? 'N' : '2',
        startTime: '19:00',
        endTime: '07:00',
        color: '#3B82F6',
        isDefault: false,
        isOff: false,
        isCounted: true,
        classification: 'NIGHT',
        rotationSystem: 'TWO',
        paidMinutes: 630,
        autoSeeded: true,
    }),
];
const createTwoShiftNightContinuation = (labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS): TOnboardingWardShiftType =>
    createShiftType({
        id: 'shift-two-night-continuation',
        name: labels.shiftNames.twoNightContinuation,
        shortName: 'S',
        startTime: '00:00',
        endTime: '07:00',
        color: '#8ADDE3',
        isDefault: false,
        isOff: false,
        isCounted: false,
        classification: 'NIGHT_CONTINUATION',
        rotationSystem: 'TWO',
        paidMinutes: 0,
        autoSeeded: true,
    });
const createBaseTeams = (labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS): TOnboardingTeamDraft[] => [
    {id: 'team-4', name: getDefaultTeamName(1, labels), divisions: [createTeamDivision()]},
    {id: 'team-5', name: getDefaultTeamName(2, labels), divisions: [createTeamDivision()]},
    {id: 'team-6', name: getDefaultTeamName(3, labels), divisions: [createTeamDivision()]},
];
const getBaseNurseNames = (labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS) =>
    [labels.sampleNurseNames.first, labels.sampleNurseNames.second, labels.sampleNurseNames.skilled, labels.sampleNurseNames.off] as const;

export const getScheduleMonthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

const parseShiftTimeToMinutes = (value: string): number | null => {
    const normalizedValue = value.trim();

    if (!SHIFT_TIME_FORMAT_REGEX.test(normalizedValue)) return null;

    const [hour, minute] = normalizedValue.split(':').map(Number);

    if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;

    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

    return hour * 60 + minute;
};

export const getDefaultShiftTypeColor = (shortName?: string | null, fallbackIndex = 0) => {
    switch (shortName?.trim().toUpperCase()) {
        case 'D':
            return '#4DC2AD';
        case 'E':
            return '#FF8BA5';
        case 'N':
            return '#3580FF';
        case 'O':
            return DEFAULT_OFF_SHIFT_TYPE_COLOR;
        case '1':
            return '#18B69B';
        case '2':
            return '#3B82F6';
        default:
            return DEFAULT_SHIFT_TYPE_COLORS[fallbackIndex % DEFAULT_SHIFT_TYPE_COLORS.length] ?? DEFAULT_SHIFT_TYPE_COLORS[0];
    }
};

export const createEmptyShiftType = (colorIndex = 4): TOnboardingWardShiftType =>
    createShiftType({
        name: '',
        shortName: '',
        startTime: '09:00',
        endTime: '18:00',
        color: getDefaultShiftTypeColor('', colorIndex),
        isDefault: false,
        isOff: false,
        isCounted: true,
        classification: 'OTHER_WORK',
        rotationSystem: 'NONE',
        paidMinutes: null,
    });

export const createEmptyNurse = (
    teamId: string,
    shiftTypes: TOnboardingWardShiftType[],
    nurseNumber: number,
    labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS,
): TOnboardingNurseDraft =>
    createNurse({
        teamId,
        divisionNum: DEFAULT_ONBOARDING_DIVISION_NUM,
        name: labels.newNurseName(nurseNumber),
        memo: '',
        isWorker: true,
        employmentDate: '2024-01-01',
        possibleShiftTypeIds: getActiveShiftTypeIds(shiftTypes),
        initialShifts: [],
    });

export const createInitialDraft = (labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS): TOnboardingWardDraft => {
    const shiftTypes = createBaseShiftTypes(labels);
    const teams = createBaseTeams(labels);
    const firstTeamId = teams[0]?.id ?? 'team-0';
    const possibleShiftTypeIds = shiftTypes.map((shiftType) => shiftType.id);
    const sampleNurseNames = labels.sampleNurseNames;
    const nurses = getBaseNurseNames(labels).map((name, index) => {
        const isOffNurse = name === sampleNurseNames.off;

        return createNurse({
            teamId: firstTeamId,
            divisionNum: DEFAULT_ONBOARDING_DIVISION_NUM,
            name,
            memo: '',
            isWorker: !isOffNurse,
            employmentDate: '2024-01-01',
            possibleShiftTypeIds,
            initialShifts: [],
            id: `nurse-${index + 1}`,
        });
    });

    return {
        onboardingSignals: {
            version: 1,
            coverageComplete: true,
            excelImported: false,
            photoImported: false,
            shiftTypesEdited: false,
            possibleShiftsEdited: false,
            constraintsEdited: false,
        },
        currentStep: 1,
        uploadedFileName: null,
        wardName: '',
        hospitalName: '',
        hospitalId: undefined,
        rotationMode: 'THREE',
        twoShiftNightRecoveryDisplay: null,
        shiftTypes,
        teams,
        nurses,
        scheduleInputs: {},
        constraintCandidates: [],
    };
};

export const resolveOnboardingRotationSystem = (
    shiftType: Pick<TOnboardingWardShiftType, 'classification' | 'isDefault' | 'isOff' | 'rotationSystem'>,
): NonNullable<TOnboardingWardShiftType['rotationSystem']> => {
    if (
        shiftType.isOff ||
        shiftType.classification === 'OFF' ||
        shiftType.classification === 'ANNUAL_LEAVE' ||
        shiftType.classification === 'OTHER_LEAVE'
    )
        return 'NONE';

    if (shiftType.rotationSystem === 'TWO') {
        return TWO_SHIFT_CLASSIFICATIONS.some((classification) => classification === shiftType.classification) ? 'TWO' : 'NONE';
    }

    if (shiftType.rotationSystem === 'THREE') {
        return THREE_SHIFT_REQUIRED_CLASSIFICATIONS.some((classification) => classification === shiftType.classification)
            ? 'THREE'
            : 'NONE';
    }

    if (shiftType.rotationSystem === 'NONE') return 'NONE';

    return shiftType.isDefault && THREE_SHIFT_REQUIRED_CLASSIFICATIONS.some((classification) => classification === shiftType.classification)
        ? 'THREE'
        : 'NONE';
};

const getTwoShiftNightDefaultTimeRange = (display: TTwoShiftNightRecoveryDisplay) => ({
    startTime: '19:00',
    endTime: display === 'NIGHT_CONTINUATION' ? '00:00' : '07:00',
});
const syncTwoShiftNightDefaultTimeRange = (
    shiftTypes: TOnboardingWardShiftType[],
    display: TTwoShiftNightRecoveryDisplay,
): TOnboardingWardShiftType[] =>
    shiftTypes.map((shiftType) => {
        const isAutoSeededTwoShiftNight =
            shiftType.autoSeeded === true &&
            !shiftType.protectedByPreviousSchedule &&
            resolveOnboardingRotationSystem(shiftType) === 'TWO' &&
            shiftType.classification === 'NIGHT';

        if (!isAutoSeededTwoShiftNight) return shiftType;

        return {
            ...shiftType,
            ...getTwoShiftNightDefaultTimeRange(display),
        };
    });
const getOnboardingShiftTypeSettingsOrder = (shiftType: TOnboardingWardShiftType) => {
    const rotationSystem = resolveOnboardingRotationSystem(shiftType);

    if (rotationSystem === 'THREE') return 0;

    if (rotationSystem === 'TWO') return 1;

    if (shiftType.classification === 'OFF') return 2;

    if (shiftType.classification === 'OTHER_WORK') return 3;

    if (shiftType.classification === 'ANNUAL_LEAVE') return 4;

    if (shiftType.classification === 'OTHER_LEAVE') return 5;

    return 3;
};

export const orderOnboardingShiftTypes = (shiftTypes: TOnboardingWardShiftType[]) =>
    [...shiftTypes].sort((left, right) => getOnboardingShiftTypeSettingsOrder(left) - getOnboardingShiftTypeSettingsOrder(right));
export const updateRotationModeDraft = (
    draft: TOnboardingWardDraft,
    rotationMode: TOnboardingRotationMode,
    labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS,
): TOnboardingWardDraft => {
    const twoShiftNightRecoveryDisplay = rotationMode === 'TWO' && draft.rotationMode === 'TWO' ? draft.twoShiftNightRecoveryDisplay : null;
    const hasUserConfiguredManagedShiftType = draft.shiftTypes.some((shiftType) => {
        const rotationSystem = resolveOnboardingRotationSystem(shiftType);
        const isManagedRotation = rotationSystem === 'THREE' || rotationSystem === 'TWO';

        return isManagedRotation && (shiftType.autoSeeded !== true || shiftType.protectedByPreviousSchedule === true);
    });

    // 운영 방식 선택 직후의 기본 시드만 교체한다. 사용자가 편집했거나 이전
    // 근무표가 참조하는 행은 운영 방식을 다시 선택해도 자동 삭제/변환하지 않는다.
    if (hasUserConfiguredManagedShiftType) {
        return {...draft, rotationMode, twoShiftNightRecoveryDisplay};
    }

    const threeEnabled = rotationMode !== 'TWO';
    const twoEnabled = rotationMode !== 'THREE';

    let shiftTypes = draft.shiftTypes.flatMap((shiftType) => {
        const rotationSystem = resolveOnboardingRotationSystem(shiftType);
        const isThreeShiftType =
            rotationSystem === 'THREE' &&
            THREE_SHIFT_REQUIRED_CLASSIFICATIONS.some((classification) => classification === shiftType.classification);
        const isTwoShiftType =
            rotationSystem === 'TWO' && TWO_SHIFT_CLASSIFICATIONS.some((classification) => classification === shiftType.classification);
        const shouldEnable = isThreeShiftType ? threeEnabled : isTwoShiftType ? twoEnabled : null;

        if (shouldEnable == null) return [shiftType];

        if (shouldEnable) return [{...shiftType, isActive: true}];

        return shiftType.protectedByPreviousSchedule ? [{...shiftType, isActive: false}] : [];
    });

    const ensureShiftTypes = (required: TOnboardingWardShiftType[]) => {
        required.forEach((requiredShiftType) => {
            const existingIndex = shiftTypes.findIndex(
                (shiftType) =>
                    resolveOnboardingRotationSystem(shiftType) === resolveOnboardingRotationSystem(requiredShiftType) &&
                    shiftType.classification === requiredShiftType.classification,
            );

            if (existingIndex >= 0) {
                shiftTypes = shiftTypes.map((shiftType, index) => (index === existingIndex ? {...shiftType, isActive: true} : shiftType));

                return;
            }

            shiftTypes = [...shiftTypes, requiredShiftType];
        });
    };

    if (twoEnabled) {
        const desiredTwoShiftTypes = createTwoShiftTypes(labels, rotationMode === 'TWO' ? 'TWO' : 'MIXED');

        shiftTypes = shiftTypes.map((shiftType) => {
            if (resolveOnboardingRotationSystem(shiftType) !== 'TWO' || shiftType.autoSeeded !== true) return shiftType;

            const desiredShiftType = desiredTwoShiftTypes.find((candidate) => candidate.classification === shiftType.classification);

            return desiredShiftType ? {...shiftType, name: desiredShiftType.name, shortName: desiredShiftType.shortName} : shiftType;
        });

        ensureShiftTypes(desiredTwoShiftTypes);
    }

    if (threeEnabled) ensureShiftTypes(createBaseShiftTypes(labels).filter((shiftType) => !shiftType.isOff));

    shiftTypes = orderOnboardingShiftTypes(shiftTypes);

    const activeShiftTypeIds = getActiveShiftTypeIds(shiftTypes);

    return {
        ...draft,
        rotationMode,
        twoShiftNightRecoveryDisplay,
        shiftTypes,
        nurses: draft.nurses.map((nurse) => ({...nurse, possibleShiftTypeIds: activeShiftTypeIds})),
    };
};

export const updateTwoShiftNightRecoveryDisplayDraft = (
    draft: TOnboardingWardDraft,
    display: TTwoShiftNightRecoveryDisplay,
    labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS,
): TOnboardingWardDraft => {
    if (draft.rotationMode !== 'TWO') return draft;

    let shiftTypes = draft.shiftTypes;

    const continuationIndex = shiftTypes.findIndex(
        (shiftType) => resolveOnboardingRotationSystem(shiftType) === 'TWO' && shiftType.classification === 'NIGHT_CONTINUATION',
    );

    if (display === 'NIGHT_CONTINUATION') {
        if (continuationIndex >= 0) {
            shiftTypes = shiftTypes.map((shiftType, index) => (index === continuationIndex ? {...shiftType, isActive: true} : shiftType));
        } else {
            shiftTypes = [...shiftTypes, createTwoShiftNightContinuation(labels)];
        }
    } else {
        shiftTypes = shiftTypes.flatMap((shiftType) => {
            if (shiftType.classification !== 'NIGHT_CONTINUATION') return [shiftType];

            return shiftType.protectedByPreviousSchedule ? [{...shiftType, isActive: false}] : [];
        });
    }

    shiftTypes = syncTwoShiftNightDefaultTimeRange(shiftTypes, display);
    shiftTypes = orderOnboardingShiftTypes(shiftTypes);

    const activeShiftTypeIds = getActiveShiftTypeIds(shiftTypes);

    return {
        ...draft,
        twoShiftNightRecoveryDisplay: display,
        shiftTypes,
        nurses: draft.nurses.map((nurse) => ({...nurse, possibleShiftTypeIds: activeShiftTypeIds})),
    };
};

export const goToStep = (draft: TOnboardingWardDraft, step: TOnboardingStep): TOnboardingWardDraft => {
    const nextDraft = step === 4 && draft.currentStep === 3 ? prepareShiftTypesFromScheduleInput(draft) : draft;

    return {
        ...(step === 5 || (step === 4 && draft.currentStep === 3) ? applyRosterAvailability(nextDraft) : nextDraft),
        currentStep: step,
    };
};

export const goNextStep = (draft: TOnboardingWardDraft): TOnboardingWardDraft =>
    goToStep(draft, Math.min(MAX_STEP, draft.currentStep + 1) as TOnboardingStep);

export const goPreviousStep = (draft: TOnboardingWardDraft): TOnboardingWardDraft => ({
    ...draft,
    currentStep: Math.max(MIN_STEP, draft.currentStep - 1) as TOnboardingStep,
});

export const prepareManualEntryDraft = (
    draft: TOnboardingWardDraft,
    labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS,
): TOnboardingWardDraft => ({
    ...draft,
    teams: draft.teams[0]
        ? [normalizeTeam(draft.teams[0])]
        : [{id: createId('team'), name: getDefaultTeamName(1, labels), divisions: [createTeamDivision()]}],
    nurses: [],
    scheduleInputs: {},
    constraintCandidates: [],
});

const isScheduleRowUsed = (row: TOnboardingScheduleRowDraft) =>
    Boolean(row.name.trim()) || Object.values(row.shifts).some((value) => value.trim());

export const hasScheduleInputDraft = (draft: TOnboardingWardDraft): boolean =>
    Object.values(draft.scheduleInputs ?? {}).some((teamScheduleInputs) =>
        Object.values(teamScheduleInputs ?? {}).some((schedule) => schedule?.rows.some(isScheduleRowUsed)),
    );

export const getOnboardingInitialScheduleTarget = (
    draft: TOnboardingWardDraft,
    options: {preferredTeamId?: string; createdWard?: TOnboardingCreatedWardLike | null} = {},
): TOnboardingInitialScheduleTarget | null => {
    return getOnboardingInitialScheduleTargets(draft, options)[0] ?? null;
};

export const getOnboardingInitialScheduleTargets = (
    draft: TOnboardingWardDraft,
    options: {preferredTeamId?: string; createdWard?: TOnboardingCreatedWardLike | null} = {},
): TOnboardingInitialScheduleTarget[] => {
    const preferredTeam = options.preferredTeamId ? draft.teams.find((team) => team.id === options.preferredTeamId) : undefined;
    const orderedTeams = preferredTeam ? [preferredTeam, ...draft.teams.filter((team) => team.id !== preferredTeam.id)] : draft.teams;
    const createdShiftTeams = options.createdWard?.shiftTeams ?? [];

    return orderedTeams.flatMap((team) => {
        const latestSchedule = Object.values(draft.scheduleInputs?.[team.id] ?? {})
            .filter((schedule): schedule is TOnboardingTeamScheduleDraft => Boolean(schedule?.rows.some(isScheduleRowUsed)))
            .sort((left, right) => right.year * 12 + right.month - (left.year * 12 + left.month))[0];

        if (!latestSchedule) {
            return [];
        }

        const teamIndex = draft.teams.findIndex((candidate) => candidate.id === team.id);
        const shiftTeamByName = createdShiftTeams.find((candidate) => candidate.name === team.name);
        const shiftTeamByIndex = teamIndex >= 0 ? createdShiftTeams[teamIndex] : undefined;
        const shiftTeamId = shiftTeamByName?.shiftTeamId ?? shiftTeamByIndex?.shiftTeamId;

        return [
            {
                teamId: team.id,
                year: latestSchedule.year,
                month: latestSchedule.month,
                ...(typeof shiftTeamId === 'number' ? {shiftTeamId} : {}),
            },
        ];
    });
};

const normalizeScheduleRow = (row: TOnboardingScheduleRowDraft): TOnboardingScheduleRowDraft => ({
    ...createScheduleRow(row),
    name: row.name,
    divisionNum: normalizeDivisionNum(row.divisionNum),
    shifts: Object.fromEntries(Object.entries(row.shifts).map(([day, value]) => [day, value.trim()])),
});
const SCHEDULE_OFF_SHIFT_ALIASES = new Set([
    'O',
    '/',
    '-',
    'OFF',
    DEFAULT_OFF_SHIFT_ALIASES.off,
    DEFAULT_OFF_SHIFT_ALIASES.rest,
    DEFAULT_OFF_SHIFT_ALIASES.leave,
    '\u4F11',
    '\u4F11\u307F',
    '\u4F11\u65E5',
    '\u516C\u4F11',
]);
const DEFAULT_SCHEDULE_OFF_SHIFT_SHORT_NAME = 'O';
const getScheduleOffShiftShortName = (value: string): string | null => {
    const normalized = normalizeOnboardingShiftCode(value);

    if (!normalized || !SCHEDULE_OFF_SHIFT_ALIASES.has(normalized)) return null;

    return normalized === 'OFF' ? DEFAULT_SCHEDULE_OFF_SHIFT_SHORT_NAME : normalized;
};

export const getShiftTypesForNewUpload = (types: TOnboardingWardShiftType[]) =>
    types.flatMap((type) => {
        if (!type.importedCode) return [type];

        if (
            type.mappingStatus !== 'CONFIRMED' ||
            !type.shortName.trim() ||
            hasInvalidShiftShortNameLengthInput(type.shortName) ||
            hasInvalidShiftShortNameEntryKey(type.shortName)
        )
            return [];

        const {importedCode: _importedCode, ...configured} = type;

        return [configured];
    });

export const getScheduleSourceCodes = (types: TOnboardingWardShiftType[]) =>
    new Set(
        types.flatMap((type) => [
            ...(type.importedCode ? [type.importedCode] : []),
            ...(isOnboardingShiftMappingResolved(type.mappingStatus) && getShiftShortNameValueKey(type.shortName) === 'OFF'
                ? [type.shortName, 'OFF']
                : []),
        ]),
    );
const shiftCodeKey = (value: string, importedCodes?: Set<string>) =>
    importedCodes?.has(value) ? value : normalizeOnboardingShiftCode(value);
const normalizeScheduleShiftShortName = (value: string, importedCodes?: Set<string>): string | null => {
    if (importedCodes?.has(value)) return value;

    const normalized = normalizeOnboardingShiftCode(value);

    if (importedCodes?.has(normalized)) return normalized;

    return normalized === 'OFF' ? DEFAULT_SCHEDULE_OFF_SHIFT_SHORT_NAME : normalized || null;
};
const normalizeShiftCodeToRemap = (value: string | undefined) => {
    const normalized = value ? normalizeOnboardingShiftCode(value) : '';

    return normalized || null;
};
const getShiftTypeRemapCodes = (shiftType: TOnboardingWardShiftType, shiftTypes: TOnboardingWardShiftType[]) => {
    const codes = new Set<string>();
    const importedCodes = getScheduleSourceCodes(shiftTypes);
    const oldShortName = shiftCodeKey(shiftType.shortName, importedCodes);
    const oldShortNameIsDuplicated = shiftTypes.some(
        (candidate) =>
            candidate.id !== shiftType.id &&
            (candidate.importedCode || shiftType.importedCode
                ? shiftCodeKey(candidate.shortName, importedCodes) === oldShortName
                : getShiftShortNameValueKey(candidate.shortName) === getShiftShortNameValueKey(oldShortName)),
    );

    if (oldShortName && !oldShortNameIsDuplicated) {
        codes.add(oldShortName);
    }

    shiftType.shortNameAliases?.forEach((alias) => {
        const normalizedAlias = shiftCodeKey(alias, importedCodes);

        if (normalizedAlias) {
            codes.add(normalizedAlias);
        }
    });

    return codes;
};
const hasDuplicateShiftShortName = (shiftTypes: TOnboardingWardShiftType[], shiftTypeId: string, shortName: string | null) => {
    if (!shortName) {
        return false;
    }

    const shortNameKey = getShiftShortNameValueKey(shortName);

    if (!shortNameKey) {
        return false;
    }

    return shiftTypes.some((shiftType) => shiftType.id !== shiftTypeId && getShiftShortNameValueKey(shiftType.shortName) === shortNameKey);
};
const remapScheduleInputsShiftCode = (
    scheduleInputs: TOnboardingWardDraft['scheduleInputs'],
    fromCodes: Set<string>,
    toCode: string,
    importedCodes?: Set<string>,
): TOnboardingWardDraft['scheduleInputs'] =>
    Object.fromEntries(
        Object.entries(scheduleInputs ?? {}).map(([teamId, teamScheduleInputs]) => [
            teamId,
            Object.fromEntries(
                Object.entries(teamScheduleInputs ?? {}).map(([monthKey, schedule]) => [
                    monthKey,
                    schedule
                        ? {
                              ...schedule,
                              rows: schedule.rows.map((row) => ({
                                  ...row,
                                  shifts: Object.fromEntries(
                                      Object.entries(row.shifts).map(([day, value]) => [
                                          day,
                                          fromCodes.has(shiftCodeKey(value, importedCodes)) ? toCode : value,
                                      ]),
                                  ),
                              })),
                          }
                        : undefined,
                ]),
            ),
        ]),
    );
const remapNurseInitialShiftCode = (
    nurses: TOnboardingNurseDraft[],
    fromCodes: Set<string>,
    toCode: string,
    importedCodes?: Set<string>,
): TOnboardingNurseDraft[] =>
    nurses.map((nurse) => ({
        ...nurse,
        initialShifts: nurse.initialShifts.map((shift) =>
            fromCodes.has(shiftCodeKey(shift.shiftShortName, importedCodes)) ? {...shift, shiftShortName: toCode} : shift,
        ),
    }));
const getActiveShiftTypeIds = (shiftTypes: TOnboardingWardShiftType[]) =>
    shiftTypes.filter(isOnboardingShiftTypeActive).map((shiftType) => shiftType.id);
const getScheduleInputOffShiftShortName = (scheduleInputs: TOnboardingWardDraft['scheduleInputs'], importedCodes: Set<string>): string => {
    const stats = new Map<string, {count: number; firstSeen: number}>();

    let sequence = 0;

    for (const teamScheduleInputs of Object.values(scheduleInputs ?? {})) {
        for (const schedule of Object.values(teamScheduleInputs ?? {})) {
            if (!schedule) continue;

            for (const row of schedule.rows) {
                const orderedShifts = Object.entries(row.shifts).sort(([leftDay], [rightDay]) => Number(leftDay) - Number(rightDay));

                for (const [, value] of orderedShifts) {
                    const offShortName = importedCodes.has(value) ? null : getScheduleOffShiftShortName(value);

                    if (!offShortName) continue;

                    const current = stats.get(offShortName);

                    stats.set(offShortName, {
                        count: (current?.count ?? 0) + 1,
                        firstSeen: current?.firstSeen ?? sequence,
                    });
                    sequence += 1;
                }
            }
        }
    }

    return (
        Array.from(stats.entries()).sort((left, right) => {
            if (left[1].count !== right[1].count) return right[1].count - left[1].count;

            return left[1].firstSeen - right[1].firstSeen;
        })[0]?.[0] ?? DEFAULT_SCHEDULE_OFF_SHIFT_SHORT_NAME
    );
};
const isShiftShortNameReferencedByScheduleInputs = (
    scheduleInputs: TOnboardingWardDraft['scheduleInputs'],
    shortName: string | null,
    sourceCodes: Set<string>,
) => {
    if (!shortName) {
        return false;
    }

    return Object.values(scheduleInputs ?? {}).some((teamScheduleInputs) =>
        Object.values(teamScheduleInputs ?? {}).some((schedule) =>
            schedule?.rows.some((row) =>
                Object.values(row.shifts).some((value) => normalizeScheduleShiftShortName(value, sourceCodes) === shortName),
            ),
        ),
    );
};
const isShiftShortNameReferencedByInitialShifts = (nurses: TOnboardingNurseDraft[], shortName: string | null, sourceCodes: Set<string>) => {
    if (!shortName) {
        return false;
    }

    return nurses.some((nurse) =>
        nurse.initialShifts.some((shift) => normalizeScheduleShiftShortName(shift.shiftShortName, sourceCodes) === shortName),
    );
};
const isShiftTypeReferencedByInitialSchedules = (draft: TOnboardingWardDraft, shiftType: TOnboardingWardShiftType) => {
    const shortName = normalizeShiftCodeToRemap(shiftType.shortName);
    const sourceCodes = getScheduleSourceCodes([...draft.shiftTypes, ...(draft.scheduleInputState?.shiftTypes ?? [])]);

    return (
        isShiftShortNameReferencedByScheduleInputs(draft.scheduleInputs, shortName, sourceCodes) ||
        isShiftShortNameReferencedByInitialShifts(draft.nurses, shortName, sourceCodes)
    );
};
const replacePossibleShiftTypeId = (shiftTypeIds: string[], fromShiftTypeId: string, toShiftTypeId: string) => {
    if (!shiftTypeIds.includes(fromShiftTypeId)) {
        return shiftTypeIds.filter((shiftTypeId) => shiftTypeId !== toShiftTypeId);
    }

    const nextShiftTypeIds = shiftTypeIds
        .filter((shiftTypeId) => shiftTypeId !== toShiftTypeId)
        .map((shiftTypeId) => (shiftTypeId === fromShiftTypeId ? toShiftTypeId : shiftTypeId));

    return nextShiftTypeIds.includes(toShiftTypeId) ? nextShiftTypeIds : [...nextShiftTypeIds, toShiftTypeId];
};
const collectObservedScheduleCodes = (scheduleInputs: TOnboardingWardDraft['scheduleInputs'], importedCodes: Set<string>): Set<string> => {
    const codes = new Set<string>();

    for (const team of Object.values(scheduleInputs ?? {})) {
        for (const schedule of Object.values(team ?? {})) {
            for (const row of schedule?.rows ?? []) {
                for (const value of Object.values(row.shifts)) {
                    const code = normalizeScheduleShiftShortName(value, importedCodes);

                    if (code) codes.add(code);
                }
            }
        }
    }

    return codes;
};
const isScheduleInputGeneratedShiftType = (shiftType: TOnboardingWardShiftType) => {
    if (shiftType.source === 'schedule-input') {
        return shiftType.mappingStatus !== 'CONFIRMED';
    }

    const shortName = normalizeScheduleShiftShortName(shiftType.shortName);

    if (!shortName || CORE_SHIFT_SHORT_NAMES.has(shortName)) {
        return false;
    }

    return (
        !shiftType.isDefault &&
        !shiftType.isOff &&
        shiftType.classification === 'OTHER_WORK' &&
        shiftType.startTime.trim() === '' &&
        shiftType.endTime.trim() === '' &&
        normalizeOnboardingShiftCode(shiftType.name) === shortName
    );
};
const setPreviousScheduleProtection = (shiftType: TOnboardingWardShiftType, shouldProtect: boolean): TOnboardingWardShiftType => {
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
export const syncScheduleInputShiftTypes = (
    shiftTypes: TOnboardingWardShiftType[],
    scheduleInputs: TOnboardingWardDraft['scheduleInputs'],
    rotationMode: TOnboardingRotationMode,
): TOnboardingWardShiftType[] => {
    const importedCodes = getScheduleSourceCodes(shiftTypes);
    const observedScheduleShortNames = collectObservedScheduleCodes(scheduleInputs, importedCodes);
    const scheduleShortNames = new Set(observedScheduleShortNames);

    scheduleShortNames.delete(DEFAULT_SCHEDULE_OFF_SHIFT_SHORT_NAME);

    const offShortName = getScheduleInputOffShiftShortName(scheduleInputs, importedCodes);
    const existingShortNames = new Set<string>();
    const usedColors = new Set<string>();
    const nextShiftTypes = shiftTypes.flatMap((shiftType) => {
        // Codes observed in a previous schedule take precedence over the new default A seed.
        if (
            observedScheduleShortNames.size > 0 &&
            shiftType.autoSeeded === true &&
            shiftType.classification === 'ANNUAL_LEAVE' &&
            !shiftType.protectedByPreviousSchedule &&
            shiftType.source !== 'schedule-input'
        )
            return [];

        const shortName = shiftCodeKey(shiftType.shortName, importedCodes);
        const isUnselectedDefaultOff =
            offShortName !== DEFAULT_SCHEDULE_OFF_SHIFT_SHORT_NAME &&
            shortName === DEFAULT_SCHEDULE_OFF_SHIFT_SHORT_NAME &&
            shiftType.isDefault &&
            shiftType.isOff;
        const shouldProtect = Boolean(shortName && observedScheduleShortNames.has(shortName));
        const shouldReplaceAutomaticTwoShiftSeed =
            shouldProtect && shiftType.autoSeeded === true && isAmbiguousPreviousScheduleTwoShiftCode(shortName);
        const observedAutomaticMapping =
            shouldProtect && shiftType.autoSeeded === true ? getAutomaticPreviousScheduleShiftMapping(shortName, rotationMode) : null;
        const shiftTypeForPreviousSchedule = shouldReplaceAutomaticTwoShiftSeed
            ? {
                  ...shiftType,
                  name: shortName,
                  startTime: '',
                  endTime: '',
                  isDefault: false,
                  isOff: false,
                  isCounted: true,
                  classification: 'OTHER_WORK' as const,
                  rotationSystem: 'NONE' as const,
                  paidMinutes: null,
                  source: 'schedule-input' as const,
                  autoSeeded: false,
                  mappingStatus: 'CONFIRMED' as const,
                  mappingRecommendation: undefined,
              }
            : observedAutomaticMapping && observedAutomaticMapping.classification !== 'OFF'
              ? {
                    ...shiftType,
                    classification: observedAutomaticMapping.classification,
                    rotationSystem: observedAutomaticMapping.rotationSystem,
                    source: 'schedule-input' as const,
                    mappingStatus: 'AUTO_MATCHED' as const,
                    mappingRecommendation: undefined,
                }
              : shiftType;
        const nextShiftType = setPreviousScheduleProtection(shiftTypeForPreviousSchedule, shouldProtect);
        const isUnobservedAutoSeed =
            observedScheduleShortNames.size > 0 &&
            nextShiftType.autoSeeded === true &&
            nextShiftType.source !== 'schedule-input' &&
            !shouldProtect;
        const shouldRemove =
            isUnselectedDefaultOff ||
            isUnobservedAutoSeed ||
            (isScheduleInputGeneratedShiftType(nextShiftType) && !observedScheduleShortNames.has(shortName));

        if (shouldRemove) {
            return [];
        }

        if (shortName) {
            existingShortNames.add(shortName);
        }

        usedColors.add(nextShiftType.color);

        return [nextShiftType];
    });

    Array.from(scheduleShortNames).forEach((shortName) => {
        if (existingShortNames.has(shortName)) {
            return;
        }

        const color = getAvailableOnboardingShiftColor(usedColors, nextShiftTypes.length - CORE_SHIFT_SHORT_NAMES.size);

        existingShortNames.add(shortName);
        usedColors.add(color);
        nextShiftTypes.push(createScheduleInputShiftType(shortName, color, rotationMode));
    });

    const shiftTypesWithUniqueAutomaticMappings = nextShiftTypes.map((shiftType) => {
        if (shiftType.mappingStatus !== 'AUTO_MATCHED' || isUniqueAutomaticPreviousScheduleShiftMapping(shiftType, nextShiftTypes)) {
            return shiftType;
        }

        return {
            ...shiftType,
            startTime: '',
            endTime: '',
            isDefault: false,
            isOff: false,
            isCounted: true,
            classification: 'OTHER_WORK' as const,
            rotationSystem: 'NONE' as const,
            paidMinutes: null,
            mappingStatus: 'UNASSIGNED' as const,
        };
    });
    const importedMappedSlots = new Set(
        shiftTypesWithUniqueAutomaticMappings
            .filter((shiftType) => shiftType.source === 'schedule-input' && isOnboardingShiftMappingResolved(shiftType.mappingStatus))
            .map((shiftType) => `${resolveOnboardingRotationSystem(shiftType)}:${shiftType.classification}`),
    );

    return orderOnboardingShiftTypes(
        shiftTypesWithUniqueAutomaticMappings.filter((shiftType) => {
            if (!shiftType.autoSeeded || shiftType.protectedByPreviousSchedule || shiftType.source === 'schedule-input') {
                return true;
            }

            const slot = `${resolveOnboardingRotationSystem(shiftType)}:${shiftType.classification}`;

            return !importedMappedSlots.has(slot);
        }),
    );
};
const pruneUnavailableShiftTypeIds = (nurses: TOnboardingNurseDraft[], shiftTypes: TOnboardingWardShiftType[]): TOnboardingNurseDraft[] => {
    const availableShiftTypeIds = new Set(getActiveShiftTypeIds(shiftTypes));

    return nurses.map((nurse) => ({
        ...nurse,
        possibleShiftTypeIds: nurse.possibleShiftTypeIds.filter((shiftTypeId) => availableShiftTypeIds.has(shiftTypeId)),
    }));
};
const toScheduleInitialShiftDate = (year: number, month: number, day: number) =>
    `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
export const buildScheduleInitialShifts = (
    schedule: TOnboardingTeamScheduleDraft,
    row: TOnboardingScheduleRowDraft,
    importedCodes: Set<string>,
): TOnboardingNurseDraft['initialShifts'] => {
    const daysInMonth = new Date(schedule.year, schedule.month, 0).getDate();

    return Object.entries(row.shifts)
        .flatMap(([dayKey, value]) => {
            const day = Number(dayKey);
            const shiftShortName = normalizeScheduleShiftShortName(value, importedCodes);

            if (!Number.isInteger(day) || day < 1 || day > daysInMonth || !shiftShortName) {
                return [];
            }

            return [
                {
                    date: toScheduleInitialShiftDate(schedule.year, schedule.month, day),
                    shiftShortName,
                },
            ];
        })
        .sort((left, right) => left.date.localeCompare(right.date));
};

export const applyScheduleInputDraft = (
    draft: TOnboardingWardDraft,
    teamId: string,
    schedule: TOnboardingTeamScheduleDraft,
    labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS,
): TOnboardingWardDraft => {
    if (!teamId) {
        return draft;
    }

    const monthKey = getScheduleMonthKey(schedule.year, schedule.month);

    let updatedTeamScheduleInputs: TOnboardingTeamScheduleInputDraft = {
        ...(draft.scheduleInputs?.[teamId] ?? {}),
        [monthKey]: {
            year: schedule.year,
            month: schedule.month,
            rows: schedule.rows.map(normalizeScheduleRow),
        },
    };
    let nextScheduleInputs = {
        ...(draft.scheduleInputs ?? {}),
        [teamId]: updatedTeamScheduleInputs,
    };

    const importedCodes = getScheduleSourceCodes(draft.shiftTypes);
    const primaryOffShortName = getScheduleInputOffShiftShortName(nextScheduleInputs, importedCodes);
    const offAliases = new Set(
        Array.from(SCHEDULE_OFF_SHIFT_ALIASES)
            .map(normalizeOnboardingShiftCode)
            .filter((shortName): shortName is string => Boolean(shortName)),
    );

    for (const code of importedCodes) offAliases.delete(code);

    const hasDarkOffAlias = schedule.rows.some((row) =>
        Object.values(row.shifts).some((value) => !importedCodes.has(value) && isOnboardingDarkOffShiftCode(value)),
    );

    nextScheduleInputs = remapScheduleInputsShiftCode(nextScheduleInputs, offAliases, primaryOffShortName, importedCodes);
    updatedTeamScheduleInputs = nextScheduleInputs[teamId] ?? updatedTeamScheduleInputs;

    const existingTeamNurses = draft.nurses.filter((nurse) => nurse.teamId === teamId);
    const otherNurses = draft.nurses.filter((nurse) => nurse.teamId !== teamId);
    const existingNurseById = new Map(existingTeamNurses.map((nurse) => [nurse.id, nurse]));
    const nextNurseById = new Map<string, TOnboardingNurseDraft>();
    const nextNurseIdByName = new Map<string, string>();
    const nextShiftTypes = syncScheduleInputShiftTypes(draft.shiftTypes, nextScheduleInputs, draft.rotationMode).map((type) =>
        hasDarkOffAlias && normalizeOnboardingShiftCode(type.shortName) === primaryOffShortName && !type.isColorCustomized
            ? {...type, color: SCHEDULE_SLASH_COLOR}
            : type,
    );
    const possibleShiftTypeIds = nextShiftTypes
        .filter((shiftType) => isOnboardingShiftTypeActive(shiftType) && !shiftType.isOff)
        .map((shiftType) => shiftType.id);
    const defaultEmploymentDate = new Date().toISOString().slice(0, 10);
    const nurseIdByRowKey = new Map<string, string>();
    const getRowKey = (scheduleMonthKey: string, rowId: string) => `${scheduleMonthKey}:${rowId}`;

    Object.entries(updatedTeamScheduleInputs).forEach(([scheduleMonthKey, teamSchedule]) => {
        teamSchedule?.rows.forEach((row) => {
            const trimmedName = row.name.trim();

            if (!trimmedName) {
                return;
            }

            const existingNextNurseId = nextNurseIdByName.get(trimmedName);
            const existingNextNurse = existingNextNurseId ? nextNurseById.get(existingNextNurseId) : undefined;
            const exactNurse = row.nurseId ? (nextNurseById.get(row.nurseId) ?? existingNurseById.get(row.nurseId)) : undefined;
            const sameNameNurse =
                existingNextNurse ?? existingTeamNurses.find((nurse) => !nextNurseById.has(nurse.id) && nurse.name.trim() === trimmedName);
            const nextNurse =
                exactNurse ??
                sameNameNurse ??
                createNurse({
                    teamId,
                    divisionNum: normalizeDivisionNum(row.divisionNum),
                    name: trimmedName,
                    memo: '',
                    isWorker: true,
                    employmentDate: defaultEmploymentDate,
                    possibleShiftTypeIds,
                });
            const normalizedNurse = {
                ...nextNurse,
                teamId,
                divisionNum: normalizeDivisionNum(row.divisionNum),
                name: trimmedName,
            };

            nextNurseById.set(normalizedNurse.id, normalizedNurse);
            nextNurseIdByName.set(trimmedName, normalizedNurse.id);
            nurseIdByRowKey.set(getRowKey(scheduleMonthKey, row.id), normalizedNurse.id);
        });
    });

    const updatedTeamScheduleInputsWithNurseIds = Object.fromEntries(
        Object.entries(updatedTeamScheduleInputs).map(([scheduleMonthKey, teamSchedule]) => [
            scheduleMonthKey,
            teamSchedule
                ? {
                      ...teamSchedule,
                      rows: teamSchedule.rows.map((row) => ({
                          ...row,
                          nurseId: row.name.trim() ? (nurseIdByRowKey.get(getRowKey(scheduleMonthKey, row.id)) ?? row.nurseId) : null,
                      })),
                  }
                : undefined,
        ]),
    );
    const initialShiftsByNurseId = new Map<string, TOnboardingNurseDraft['initialShifts']>();

    Object.values(updatedTeamScheduleInputsWithNurseIds).forEach((teamSchedule) => {
        teamSchedule?.rows.forEach((row) => {
            if (!row.nurseId) {
                return;
            }

            initialShiftsByNurseId.set(row.nurseId, [
                ...(initialShiftsByNurseId.get(row.nurseId) ?? []),
                ...buildScheduleInitialShifts(teamSchedule, row, importedCodes),
            ]);
        });
    });

    const inputDivisionByNurseId = new Map(
        updatedTeamScheduleInputsWithNurseIds[monthKey]?.rows.flatMap((row) =>
            row.nurseId ? [[row.nurseId, normalizeDivisionNum(row.divisionNum)] as const] : [],
        ),
    );
    const nextTeamNurses = Array.from(nextNurseById.values()).map((nurse) => ({
        ...nurse,
        divisionNum: inputDivisionByNurseId.get(nurse.id) ?? normalizeDivisionNum(nurse.divisionNum),
        possibleShiftTypeIds: getActiveShiftTypeIds(nextShiftTypes),
        initialShifts: (initialShiftsByNurseId.get(nurse.id) ?? []).sort((left, right) => left.date.localeCompare(right.date)),
    }));
    const nextNurses = pruneUnavailableShiftTypeIds([...otherNurses, ...nextTeamNurses], nextShiftTypes);
    const nextTeamDivisionNums = nextNurses.filter((nurse) => nurse.teamId === teamId).map((nurse) => nurse.divisionNum);
    const nextTeams = draft.teams.map((team) =>
        team.id === teamId
            ? normalizeTeam(team, nextTeamDivisionNums)
            : normalizeTeam(
                  team,
                  nextNurses.filter((nurse) => nurse.teamId === team.id).map((nurse) => nurse.divisionNum),
              ),
    );

    return ensureOnboardingAnnualLeave(
        normalizeOnboardingDivisions({
            ...draft,
            shiftTypes: nextShiftTypes,
            teams: nextTeams,
            nurses: nextNurses,
            scheduleInputs: {
                ...(draft.scheduleInputs ?? {}),
                [teamId]: updatedTeamScheduleInputsWithNurseIds,
            },
        }),
        labels,
    );
};

const updateScheduleRowsAfterDivisionBoundary = (
    schedule: TOnboardingTeamScheduleDraft,
    boundaryRowId: string,
    changeValue: 1 | -1,
): {schedule: TOnboardingTeamScheduleDraft; boundaryDivisionNum: number} | null => {
    const boundaryIndex = schedule.rows.findIndex((row) => row.id === boundaryRowId);
    const boundaryRow = schedule.rows[boundaryIndex];

    if (!boundaryRow || boundaryIndex >= schedule.rows.length - 1) {
        return null;
    }

    const boundaryDivisionNum = normalizeDivisionNum(boundaryRow.divisionNum);
    const rows = schedule.rows.map((row, rowIndex) =>
        rowIndex > boundaryIndex
            ? {
                  ...row,
                  divisionNum: normalizeDivisionNum(row.divisionNum) + changeValue,
              }
            : row,
    );

    return {
        boundaryDivisionNum,
        schedule: {
            ...schedule,
            rows,
        },
    };
};

export const addScheduleDivisionAfterRowDraft = (
    draft: TOnboardingWardDraft,
    teamId: string,
    schedule: TOnboardingTeamScheduleDraft,
    boundaryRowId: string,
): TOnboardingWardDraft => {
    const team = draft.teams.find((candidate) => candidate.id === teamId);
    const result = updateScheduleRowsAfterDivisionBoundary(schedule, boundaryRowId, 1);

    if (!team || !result) {
        return draft;
    }

    return applyScheduleInputDraft(
        {
            ...shiftOnboardingDivisionTargets(draft, teamId, result.boundaryDivisionNum, 1),
            teams: draft.teams.map((candidate) =>
                candidate.id === teamId
                    ? {
                          ...candidate,
                          divisions: shiftTeamDivisionsAfterBoundary(team.divisions, result.boundaryDivisionNum, 1),
                      }
                    : candidate,
            ),
        },
        teamId,
        result.schedule,
    );
};

export const deleteScheduleDivisionDraft = (
    draft: TOnboardingWardDraft,
    teamId: string,
    schedule: TOnboardingTeamScheduleDraft,
    divisionNum: number,
): TOnboardingWardDraft => {
    const normalizedDivisionNum = normalizeDivisionNum(divisionNum);
    const previousDivisionNum = normalizedDivisionNum - 1;
    const team = draft.teams.find((candidate) => candidate.id === teamId);

    if (!team || normalizedDivisionNum <= DEFAULT_ONBOARDING_DIVISION_NUM) {
        return draft;
    }

    const previousBoundaryRow = [...schedule.rows].reverse().find((row) => normalizeDivisionNum(row.divisionNum) === previousDivisionNum);

    if (!previousBoundaryRow) {
        return draft;
    }

    const result = updateScheduleRowsAfterDivisionBoundary(schedule, previousBoundaryRow.id, -1);

    if (!result) {
        return draft;
    }

    return applyScheduleInputDraft(
        {
            ...shiftOnboardingDivisionTargets(draft, teamId, previousDivisionNum, -1),
            teams: draft.teams.map((candidate) =>
                candidate.id === teamId
                    ? {
                          ...candidate,
                          divisions: shiftTeamDivisionsAfterBoundary(team.divisions, previousDivisionNum, -1),
                      }
                    : candidate,
            ),
        },
        teamId,
        result.schedule,
    );
};

const createUniqueUploadedTeamName = (
    rawTeamName: string,
    teamIndex: number,
    usedTeamNames: Set<string>,
    labels: TOnboardingDraftLabels,
) => {
    const baseName = rawTeamName.trim() || getDefaultTeamName(teamIndex + 1, labels);

    let nextName = baseName;
    let suffix = 2;

    while (usedTeamNames.has(nextName)) {
        nextName = `${baseName} ${suffix}`;
        suffix += 1;
    }

    usedTeamNames.add(nextName);

    return nextName;
};

export const applyUploadedScheduleTemplateDraft = (
    draft: TOnboardingWardDraft,
    {
        fileName,
        year,
        month,
        teamSchedules,
        monthlySchedules,
    }: {
        fileName: string;
        year: number;
        month: number;
        teamSchedules: TOnboardingUploadedTeamSchedule[];
        // 같은 파일에서 함께 읽은 다른 달들. 팀과 간호사 명단은 위 {year, month} 가 정하고,
        // 여기 담긴 달은 근무표 칸만 채운다.
        monthlySchedules?: TOnboardingUploadedMonthlySchedule[];
    },
    labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS,
): {draft: TOnboardingWardDraft; activeTeamId: string | null} => {
    const normalizedTeamSchedules = teamSchedules
        .map((teamSchedule) => ({
            ...teamSchedule,
            rows: teamSchedule.rows.filter((row) => row.name.trim() || Object.values(row.shifts).some((shift) => shift.trim())),
        }))
        .filter((teamSchedule) => teamSchedule.rows.length > 0);

    if (normalizedTeamSchedules.length === 0) {
        return {draft, activeTeamId: null};
    }

    const monthKey = getScheduleMonthKey(year, month);
    const usedTeamNames = new Set<string>();
    const possibleCodesByNurseId = new Map<string, string[]>();
    const teamsByImportedName = new Map<string, TOnboardingTeamDraft>();
    const defaultEmploymentDate = new Date().toISOString().slice(0, 10);
    const teams: TOnboardingTeamDraft[] = [];
    const nurses: TOnboardingNurseDraft[] = [];
    const scheduleInputs: TOnboardingWardDraft['scheduleInputs'] = {};

    normalizedTeamSchedules.forEach((teamSchedule, teamIndex) => {
        const divisionNameByNum = new Map<number, string>();

        teamSchedule.rows.forEach((row) => {
            const divisionNum = normalizeDivisionNum(row.divisionNum);

            if (!divisionNameByNum.has(divisionNum)) {
                const divisionName = row.divisionName?.trim();

                divisionNameByNum.set(divisionNum, divisionName?.length ? divisionName : getDivisionFallbackLabel(divisionNum));
            }
        });

        const team = {
            id: createId('team'),
            name: createUniqueUploadedTeamName(teamSchedule.teamName, teamIndex, usedTeamNames, labels),
            divisions:
                divisionNameByNum.size > 0
                    ? Array.from(divisionNameByNum.entries())
                          .sort(([left], [right]) => left - right)
                          .map(([divisionNum, name]) => createTeamDivision(divisionNum, name))
                    : [createTeamDivision()],
        };
        const nurseIdByName = new Map<string, string>();

        teams.push(team);
        teamsByImportedName.set(teamSchedule.teamName, team);

        scheduleInputs[team.id] = {
            [monthKey]: {
                year,
                month,
                rows: teamSchedule.rows.map((row) => {
                    const trimmedName = row.name.trim();
                    const rowDivisionNum = normalizeDivisionNum(row.divisionNum);
                    const shifts = Object.fromEntries(
                        Object.entries(row.shifts)
                            .map(([day, shift]) => [day, shift.trim()])
                            .filter(([, shift]) => shift),
                    );

                    let nurseId: string | null = null;

                    if (trimmedName) {
                        nurseId = nurseIdByName.get(trimmedName) ?? null;

                        if (!nurseId) {
                            const nurse = createNurse({
                                teamId: team.id,
                                divisionNum: rowDivisionNum,
                                name: trimmedName,
                                memo: row.nurseSettings?.memo ?? '',
                                isWorker: row.nurseSettings?.isWorker ?? true,
                                employmentDate: row.nurseSettings?.employmentDate ?? defaultEmploymentDate,
                                isPreceptor: row.nurseSettings?.isPreceptor,
                                isPreceptee: row.nurseSettings?.isPreceptee,
                                possibleShiftTypeIds: [],
                            });

                            nurseId = nurse.id;
                            nurseIdByName.set(trimmedName, nurse.id);

                            if (row.nurseSettings?.possibleShiftShortNames?.length) {
                                possibleCodesByNurseId.set(nurse.id, row.nurseSettings.possibleShiftShortNames);
                            }

                            nurses.push(nurse);
                        }
                    }

                    return createScheduleRow({
                        nurseId,
                        divisionNum: rowDivisionNum,
                        name: trimmedName,
                        shifts,
                    });
                }),
            },
        };
    });

    // 월별 탭을 여러 장 읽었으면 나머지 달도 같은 팀·간호사에 이어 붙인다.
    // 달마다 팀을 새로 만들면 같은 사람이 달 수만큼 복제된다.
    (monthlySchedules ?? []).forEach((monthlySchedule) => {
        const otherMonthKey = getScheduleMonthKey(monthlySchedule.year, monthlySchedule.month);

        if (otherMonthKey === monthKey) {
            return;
        }

        monthlySchedule.teamSchedules.forEach((teamSchedule) => {
            const team = teamsByImportedName.get(teamSchedule.teamName);

            if (!team) {
                return;
            }

            const nurseIdByName = new Map(nurses.filter((nurse) => nurse.teamId === team.id).map((nurse) => [nurse.name, nurse.id]));
            const rows = teamSchedule.rows
                .filter((row) => row.name.trim() || Object.values(row.shifts).some((shift) => shift.trim()))
                .map((row) => {
                    const trimmedName = row.name.trim();

                    return createScheduleRow({
                        nurseId: trimmedName ? (nurseIdByName.get(trimmedName) ?? null) : null,
                        divisionNum: normalizeDivisionNum(row.divisionNum),
                        name: trimmedName,
                        shifts: Object.fromEntries(
                            Object.entries(row.shifts)
                                .map(([day, shift]) => [day, shift.trim()])
                                .filter(([, shift]) => shift),
                        ),
                    });
                });

            if (rows.length === 0) {
                return;
            }

            scheduleInputs[team.id] = {
                ...scheduleInputs[team.id],
                [otherMonthKey]: {year: monthlySchedule.year, month: monthlySchedule.month, rows},
            };
        });
    });

    // Populate assignments locally as part of the same import. The legacy preview API
    // accepts normalized abbreviations and cannot represent unresolved photo readings.
    const importedCodes = getScheduleSourceCodes(draft.shiftTypes);

    if (importedCodes.size) {
        const nursesById = new Map(nurses.map((nurse) => [nurse.id, nurse]));

        for (const team of Object.values(scheduleInputs)) {
            for (const schedule of Object.values(team ?? {})) {
                for (const row of schedule?.rows ?? []) {
                    const nurse = row.nurseId ? nursesById.get(row.nurseId) : undefined;

                    if (nurse && schedule) nurse.initialShifts.push(...buildScheduleInitialShifts(schedule, row, importedCodes));
                }
            }
        }
    }

    const imported = ensureOnboardingAnnualLeave(
        normalizeOnboardingDivisions({
            ...draft,
            uploadedFileName: fileName,
            shiftTypes: syncScheduleInputShiftTypes(draft.shiftTypes, scheduleInputs, draft.rotationMode),
            teams,
            nurses,
            scheduleInputs,
        }),
        labels,
    );
    const activeShiftIdsByCode = new Map(
        imported.shiftTypes
            .filter(isOnboardingShiftTypeActive)
            .map((shiftType) => [shiftCodeKey(shiftType.shortName, importedCodes), shiftType.id]),
    );
    const defaultPossibleShiftTypeIds = getActiveShiftTypeIds(imported.shiftTypes);

    return {
        draft: applyRosterAvailability({
            ...imported,
            nurses: imported.nurses.map((nurse) => {
                const possibleShiftTypeIds = (possibleCodesByNurseId.get(nurse.id) ?? [])
                    .map((code) => activeShiftIdsByCode.get(shiftCodeKey(code, importedCodes)))
                    .filter((id): id is string => Boolean(id));

                return {...nurse, possibleShiftTypeIds: possibleShiftTypeIds.length ? possibleShiftTypeIds : defaultPossibleShiftTypeIds};
            }),
        }),
        activeTeamId: teams[0]?.id ?? null,
    };
};

export const mergeImportedShiftTypeDraft = (draft: TOnboardingWardDraft, sourceId: string, targetId: string): TOnboardingWardDraft => {
    const source = draft.shiftTypes.find((type) => type.id === sourceId);
    const target = draft.shiftTypes.find((type) => type.id === targetId);

    if (
        !source?.importedCode ||
        !target ||
        sourceId === targetId ||
        !isOnboardingShiftTypeActive(target) ||
        !isOnboardingShiftMappingResolved(target.mappingStatus) ||
        !target.shortName.trim() ||
        hasInvalidShiftShortNameLengthInput(target.shortName) ||
        hasInvalidShiftShortNameEntryKey(target.shortName)
    )
        return draft;

    const importedCodes = getScheduleSourceCodes(draft.shiftTypes);
    const fromCodes = getShiftTypeRemapCodes(source, draft.shiftTypes);

    return {
        ...draft,
        shiftTypes: draft.shiftTypes
            .filter((type) => type.id !== sourceId)
            .map((type) =>
                type.id === targetId
                    ? {
                          ...type,
                          protectedByPreviousSchedule: true,
                          autoSeeded: false,
                          shortNameAliases: Array.from(new Set([...(type.shortNameAliases ?? []), ...fromCodes])),
                      }
                    : type,
            ),
        nurses: remapNurseInitialShiftCode(draft.nurses, fromCodes, target.shortName, importedCodes).map((nurse) => ({
            ...nurse,
            possibleShiftTypeIds: Array.from(new Set(nurse.possibleShiftTypeIds.map((id) => (id === sourceId ? targetId : id)))),
        })),
    };
};

export const updateShiftTypeDraft = (
    draft: TOnboardingWardDraft,
    shiftTypeId: string,
    updater: Partial<TOnboardingWardShiftType>,
): TOnboardingWardDraft => {
    const targetShiftType = draft.shiftTypes.find((shiftType) => shiftType.id === shiftTypeId);

    if (
        isLastOnboardingAnnualLeave(draft.shiftTypes, shiftTypeId) &&
        (updater.isActive === false ||
            (updater.classification != null && updater.classification !== 'ANNUAL_LEAVE') ||
            updater.mappingStatus === 'UNASSIGNED')
    )
        return draft;

    const effectiveUpdater = {...updater};

    if (Object.prototype.hasOwnProperty.call(effectiveUpdater, 'color')) {
        effectiveUpdater.isColorCustomized = true;
    }

    const isSemanticUpdate =
        Object.prototype.hasOwnProperty.call(effectiveUpdater, 'classification') ||
        Object.prototype.hasOwnProperty.call(effectiveUpdater, 'isOff') ||
        Object.prototype.hasOwnProperty.call(effectiveUpdater, 'rotationSystem');

    if (targetShiftType && Object.keys(effectiveUpdater).length > 0) {
        effectiveUpdater.autoSeeded = false;
    }

    if (isSemanticUpdate && effectiveUpdater.mappingStatus !== 'UNASSIGNED') {
        effectiveUpdater.mappingStatus = 'CONFIRMED';
        delete effectiveUpdater.mappingRecommendation;
    }

    if (targetShiftType?.protectedByPreviousSchedule && updater.isActive === false) {
        delete effectiveUpdater.isActive;

        if (Object.keys(effectiveUpdater).length === 0) {
            return draft;
        }
    }

    const isShortNameUpdate = Object.prototype.hasOwnProperty.call(effectiveUpdater, 'shortName');
    const nextShortName = isShortNameUpdate ? normalizeShiftCodeToRemap(effectiveUpdater.shortName) : null;
    const canRemapShortName =
        isShortNameUpdate && nextShortName && targetShiftType
            ? !hasDuplicateShiftShortName(draft.shiftTypes, shiftTypeId, nextShortName)
            : false;
    const remapCodes = canRemapShortName && targetShiftType ? getShiftTypeRemapCodes(targetShiftType, draft.shiftTypes) : new Set<string>();
    const shouldRemap = Boolean(nextShortName && remapCodes.size > 0 && !remapCodes.has(nextShortName));
    const archivedShiftTypeWithSameShortName =
        isShortNameUpdate && nextShortName
            ? draft.shiftTypes.find(
                  (shiftType) =>
                      shiftType.id !== shiftTypeId &&
                      !isOnboardingShiftTypeActive(shiftType) &&
                      normalizeShiftCodeToRemap(shiftType.shortName) === nextShortName,
              )
            : undefined;

    if (targetShiftType && archivedShiftTypeWithSameShortName) {
        const restoredShiftTypeWithCodeName = {
            ...archivedShiftTypeWithSameShortName,
            startTime: archivedShiftTypeWithSameShortName.startTime.trim()
                ? archivedShiftTypeWithSameShortName.startTime
                : targetShiftType.startTime,
            endTime: archivedShiftTypeWithSameShortName.endTime.trim()
                ? archivedShiftTypeWithSameShortName.endTime
                : targetShiftType.endTime,
            ...effectiveUpdater,
            id: archivedShiftTypeWithSameShortName.id,
            isActive: true,
        };
        const {source: _source, shortNameAliases: _shortNameAliases, ...restoredShiftType} = restoredShiftTypeWithCodeName;

        if (targetShiftType.importedCode && isOnboardingShiftMappingResolved(restoredShiftType.mappingStatus)) {
            const restoredDraft = {
                ...draft,
                shiftTypes: draft.shiftTypes.map((type) => (type.id === restoredShiftType.id ? restoredShiftType : type)),
            };

            return mergeImportedShiftTypeDraft(restoredDraft, targetShiftType.id, restoredShiftType.id);
        }

        return {
            ...draft,
            shiftTypes: draft.shiftTypes.flatMap((shiftType) => {
                if (shiftType.id === shiftTypeId) {
                    return [];
                }

                if (shiftType.id === archivedShiftTypeWithSameShortName.id) {
                    return [restoredShiftType];
                }

                return [shiftType];
            }),
            nurses: draft.nurses.map((nurse) => ({
                ...nurse,
                possibleShiftTypeIds: replacePossibleShiftTypeId(
                    nurse.possibleShiftTypeIds,
                    targetShiftType.id,
                    archivedShiftTypeWithSameShortName.id,
                ),
            })),
        };
    }

    let shiftTypes = draft.shiftTypes.map((shiftType) => {
        if (shiftType.id !== shiftTypeId) {
            return shiftType;
        }

        const nextAliases = new Set(
            isShortNameUpdate ? Array.from(getShiftTypeRemapCodes(shiftType, draft.shiftTypes)) : (shiftType.shortNameAliases ?? []),
        );
        const nextShiftType = {...shiftType, ...effectiveUpdater};

        if (nextAliases.size === 0) {
            return nextShiftType;
        }

        return {
            ...nextShiftType,
            shortNameAliases: Array.from(nextAliases),
        };
    });
    let nurses = draft.nurses;

    const updatedShiftType = shiftTypes.find((shiftType) => shiftType.id === shiftTypeId);

    if (
        isSemanticUpdate &&
        updatedShiftType?.source === 'schedule-input' &&
        isOnboardingShiftMappingResolved(updatedShiftType.mappingStatus)
    ) {
        const updatedRotationSystem = resolveOnboardingRotationSystem(updatedShiftType);
        const replaceableSeed = shiftTypes.find(
            (shiftType) =>
                shiftType.id !== updatedShiftType.id &&
                shiftType.autoSeeded === true &&
                !shiftType.protectedByPreviousSchedule &&
                isOnboardingShiftTypeActive(shiftType) &&
                resolveOnboardingRotationSystem(shiftType) === updatedRotationSystem &&
                shiftType.classification === updatedShiftType.classification,
        );

        if (replaceableSeed) {
            shiftTypes = shiftTypes.filter((shiftType) => shiftType.id !== replaceableSeed.id);
            nurses = nurses.map((nurse) => ({
                ...nurse,
                possibleShiftTypeIds: replacePossibleShiftTypeId(nurse.possibleShiftTypeIds, replaceableSeed.id, updatedShiftType.id),
            }));
        }
    }

    if (!shouldRemap || !nextShortName) {
        return {
            ...draft,
            shiftTypes,
            nurses,
        };
    }

    return {
        ...draft,
        shiftTypes,
        nurses: remapNurseInitialShiftCode(nurses, remapCodes, nextShortName, getScheduleSourceCodes(draft.shiftTypes)),
    };
};

export const addShiftTypeDraft = (draft: TOnboardingWardDraft): TOnboardingWardDraft => {
    if (draft.shiftTypes.filter(isOnboardingShiftTypeActive).length >= MAX_ONBOARDING_SHIFT_TYPES) {
        return draft;
    }

    const shiftType = createEmptyShiftType(draft.shiftTypes.filter(isOnboardingShiftTypeActive).length);

    return {
        ...draft,
        shiftTypes: [...draft.shiftTypes, shiftType],
        nurses: draft.nurses.map((nurse) => ({
            ...nurse,
            possibleShiftTypeIds: nurse.possibleShiftTypeIds.includes(shiftType.id)
                ? nurse.possibleShiftTypeIds
                : [...nurse.possibleShiftTypeIds, shiftType.id],
        })),
    };
};

export const deleteShiftTypeDraft = (draft: TOnboardingWardDraft, shiftTypeId: string): TOnboardingWardDraft => {
    const targetShiftType = draft.shiftTypes.find((shiftType) => shiftType.id === shiftTypeId);

    if (targetShiftType?.protectedByPreviousSchedule || isLastOnboardingAnnualLeave(draft.shiftTypes, shiftTypeId)) {
        return draft;
    }

    const shouldArchive = targetShiftType ? isShiftTypeReferencedByInitialSchedules(draft, targetShiftType) : false;
    const nextNurses = draft.nurses.map((nurse) => ({
        ...nurse,
        possibleShiftTypeIds: nurse.possibleShiftTypeIds.filter((value) => value !== shiftTypeId),
    }));

    if (!targetShiftType || !shouldArchive) {
        return {
            ...draft,
            shiftTypes: draft.shiftTypes.filter((shiftType) => shiftType.id !== shiftTypeId),
            nurses: nextNurses,
        };
    }

    return {
        ...draft,
        shiftTypes: draft.shiftTypes.map((shiftType) =>
            shiftType.id === shiftTypeId
                ? {
                      ...shiftType,
                      isActive: false,
                  }
                : shiftType,
        ),
        nurses: nextNurses,
    };
};

export const updateNurseDraft = (
    draft: TOnboardingWardDraft,
    nurseId: string,
    updater: Partial<TOnboardingNurseDraft>,
): TOnboardingWardDraft => {
    const nextDraft = normalizeOnboardingDivisions({
        ...draft,
        nurses: draft.nurses.map((nurse) =>
            nurse.id === nurseId
                ? {...nurse, ...updater, divisionNum: normalizeDivisionNum(updater.divisionNum ?? nurse.divisionNum)}
                : nurse,
        ),
    });

    return updater.possibleShiftTypeIds ? applyRosterAvailability(nextDraft, {editedNurseId: nurseId}) : nextDraft;
};

export const updateTeamNameDraft = (draft: TOnboardingWardDraft, teamId: string, teamName: string): TOnboardingWardDraft => {
    const trimmedName = teamName.trim();

    if (!trimmedName) {
        return draft;
    }

    const duplicated = draft.teams.some((team) => team.id !== teamId && team.name.trim() === trimmedName);

    if (duplicated) {
        return draft;
    }

    return {
        ...draft,
        teams: draft.teams.map((team) => (team.id === teamId ? {...team, name: trimmedName} : team)),
    };
};

export const updateTeamDivisionNameDraft = (
    draft: TOnboardingWardDraft,
    teamId: string,
    divisionNum: number,
    divisionName: string | null,
): TOnboardingWardDraft => {
    const normalizedDivisionNum = normalizeDivisionNum(divisionNum);
    const trimmedName = trimToUndefined(divisionName);

    return {
        ...draft,
        teams: draft.teams.map((team) => {
            if (team.id !== teamId) {
                return normalizeTeam(
                    team,
                    draft.nurses.filter((nurse) => nurse.teamId === team.id).map((nurse) => nurse.divisionNum),
                );
            }

            const divisions = normalizeTeamDivisions(team.divisions, [normalizedDivisionNum]).map((division) =>
                division.divisionNum === normalizedDivisionNum
                    ? createTeamDivision(normalizedDivisionNum, trimmedName ?? getDivisionFallbackLabel(normalizedDivisionNum))
                    : division,
            );

            return {
                ...team,
                divisions,
            };
        }),
    };
};

export const updateConstraintCandidateDraft = (
    draft: TOnboardingWardDraft,
    constraintId: string,
    updater: Partial<TOnboardingConstraintDraft>,
): TOnboardingWardDraft => ({
    ...draft,
    constraintCandidates: draft.constraintCandidates.map((constraint) =>
        constraint.id === constraintId ? {...constraint, ...updater, ...(updater.params ? {paramsByTeamId: undefined} : {})} : constraint,
    ),
});

export const addTeamDraft = (draft: TOnboardingWardDraft, labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS) => {
    if (draft.teams.length >= MAX_ONBOARDING_TEAMS) {
        return {
            draft,
            addedTeamId: null,
        };
    }

    const existingTeamNames = new Set(draft.teams.map((team) => team.name.trim()));

    let nextTeamNumber = draft.teams.length + 1;
    let nextTeamName = getDefaultTeamName(nextTeamNumber, labels);

    while (existingTeamNames.has(nextTeamName)) {
        nextTeamNumber += 1;
        nextTeamName = getDefaultTeamName(nextTeamNumber, labels);
    }

    const team = {
        id: `team-new-${draft.teams.length + 1}`,
        name: nextTeamName,
        divisions: [createTeamDivision()],
    };

    return {
        draft: {
            ...draft,
            teams: [...draft.teams, team],
        },
        addedTeamId: team.id,
    };
};

export const addNurseDraft = (
    draft: TOnboardingWardDraft,
    teamId: string,
    labels: TOnboardingDraftLabels = DEFAULT_ONBOARDING_DRAFT_LABELS,
): TOnboardingWardDraft => {
    if (!teamId) {
        return draft;
    }

    const nurseNumber = getNextNewNurseNumber(
        draft.nurses.map((nurse) => nurse.name),
        labels.newNurseName(1).replace(/\s*1$/, ''),
    );
    const targetTeam = draft.teams.find((team) => team.id === teamId);
    const targetTeamNurses = draft.nurses.filter((nurse) => nurse.teamId === teamId);
    const lastDivisionNum =
        targetTeamNurses[targetTeamNurses.length - 1]?.divisionNum ??
        targetTeam?.divisions?.[targetTeam.divisions.length - 1]?.divisionNum ??
        DEFAULT_ONBOARDING_DIVISION_NUM;
    const nextNurse = createEmptyNurse(teamId, draft.shiftTypes, nurseNumber, labels);

    return normalizeOnboardingDivisions({
        ...draft,
        teams: draft.teams.map((team) =>
            team.id === teamId ? normalizeTeam(team, [...targetTeamNurses.map((nurse) => nurse.divisionNum), lastDivisionNum]) : team,
        ),
        nurses: [...draft.nurses, {...nextNurse, divisionNum: normalizeDivisionNum(lastDivisionNum)}],
    });
};

const shiftTeamDivisionsAfterBoundary = (
    divisions: TOnboardingTeamDivisionDraft[] | undefined,
    boundaryDivisionNum: number,
    changeValue: 1 | -1,
): TOnboardingTeamDivisionDraft[] => {
    const boundary = normalizeDivisionNum(boundaryDivisionNum);
    const currentDivisions = normalizeTeamDivisions(divisions, [DEFAULT_ONBOARDING_DIVISION_NUM, boundary]);

    if (changeValue === 1) {
        return normalizeTeamDivisions([
            ...currentDivisions.map((division) =>
                division.divisionNum > boundary
                    ? createTeamDivision(division.divisionNum + 1, getDivisionCustomName(division.divisionNum, division.name))
                    : division,
            ),
            createTeamDivision(boundary + 1),
        ]);
    }

    const removedDivisionNum = boundary + 1;

    return normalizeTeamDivisions(
        currentDivisions
            .filter((division) => division.divisionNum !== removedDivisionNum)
            .map((division) =>
                division.divisionNum > removedDivisionNum
                    ? createTeamDivision(division.divisionNum - 1, getDivisionCustomName(division.divisionNum, division.name))
                    : division,
            ),
    );
};
const getOrderedTeamNurses = (draft: TOnboardingWardDraft, teamId: string, orderedNurseIds?: string[]): TOnboardingNurseDraft[] => {
    const teamNurses = draft.nurses.filter((nurse) => nurse.teamId === teamId);

    if (!orderedNurseIds?.length) {
        return teamNurses;
    }

    const nurseById = new Map(teamNurses.map((nurse) => [nurse.id, nurse]));
    const orderedNurses = orderedNurseIds
        .map((nurseId) => nurseById.get(nurseId))
        .filter((nurse): nurse is TOnboardingNurseDraft => Boolean(nurse));
    const orderedNurseIdSet = new Set(orderedNurses.map((nurse) => nurse.id));

    return [...orderedNurses, ...teamNurses.filter((nurse) => !orderedNurseIdSet.has(nurse.id))];
};
const updateTeamNurseDivisions = (
    draft: TOnboardingWardDraft,
    teamId: string,
    updaterByNurseId: Map<string, number>,
    nextDivisions: TOnboardingTeamDivisionDraft[],
): TOnboardingWardDraft => {
    const nextNurses = draft.nurses.map((nurse) => {
        const nextDivisionNum = updaterByNurseId.get(nurse.id);

        return nextDivisionNum == null ? nurse : {...nurse, divisionNum: normalizeDivisionNum(nextDivisionNum)};
    });

    return normalizeOnboardingDivisions({
        ...draft,
        teams: draft.teams.map((team) => (team.id === teamId ? {...team, divisions: nextDivisions} : team)),
        nurses: nextNurses,
    });
};

export const addDivisionAfterNurseDraft = (
    draft: TOnboardingWardDraft,
    teamId: string,
    boundaryNurseId: string,
    orderedNurseIds?: string[],
): TOnboardingWardDraft => {
    const team = draft.teams.find((candidate) => candidate.id === teamId);
    const orderedTeamNurses = getOrderedTeamNurses(draft, teamId, orderedNurseIds);
    const boundaryIndex = orderedTeamNurses.findIndex((nurse) => nurse.id === boundaryNurseId);
    const boundaryNurse = orderedTeamNurses[boundaryIndex];

    if (!team || !boundaryNurse || boundaryIndex >= orderedTeamNurses.length - 1) {
        return draft;
    }

    const updaterByNurseId = new Map<string, number>();

    orderedTeamNurses.slice(boundaryIndex + 1).forEach((nurse) => {
        updaterByNurseId.set(nurse.id, normalizeDivisionNum(nurse.divisionNum) + 1);
    });

    return updateTeamNurseDivisions(
        shiftOnboardingDivisionTargets(draft, teamId, normalizeDivisionNum(boundaryNurse.divisionNum), 1),
        teamId,
        updaterByNurseId,
        shiftTeamDivisionsAfterBoundary(team.divisions, normalizeDivisionNum(boundaryNurse.divisionNum), 1),
    );
};

export const deleteDivisionDraft = (
    draft: TOnboardingWardDraft,
    teamId: string,
    divisionNum: number,
    orderedNurseIds?: string[],
): TOnboardingWardDraft => {
    const normalizedDivisionNum = normalizeDivisionNum(divisionNum);
    const previousDivisionNum = normalizedDivisionNum - 1;
    const team = draft.teams.find((candidate) => candidate.id === teamId);
    const orderedTeamNurses = getOrderedTeamNurses(draft, teamId, orderedNurseIds);
    const previousBoundaryIndex = (() => {
        for (let index = orderedTeamNurses.length - 1; index >= 0; index -= 1) {
            if (normalizeDivisionNum(orderedTeamNurses[index]?.divisionNum) === previousDivisionNum) {
                return index;
            }
        }

        return -1;
    })();

    if (!team || normalizedDivisionNum <= DEFAULT_ONBOARDING_DIVISION_NUM || previousBoundaryIndex === -1) {
        return draft;
    }

    const updaterByNurseId = new Map<string, number>();

    orderedTeamNurses.slice(previousBoundaryIndex + 1).forEach((nurse) => {
        updaterByNurseId.set(nurse.id, normalizeDivisionNum(nurse.divisionNum) - 1);
    });

    return updateTeamNurseDivisions(
        shiftOnboardingDivisionTargets(draft, teamId, previousDivisionNum, -1),
        teamId,
        updaterByNurseId,
        shiftTeamDivisionsAfterBoundary(team.divisions, previousDivisionNum, -1),
    );
};

export const deleteTeamDraft = (draft: TOnboardingWardDraft, teamId: string): TOnboardingWardDraft => ({
    ...draft,
    teams: draft.teams.filter((team) => team.id !== teamId),
    nurses: draft.nurses.filter((nurse) => nurse.teamId !== teamId),
    scheduleInputs: Object.fromEntries(
        Object.entries(draft.scheduleInputs ?? {}).filter(([candidateTeamId]) => candidateTeamId !== teamId),
    ),
});

export const deleteNurseDraft = (draft: TOnboardingWardDraft, nurseId: string): TOnboardingWardDraft =>
    normalizeOnboardingDivisions({
        ...draft,
        nurses: draft.nurses.filter((nurse) => nurse.id !== nurseId),
    });

export const reorderNursesWithinTeam = (
    draft: TOnboardingWardDraft,
    teamId: string,
    result: Pick<DropResult, 'destination' | 'source'>,
): TOnboardingWardDraft => {
    const {destination, source} = result;

    if (!destination || !teamId || destination.index === source.index) {
        return draft;
    }

    const teamNurses = draft.nurses.filter((nurse) => nurse.teamId === teamId);
    const otherNurses = draft.nurses.filter((nurse) => nurse.teamId !== teamId);
    const nextNurses = [...teamNurses];
    const [moved] = nextNurses.splice(source.index, 1);

    if (!moved) {
        return draft;
    }

    nextNurses.splice(destination.index, 0, moved);

    return {
        ...draft,
        nurses: [...otherNurses, ...nextNurses],
    };
};

export const reorderShiftTypes = (
    draft: TOnboardingWardDraft,
    result: Pick<DropResult, 'destination' | 'source'>,
): TOnboardingWardDraft => {
    const {destination, source} = result;

    if (!destination || source.index === destination.index || source.droppableId !== destination.droppableId) {
        return draft;
    }

    const activeShiftTypes = draft.shiftTypes.filter(isOnboardingShiftTypeActive);
    const nextActiveShiftTypes = [...activeShiftTypes];
    const [moved] = nextActiveShiftTypes.splice(source.index, 1);

    if (!moved) {
        return draft;
    }

    nextActiveShiftTypes.splice(destination.index, 0, moved);

    let activeShiftTypeIndex = 0;

    const nextShiftTypes = draft.shiftTypes.map((shiftType) => {
        if (!isOnboardingShiftTypeActive(shiftType)) {
            return shiftType;
        }

        return nextActiveShiftTypes[activeShiftTypeIndex++]!;
    });

    return {
        ...draft,
        shiftTypes: nextShiftTypes,
    };
};

const validateShiftTypes = (draft: TOnboardingWardDraft): TOnboardingValidationIssue[] => {
    const issues: TOnboardingValidationIssue[] = [];
    const shiftShortNameCountByValueKey = new Map<string, number>();
    const step: TOnboardingStep = 4;
    const activeShiftTypes = draft.shiftTypes.filter(isOnboardingShiftTypeActive);
    const mappedShiftTypes = activeShiftTypes.filter((shiftType) => isOnboardingShiftMappingResolved(shiftType.mappingStatus));
    const retainedInactiveShortNames = new Set<string>();
    const getSelectedRotationSystem = (shiftType: TOnboardingWardShiftType) =>
        shiftType.classification === 'OFF' ||
        shiftType.classification === 'OTHER_WORK' ||
        shiftType.classification === 'ANNUAL_LEAVE' ||
        shiftType.classification === 'OTHER_LEAVE'
            ? ('NONE' as const)
            : (shiftType.rotationSystem ?? resolveOnboardingRotationSystem(shiftType));

    if (activeShiftTypes.length === 0) {
        issues.push({code: 'empty-shift-types', step});
    }

    const requiredShiftTypeCounts = getRequiredRotationClassificationCounts(
        draft.rotationMode,
        mappedShiftTypes.map((shiftType) => ({
            classification: shiftType.classification,
            rotationSystem: getSelectedRotationSystem(shiftType),
        })),
        {includeNightContinuation: draft.twoShiftNightRecoveryDisplay === 'NIGHT_CONTINUATION', includeAnnualLeave: true},
    );

    if (requiredShiftTypeCounts.some(({count}) => count === 0)) {
        issues.push({code: 'missing-required-shift-types', step});
    }

    if (
        requiredShiftTypeCounts.some(
            (requirement) => requirement.duplicateCount > 1 && !isRequiredRotationClassificationSatisfied(requirement),
        )
    ) {
        issues.push({code: 'duplicate-required-shift-types', step});
    }

    activeShiftTypes.forEach((shiftType) => {
        const normalizedShortName = getShiftShortNameValueKey(shiftType.shortName);

        if (normalizedShortName) {
            shiftShortNameCountByValueKey.set(normalizedShortName, (shiftShortNameCountByValueKey.get(normalizedShortName) ?? 0) + 1);
        }
    });

    draft.shiftTypes.forEach((shiftType) => {
        const isActive = isOnboardingShiftTypeActive(shiftType);
        const requestShortName = normalizeOnboardingShiftCode(shiftType.shortName);

        if (
            !isActive &&
            (!isOnboardingShiftMappingResolved(shiftType.mappingStatus) ||
                retainedInactiveShortNames.has(requestShortName) ||
                mappedShiftTypes.some((active) => normalizeOnboardingShiftCode(active.shortName) === requestShortName))
        )
            return;

        if (!isActive) retainedInactiveShortNames.add(requestShortName);

        const normalizedName = shiftType.name.trim();
        const normalizedShortName = shiftType.shortName.trim().toLocaleUpperCase();
        const normalizedShortNameDuplicateKey = getShiftShortNameValueKey(shiftType.shortName);

        if (isActive && !isOnboardingShiftMappingResolved(shiftType.mappingStatus)) {
            issues.push({code: 'unmapped-shift-type', step, targetId: shiftType.id});
        } else if (isActive) {
            const rotationSystem = getSelectedRotationSystem(shiftType);

            if (!getSelectableRotationSystemsForClassification(draft.rotationMode, shiftType.classification).includes(rotationSystem)) {
                issues.push({code: 'invalid-shift-rotation', step, targetId: shiftType.id});
            }
        }

        if (!normalizedName) {
            issues.push({code: 'missing-shift-name', step, targetId: shiftType.id});
        } else if (normalizedName.length > ONBOARDING_SHIFT_NAME_MAX_LENGTH) {
            issues.push({code: 'invalid-shift-name', step, targetId: shiftType.id});
        }

        if (!normalizedShortName) {
            issues.push({code: 'missing-shift-short-name', step, targetId: shiftType.id});
        } else if (hasInvalidShiftShortNameLengthInput(shiftType.shortName) || hasInvalidShiftShortNameEntryKey(normalizedShortName)) {
            issues.push({code: 'invalid-shift-short-name', step, targetId: shiftType.id});
        } else if (isActive && (shiftShortNameCountByValueKey.get(normalizedShortNameDuplicateKey) ?? 0) > 1) {
            issues.push({code: 'duplicate-shift-short-name', step, targetId: shiftType.id});
        }

        if (
            !isActive ||
            !isOnboardingShiftMappingResolved(shiftType.mappingStatus) ||
            shiftType.isOff ||
            shiftType.classification === 'OFF' ||
            shiftType.classification === 'ANNUAL_LEAVE' ||
            shiftType.classification === 'OTHER_LEAVE'
        ) {
            return;
        }

        const normalizedStartTime = shiftType.startTime.trim();
        const normalizedEndTime = shiftType.endTime.trim();

        if (!normalizedStartTime || !normalizedEndTime) {
            issues.push({code: 'missing-shift-time', step, targetId: shiftType.id});

            return;
        }

        const startMinutes = parseShiftTimeToMinutes(normalizedStartTime);
        const endMinutes = parseShiftTimeToMinutes(normalizedEndTime);

        if (startMinutes == null || endMinutes == null) {
            issues.push({code: 'invalid-shift-time-format', step, targetId: shiftType.id});

            return;
        }

        const isSameTime = endMinutes === startMinutes;

        if (isSameTime) {
            issues.push({code: 'invalid-shift-time-order', step, targetId: shiftType.id});
        }
    });

    return issues;
};
const validateWardIdentity = (draft: TOnboardingWardDraft, step: 1): TOnboardingValidationIssue[] => {
    const issues: TOnboardingValidationIssue[] = [];
    const wardName = draft.wardName.trim();
    const hospitalName = draft.hospitalName.trim();

    if (!hospitalName) {
        issues.push({code: 'missing-hospital-name', step});
    }

    if (wardName && !isValidWardIdentityName(wardName, WARD_NAME_MAX_LENGTH)) {
        issues.push({code: 'invalid-ward-name', step});
    }

    if (hospitalName && !isValidWardIdentityName(hospitalName, HOSPITAL_NAME_MAX_LENGTH)) {
        issues.push({code: 'invalid-hospital-name', step});
    }

    return issues;
};
const validateScheduleInputs = (draft: TOnboardingWardDraft, step: 3): TOnboardingValidationIssue[] => {
    const issues: TOnboardingValidationIssue[] = [];
    const nurseNameById = new Map(draft.nurses.map((nurse) => [nurse.id, nurse.name.trim()]));

    Object.values(draft.scheduleInputs ?? {}).forEach((teamScheduleInputs) => {
        Object.values(teamScheduleInputs ?? {}).forEach((schedule) => {
            schedule?.rows.forEach((row) => {
                const hasShift = Object.values(row.shifts).some((value) => value.trim());
                const rowDisplayName = row.name.trim() || (row.nurseId ? (nurseNameById.get(row.nurseId) ?? '') : '');

                if (hasShift && !rowDisplayName) {
                    issues.push({code: 'schedule-row-missing-nurse-name', step, targetId: row.id});
                }
            });
        });
    });

    return issues;
};
const validateTeamsAndNurses = (draft: TOnboardingWardDraft, step: 5): TOnboardingValidationIssue[] => {
    const issues: TOnboardingValidationIssue[] = [];

    if (draft.teams.length === 0) {
        issues.push({code: 'empty-team', step});
    }

    draft.teams.forEach((team) => {
        const nurses = draft.nurses.filter((nurse) => nurse.teamId === team.id);

        if (nurses.length === 0) {
            issues.push({code: 'empty-team-nurses', step, targetId: team.id});
        }

        nurses.forEach((nurse) => {
            if (!nurse.name.trim()) {
                issues.push({code: 'missing-nurse-name', step, targetId: nurse.id});
            } else if (!isValidOnboardingNurseName(nurse.name)) {
                issues.push({code: 'invalid-nurse-name', step, targetId: nurse.id});
            }
        });
    });

    return issues;
};

export const getStepValidation = (draft: TOnboardingWardDraft, step = draft.currentStep): TOnboardingStepValidation => {
    let issues: TOnboardingValidationIssue[] = [];

    switch (step) {
        case 1:
            issues = validateWardIdentity(draft, step);
            break;
        case 2:
            if (draft.rotationMode === 'TWO' && draft.twoShiftNightRecoveryDisplay == null) {
                issues.push({code: 'missing-two-shift-night-recovery-display', step});
            }

            break;
        case 3:
            issues = validateScheduleInputs(draft, step);
            break;
        case 4:
            issues = validateShiftTypes(draft);
            break;
        case 5:
            issues = validateTeamsAndNurses(draft, step);
            break;
    }

    return {
        step,
        isValid: issues.length === 0,
        issues,
    };
};

export const canGoPrev = (draft: Pick<TOnboardingWardDraft, 'currentStep'>): boolean => draft.currentStep > MIN_STEP;

export const canGoNext = (draft: TOnboardingWardDraft): boolean => draft.currentStep < MAX_STEP && getStepValidation(draft).isValid;

export const canComplete = (draft: TOnboardingWardDraft): boolean =>
    draft.currentStep === MAX_STEP && REQUIRED_COMPLETION_STEPS.every((step) => getStepValidation(draft, step).isValid);

export const getCompletionValidationIssues = (draft: TOnboardingWardDraft): TOnboardingValidationIssue[] =>
    REQUIRED_COMPLETION_STEPS.flatMap((step) => getStepValidation(draft, step).issues);

export const getActionState = (draft: TOnboardingWardDraft): TOnboardingActionState => ({
    canGoPrev: canGoPrev(draft),
    canGoNext: canGoNext(draft),
    canComplete: canComplete(draft),
});
