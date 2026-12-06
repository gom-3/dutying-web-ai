import type {TCreateWardDTO, TWardResponse} from '@dutying/api/ward';
import type {TOnboardingWardParseOptions} from '@/shared/api/file/type';
import {
    createEmptyNurse,
    ensureOnboardingAnnualLeave,
    type TOnboardingDraftLabels,
    type TOnboardingWardDraft,
    type TOnboardingWardShiftType,
} from './draft';

export type TIntakeOriginal = {id: string; name: string; month: string | null};

export type TIntakeReview = {
    name: string;
    hospitalName?: string | null;
    nurses: {name: string; allowed: string[]}[];
    minimums: Record<string, number>;
    note: string | null;
    details: {
        shifts: {code: string; name: string; start: string | null; end: string | null; sourceShortName?: string | null}[];
        maxConsecutiveWork: number | null;
        restAfterNight: number | null;
    } | null;
    originals: TIntakeOriginal[];
    wardId: number | null;
};

export type TAssistedRules = {
    observedMinimums: Record<string, number>;
    minimumsByShiftId: Record<string, number>;
    maxConsecutiveWork: number | null;
    restAfterNight: number | null;
};

export type TAssistedOnboarding = {
    review: TIntakeReview;
    downloadOriginal: (file: TIntakeOriginal) => Promise<File>;
    complete: (
        ward: TCreateWardDTO,
        rules: {
            minimums: Record<string, number>;
            maxConsecutiveWork: number | null;
            restAfterNight: number | null;
        },
    ) => Promise<TWardResponse>;
};

const comparisonCodes = {DAY: 'D', EVENING: 'E', NIGHT: 'N'} as const;

export function seedAssistedDraft(
    draft: TOnboardingWardDraft,
    review: TIntakeReview,
    labels: TOnboardingDraftLabels,
): TOnboardingWardDraft {
    const shiftTypes = draft.shiftTypes
        .filter((shift) => shift.classification !== 'ANNUAL_LEAVE')
        .map((shift) => {
            const prepared = review.details?.shifts.find((type) => type.code === shift.shortName);
            return {
                ...shift,
                name: prepared?.name ?? shift.name,
                shortName: prepared?.sourceShortName ?? shift.shortName,
                autoSeeded: !prepared?.sourceShortName,
                startTime: prepared?.start?.slice(0, 5) ?? '',
                endTime: prepared?.end?.slice(0, 5) ?? '',
            };
        });
    const teamId = draft.teams[0]!.id;
    const codeById = new Map(draft.shiftTypes.map((shift) => [shift.id, shift.shortName]));
    return ensureOnboardingAnnualLeave(
        {
            ...draft,
            wardName: review.name,
            hospitalName: review.hospitalName ?? '',
            shiftTypes,
            nurses: review.nurses.map((nurse, index) => ({
                ...createEmptyNurse(teamId, shiftTypes, index + 1, labels),
                name: nurse.name,
                isWorker: nurse.allowed.some((code) => ['D', 'E', 'N'].includes(code)),
                possibleShiftTypeIds: shiftTypes
                    .filter((type) => type.isOff || nurse.allowed.includes(codeById.get(type.id) ?? ''))
                    .map((type) => type.id),
                workShiftOverride: {
                    observed: null,
                    selected: shiftTypes
                        .filter((type) => !type.isOff && nurse.allowed.includes(codeById.get(type.id) ?? ''))
                        .map((type) => type.shortName),
                },
            })),
            assistedRules: {
                observedMinimums: review.minimums,
                minimumsByShiftId: {},
                maxConsecutiveWork: review.details?.maxConsecutiveWork ?? null,
                restAfterNight: review.details?.restAfterNight ?? null,
            },
        },
        labels,
    );
}

export function getAssistedWorkTypes(draft: TOnboardingWardDraft) {
    return draft.shiftTypes.filter((shift) => shift.isActive !== false && !shift.isOff);
}

export function readAssistedMinimum(draft: TOnboardingWardDraft, shift: TOnboardingWardShiftType) {
    const rules = draft.assistedRules;
    if (!rules) return 0;
    const edited = rules.minimumsByShiftId[shift.id];
    if (edited !== undefined) return edited;
    const canonical = comparisonCodes[shift.classification as keyof typeof comparisonCodes];
    if (!canonical || getAssistedWorkTypes(draft).filter((type) => type.classification === shift.classification).length !== 1) return 0;
    return rules.observedMinimums[canonical] ?? 0;
}

export function buildAssistedRules(draft: TOnboardingWardDraft) {
    const team = draft.teams[0];
    return {
        minimums: Object.fromEntries(
            (team ? getAssistedWorkTypes(draft) : []).map((shift) => [shift.shortName, readAssistedMinimum(draft, shift)]),
        ),
        maxConsecutiveWork: draft.assistedRules?.maxConsecutiveWork ?? null,
        restAfterNight: draft.assistedRules?.restAfterNight ?? null,
    };
}

export function getOriginalImportDate(month: string): TOnboardingWardParseOptions {
    const [year, value] = month.split('-').map(Number);
    return {targetYear: year, targetMonth: value};
}
