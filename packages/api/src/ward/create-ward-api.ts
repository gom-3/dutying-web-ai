import {createAnnualLeaveApi} from './annual-leave';
import {createReqShiftCapacityApi} from './request-capacity';
import type {IApiClient} from '../client';
import type {
    IWardAPI,
    TAutofillResponse,
    TScheduleGoalCandidateDetail,
    TScheduleAdjustInterpretRes,
    TScheduleCarryOverCandidatesRes,
    TScheduleMonthRequestListRes,
    TScheduleMonthRequestRes,
    TScheduleAdjustmentSignal,
    TUpsertScheduleAdjustmentSignalDTO,
    TAddShiftTeamNurseDTO,
    TCreateWardChatMessageDTO,
    TCreateShiftTypeDTO,
    TAddWardAdminByLoginIdDTO,
    TCreateWardAdminEmailDTO,
    TCreateWardAdminInvitationDTO,
    TCreateWardDTO,
    TCreateOnboardingWardDraftDTO,
    TCreateWardShiftTypeDTO,
    TOnboardingScheduleInputPreviewDTO,
    TOnboardingScheduleInputPreviewResponse,
    TDutyRequestResponse,
    TEditWardDTO,
    TPublishSnapshotRes,
    TReadWardChatDTO,
    TReqShiftReceptionSettingsResponse,
    TRequestShiftResponse,
    TShiftConstraintOption,
    TShiftConstraintRuleCandidatesResponse,
    TShiftConstraintRulesResponse,
    TShiftResponse,
    TShiftWorkflowResponse,
    TShiftTeamResponse,
    TSnapshotDetailRes,
    TSnapshotListRes,
    TOnboardingWardDraftResponse,
    TSnapshotSaveRes,
    TUpdateOnboardingWardDraftDTO,
    TUpdateReqShiftReceptionSettingsDTO,
    TUpdateShiftConstraintRulesDTO,
    TUpdateShiftWorkflowDTO,
    TUpdateShiftTeamDivisionDTO,
    TUpdateShiftTeamDTO,
    TValidationRes,
    TWaitingNurseResponse,
    TWardAdminEmailRegistrationResponse,
    TWardAdminInvitationResponse,
    TWardAdminMembershipResponse,
    TWardAdminsResponse,
    TWardChatMessageResponse,
    TWardChatMessagesResponse,
    TWardChatUnreadCountResponse,
    TWardConstraintDTO,
    TWardConstraintResponse,
    TWardReqShiftPendingCountResponse,
    TWorkspaceScheduleResponse,
    TWardResponse,
    TWardShiftTypeResponse,
    TWardShiftsDTO,
} from './contracts';
import type {TNurseResponse} from '../nurse';

const DUMMY_PHONE_NUM = '01000000000';

const toYearMonthQuery = (year: number, month: number) =>
    new URLSearchParams({
        year: String(year),
        month: String(month),
    }).toString();

const toPostShiftQuery = (year: number, month: number) =>
    new URLSearchParams({
        year: String(year),
        month: month.toString().padStart(2, '0'),
    }).toString();

const toChatMessagesQuery = (cursorMessageId?: number, size?: number) => {
    const params = new URLSearchParams();

    if (typeof cursorMessageId === 'number') params.set('cursorMessageId', String(cursorMessageId));

    if (typeof size === 'number') params.set('size', String(size));

    return params.toString();
};

const toIsoDate = (year: number, month: number, day: number) =>
    `${year}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;

export type TCreateWardApiOptions = {
    versionedNames?: boolean;
    basePath?: string;
};

type TCreateWardShiftTypeRequest = Omit<TCreateWardShiftTypeDTO, 'startTime' | 'endTime'> & {
    startTime: string | null;
    endTime: string | null;
};

type TCreateWardRequest = Omit<TCreateWardDTO, 'wardShiftTypes'> & {
    wardShiftTypes: TCreateWardShiftTypeRequest[];
};

const normalizeBasePath = (basePath: string | undefined) => {
    const path = basePath?.trim() || '/wards';

    return path.endsWith('/') ? path.slice(0, -1) : path;
};
const compactRequest = <T extends Record<string, unknown>>(request: T) =>
    Object.fromEntries(Object.entries(request).filter(([, value]) => value !== undefined)) as Partial<T>;
const normalizeShiftTypePayload = <T extends TCreateShiftTypeDTO | TCreateWardShiftTypeDTO>(shiftType: T): T => {
    if (shiftType.isOff) {
        const classification =
            shiftType.classification === 'OFF' || shiftType.classification === 'ANNUAL_LEAVE' || shiftType.classification === 'OTHER_LEAVE'
                ? shiftType.classification
                : 'OTHER_LEAVE';

        return {
            ...shiftType,
            classification,
            rotationSystem: 'NONE',
            paidMinutes: null,
        };
    }

    if (shiftType.classification === 'OFF' || shiftType.classification === 'ANNUAL_LEAVE' || shiftType.classification === 'OTHER_LEAVE') {
        return {
            ...shiftType,
            classification: 'OTHER_WORK',
        };
    }

    return shiftType;
};
const toCreateWardShiftTeamRequest = (shiftTeam: TCreateWardDTO['shiftTeams'][number]) =>
    compactRequest({
        name: shiftTeam.name,
        nurseNames: shiftTeam.nurseNames,
        divisions: shiftTeam.divisions,
        nurses: shiftTeam.nurses,
        constraintRules: shiftTeam.constraintRules,
    }) as TCreateWardRequest['shiftTeams'][number];

const toCreateWardShiftTypeRequest = (shiftType: TCreateWardShiftTypeDTO): TCreateWardShiftTypeRequest => {
    const normalizedShiftType = normalizeShiftTypePayload(shiftType);

    return {
        ...normalizedShiftType,
        startTime: normalizedShiftType.isOff || normalizedShiftType.isActive === false ? null : normalizedShiftType.startTime,
        endTime: normalizedShiftType.isOff || normalizedShiftType.isActive === false ? null : normalizedShiftType.endTime,
    };
};

const toCreateWardRequest = (createWardDTO: TCreateWardDTO): TCreateWardRequest => ({
    ...(createWardDTO.onboardingSignals ? {onboardingSignals: createWardDTO.onboardingSignals} : {}),
    name: createWardDTO.name,
    ...(typeof createWardDTO.hospitalId === 'number' ? {hospitalId: createWardDTO.hospitalId} : {}),
    hospitalName: createWardDTO.hospitalName,
    ...(createWardDTO.rotationMode ? {rotationMode: createWardDTO.rotationMode} : {}),
    wardShiftTypes: createWardDTO.wardShiftTypes.map(toCreateWardShiftTypeRequest),
    shiftTeams: createWardDTO.shiftTeams.map(toCreateWardShiftTeamRequest),
});

const toPhoneDigits = (phoneNum: string | null | undefined) => (phoneNum ?? '').replace(/\D/g, '');
const isDummyPhoneNum = (phoneNum: string | null | undefined) => toPhoneDigits(phoneNum) === DUMMY_PHONE_NUM;

const toOptionalPhoneNum = (phoneNum: string | null | undefined) => {
    if (phoneNum == null) return undefined;

    const trimmedPhoneNum = phoneNum.trim();

    if (isDummyPhoneNum(trimmedPhoneNum)) return undefined;

    return trimmedPhoneNum.length > 0 ? trimmedPhoneNum : undefined;
};

const toOptionalText = (value: string | null | undefined) => {
    if (value == null) return undefined;

    const trimmedValue = value.trim();

    return trimmedValue.length > 0 ? trimmedValue : undefined;
};

const toAddShiftTeamNurseRequest = (nurse: TAddShiftTeamNurseDTO) =>
    compactRequest({
        name: nurse.name.trim(),
        phoneNum: toOptionalPhoneNum(nurse.phoneNum),
        isWorker: nurse.isWorker,
        isWardManager: nurse.isWardManager,
        memo: nurse.memo ?? undefined,
        isPreceptor: nurse.isPreceptor,
        isPreceptee: nurse.isPreceptee,
        workStartDate: toOptionalText(nurse.workStartDate),
        workEndDate: toOptionalText(nurse.workEndDate),
    });
const normalizeNurseResponse = <T extends {phoneNum?: string | null; birthDate?: string | null; birth_date?: string | null}>(
    nurse: T,
): T & {birthDate?: string | null} => {
    const normalizedNurse = isDummyPhoneNum(nurse.phoneNum) ? {...nurse, phoneNum: null} : nurse;
    const birthDate = normalizedNurse.birthDate ?? normalizedNurse.birth_date;

    return birthDate === undefined ? normalizedNurse : {...normalizedNurse, birthDate};
};
const normalizeShiftTeamResponse = (shiftTeam: TShiftTeamResponse): TShiftTeamResponse => ({
    ...shiftTeam,
    nurses: (shiftTeam.nurses ?? []).map(normalizeNurseResponse),
    divisions: shiftTeam.divisions ?? [],
});
const normalizeWardResponse = (ward: TWardResponse): TWardResponse => ({
    ...ward,
    shiftTeams: (ward.shiftTeams ?? []).map(normalizeShiftTeamResponse),
});
const toShiftTeamDivisionRequest = (division: TUpdateShiftTeamDivisionDTO): TUpdateShiftTeamDivisionDTO => {
    const name = division.name == null ? null : division.name.trim();

    return {
        name: name && name.length > 0 ? name : null,
    };
};
const normalizeOnboardingWardDraftResponse = (
    response: TOnboardingWardDraftResponse | null | undefined,
): TOnboardingWardDraftResponse | null => {
    if (!response || typeof response !== 'object') return null;

    return {
        ...response,
        ward: normalizeWardResponse(response.ward),
    };
};

export const createWardApi = (client: IApiClient, options: TCreateWardApiOptions = {}): IWardAPI => {
    const basePath = normalizeBasePath(options.basePath);
    const wardPath = (path = '') => `${basePath}${path}`;

    return {
        ...createAnnualLeaveApi(client, basePath),
        ...createReqShiftCapacityApi(client, basePath),
        getWard: async (wardId: number) => normalizeWardResponse((await client.get<TWardResponse>(wardPath(`/${wardId}`))).data),
        createWard: async (createWardDTO: TCreateWardDTO) =>
            normalizeWardResponse(
                (await client.post<TWardResponse>(wardPath(options.versionedNames ? '/v2' : ''), toCreateWardRequest(createWardDTO))).data,
            ),
        createOnboardingWardDraft: async (draftDTO: TCreateOnboardingWardDraftDTO) =>
            normalizeWardResponse((await client.post<TWardResponse>(wardPath('/onboarding/drafts'), draftDTO)).data),
        getCurrentOnboardingWardDraft: async () =>
            normalizeOnboardingWardDraftResponse(
                (await client.get<TOnboardingWardDraftResponse | null | undefined>(wardPath('/onboarding/drafts/current'))).data,
            ),
        updateOnboardingWardDraft: async (wardId: number, draftDTO: TUpdateOnboardingWardDraftDTO) =>
            normalizeOnboardingWardDraftResponse(
                (await client.patch<TOnboardingWardDraftResponse>(wardPath(`/${wardId}/onboarding/draft`), draftDTO)).data,
            ) as TOnboardingWardDraftResponse,
        previewOnboardingScheduleInput: async (previewDTO: TOnboardingScheduleInputPreviewDTO) =>
            (await client.post<TOnboardingScheduleInputPreviewResponse>(wardPath('/onboarding/schedule-input/preview'), previewDTO)).data,
        completeOnboardingWardDraft: async (wardId: number, createWardDTO: TCreateWardDTO) =>
            normalizeWardResponse(
                (
                    await client.post<TWardResponse>(
                        wardPath(`/${wardId}/onboarding/complete${options.versionedNames ? '/v2' : ''}`),
                        toCreateWardRequest(createWardDTO),
                    )
                ).data,
            ),
        editWard: async (wardId: number, ward: TEditWardDTO) => (await client.patch<TWardResponse>(wardPath(`/${wardId}`), ward)).data,
        getWardConstraint: async (wardId: number, shiftTeamId: number) =>
            (await client.get<TWardConstraintResponse>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}/constraint`))).data,
        getShiftConstraintRuleCandidates: async (wardId: number, shiftTeamId: number) =>
            (
                await client.get<TShiftConstraintRuleCandidatesResponse>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/shift-constraint-rules/candidates`),
                )
            ).data,
        getShiftConstraintRules: async (wardId: number, shiftTeamId: number, year?: number, month?: number) =>
            (
                await client.get<TShiftConstraintRulesResponse>(
                    wardPath(
                        `/${wardId}/shift-teams/${shiftTeamId}/shift-constraint-rules${year != null && month != null ? `?year=${year}&month=${month}` : ''}`,
                    ),
                )
            ).data,
        updateShiftConstraintRules: async (wardId: number, shiftTeamId: number, constraintRules: TUpdateShiftConstraintRulesDTO) => {
            const hasShiftTotal = constraintRules.rules?.some(
                (rule) => (rule.params.shift as TShiftConstraintOption | undefined)?.type === 'SHIFT_TOTAL',
            );
            const path = `/${wardId}/shift-teams/${shiftTeamId}/shift-constraint-rules${hasShiftTotal ? '/v2' : ''}`;
            return (await client.put<TShiftConstraintRulesResponse>(wardPath(path), constraintRules)).data;
        },
        updateWardConstraint: async (wardId: number, shiftTeamId: number, constraint: TWardConstraintDTO) =>
            (await client.patch<TWardConstraintResponse>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}/constraint`), constraint)).data,
        getWardByCode: async (code: string) =>
            normalizeWardResponse((await client.get<TWardResponse>(wardPath(`/search?${new URLSearchParams({code}).toString()}`))).data),
        getWaitingNurses: async (wardId: number) =>
            (await client.get<{nurses: TWaitingNurseResponse[]}>(wardPath(`/${wardId}/waiting-nurses/v2`))).data.nurses,
        addMeToWaitingNurses: async (wardId: number) => (await client.post<void>(wardPath(`/${wardId}/waiting-nurses`))).data,
        connectWaitingNurses: async (wardId: number, waitingNurseId: number, targetNurseId: number) =>
            (await client.post<void>(wardPath(`/${wardId}/waiting-nurses/${waitingNurseId}/connect?targetNurseId=${targetNurseId}`))).data,
        approveWaitingNurses: async (wardId: number, waitingNurseId: number, shiftTeamId: number) =>
            (await client.post<void>(wardPath(`/${wardId}/waiting-nurses/${waitingNurseId}/approve?shiftTeamId=${shiftTeamId}`))).data,
        deleteWaitingNurseRequest: async (wardId: number, waitingNurseId: number) =>
            (await client.delete<void>(wardPath(`/${wardId}/waiting-nurses/${waitingNurseId}/v1`))).data,
        deleteWaitingNurses: async (wardId: number, nurseId: number) =>
            (await client.delete<void>(wardPath(`/${wardId}/waiting-nurses?nurseId=${nurseId}`))).data,
        quitWard: async (wardId: number) => (await client.delete<void>(wardPath(`/${wardId}/quit`))).data,
        getReqShift: async (wardId: number, shiftTeamId: number, year: number, month: number) =>
            (
                await client.get<TRequestShiftResponse>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/req-duty?${toYearMonthQuery(year, month)}`),
                )
            ).data,
        getShift: async (wardId: number, shiftTeamId: number, year: number, month: number) =>
            (await client.get<TShiftResponse>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}/duty?${toYearMonthQuery(year, month)}`)))
                .data,
        getRequestList: async (wardId: number, shiftTeamId: number, year: number, month: number) =>
            (
                await client.get<TDutyRequestResponse[]>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/req-duty/req-list?${toYearMonthQuery(year, month)}`),
                )
            ).data,
        getReqShiftPendingCount: async (wardId: number) =>
            (await client.get<TWardReqShiftPendingCountResponse>(wardPath(`/${wardId}/req-shifts/pending-count`))).data,
        getReqShiftReceptionSettings: async (wardId: number) =>
            (await client.get<TReqShiftReceptionSettingsResponse>(wardPath(`/${wardId}/req-shifts/reception-settings`))).data,
        updateReqShiftReceptionSettings: async (wardId: number, settings: TUpdateReqShiftReceptionSettingsDTO) =>
            (await client.put<TReqShiftReceptionSettingsResponse>(wardPath(`/${wardId}/req-shifts/reception-settings`), settings)).data,
        updateShift: async (
            wardId: number,
            year: number,
            month: number,
            day: number,
            shiftNurseId: number,
            wardShiftTypeId: number | null,
        ) =>
            (
                await client.patch<null>(wardPath(`/${wardId}/shifts`), {
                    shiftNurseId,
                    date: toIsoDate(year, month, day),
                    wardShiftTypeId,
                })
            ).data,
        updateShifts: async (wardId: number, wardShifts: TWardShiftsDTO) =>
            (
                await client.patch<void>(wardPath(`/${wardId}/shifts/list`), {
                    wardShifts,
                })
            ).data,
        getWardChatMessages: async (wardId: number, options) => {
            const query = toChatMessagesQuery(options?.cursorMessageId, options?.size);

            return (await client.get<TWardChatMessagesResponse>(wardPath(`/${wardId}/chat/messages${query ? `?${query}` : ''}`))).data;
        },
        createWardChatMessage: async (wardId: number, message: TCreateWardChatMessageDTO) =>
            (await client.post<TWardChatMessageResponse>(wardPath(`/${wardId}/chat/messages`), message)).data,
        readWardChat: async (wardId: number, read: TReadWardChatDTO) =>
            (await client.put<void>(wardPath(`/${wardId}/chat/read`), read)).data,
        getWardChatUnreadCount: async (wardId: number) =>
            (await client.get<TWardChatUnreadCountResponse>(wardPath(`/${wardId}/chat/unread-count`))).data,
        getMyWardChatUnreadCounts: async () => (await client.get<TWardChatUnreadCountResponse[]>(wardPath('/chat/unread-counts'))).data,
        getWardAdmins: async (wardId: number) => (await client.get<TWardAdminsResponse>(`/admin/wards/${wardId}/admins`)).data,
        createWardAdminEmail: async (wardId: number, adminEmail: TCreateWardAdminEmailDTO) =>
            (await client.post<TWardAdminEmailRegistrationResponse>(`/admin/wards/${wardId}/admin-emails`, adminEmail)).data,
        createWardAdminInvitation: async (wardId: number, invitation: TCreateWardAdminInvitationDTO) =>
            (await client.post<TWardAdminInvitationResponse>(wardPath(`/${wardId}/admin-invitations`), invitation)).data,
        addWardAdminByLoginId: async (wardId: number, admin: TAddWardAdminByLoginIdDTO) =>
            (await client.post<TWardAdminMembershipResponse>(wardPath(`/${wardId}/admins/by-login-id`), admin)).data,
        resendWardAdminInvitation: async (wardId: number, invitationId: number) =>
            (await client.post<void>(wardPath(`/${wardId}/admin-invitations/${invitationId}/resend`))).data,
        cancelWardAdminInvitation: async (wardId: number, invitationId: number) =>
            (await client.delete<void>(wardPath(`/${wardId}/admin-invitations/${invitationId}`))).data,
        removeWardAdmin: async (wardId: number, membershipId: number) =>
            (await client.delete<void>(`/admin/wards/${wardId}/admins/${membershipId}`)).data,
        removeWardAdminEmail: async (wardId: number, emailRegistrationId: number) =>
            (await client.delete<void>(`/admin/wards/${wardId}/admin-emails/${emailRegistrationId}`)).data,
        updateReqShift: async (
            wardId: number,
            year: number,
            month: number,
            day: number,
            shiftNurseId: number,
            wardShiftTypeId: number | null,
        ) =>
            (
                await client.patch<void>(wardPath(`/${wardId}/req-shifts`), {
                    shiftNurseId,
                    date: toIsoDate(year, month, day),
                    wardShiftTypeId,
                })
            ).data,
        acceptRequestShift: async (wardId: number, reqShiftId: number, isAccepted: boolean) =>
            (
                await client.patch<void>(wardPath(`/${wardId}/req-shifts/${reqShiftId}/accept`), {
                    isAccepted,
                })
            ).data,
        postShift: async (wardId: number, shiftTeamId: number, year: number, month: number) =>
            (await client.post<void>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}/post?${toPostShiftQuery(year, month)}`))).data,
        getShiftTeamNurses: async (wardId: number, shiftTeamId: number) =>
            (
                await client.get<{nurses: TShiftTeamResponse['nurses']}>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}/nurses`))
            ).data.nurses.map(normalizeNurseResponse),
        addNurseIntoShiftTeam: async (wardId: number, shiftTeamId: number, addShiftTeamNurseDTO) =>
            normalizeNurseResponse(
                (
                    await client.post<TNurseResponse>(
                        wardPath(`/${wardId}/shift-teams/${shiftTeamId}/nurses${options.versionedNames ? '/v2' : ''}`),
                        toAddShiftTeamNurseRequest(addShiftTeamNurseDTO),
                    )
                ).data,
            ),
        removeNurseFromShiftTeam: async (wardId: number, shiftTeamId: number, nurseId: number) =>
            (
                await client.delete<void>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}/nurses/${nurseId}`), {
                    suppressErrorToast: true,
                })
            ).data,
        getShiftTeams: async (wardId: number) =>
            (await client.get<{shiftTeams: TShiftTeamResponse[]}>(wardPath(`/${wardId}/shift-teams`))).data.shiftTeams.map(
                normalizeShiftTeamResponse,
            ),
        createShiftTeam: async (wardId: number) =>
            normalizeShiftTeamResponse(
                (await client.post<TShiftTeamResponse>(wardPath(`/${wardId}/shift-teams${options.versionedNames ? '/v2' : ''}`))).data,
            ),
        buildShiftTeam: async (wardId: number, shiftTeamId: number, year: number, month: number) =>
            normalizeShiftTeamResponse(
                (await client.post<TShiftTeamResponse>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}?${toYearMonthQuery(year, month)}`)))
                    .data,
            ),
        deleteShiftTeam: async (wardId: number, shiftTeamId: number) =>
            normalizeShiftTeamResponse((await client.delete<TShiftTeamResponse>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}`))).data),
        updateShiftTeam: async (wardId: number, shiftTeamId: number, updateShiftTeamDTO: TUpdateShiftTeamDTO) =>
            normalizeShiftTeamResponse(
                (await client.patch<TShiftTeamResponse>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}`), updateShiftTeamDTO)).data,
            ),
        updateShiftTeamDivisionName: async (
            wardId: number,
            shiftTeamId: number,
            divisionNum: number,
            updateShiftTeamDivisionDTO: TUpdateShiftTeamDivisionDTO,
        ) =>
            normalizeShiftTeamResponse(
                (
                    await client.patch<TShiftTeamResponse>(
                        wardPath(`/${wardId}/shift-teams/${shiftTeamId}/divisions/${divisionNum}`),
                        toShiftTeamDivisionRequest(updateShiftTeamDivisionDTO),
                    )
                ).data,
            ),
        getShiftTypes: async (wardId: number) => (await client.get<TWardShiftTypeResponse[]>(wardPath(`/${wardId}/shift-types`))).data,
        createShiftType: async (wardId: number, createShiftTypeDTO: TCreateShiftTypeDTO) =>
            (await client.post<TWardShiftTypeResponse>(wardPath(`/${wardId}/shift-types`), normalizeShiftTypePayload(createShiftTypeDTO)))
                .data,
        deleteShiftType: async (wardId: number, shiftTypeId: number) =>
            (await client.delete<void>(wardPath(`/${wardId}/shift-types/${shiftTypeId}`))).data,
        updateShiftType: async (wardId: number, shiftTypeId: number, createShiftTypeDTO: TCreateShiftTypeDTO) =>
            (
                await client.put<TWardShiftTypeResponse>(
                    wardPath(`/${wardId}/shift-types/${shiftTypeId}`),
                    normalizeShiftTypePayload(createShiftTypeDTO),
                )
            ).data,
        getWatingNurses: async (wardId: number) =>
            (await client.get<{nurses: TWaitingNurseResponse[]}>(wardPath(`/${wardId}/waiting-nurses/v2`))).data.nurses,
        addMeToWatingNurses: async (wardId: number) => (await client.post<void>(wardPath(`/${wardId}/waiting-nurses`))).data,
        connectWatingNurses: async (wardId: number, waitingNurseId: number, targetNurseId: number) =>
            (await client.post<void>(wardPath(`/${wardId}/waiting-nurses/${waitingNurseId}/connect?targetNurseId=${targetNurseId}`))).data,
        approveWatingNurses: async (wardId: number, waitingNurseId: number, shiftTeamId: number) =>
            (await client.post<void>(wardPath(`/${wardId}/waiting-nurses/${waitingNurseId}/approve?shiftTeamId=${shiftTeamId}`))).data,
        deleteWatingNurses: async (wardId: number, nurseId: number) =>
            (await client.delete<void>(wardPath(`/${wardId}/waiting-nurses?nurseId=${nurseId}`))).data,

        getWorkspaceSchedule: async (wardId: number, shiftTeamId: number, year: number, month: number) =>
            (
                await client.get<TWorkspaceScheduleResponse>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/workspace?${toYearMonthQuery(year, month)}`),
                )
            ).data,
        updateShiftWorkflow: async (
            wardId: number,
            shiftTeamId: number,
            year: number,
            month: number,
            workflowDTO: TUpdateShiftWorkflowDTO,
        ) =>
            (
                await client.patch<TShiftWorkflowResponse>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/duty/workflow?${toYearMonthQuery(year, month)}`),
                    workflowDTO,
                )
            ).data,
        validateSnapshot: async (wardId, shiftTeamId, validateSnapshotDTO, options) =>
            (
                await client.post<TValidationRes>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/validate-snapshot`),
                    validateSnapshotDTO,
                    options,
                )
            ).data,
        autofillSchedule: async (wardId, shiftTeamId, autofillDTO, options) =>
            (
                await client.post<TAutofillResponse>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/v2/autofill`),
                    autofillDTO,
                    options,
                )
            ).data,
        getScheduleGoalCandidate: async (wardId, shiftTeamId, candidateId) =>
            (
                await client.get<TScheduleGoalCandidateDetail>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/goal-candidates/${encodeURIComponent(candidateId)}`),
                )
            ).data,
        applyScheduleGoalCandidate: async (wardId, shiftTeamId, candidateId, transitionDTO) =>
            (
                await client.post<TScheduleGoalCandidateDetail>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/goal-candidates/${encodeURIComponent(candidateId)}/apply`),
                    transitionDTO,
                )
            ).data,
        undoScheduleGoalCandidate: async (wardId, shiftTeamId, candidateId, transitionDTO) =>
            (
                await client.post<TScheduleGoalCandidateDetail>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/goal-candidates/${encodeURIComponent(candidateId)}/undo`),
                    transitionDTO,
                )
            ).data,
        getScheduleMonthRequests: async (wardId, shiftTeamId, year, month) =>
            (
                await client.get<TScheduleMonthRequestListRes>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/month-requests?${toYearMonthQuery(year, month)}`),
                )
            ).data,
        updateScheduleMonthRequest: async (wardId, shiftTeamId, requestId, updateDTO) =>
            (
                await client.patch<TScheduleMonthRequestRes>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/month-requests/${requestId}`),
                    updateDTO,
                )
            ).data,
        getScheduleCarryOverCandidates: async (wardId, shiftTeamId, year, month) =>
            (
                await client.get<TScheduleCarryOverCandidatesRes>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/month-requests/carry-over?${toYearMonthQuery(year, month)}`),
                )
            ).data,
        carryOverScheduleMonthRequests: async (wardId, shiftTeamId, carryOverDTO) =>
            (
                await client.post<TScheduleMonthRequestRes[]>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/month-requests/carry-over`),
                    carryOverDTO,
                )
            ).data,
        interpretScheduleAdjust: async (wardId, shiftTeamId, interpretDTO, options) =>
            (
                await client.post<TScheduleAdjustInterpretRes>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/adjust/interpret`),
                    interpretDTO,
                    options,
                )
            ).data,
        getScheduleAdjustmentSignals: async (wardId, start, end) =>
            (
                await client.get<TScheduleAdjustmentSignal[]>(
                    wardPath(`/${wardId}/schedule-adjustment-signals?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`),
                )
            ).data,
        upsertScheduleAdjustmentSignal: async (wardId, dto: TUpsertScheduleAdjustmentSignalDTO) =>
            (await client.post<TScheduleAdjustmentSignal>(wardPath(`/${wardId}/schedule-adjustment-signals`), dto)).data,
        getSnapshots: async (wardId, shiftTeamId, year, month) =>
            (
                await client.get<TSnapshotListRes>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/snapshots?${toYearMonthQuery(year, month)}`),
                )
            ).data,
        saveSnapshot: async (wardId, shiftTeamId, saveSnapshotDTO) =>
            (await client.post<TSnapshotSaveRes>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/snapshots`), saveSnapshotDTO))
                .data,
        getSnapshot: async (wardId, shiftTeamId, snapshotId) =>
            (await client.get<TSnapshotDetailRes>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/snapshots/${snapshotId}`))).data,
        renameSnapshot: async (wardId, shiftTeamId, snapshotId, title) =>
            (
                await client.patch<TSnapshotSaveRes>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/snapshots/${snapshotId}`), {
                    title,
                })
            ).data,
        deleteSnapshot: async (wardId, shiftTeamId, snapshotId) =>
            (await client.delete<void>(wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/snapshots/${snapshotId}`))).data,
        publishSnapshot: async (wardId, shiftTeamId, snapshotId, publishDTO = {}) =>
            (
                await client.post<TPublishSnapshotRes>(
                    wardPath(`/${wardId}/shift-teams/${shiftTeamId}/schedule/snapshots/${snapshotId}/publish`),
                    publishDTO,
                )
            ).data,
    };
};
