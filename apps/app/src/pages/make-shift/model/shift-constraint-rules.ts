import type {
    TShiftConstraintRuleCandidatesResponse,
    TShiftConstraintRuleWarning,
    TShiftConstraintSeverity,
    TUpdateShiftConstraintRulesDTO,
} from '@dutying/api/ward';
import {WardAPI} from '@/shared/api';

export type {
    TShiftConstraintOption,
    TShiftConstraintOptions,
    TShiftConstraintRuleCandidatesResponse,
    TShiftConstraintRuleWarning,
    TShiftConstraintSeverity,
    TShiftConstraintSlot,
    TShiftConstraintTemplate,
} from '@dutying/api/ward';

export type TShiftConstraintRule = {
    shiftConstraintRuleId?: number;
    templateCode: string;
    category: string;
    severity: TShiftConstraintSeverity;
    sortOrder: number;
    params: Record<string, unknown>;
    selected?: boolean;
    isImportant?: boolean;
    displayText?: string;
    isValid?: boolean;
    invalidReason?: string | null;
};

export type TShiftConstraintRuleDraft = TShiftConstraintRule & {
    clientId: string;
};

export type TShiftConstraintRulesResponse = {
    revision?: string;
    schemaVersion: number;
    wardId: number;
    shiftTeamId: number;
    rules: TShiftConstraintRule[];
    warnings?: TShiftConstraintRuleWarning[];
};

export type TShiftConstraintRulesSavePayload = TUpdateShiftConstraintRulesDTO;

export const shiftConstraintRuleQueryKeys = {
    all: () => ['shiftConstraintRules'] as const,
    wardCandidates: (wardId: number) => [...shiftConstraintRuleQueryKeys.all(), 'candidates', wardId] as const,
    wardRules: (wardId: number) => [...shiftConstraintRuleQueryKeys.all(), 'rules', wardId] as const,
    candidates: (wardId: number, shiftTeamId: number, language?: string) =>
        [...shiftConstraintRuleQueryKeys.wardCandidates(wardId), shiftTeamId, language ?? 'default'] as const,
    rules: (wardId: number, shiftTeamId: number, language?: string, year?: number, month?: number) =>
        [...shiftConstraintRuleQueryKeys.wardRules(wardId), shiftTeamId, language ?? 'default', year, month] as const,
    save: (wardId: number | null | undefined, shiftTeamId: number | null | undefined) =>
        [...shiftConstraintRuleQueryKeys.all(), 'save', wardId, shiftTeamId] as const,
};

export const getShiftConstraintRuleCandidates = async (
    wardId: number,
    shiftTeamId: number,
): Promise<TShiftConstraintRuleCandidatesResponse> => WardAPI.getShiftConstraintRuleCandidates(wardId, shiftTeamId);

export const getShiftConstraintRules = async (wardId: number, shiftTeamId: number, year?: number, month?: number) => {
    return WardAPI.getShiftConstraintRules(wardId, shiftTeamId, year, month);
};

export const putShiftConstraintRules = async (wardId: number, shiftTeamId: number, payload: TShiftConstraintRulesSavePayload) => {
    return WardAPI.updateShiftConstraintRules(wardId, shiftTeamId, payload);
};
