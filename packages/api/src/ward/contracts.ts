import type {TFailureSuggestion, TQualitySidebar} from './schedule-evidence';
import type {IAnnualLeaveApi} from './annual-leave';
import type {IReqShiftCapacityApi} from './request-capacity';
import type {
    TDay,
    TDutyRequest,
    TRequestShift,
    TShift,
    TShiftWorkflowStatus,
    TShiftNurse,
    TShiftTeam,
    TWaitingNurse,
    TWard,
    TWardConstraint,
    TWardShiftClassification,
    TWardShiftType,
    TShiftRotationSystem,
    TWardRotationMode,
} from '@dutying/domain';
import type {TNurseResponse, TUpdateNurseDTO} from '../nurse';

export type TWaitingNurseResponse = TWaitingNurse;
export type TWardConstraintResponse = TWardConstraint;
export type TWardShiftTypeResponse = TWardShiftType;
export type TShiftTeamResponse = TShiftTeam;
export type TWardResponse = TWard;
export type TShiftNurseResponse = TShiftNurse;
export type TDayResponse = TDay;
export type TShiftResponse = TShift;
export type TRequestShiftResponse = TRequestShift;
export type TDutyRequestResponse = TDutyRequest;

export type TWardReqShiftPendingCountResponse = {
    totalPendingCount: number;
};

export type TReqShiftReceptionSettingsResponse = {
    enabled: boolean;
    startDay: number;
    startTime: string;
    endDay: number;
    endTime: string;
    notifyOnOpen: boolean;
    notifyBeforeDeadline: boolean;
    notifyBeforeDeadlineHours: number;
    updatedAt?: string | null;
};

export type TUpdateReqShiftReceptionSettingsDTO = {
    enabled: boolean;
    startDay: number;
    startTime: string;
    endDay: number;
    endTime: string;
    notifyOnOpen: boolean;
    notifyBeforeDeadline: boolean;
    notifyBeforeDeadlineHours: number;
};

export type TWardChatMessageResponse = {
    messageId: number;
    moimId: number;
    wardId: number;
    senderAccountId: number | null;
    senderWardAdminAccountId?: number | null;
    senderType?: 'ACCOUNT' | 'WARD_ADMIN';
    senderName: string;
    senderProfileImgUrl?: string | null;
    text: string;
    imageUrls?: string[];
    sentAt: string;
    isDeleted: boolean;
    unreadMemberCount?: number | null;
};

export type TWardChatMessagesResponse = {
    messages: TWardChatMessageResponse[];
    nextCursorMessageId: number | null;
    lastReadMessageId: number | null;
    unreadCount: number;
};

export type TWardChatUnreadCountResponse = {
    moimId: number;
    wardId: number;
    unreadCount: number;
};

export type TWardAdminRole = 'OWNER' | 'EDITOR';

export type TWardAdminStatus = 'ACTIVE' | 'RESERVED';

export const WARD_ADMIN_MAX_COUNT = 10;

export type TWardAdminMembershipResponse = {
    membershipId?: number;
    wardAdminMembershipId?: number;
    accountId: number;
    wardId?: number;
    loginId?: string | null;
    email?: string | null;
    role: TWardAdminRole;
    status?: 'ACTIVE';
    createdAt?: string;
};

export type TWardReservedAdminEmailResponse = {
    emailRegistrationId: number;
    wardId?: number;
    email: string;
    role: Exclude<TWardAdminRole, 'OWNER'>;
    status: 'RESERVED';
    createdAt?: string;
};

export type TWardAdminEmailRegistrationResponse = {
    emailRegistrationId?: number;
    membershipId?: number;
    accountId?: number;
    wardId: number;
    email: string;
    role: Exclude<TWardAdminRole, 'OWNER'>;
    status: TWardAdminStatus;
};

export type TWardAdminInvitationResponse = {
    invitationId: number;
    invitedEmail: string;
    invitedName?: string | null;
    role: Exclude<TWardAdminRole, 'OWNER'>;
    status: 'PENDING' | 'ACCEPTED' | 'CANCELED' | 'EXPIRED';
    invitedAt?: string;
    expiresAt?: string | null;
};

export type TWardAdminsResponse = {
    members: TWardAdminMembershipResponse[];
    reservedEmails?: TWardReservedAdminEmailResponse[];
    invitations?: TWardAdminInvitationResponse[];
};

export type TCreateWardAdminEmailDTO = {
    email: string;
    role: Exclude<TWardAdminRole, 'OWNER'>;
};

export type TCreateWardAdminInvitationDTO = {
    invitedEmail: string;
    invitedName?: string;
    role: Exclude<TWardAdminRole, 'OWNER'>;
};

export type TAddWardAdminByLoginIdDTO = {
    loginId: string;
    role: Exclude<TWardAdminRole, 'OWNER'>;
};

export type TWardChatMessageListOptions = {
    cursorMessageId?: number;
    size?: number;
};

export type TCreateWardChatMessageDTO = {
    text?: string;
    imageUrls?: string[];
    clientMessageId: string;
};

export type TReadWardChatDTO = {
    lastReadMessageId: number;
};

export type TShiftConstraintSeverity = 'HARD' | 'SOFT';

export type TShiftConstraintOption = {
    type: string;
    value?: string;
    label?: string;
    nurseId?: number;
    name?: string;
    divisionNum?: number;
    wardShiftTypeId?: number;
    wardShiftTypeIds?: number[];
    code?: string;
    day?: number;
    rotationSystem?: 'THREE' | 'TWO' | 'NONE';
    classification?: string;
    startTime?: string;
    endTime?: string;
    paidMinutes?: number;
    isPreceptor?: boolean;
    isPreceptee?: boolean;
};

export type TShiftConstraintOptions = Record<string, TShiftConstraintOption[]>;

export type TShiftConstraintSlot = {
    key: string;
    label: string;
    inputType: string;
    optionGroup?: string;
    required?: boolean;
    min?: number | null;
    max?: number | null;
    defaultValue?: string | number | null;
};

export type TShiftConstraintTemplate = {
    templateCode: string;
    category: string;
    displayTemplate: string;
    severity: TShiftConstraintSeverity;
    allowedSeverities: TShiftConstraintSeverity[];
    supportsShiftTotal?: boolean;
    supportedInGenerator: boolean;
    supportedInValidator: boolean;
    slots: TShiftConstraintSlot[];
};

export type TShiftConstraintRuleCandidatesResponse = {
    schemaVersion: number;
    wardId: number;
    shiftTeamId: number;
    rotationMode?: TWardRotationMode;
    options: TShiftConstraintOptions;
    templates: TShiftConstraintTemplate[];
};

export type TShiftConstraintRuleResponse = {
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

export type TShiftConstraintRuleWarning = {
    code: string;
    message: string;
    relatedTemplateCodes: string[];
};

export type TShiftConstraintRulesResponse = {
    revision?: string;
    schemaVersion: number;
    wardId: number;
    shiftTeamId: number;
    rules: TShiftConstraintRuleResponse[];
    warnings?: TShiftConstraintRuleWarning[];
};

export type TUpdateShiftConstraintRulesDTO = {
    revision?: string;
    year?: number;
    month?: number;
    rules?: {
        shiftConstraintRuleId?: number;
        templateCode: string;
        severity: TShiftConstraintSeverity;
        sortOrder: number;
        params: Record<string, unknown>;
        selected?: boolean;
        isImportant?: boolean;
    }[];
};

export type TAiConstraintViolationPeriod = {
    start_day: number;
    end_day: number;
    start_date?: string;
    end_date?: string;
    label?: string;
};

/** LLM generate API `validation.*_constraints_violated` 항목 (dev/prod 공통 확장 필드) */
export type TAiConstraintViolation = {
    id: string;
    type?: string;
    severity: 'HARD' | 'SOFT';
    constraint?: string;
    title?: string;
    message: string;
    message_key?: string | null;
    messageKey?: string | null;
    message_args?: Record<string, string | number | boolean | null | undefined> | null;
    messageArgs?: Record<string, string | number | boolean | null | undefined> | null;
    rule?: string;
    nurse_id?: string | null;
    nurseId?: string | number | null;
    nurse_name?: string | null;
    nurseName?: string | null;
    shift?: string;
    expected?: string | number | null;
    actual?: string | number | null;
    period?: TAiConstraintViolationPeriod;
    affected_days?: number[];
    detected_day?: number;
};

export type TAiValidation = {
    valid: boolean;
    hard_constraints_violated: TAiConstraintViolation[];
    soft_constraints_violated: TAiConstraintViolation[];
    warnings: string[];
};

export type TAiMetrics = {
    night_shift_counts: Record<string, number>;
    weekend_shift_counts: Record<string, number>;
    fairness_score: number;
    satisfaction_estimate: number;
    constraint_violations: number;
    revision_estimate: number;
};

export type TAiScheduleResponse = {
    generation_id: number;
    schedule: Record<string, string[]>;
    validation: TAiValidation;
    metrics: TAiMetrics;
    explainable_reasons: string[];
    status: string;
    llm_model: string;
    generation_time_ms: number;
    created_at: string;
};

/** Spring schedule authoring — 셀/행 순서 공통 DTO */
export type TSnapshotCellDTO = {
    cellKey?: string;
    shiftNurseId: number;
    nurseId?: number;
    date: string;
    wardShiftTypeId: number | null;
    shiftCode?: string | null;
    source?: string;
    fixed?: boolean;
};

export type TSnapshotRowOrderDTO = {
    shiftNurseId: number;
    nurseId?: number;
    displayOrder: number;
    priority?: number;
    divisionNum: number;
    divisionName?: string | null;
};

export type TScheduleShiftTypeDto = {
    wardShiftTypeId: number;
    code: string;
    name: string;
    isOff: boolean;
    isCounted: boolean;
    classification: TWardShiftClassification;
    startTime: string;
    endTime: string;
    color: string;
    isActive?: boolean;
};

export type TScheduleRowDto = {
    shiftNurseId: number;
    nurseId: number;
    name: string;
    isPreceptor: boolean;
    isPreceptee: boolean;
    isDutyManager: boolean;
    isWardManager: boolean;
    isWorker: boolean;
    divisionNum: number;
    divisionName?: string | null;
    priority: number;
    shiftTypePreferencesConfigured?: boolean;
    allowedWardShiftTypeIds?: number[];
    preferredWardShiftTypeIds?: number[];
    targetShiftRatioWeights?: Record<string, number>;
};

export type TScheduleRuleDto = {
    shiftConstraintRuleId: number;
    templateCode: string;
    category: string;
    severity: TShiftConstraintSeverity;
    displayText: string;
    params: Record<string, Record<string, unknown>>;
    sortOrder: number;
    isValid?: boolean;
    invalidReason?: string;
};

export type TScheduleRequestShiftDto = {
    shiftNurseId: number;
    nurseId: number;
    date: string;
    wardShiftTypeId: number;
    shiftCode: string;
    isAccepted: boolean;
    isRequested: boolean;
};

export type TSnapshotSummaryDto = {
    snapshotId: number;
    title: string;
    year: number;
    month: number;
    cellCount: number;
    emptyCellCount: number;
    hardCount?: number;
    softCount?: number;
    totalCount?: number;
    createdAt: string;
    updatedAt: string;
};

export type TRosterReconciliationDto = {
    status: 'REBASED';
    requiresReview: boolean;
    sourceSnapshotId: number;
    removedShiftNurseIds: number[];
    addedShiftNurseIds: number[];
    ignoredCellCount: number;
    clearedCellCount: number;
    message: string;
};

export type TWorkspaceScheduleResponse = {
    wardId: number;
    shiftTeamId: number;
    year: number;
    month: number;
    /** YYYY-MM-DD */
    days: string[];
    shiftTypes: TScheduleShiftTypeDto[];
    rows: TScheduleRowDto[];
    rowOrder: TSnapshotRowOrderDTO[];
    cells: TSnapshotCellDTO[];
    wardShiftBase: TSnapshotCellDTO[];
    requestShifts: TScheduleRequestShiftDto[];
    rules: TScheduleRuleDto[];
    rulesHash: string;
    latestSnapshot: TSnapshotSummaryDto | null;
    confirmedSnapshot?: TSnapshotSummaryDto | null;
    workflowStatus?: TShiftWorkflowStatus | null;
    workflowStep?: number | null;
    /** 확정 후 명단 변경을 현재 명단에 안전하게 재투영한 경우에만 존재한다. */
    rosterReconciliation?: TRosterReconciliationDto | null;
    /**
     * 이 사용자에게 조절(ADJUST) 칩을 열어 줄지. 서버가 사람 단위로 판정한다.
     * 없으면(구 서버) 꺼진 것으로 본다.
     */
    autofillAdjustEnabled?: boolean;
    conversationEnabled?: boolean;
    semanticExecutionEnabled?: boolean;
    intentFirstAuthoringEnabled?: boolean;
    authoringContractVersions?: string[];
};

export type TUpdateShiftWorkflowDTO = {
    workflowStatus: TShiftWorkflowStatus;
    workflowStep?: number | null;
};

export type TShiftWorkflowResponse = {
    workflowStatus: TShiftWorkflowStatus;
    workflowStep: number | null;
};

export type TValidationSummaryDto = {
    valid: boolean;
    hardCount: number;
    softCount: number;
    totalCount: number;
};

export type TAffectedCellDto = {
    cellKey: string;
    shiftNurseId: number;
    nurseId?: number;
    nurseName?: string;
    date: string;
    wardShiftTypeId: number | null;
    shiftCode?: string | null;
};

export type TScheduleViolationPeriodDto = {
    startDate?: string;
    endDate?: string;
    dates?: string[];
};

export type TScheduleViolationDisplayContextDto = {
    /** The observed consecutive run may extend beyond the reported context. */
    runLengthIsLowerBound?: boolean;
    period?: TScheduleViolationPeriodDto | null;
    affectedCells: TAffectedCellDto[];
};

export type TScheduleViolationDto = {
    staffingExceptionApproved?: true;
    comparisonKey?: unknown[];
    ruleIdentity?: string;
    magnitude?: number;
    /** The reported magnitude/actual count is a minimum, not an exact total. */
    magnitudeIsLowerBound?: boolean;
    unit?: string;
    comparisonAvailable?: boolean;
    violationId: string;
    ruleId: number;
    templateCode: string;
    severity: TShiftConstraintSeverity;
    message: string;
    messageKey?: string;
    messageArgs?: Record<string, string | number | boolean | null | undefined>;
    period?: TScheduleViolationPeriodDto | null;
    affectedCells: TAffectedCellDto[];
    displayContext?: TScheduleViolationDisplayContextDto | null;
    fixable: boolean;
};

export type TValidationRes = {
    staffingExceptionOperationId?: string;
    draftRevision: number;
    rulesHash: string;
    summary: TValidationSummaryDto;
    violations: TScheduleViolationDto[];
    /** 작성 중 표시용 실제 위반. 전체 검증/AI 응답에도 제공된다. */
    draftViolations?: TScheduleViolationDto[];
};

export type TValidateSnapshotDTO = {
    staffingExceptionOperationId?: string;
    validationPhase?: 'DRAFT' | 'FINAL';
    year: number;
    month: number;
    draftRevision: number;
    rulesHash: string;
    cells: TSnapshotCellDTO[];
    rowOrder: TSnapshotRowOrderDTO[];
    /** 전달 근무(직전 달 마지막 근무). 월 경계 제약 계산에만 쓰이며 서버에 저장되지 않는다. date는 직전 달. */
    carryOverCells?: TSnapshotCellDTO[];
};

export type TAutofillTargetDto = {
    ruleId: number;
    violationId: string;
    affectedCellKeys: string[];
};

/** 조절 축과 값. 가중치가 아니라 축이다 — 숫자의 의미는 엔진만 안다. */
export type TAutofillAdjustKnob = 'OFF_BALANCE' | 'CLUSTERING' | 'SENIORITY_MIX' | 'TWO_DAY_OFF_BALANCE';

/** 얼마나 바꿔도 되는지. 전체 셀의 10/20/40%가 하드 상한이다. */
export type TAutofillAdjustStrength = 'LIGHT' | 'NORMAL' | 'STRONG';

/**
 * KNOB(방향 축) / RULE(이번 달 제약조건) / OFF_GOAL(월 오프 목표) / CELL(표의 한 칸 지정).
 *
 * CELL 은 규칙이 아니라 표의 한 자리라 이번 달 요청으로 **저장되지 않는다** — 카드에서
 * 수락하면 실행용 draft에서 지정·고정하고 ADJUST 성공 후 표에 반영한다. `adjust.requests` 로 보내면
 * 서버가 거절한다.
 */
export type TScheduleMonthRequestKind = 'KNOB' | 'RULE' | 'OFF_GOAL' | 'GOAL' | 'CELL' | 'CELL_SET';
/** MONTH: 이번 달만. TEAM: 계속(확정 시 팀 프로필로 승격). 기본은 언제나 MONTH. */
export type TScheduleMonthRequestLifetime = 'MONTH' | 'TEAM';
export type TScheduleMonthRequestStatus = 'ACTIVE' | 'DISABLED';
export type TScheduleAdjustmentSignal = {
    id: number | null;
    signalDate: string;
    signalKey: string;
    numericValue?: number | null;
    booleanValue?: boolean | null;
    sourceRevision: string;
};
export type TUpsertScheduleAdjustmentSignalDTO = Omit<TScheduleAdjustmentSignal, 'id'>;
export type TScheduleMonthRequestOrigin = 'CHIP' | 'TEXT' | 'CARRIED_OVER';
/** SOFT: 권장(최대한 지킴). HARD: 꼭(못 지키면 위반으로 표시). */
export type TScheduleMonthRequestSeverity = 'SOFT' | 'HARD';

/** 조절 요청 한 건. 칩 클릭과 문장 해석 결과가 같은 모양으로 서버에 들어간다(서버 `ScheduleMonthRequestDto.Item`). */
export type TScheduleMonthRequestItem = {
    kind: TScheduleMonthRequestKind;
    /** GOAL 일 때 목표 종류. V1은 하루짜리 나이트 최소화만 지원한다. */
    goalType?: 'MINIMIZE_SINGLE_NIGHT_RUNS';
    /** GOAL의 O 개수 차이 허용치. 자연어에 없으면 확인 카드에서 반드시 받는다. */
    maxOffDifference?: number;
    /** true면 목표 미달 후보를 표에 적용할 수 없다. */
    required?: boolean;
    /** GOAL의 고립 야간을 계산할 간호사 집단. */
    targetNurseIds?: number[];
    /** GOAL의 O 편차를 비교할 간호사 집단. */
    comparisonNurseIds?: number[];
    knob?: TAutofillAdjustKnob;
    value?: number;
    /** OFF_GOAL: 기준까지 증가 / 정확 목표에 접근 / 최소 하한. */
    operation?: 'INCREASE_TO_BASELINE' | 'SET_TARGET' | 'SET_MINIMUM';
    minimumOff?: number;
    targetOff?: number;
    source?: 'SOLVER_OFF_TARGET' | 'MIN_MONTHLY_OFF' | 'USER_INPUT';
    /** RULE 일 때 제약조건 템플릿 코드. 이번 달에만 걸리고 병동 제약조건 목록은 건드리지 않는다. */
    templateCode?: string;
    /** RULE 일 때 템플릿 슬롯 값. 근무는 코드("D"), 대상은 "ALL" 또는 nurseId 목록이다. */
    params?: Record<string, unknown>;
    condition?: {key: string; operator: 'GT' | 'GTE' | 'LT' | 'LTE' | 'EQ'; value: number | boolean};
    /** RULE 일 때 SOFT(권장) 또는 HARD(꼭). 카드의 토글이 정한다. */
    severity?: TScheduleMonthRequestSeverity;
    displayLabel?: string;
    lifetime?: TScheduleMonthRequestLifetime;
    /** 해석이 추측한 수명. 카드의 배지 기본값이 아니라 보조 표시. */
    lifetimeHint?: TScheduleMonthRequestLifetime;
    /** 사용자가 명시한 적용 월. 비어 있으면 현재 편집 월만 적용한다. */
    applyMonths?: {year: number; month: number}[];
    origin?: TScheduleMonthRequestOrigin;
    requestText?: string;
    /** CELL 일 때 대상 간호사(nurseId). 행의 workerId 가 아니라 `workerMeta[].nurseId` 와 맞춘다. */
    nurseId?: number;
    /** CELL 일 때 날짜(YYYY-MM-DD). 편집 중인 달 안이다. */
    date?: string;
    /** CELL 일 때 그 자리에 둘 근무 코드. */
    shiftCode?: string;
    /** CELL_SET 일 때 대상 간호사 목록. */
    nurseIds?: number[];
    /** CELL_SET 일 때 대상 날짜 목록. */
    dates?: string[];
    /**
     * 문장이 값을 주지 않아 해석기가 고른 슬롯 이름들.
     *
     * 카드는 이 슬롯의 값을 도드라지게 보여야 한다 — 말하지 않은 숫자가 조용히 규칙이 되면
     * "내가 안 한 말이 규칙이 됐다"가 되고, 그게 이 기능의 신뢰를 깎는다.
     */
    assumedSlots?: string[];
    requiresConfirmation?: boolean;
    confirmationReasons?: ('ASSUMED_VALUE' | 'RECURRING_SCOPE' | 'MULTI_MONTH_SCOPE')[];
};

/** 저장된 이번 달 요청 한 건. */
export type TScheduleMonthRequestRes = {
    id: number;
    kind: TScheduleMonthRequestKind;
    lifetime: TScheduleMonthRequestLifetime;
    status: TScheduleMonthRequestStatus;
    origin: TScheduleMonthRequestOrigin;
    displayLabel: string;
    knob?: TAutofillAdjustKnob | null;
    value?: number | null;
    operation?: 'INCREASE_TO_BASELINE' | 'SET_TARGET' | 'SET_MINIMUM' | null;
    minimumOff?: number | null;
    targetOff?: number | null;
    source?: 'SOLVER_OFF_TARGET' | 'MIN_MONTHLY_OFF' | 'USER_INPUT' | null;
    goalType?: TScheduleMonthRequestItem['goalType'] | null;
    maxOffDifference?: number | null;
    required?: boolean | null;
    targetNurseIds?: number[] | null;
    comparisonNurseIds?: number[] | null;
    templateCode?: string | null;
    params?: Record<string, unknown> | null;
    severity?: TScheduleMonthRequestSeverity | null;
    condition?: TScheduleMonthRequestItem['condition'] | null;
    conditionStatus?: 'ACTIVE' | 'WAITING_FOR_DATA' | 'INACTIVE_CONDITION' | null;
    assumedSlots?: string[];
    requestText?: string | null;
    carriedFromRequestId?: number | null;
    /** 확정 시 병동 제약조건으로 승격됐으면 그 규칙 id. */
    promotedRuleId?: number | null;
    createdAt?: string | null;
};

/** 조절 결과에 남은 이번 달 규칙 위반. "2곳 남았어요" 문구가 이 값을 쓴다. */
export type TScheduleRequestRuleResult = {
    requestId: number;
    displayLabel?: string | null;
    /** 지켜지지 못한 자리의 수. 0 이면 전부 지켜졌다. */
    violationCount: number;
    /** 이전 서버가 HARD를 자동 완화했던 응답과의 읽기 호환용. 새 서버는 자동 완화하지 않는다. */
    downgraded?: boolean | null;
};

export type TScheduleGoalResult = {
    requestId?: number | null;
    goalType: 'MINIMIZE_SINGLE_NIGHT_RUNS';
    maxOffDifference: number;
    required: boolean;
    goalStatus: 'SATISFIED' | 'IMPROVED_UNMET' | 'NOT_IMPROVED' | 'NOT_EVALUABLE';
    beforeSingleNightRuns: number;
    afterSingleNightRuns: number;
    actualOffDifference: number;
    boundaryUnknownCount: number;
    metricDefinitionVersion: string;
};

/** 표 반영 전 후보. baseDraftRevision이 달라지면 오래된 후보로 취급한다. */
export type TScheduleGoalCandidate = {
    candidateId: string;
    baseDraftRevision: number;
    appliedDraftRevision?: number | null;
    baseCellsHash: string;
    planHash: string;
    applicationStatus: 'CREATED' | 'APPLIED' | 'UNDONE' | 'CONFIRMED' | 'CONFIRMED_MODIFIED';
};

export type TScheduleGoalCandidateEvent = {
    eventType: string;
    draftRevision?: number | null;
    reason?: string | null;
    createdAt?: string | null;
};

export type TScheduleGoalCandidateDetail = {
    candidate: TScheduleGoalCandidate;
    changedCells: TSnapshotCellDTO[];
    revertCells: TSnapshotCellDTO[];
    goalResult: TScheduleGoalResult;
    events: TScheduleGoalCandidateEvent[];
};

export type TScheduleGoalCandidateTransitionDTO = {
    eventId: string;
    draftRevision: number;
    cells: TSnapshotCellDTO[];
};

export type TScheduleAdjustmentNotice = {
    type: 'MONTH_REQUEST_OVERRIDES_WARD_RULE';
    requestId?: number | null;
    relatedRuleId?: number | null;
    requestLabel?: string | null;
    relatedRuleLabel?: string | null;
    message: string;
};

export type TScheduleMonthRequestListRes = {
    year: number;
    month: number;
    requests: TScheduleMonthRequestRes[];
};

export type TUpdateScheduleMonthRequestDTO = {
    status?: TScheduleMonthRequestStatus;
    lifetime?: TScheduleMonthRequestLifetime;
};

export type TScheduleCarryOverCandidatesRes = {
    sourceYear: number;
    sourceMonth: number;
    requests: TScheduleMonthRequestRes[];
};

export type TScheduleCarryOverDTO = {
    year: number;
    month: number;
    requestIds: number[];
};

export type TScheduleAdjustInterpretDTO = {
    journeyId?: string;
    text: string;
    language?: string;
    year?: number;
    month?: number;
};

export type TScheduleAdjustInterpretUnmapped = {
    text: string;
    hint?: string | null;
    reasonCode?:
        | 'NURSE_NOT_RESOLVED'
        | 'SHIFT_NOT_RESOLVED'
        | 'INVALID_DATE'
        | 'INVALID_VALUE'
        | 'UNSUPPORTED_REQUEST'
        | 'INTERPRETATION_FAILED'
        | 'NEEDS_CLARIFICATION'
        | null;
};

/** "이렇게 이해했어요" 카드의 내용. 저장 전 상태다. */
export type TScheduleAdjustInterpretRes = {
    generationIntent?: {start: number; end: number; quote: string} | null;
    observation?: TScheduleObservation;
    items: TScheduleMonthRequestItem[];
    /** 규칙/축으로 구조화하지 못해 이번 ADJUST에서만 LLM이 처리할 사용자 원문의 잔여 문장. */
    llmPrompt?: string | null;
    unmapped: TScheduleAdjustInterpretUnmapped[];
    strength?: TAutofillAdjustStrength | null;
    promptVersion?: string | null;
};

export type TAutofillAdjustDto = {
    /** 옛 모양. requests 와 함께 오면 서버는 requests 를 우선한다. */
    knobs?: Partial<Record<TAutofillAdjustKnob, number>>;
    strength: TAutofillAdjustStrength;
    /** 이번에 새로 거는 요청. 서버가 저장한 뒤 이 달의 ACTIVE 요청 전부를 합산해 적용한다. */
    requests?: TScheduleMonthRequestItem[];
};

export type TAutofillDTO = {
    authoringContractVersion?: 'intent-first-v1';
    interactionId?: string;
    conflictReviewToken?: string;
    conflictConfirmed?: boolean;
    journeyId?: string;
    monthlyRestRequirement?: TMonthlyRestRequirement;
    year: number;
    month: number;
    prompt?: string;
    baseSnapshotId?: number;
    draftRevision?: number;
    rulesHash?: string;
    rowOrder: TSnapshotRowOrderDTO[];
    cells: TSnapshotCellDTO[];
    /** 전달 근무(직전 달 마지막 근무). 월 경계 제약 계산·프롬프트에만 쓰이며 서버에 저장되지 않는다. date는 직전 달. */
    carryOverCells?: TSnapshotCellDTO[];
    target?: TAutofillTargetDto;
    /**
     * 값이 있으면 조절(ADJUST)로 처리된다. cells 에는 직전 자동완성 결과 전체가 실려야 하며,
     * 그것이 곧 시드다. target 과 동시에 보낼 수 없다.
     */
    adjust?: TAutofillAdjustDto;
    lockedCellKeys?: string[];
    returnMode?: 'PATCH';
    /** 동일한 사용자 액션의 네트워크 재시도에는 같은 키를 보낸다. */
    idempotencyKey?: string;
};

export type TScheduleObservation = {
    flowId: string;
    serverEventId: string;
    wardId: number;
    shiftTeamId: number;
    year: number;
    month: number;
};

export type TScheduleConflict = {
    date: string;
    shiftCodes: string[];
    required: number;
    available: number;
    ruleIds: number[];
    nurses: {
        shiftNurseId: number;
        name: string;
        reason: 'FIXED_ASSIGNMENT' | 'CONSECUTIVE_WORK_LIMIT' | 'SHIFT_NOT_ALLOWED';
        maximumWorkDays?: number | null;
    }[];
    fixedAssignments: {shiftNurseId: number; name: string; date: string; wardShiftTypeId: number; shiftCode: string; readOnly: boolean}[];
};

/** Negotiated editable-draft contract. Final top-level outcome is authoritative. */
export type TAuthoringClauseResult = {
    clauseId: string;
    kind: 'EXACT' | 'DIRECTIONAL' | 'REVIEW';
    status: 'SATISFIED' | 'ALREADY_SATISFIED' | 'IMPROVED' | 'UNCHANGED' | 'UNSATISFIED' | 'UNVERIFIED';
    before: number | null;
    after: number | null;
    affectedCells: TAffectedCellDto[];
    displayText?: string;
    metricKey?: string;
    reasonCodes?: string[];
};
export type TAuthoringViolationDelta = {
    unchanged: TScheduleViolationDto[];
    improved: TScheduleViolationDto[];
    resolved: TScheduleViolationDto[];
    new: TScheduleViolationDto[];
    worsened: TScheduleViolationDto[];
};
export type TAuthoringOutcome = {
    contractVersion: 'intent-first-v1';
    requestPriority?: {
        version: 'request-first-v2';
        settingChangesRequired?: boolean;
        classification?: string;
        settingsConsent?: string;
        settingsPersisted?: false;
        nextAction?: string;
        inputBlocker?: {type?: string; retainedRequest?: string; question?: string};
        userSummary?: string;
        approvalGap?:
            | {type: 'CAPACITY'; required: number; available: number}
            | {type: 'ELIGIBILITY'; row: number; shift: number; count: number};
        userLanguage?: string;
        userQualityWarnings?: string[];
        requestedAssignments?: {
            clauseId: string;
            coversWholeClause: boolean;
            shiftNurseId: number;
            nurseName: string;
            date: string;
            beforeShiftName: string;
            afterShiftName: string;
            beforeWardShiftTypeId: number;
            afterWardShiftTypeId: number;
            alreadyMatched: boolean;
        }[];
        candidateImpacts?: {
            kind: string;
            state: 'VERIFIED' | 'PARTIAL' | 'UNVERIFIED';
            message: string;
            details: Record<string, unknown>;
        }[];
        candidateImpactsAvailable?: boolean;
        comparisonScope?: string;
        shiftDisplayNames?: Record<string, string>;
        settingChanges?: {
            ruleId?: number;
            templateCode: string;
            userMessage?: string;
            currentValue?: unknown;
            proposedValue?: unknown;
            year: number;
            month: number;
            lifetime: string;
            subjectScope?: number[];
            dates?: string[];
        }[];
        availabilityChanges?: {
            kind: 'ADD_ALLOWED_SHIFT';
            userMessage?: string;
            shiftDisplayName?: string;
            shiftNurseId: string;
            nurseId: number;
            code: string;
            wardShiftTypeId: number;
            currentValue: number[];
            proposedValue: number[];
            year: number;
            month: number;
            lifetime: string;
            dates: string[];
        }[];
        [key: string]: unknown;
    };
    solveState: 'NOT_RUN' | 'FEASIBLE' | 'INFEASIBLE_PROVEN' | 'UNKNOWN' | 'BUSY' | 'INVALID_INPUT' | 'ERROR';
    optimalityProven: boolean;
    requestState:
        | 'SATISFIED'
        | 'ALREADY_SATISFIED'
        | 'IMPROVED'
        | 'PARTIAL'
        | 'NEEDS_REVIEW'
        | 'UNSATISFIED'
        | 'NO_IMPROVEMENT'
        | 'AMBIGUOUS';
    draftState: 'APPLICABLE' | 'CONSENT_REQUIRED' | 'PREVIEW_ONLY' | 'NONE';
    reasonCodes: string[];
    clauses: TAuthoringClauseResult[];
    candidateDigest?: string;
    baselineVersionId: string;
    validation: {
        python: 'VERIFIED' | 'UNAVAILABLE';
        spring: 'VERIFIED' | 'UNAVAILABLE';
        protection: 'PASS' | 'FAIL' | 'UNKNOWN';
        completeTarget: boolean;
        /** Spring-owned coverage of the existing table; absent for the full-validation contract. */
        coverage?: 'PARTIAL';
        unknownCellKeys?: string[];
    };
    violationDelta: TAuthoringViolationDelta;
    appliedConcessionIds: string[];
    timing: {
        interactionId: string;
        totalMs: number;
        interpretMs: number;
        queueMs: number;
        modelBuildMs: number;
        searchMs: number;
        verificationMs: number;
        recoveryMs: number;
        deadlineExceeded: boolean;
    };
};
export type TAuthoringCandidate = {
    candidateDigest: string;
    sourceVersionId: string;
    changedCells: TSnapshotCellDTO[];
    violations: TScheduleViolationDto[];
    violationDelta: TAuthoringViolationDelta;
    expiresAt: string;
    token: string | null;
    selectionReason:
        | 'MATERIAL_TRADEOFF'
        | 'QUALITATIVE_REVIEW'
        | 'STRENGTH_ESCALATION'
        | 'INTERPRETATION_RECOVERY_UNVERIFIED'
        | 'PRESERVED_ELIGIBILITY_CONFLICT'
        | 'QUALITATIVE_FULFILLMENT_UNVERIFIED';
};

export type TTeamPreferenceEvidence = {
    year: number;
    month: number;
    shiftTeamId: number;
    snapshotId: number;
    sourceSnapshotId: number;
    knobs: Record<string, number>;
};

export type TAutofillResponse = {
    teamPreference?: TTeamPreferenceEvidence;
    authoringOutcome?: TAuthoringOutcome;
    candidate?: TAuthoringCandidate;
    reviewRequired?: boolean;
    confirmedConstraintException?: boolean;
    conflictReview?: {
        explanation?: string | null;
        token: string;
        expiresAt: string;
        ruleLabels?: Record<string, string>;
        violations: TScheduleViolationDto[];
    };
    observation?: TScheduleObservation;
    operationType: 'GENERATE' | 'REPAIR' | 'ADJUST';
    failure?: {
        reasonCode: string;
        message: string;
        suggestions?: TFailureSuggestion[];
        affectedNurses?: {shiftNurseId: number; name: string}[];
        conflicts?: TScheduleConflict[];
        restTargetConflicts?: {
            shiftNurseId: number;
            name: string;
            minimum: number;
            maximum?: number | null;
            fixedRestDays: number;
            availableRestDays: number;
        }[];
        diagnosis?: {
            status: 'VERIFIED_ALTERNATIVE';
            ruleId: number;
            shiftNurseId: number;
            currentMax: number;
            proposedMax: number;
        };
    };
    applicable?: boolean;
    /** Validation describes the returned draft, a withheld candidate, or the original table. */
    validationTarget?: 'RESULT' | 'CANDIDATE' | 'BASELINE';
    approvable?: boolean;
    blockingViolations?: TScheduleViolationDto[];
    draftRevision: number;
    resultType: 'PATCH';
    changedCells: TSnapshotCellDTO[];
    validation: TValidationRes;
    unmetInstructions: string[];
    sameAsPrevious: boolean;
    /** 엔진 판정. 무변경은 최적성 증명이 아니라 이번 실행에서 변경안을 찾지 못했다는 뜻이다. */
    engineResult?: {
        authoringOutcome?: TAuthoringOutcome;
        /** Structured, proven preflight conflicts; never infer from arbitrary error text. */
        violations?: Array<Record<string, unknown>>;
        /** Complete generated draft with known unmet rules; approval remains separate. */
        candidateVisible?: boolean;
        reviewRequired?: boolean;
        qualitySidebar?: TQualitySidebar;
        status?: string;
        traceStatus?: string;
        offGoal?: {
            operation: 'INCREASE_TO_BASELINE' | 'SET_TARGET' | 'SET_MINIMUM';
            minimumOff?: number | null;
            targetOff?: number | null;
            source?: string | null;
            goalStatus: 'SATISFIED' | 'PARTIAL' | 'REJECTED' | 'TIME_LIMIT' | 'IMPROVED_UNMET' | 'NOT_IMPROVED' | 'NOT_EVALUABLE';
            totalDeficit?: number;
            totalDeviation?: number;
            nurses?: Array<{
                shiftNurseId: string | number;
                current: number;
                target: number;
                achieved: number;
                deficit: number;
                excess?: number;
                deviation?: number;
                blockingReasons?: string[];
            }>;
        } | null;
        /** Safe public explanation; Spring hides internal solver metadata. */
        conflictEvidence?: Record<string, unknown>[];
        solver?: {
            /** Original structured conflict retained when a verified proposal is offered. */
            conflictEvidence?: Record<string, unknown>[];
            /** 바뀐 칸이 없을 때 'ADJUST_NO_CHANGE'. 실패가 아니다. */
            reason?: string;
            metadata?: {
                changedCellCount?: number;
                changeBudget?: number;
            };
        };
    };
    /** 이번 달 문장 요청(RULE)이 얼마나 지켜졌는지. 요청이 없으면 비어 있다. */
    requestRuleResults?: TScheduleRequestRuleResult[];
    /** 독립 재검증한 목표 수치. candidate와 함께 올 때만 표 적용 전 검토 화면을 띄운다. */
    goalResults?: TScheduleGoalResult[];
    goalCandidate?: TScheduleGoalCandidate | null;
    /** 병동 규칙은 그대로 두고 이번 달 조절이 실행 시에만 우선한 비차단 안내. */
    adjustmentNotices?: TScheduleAdjustmentNotice[];
};

export type TSaveSnapshotDTO = {
    staffingExceptionOperationId?: string;
    carryOverCells?: TSnapshotCellDTO[];
    snapshotId?: number;
    idempotencyKey?: string;
    title: string;
    year: number;
    month: number;
    prompt?: string;
    baseHash?: string;
    cells: TSnapshotCellDTO[];
    rowOrder: TSnapshotRowOrderDTO[];
};

export type TSnapshotSaveRes = {
    snapshotId: number;
    title: string;
    year: number;
    month: number;
    savedAt: string;
};

export type TSnapshotListRes = {
    snapshots: TSnapshotSummaryDto[];
};

export type TSnapshotDetailRes = {
    staffingExceptionOperationId?: string;
    staffingExceptionCarryOverCells?: TSnapshotCellDTO[];
    snapshotId: number;
    title: string;
    year: number;
    month: number;
    prompt?: string;
    baseHash?: string;
    rowOrder: TSnapshotRowOrderDTO[];
    cells: TSnapshotCellDTO[];
    rosterReconciliation?: TRosterReconciliationDto | null;
    createdAt: string;
    updatedAt: string;
};

export type TPublishSnapshotDTO = {
    staffingExceptionOperationId?: string;
    sourceJourneyEventId?: string;
    overwriteWardShift?: boolean;
    applyRowOrder?: boolean;
    /**
     * 이번 달 문장 요청(RULE) 중 병동 제약조건으로 남길 것들의 id.
     *
     * 기본은 빈 목록이다 — 확정 화면에서 사용자가 직접 고른 것만 남는다. 자동 승격은 없다.
     */
    promoteRequestIds?: number[];
    /** 실제로 이 스냅샷에 반영된 목표 조절 후보. 적용 뒤 수동 편집된 확정표도 후보 이력에 연결한다. */
    goalCandidateId?: string;
};

export type TPublishSnapshotRes = {
    snapshotId: number;
    published: boolean;
    publishedWardShiftCount: number;
    emptyCellCount: number;
    rowOrderApplied: boolean;
    /** 후보 결과 그대로 확정했는지, 적용 뒤 사람이 수정한 표를 확정했는지의 서버 기록 상태. */
    goalCandidateStatus?: 'CONFIRMED' | 'CONFIRMED_MODIFIED';
    publishedAt: string;
};

export interface IWardAPI extends IAnnualLeaveApi, IReqShiftCapacityApi {
    getWard: (wardId: number) => Promise<TWardResponse>;
    getWardConstraint: (wardId: number, shiftTeamId: number) => Promise<TWardConstraintResponse>;
    getShiftConstraintRuleCandidates: (wardId: number, shiftTeamId: number) => Promise<TShiftConstraintRuleCandidatesResponse>;
    getShiftConstraintRules: (wardId: number, shiftTeamId: number, year?: number, month?: number) => Promise<TShiftConstraintRulesResponse>;
    updateShiftConstraintRules: (
        wardId: number,
        shiftTeamId: number,
        constraintRules: TUpdateShiftConstraintRulesDTO,
    ) => Promise<TShiftConstraintRulesResponse>;
    getWardByCode: (code: string) => Promise<TWardResponse>;
    getWaitingNurses: (wardId: number) => Promise<TWaitingNurseResponse[]>;
    createWard: (createWardDTO: TCreateWardDTO) => Promise<TWardResponse>;
    createOnboardingWardDraft: (draftDTO: TCreateOnboardingWardDraftDTO) => Promise<TWardResponse>;
    getCurrentOnboardingWardDraft: () => Promise<TOnboardingWardDraftResponse | null>;
    updateOnboardingWardDraft: (wardId: number, draftDTO: TUpdateOnboardingWardDraftDTO) => Promise<TOnboardingWardDraftResponse>;
    previewOnboardingScheduleInput: (previewDTO: TOnboardingScheduleInputPreviewDTO) => Promise<TOnboardingScheduleInputPreviewResponse>;
    completeOnboardingWardDraft: (wardId: number, createWardDTO: TCreateWardDTO) => Promise<TWardResponse>;
    addMeToWaitingNurses: (wardId: number) => Promise<void>;
    connectWaitingNurses: (wardId: number, waitingNurseId: number, targetNurseId: number) => Promise<void>;
    approveWaitingNurses: (wardId: number, waitingNurseId: number, shiftTeamId: number) => Promise<void>;
    deleteWaitingNurseRequest: (wardId: number, waitingNurseId: number) => Promise<void>;
    editWard: (wardId: number, ward: TEditWardDTO) => Promise<TWardResponse>;
    updateWardConstraint: (wardId: number, shiftTeamId: number, constraint: TWardConstraintDTO) => Promise<TWardConstraintResponse>;
    deleteWaitingNurses: (wardId: number, nurseId: number) => Promise<void>;
    quitWard: (wardId: number) => Promise<void>;
    getWardChatMessages: (wardId: number, options?: TWardChatMessageListOptions) => Promise<TWardChatMessagesResponse>;
    createWardChatMessage: (wardId: number, message: TCreateWardChatMessageDTO) => Promise<TWardChatMessageResponse>;
    readWardChat: (wardId: number, read: TReadWardChatDTO) => Promise<void>;
    getWardChatUnreadCount: (wardId: number) => Promise<TWardChatUnreadCountResponse>;
    getMyWardChatUnreadCounts: () => Promise<TWardChatUnreadCountResponse[]>;
    getWardAdmins: (wardId: number) => Promise<TWardAdminsResponse>;
    createWardAdminEmail: (wardId: number, adminEmail: TCreateWardAdminEmailDTO) => Promise<TWardAdminEmailRegistrationResponse>;
    createWardAdminInvitation: (wardId: number, invitation: TCreateWardAdminInvitationDTO) => Promise<TWardAdminInvitationResponse>;
    addWardAdminByLoginId: (wardId: number, admin: TAddWardAdminByLoginIdDTO) => Promise<TWardAdminMembershipResponse>;
    resendWardAdminInvitation: (wardId: number, invitationId: number) => Promise<void>;
    cancelWardAdminInvitation: (wardId: number, invitationId: number) => Promise<void>;
    removeWardAdmin: (wardId: number, membershipId: number) => Promise<void>;
    removeWardAdminEmail: (wardId: number, emailRegistrationId: number) => Promise<void>;
    getReqShift: (wardId: number, shiftTeamId: number, year: number, month: number) => Promise<TRequestShiftResponse>;
    getShift: (wardId: number, shiftTeamId: number, year: number, month: number) => Promise<TShiftResponse>;
    getRequestList: (wardId: number, shiftTeamId: number, year: number, month: number) => Promise<TDutyRequestResponse[]>;
    getReqShiftPendingCount: (wardId: number) => Promise<TWardReqShiftPendingCountResponse>;
    getReqShiftReceptionSettings: (wardId: number) => Promise<TReqShiftReceptionSettingsResponse>;
    updateReqShiftReceptionSettings: (
        wardId: number,
        settings: TUpdateReqShiftReceptionSettingsDTO,
    ) => Promise<TReqShiftReceptionSettingsResponse>;
    updateShift: (
        wardId: number,
        year: number,
        month: number,
        day: number,
        shiftNurseId: number,
        wardShiftTypeId: number | null,
    ) => Promise<null>;
    updateShifts: (wardId: number, wardShifts: TWardShiftsDTO) => Promise<void>;
    updateReqShift: (
        wardId: number,
        year: number,
        month: number,
        day: number,
        shiftNurseId: number,
        wardShiftTypeId: number | null,
    ) => Promise<void>;
    acceptRequestShift: (wardId: number, reqShiftId: number, isAccepted: boolean) => Promise<void>;
    postShift: (wardId: number, shiftTeamId: number, year: number, month: number) => Promise<void>;
    getShiftTeamNurses: (wardId: number, shiftTeamId: number) => Promise<TNurseResponse[]>;
    getShiftTeams: (wardId: number) => Promise<TShiftTeamResponse[]>;
    addNurseIntoShiftTeam: (wardId: number, shiftTeamId: number, addShiftTeamNurseDTO: TAddShiftTeamNurseDTO) => Promise<TNurseResponse>;
    createShiftTeam: (wardId: number) => Promise<TShiftTeamResponse>;
    buildShiftTeam: (wardId: number, shiftTeamId: number, year: number, month: number) => Promise<TShiftTeamResponse>;
    updateShiftTeam: (wardId: number, shiftTeamId: number, updateShiftTeamDTO: TUpdateShiftTeamDTO) => Promise<TShiftTeamResponse>;
    updateShiftTeamDivisionName: (
        wardId: number,
        shiftTeamId: number,
        divisionNum: number,
        updateShiftTeamDivisionDTO: TUpdateShiftTeamDivisionDTO,
    ) => Promise<TShiftTeamResponse>;
    removeNurseFromShiftTeam: (wardId: number, shiftTeamId: number, nurseId: number) => Promise<void>;
    deleteShiftTeam: (wardId: number, shiftTeamId: number) => Promise<TShiftTeamResponse>;
    getShiftTypes: (wardId: number) => Promise<TWardShiftTypeResponse[]>;
    createShiftType: (wardId: number, createShiftTypeDTO: TCreateShiftTypeDTO) => Promise<TWardShiftTypeResponse>;
    updateShiftType: (wardId: number, shiftTypeId: number, createShiftTypeDTO: TCreateShiftTypeDTO) => Promise<TWardShiftTypeResponse>;
    deleteShiftType: (wardId: number, shiftTypeId: number) => Promise<void>;

    getWorkspaceSchedule: (wardId: number, shiftTeamId: number, year: number, month: number) => Promise<TWorkspaceScheduleResponse>;
    updateShiftWorkflow: (
        wardId: number,
        shiftTeamId: number,
        year: number,
        month: number,
        workflowDTO: TUpdateShiftWorkflowDTO,
    ) => Promise<TShiftWorkflowResponse>;
    validateSnapshot: (
        wardId: number,
        shiftTeamId: number,
        validateSnapshotDTO: TValidateSnapshotDTO,
        options?: {signal?: AbortSignal},
    ) => Promise<TValidationRes>;
    autofillSchedule: (
        wardId: number,
        shiftTeamId: number,
        autofillDTO: TAutofillDTO,
        options?: {signal?: AbortSignal},
    ) => Promise<TAutofillResponse>;
    getScheduleGoalCandidate: (wardId: number, shiftTeamId: number, candidateId: string) => Promise<TScheduleGoalCandidateDetail>;
    applyScheduleGoalCandidate: (
        wardId: number,
        shiftTeamId: number,
        candidateId: string,
        transitionDTO: TScheduleGoalCandidateTransitionDTO,
    ) => Promise<TScheduleGoalCandidateDetail>;
    undoScheduleGoalCandidate: (
        wardId: number,
        shiftTeamId: number,
        candidateId: string,
        transitionDTO: TScheduleGoalCandidateTransitionDTO,
    ) => Promise<TScheduleGoalCandidateDetail>;
    getScheduleMonthRequests: (wardId: number, shiftTeamId: number, year: number, month: number) => Promise<TScheduleMonthRequestListRes>;
    updateScheduleMonthRequest: (
        wardId: number,
        shiftTeamId: number,
        requestId: number,
        updateDTO: TUpdateScheduleMonthRequestDTO,
    ) => Promise<TScheduleMonthRequestRes>;
    getScheduleCarryOverCandidates: (
        wardId: number,
        shiftTeamId: number,
        year: number,
        month: number,
    ) => Promise<TScheduleCarryOverCandidatesRes>;
    carryOverScheduleMonthRequests: (
        wardId: number,
        shiftTeamId: number,
        carryOverDTO: TScheduleCarryOverDTO,
    ) => Promise<TScheduleMonthRequestRes[]>;
    interpretScheduleAdjust: (
        wardId: number,
        shiftTeamId: number,
        interpretDTO: TScheduleAdjustInterpretDTO,
        options?: {signal?: AbortSignal},
    ) => Promise<TScheduleAdjustInterpretRes>;
    getScheduleAdjustmentSignals: (wardId: number, start: string, end: string) => Promise<TScheduleAdjustmentSignal[]>;
    upsertScheduleAdjustmentSignal: (wardId: number, dto: TUpsertScheduleAdjustmentSignalDTO) => Promise<TScheduleAdjustmentSignal>;
    getSnapshots: (wardId: number, shiftTeamId: number, year: number, month: number) => Promise<TSnapshotListRes>;
    saveSnapshot: (wardId: number, shiftTeamId: number, saveSnapshotDTO: TSaveSnapshotDTO) => Promise<TSnapshotSaveRes>;
    getSnapshot: (wardId: number, shiftTeamId: number, snapshotId: number) => Promise<TSnapshotDetailRes>;
    renameSnapshot: (wardId: number, shiftTeamId: number, snapshotId: number, title: string) => Promise<TSnapshotSaveRes>;
    deleteSnapshot: (wardId: number, shiftTeamId: number, snapshotId: number) => Promise<void>;
    publishSnapshot: (
        wardId: number,
        shiftTeamId: number,
        snapshotId: number,
        publishDTO?: TPublishSnapshotDTO,
    ) => Promise<TPublishSnapshotRes>;

    /** @deprecated use getWaitingNurses */
    getWatingNurses: (wardId: number) => Promise<TWaitingNurseResponse[]>;
    /** @deprecated use addMeToWaitingNurses */
    addMeToWatingNurses: (wardId: number) => Promise<void>;
    /** @deprecated use connectWaitingNurses */
    connectWatingNurses: (wardId: number, waitingNurseId: number, targetNurseId: number) => Promise<void>;
    /** @deprecated use approveWaitingNurses */
    approveWatingNurses: (wardId: number, waitingNurseId: number, shiftTeamId: number) => Promise<void>;
    /** @deprecated use deleteWaitingNurses */
    deleteWatingNurses: (wardId: number, nurseId: number) => Promise<void>;
}

export type TCreateWardShiftTypeDTO = {
    name: string;
    shortName: string;
    color: string;
    startTime: string;
    endTime: string;
    isOff: boolean;
    isDefault: boolean;
    isCounted: boolean;
    classification: TWardShiftClassification;
    rotationSystem?: TShiftRotationSystem;
    paidMinutes?: number | null;
    isActive?: boolean;
    displayOrder?: number;
};

export type TCreateWardSeedNurseDTO = {
    name: string;
    phoneNum?: string | null;
    memo?: string;
    isWorker?: boolean;
    divisionNum?: number;
    employmentDate?: string;
    isPreceptor?: boolean;
    isPreceptee?: boolean;
    possibleShiftShortNames?: string[];
    initialShifts?: TOnboardingInitialShiftDTO[];
};

export type TCreateWardConstraintRuleDTO = {
    templateCode: string;
    severity?: TShiftConstraintSeverity;
    /** 추출기 원본 권고. 'HARD_AFTER_CONFIRM'은 강도가 아니라 "확인하면 HARD"라는 계약이라 그대로 보낸다. */
    severityRecommendation?: string | null;
    /** 사용자가 후보를 화면에서 실제로 확인했는지. HARD_AFTER_CONFIRM 승격의 유일한 근거다. */
    confirmed?: boolean;
    /** 추출기 신뢰도(0~1). 서버가 저신뢰 후보로 병동 기본 안전값을 덮어쓰지 않게 하는 게이트에 쓴다. */
    confidence?: number | null;
    selected?: boolean;
    params: Record<string, unknown>;
};

export type TCreateWardShiftTeamDTO = {
    name?: string;
    nurseNames: string[];
    divisions?: {
        divisionNum: number;
        name?: string | null;
    }[];
    nurses?: TCreateWardSeedNurseDTO[];
    constraintRules?: TCreateWardConstraintRuleDTO[];
};

export type TOnboardingSignals = {
    version: 1;
    coverageComplete: boolean;
    excelImported: boolean;
    photoImported: boolean;
    shiftTypesEdited: boolean;
    possibleShiftsEdited: boolean;
    constraintsEdited: boolean;
};

export type TCreateWardDTO = {
    onboardingSignals?: TOnboardingSignals;
    name: string;
    /**
     * 병원 카탈로그에서 고른 병원. 보내면 서버가 카탈로그 이름을 정본으로 쓴다.
     * 목록에 없는 병원은 이 값 없이 hospitalName 만 보낸다.
     */
    hospitalId?: number;
    hospitalName: string;
    rotationMode?: TWardRotationMode;
    wardShiftTypes: TCreateWardShiftTypeDTO[];
    shiftTeams: TCreateWardShiftTeamDTO[];
};

export type TUpdateShiftTeamDivisionDTO = {
    name: string | null;
};

export type TCreateOnboardingWardDraftDTO = {
    name: string;
    /**
     * 병원 카탈로그에서 고른 병원. 보내면 서버가 카탈로그 이름을 정본으로 쓴다.
     * 목록에 없는 병원은 이 값 없이 hospitalName 만 보낸다.
     */
    hospitalId?: number;
    hospitalName: string;
    rotationMode?: TWardRotationMode;
    draftPayload?: Record<string, unknown>;
};

export type TUpdateOnboardingWardDraftDTO = {
    name?: string;
    /**
     * 병원 카탈로그에서 고른 병원. 보내면 서버가 카탈로그 이름을 정본으로 쓴다.
     * 목록에 없는 병원은 이 값 없이 hospitalName 만 보낸다.
     */
    hospitalId?: number;
    hospitalName?: string;
    rotationMode?: TWardRotationMode;
    draftPayload: Record<string, unknown>;
};

export type TOnboardingWardDraftResponse = {
    ward: TWardResponse;
    draftPayload: Record<string, unknown> | null;
};

export type TOnboardingScheduleInputPreviewDTO = {
    targetYear: number;
    targetMonth: number;
    nurseNameBlock: string;
    dutyBlock: string;
};

export type TOnboardingInitialShiftDTO = {
    date: string;
    shiftShortName: string;
};

export type TOnboardingScheduleInputPreviewShiftTypeDTO = Omit<TCreateWardShiftTypeDTO, 'startTime' | 'endTime'> & {
    startTime?: string | null;
    endTime?: string | null;
};

export type TOnboardingScheduleInputPreviewResponse = {
    targetYear: number;
    targetMonth: number;
    nurses: {
        name: string;
        displayOrder: number;
        initialShifts: TOnboardingInitialShiftDTO[];
    }[];
    wardShiftTypes: TOnboardingScheduleInputPreviewShiftTypeDTO[];
    warnings: string[];
    unresolvedCodes: string[];
};

export type TEditWardDTO = {
    name?: string;
    /**
     * 병원 카탈로그에서 고른 병원. 보내면 서버가 카탈로그 이름을 정본으로 쓴다.
     * 목록에 없는 병원은 이 값 없이 hospitalName 만 보낸다.
     */
    hospitalId?: number;
    hospitalName?: string;
    showMemberBirthdaysInCalendar?: boolean;
};

export type TAddShiftTeamNurseDTO = Omit<TUpdateNurseDTO, 'name'> & {
    name: string;
};

export type TWardConstraintDTO = TWardConstraintResponse;

export type TWardShiftsDTO = {
    shiftNurseId: number;
    date: string;
    wardShiftTypeId: number | null;
}[];

export type TLlmGenerateScheduleStrategy = 'llm_flash' | 'llm_v1' | 'llm_premium';

export type TLlmGenerateScheduleDTO = {
    shift_team_id: number;
    year_month: string;
    strategy?: TLlmGenerateScheduleStrategy;
};

export type TUpdateShiftTeamDTO = {
    name: string;
};

export type TCreateShiftTypeDTO = {
    name: string;
    shortName: string;
    color: string;
    startTime: string;
    endTime: string;
    isOff: boolean;
    isDefault: boolean;
    isCounted: boolean;
    classification: TWardShiftClassification;
    rotationSystem?: TShiftRotationSystem;
    paidMinutes?: number | null;
    isActive?: boolean;
    displayOrder?: number;
};

/** Same targets and accounting as the schedule's rest-check column. */
export type TMonthlyRestRequirement = {
    exactForRegularWorkers?: boolean;
    minimumDaysByShiftNurseId: Record<number, number>;
    countedWardShiftTypeIds: number[];
};
