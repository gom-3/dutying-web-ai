import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import {WardAPI} from '@/shared/api';
import {fireEvent, render, screen, userEvent, waitFor, within} from '@/shared/util/test-utils';
import {Constraints} from '../constraints';

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

vi.mock('@/features/auth/model/store', () => ({
    default: (selector: (state: {wardId: number}) => unknown) => selector({wardId: 1}),
}));

vi.mock('../../../model/make-shift-store', () => ({
    useMakeShiftStore: (
        selector: (state: {
            currentShiftTeamId: number;
            shiftTeams: {shiftTeamId: number; name: string; nurseCnt: number; nurses: never[]}[];
            year: number;
            month: number;
        }) => unknown,
    ) =>
        selector({
            currentShiftTeamId: 10,
            shiftTeams: [{shiftTeamId: 10, name: 'A Team', nurseCnt: 2, nurses: []}],
            year: 2026,
            month: 6,
        }),
}));

vi.mock('@/shared/api', () => ({
    WardAPI: {
        getShiftConstraintRuleCandidates: vi.fn(),
        getShiftConstraintRules: vi.fn(),
        updateShiftConstraintRules: vi.fn(),
        getShiftTeamNurses: vi.fn(),
        getShiftTypes: vi.fn(),
    },
}));

const wardApiMocks = vi.mocked(WardAPI);
const scrollIntoViewMock = vi.fn();

function getLastUpdatePayload() {
    const calls = wardApiMocks.updateShiftConstraintRules.mock.calls;

    return calls[calls.length - 1]?.[2];
}

const recommendedTemplateCodes = [
    'CORE_MAX_CONTINUOUS_WORK',
    'CORE_MIN_NIGHT_INTERVAL',
    'FORBID_N_THEN_D',
    'FORBID_N_THEN_E',
    'FORBID_E_THEN_D',
    'FORBID_E_THEN_N',
    'CORE_MAX_CONTINUOUS_NIGHT',
    'CORE_MIN_OFF_AFTER_NIGHT',
    'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF',
];
const threeShiftDefaultTemplateCodes = [
    'FORBID_N_THEN_D',
    'FORBID_N_THEN_E',
    'FORBID_E_THEN_D',
    'CORE_MIN_OFF_AFTER_NIGHT',
    'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF',
];
const recommendedDefaultParamsByTemplateCode: Record<string, Record<string, unknown>> = {
    CORE_MAX_CONTINUOUS_WORK: {target: {type: 'ALL'}, count: 5},
    CORE_MIN_NIGHT_INTERVAL: {target: {type: 'ALL'}, count: 5},
    CORE_MAX_CONTINUOUS_NIGHT: {target: {type: 'ALL'}, count: 3},
    CORE_MIN_CONTINUOUS_NIGHT: {target: {type: 'ALL'}, count: 2},
    CORE_MIN_OFF_AFTER_NIGHT: {target: {type: 'ALL'}, count: 2},
    FORBID_N_THEN_D: {target: {type: 'ALL'}},
    FORBID_N_THEN_E: {target: {type: 'ALL'}},
    FORBID_E_THEN_D: {target: {type: 'ALL'}},
    FORBID_E_THEN_N: {target: {type: 'ALL'}},
    CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF: {target: {type: 'ALL'}},
};
const recommendedCategoryByTemplateCode: Record<string, string> = {
    FORBID_N_THEN_D: 'FORBIDDEN_PATTERN',
    FORBID_N_THEN_E: 'FORBIDDEN_PATTERN',
    FORBID_E_THEN_D: 'FORBIDDEN_PATTERN',
    FORBID_E_THEN_N: 'FORBIDDEN_PATTERN',
};
const recommendedTemplates = recommendedTemplateCodes.map((templateCode, index) => ({
    templateCode,
    category: recommendedCategoryByTemplateCode[templateCode] ?? 'CORE',
    displayTemplate: index === 0 ? '연속 근무는 {count}일 이하로 배정해요' : `${templateCode} {count}`,
    severity: 'HARD' as const,
    allowedSeverities: ['HARD' as const, 'SOFT' as const],
    supportedInGenerator: true,
    supportedInValidator: true,
    slots:
        templateCode === 'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF' || templateCode.startsWith('FORBID_')
            ? [{key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'}]
            : [
                  {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'},
                  {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 7},
              ],
}));
const recommendedServerRules = threeShiftDefaultTemplateCodes.map((templateCode, index) => ({
    shiftConstraintRuleId: index + 1,
    templateCode,
    category: recommendedCategoryByTemplateCode[templateCode] ?? 'CORE',
    severity: 'HARD' as const,
    sortOrder: index + 1,
    params: recommendedDefaultParamsByTemplateCode[templateCode],
    selected: true,
    isImportant: true,
}));
const threeShiftWardShiftTypes = [
    {wardShiftTypeId: 1, shortName: 'D', classification: 'DAY', rotationSystem: 'THREE', isActive: true},
    {wardShiftTypeId: 2, shortName: 'E', classification: 'EVENING', rotationSystem: 'THREE', isActive: true},
    {wardShiftTypeId: 3, shortName: 'N', classification: 'NIGHT', rotationSystem: 'THREE', isActive: true},
];
const twoShiftWardShiftTypes = [
    {
        wardShiftTypeId: 4,
        name: '2교대 주간',
        shortName: 'ⓓ',
        color: '#F59E0B',
        classification: 'DAY',
        rotationSystem: 'TWO',
        isActive: true,
    },
    {
        wardShiftTypeId: 5,
        name: '2교대 야간',
        shortName: 'ⓝ',
        color: '#4F46E5',
        classification: 'NIGHT',
        rotationSystem: 'TWO',
        isActive: true,
    },
];
const twoShiftConstraintTemplates = ['TWO_SHIFT_MAX_LINES', 'CORE_MIN_REST_HOURS', 'MAX_MONTHLY_WORK_HOURS'].map((templateCode) => ({
    templateCode,
    category: templateCode === 'TWO_SHIFT_MAX_LINES' ? 'TWO_SHIFT' : 'CORE',
    displayTemplate: `${templateCode}_SENTINEL`,
    severity: 'HARD' as const,
    allowedSeverities: ['HARD' as const],
    supportedInGenerator: true,
    supportedInValidator: true,
    slots: [],
}));

const nurseParam = (nurseId: number) => ({type: 'NURSE', nurseId});

function mockTimeWindowConstraint(params: Record<string, unknown> = {}) {
    const nurses = Array.from({length: 6}, (_, index) => ({
        type: 'NURSE',
        nurseId: index + 1,
        label: `Nurse ${String.fromCharCode(65 + index)}`,
    }));

    wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
    wardApiMocks.getShiftTeamNurses.mockResolvedValueOnce(
        nurses.map((nurse) => ({...nurse, name: nurse.label, isPreceptor: false, nurseShiftTypes: []})) as never,
    );
    wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
        schemaVersion: 1,
        wardId: 1,
        shiftTeamId: 10,
        rotationMode: 'MIXED',
        options: {nurses},
        templates: [
            {
                templateCode: 'TIME_WINDOW_STAFF_COUNT',
                category: 'STAFFING_COUNT',
                displayTemplate: '{dateScope} {startTime} {endTime} {operator} {count}',
                severity: 'HARD',
                allowedSeverities: ['HARD'],
                supportedInGenerator: false,
                supportedInValidator: true,
                slots: [
                    {key: 'dateScope', label: 'Date', inputType: 'SELECT', optionGroup: 'dateScopes'},
                    {key: 'nurseIds', label: '집계할 간호사', inputType: 'MULTI_SELECT', optionGroup: 'nurses', required: false},
                    {key: 'backupNurseIds', label: '대체 팀차지', inputType: 'MULTI_SELECT', optionGroup: 'nurses', required: false},
                    {key: 'startTime', label: '시작 시간', inputType: 'TIME'},
                    {key: 'endTime', label: '종료 시간', inputType: 'TIME'},
                    {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                    {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 20},
                ],
            },
        ],
    });
    wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
        schemaVersion: 1,
        wardId: 1,
        shiftTeamId: 10,
        rules: [
            {
                shiftConstraintRuleId: 400,
                templateCode: 'TIME_WINDOW_STAFF_COUNT',
                category: 'STAFFING_COUNT',
                severity: 'HARD',
                sortOrder: 1,
                selected: true,
                isImportant: true,
                params: {
                    dateScope: {type: 'EVERYDAY'},
                    startTime: '08:30',
                    endTime: '16:30',
                    operator: {type: 'MIN'},
                    count: 1,
                    nurseIds: [nurseParam(1), nurseParam(2)],
                    ...params,
                },
            },
        ],
    });
}

async function renderSavedTimeWindowConstraint(params: Record<string, unknown> = {}) {
    mockTimeWindowConstraint(params);
    const client = new QueryClient({defaultOptions: {queries: {retry: false, gcTime: 0}}});

    render(
        <QueryClientProvider client={client}>
            <Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />
        </QueryClientProvider>,
    );

    return await waitFor(() => {
        const row = document.getElementById('constraint-rule-saved-400');
        expect(row).toBeInTheDocument();
        return row as HTMLElement;
    });
}

function mockCategorizedConstraintRules(includePair = true) {
    const rules = [
        ...(includePair
            ? [
                  {
                      shiftConstraintRuleId: 81,
                      templateCode: 'NURSE_PAIR_NOT_SAME_SHIFT',
                      category: 'NURSE_COMBINATION',
                      severity: 'SOFT' as const,
                      sortOrder: 1,
                      params: {nurseA: {type: 'NURSE', nurseId: 1}, nurseB: {type: 'NURSE', nurseId: 2}},
                      selected: true,
                      isImportant: false,
                  },
              ]
            : []),
        ...recommendedServerRules,
        {
            shiftConstraintRuleId: 80,
            templateCode: 'CORE_MAX_CONTINUOUS_WORK',
            category: 'CORE',
            severity: 'SOFT' as const,
            sortOrder: 7,
            params: {target: {type: 'ALL'}, count: 5},
            selected: true,
            isImportant: false,
        },
    ].map((rule, index) => ({...rule, sortOrder: index + 1}));

    wardApiMocks.getShiftConstraintRules.mockResolvedValue({schemaVersion: 1, wardId: 1, shiftTeamId: 10, rules});

    return rules;
}

describe('Constraints', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        window.localStorage.clear();
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
            configurable: true,
            writable: true,
            value: scrollIntoViewMock,
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValue({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [],
        });
        wardApiMocks.updateShiftConstraintRules.mockImplementation(async (wardId, shiftTeamId, payload) => ({
            schemaVersion: 1,
            wardId,
            shiftTeamId,
            rules: (payload.rules ?? []).map((rule, index) => ({
                ...rule,
                shiftConstraintRuleId: rule.shiftConstraintRuleId ?? index + 100,
                category: rule.templateCode === 'NURSE_PAIR_NOT_SAME_SHIFT' ? 'NURSE_COMBINATION' : 'CORE',
                displayText: '',
                isValid: true,
                invalidReason: null,
            })),
        }));
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValue({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                targets: [{type: 'ALL', label: '전체'}],
                nurses: [
                    {type: 'NURSE', nurseId: 1, label: 'Nurse A', name: 'Nurse A'},
                    {type: 'NURSE', nurseId: 2, label: 'Nurse B', name: 'Nurse B'},
                ],
            },
            templates: [
                ...recommendedTemplates,
                {
                    templateCode: 'NURSE_PAIR_NOT_SAME_SHIFT',
                    category: 'NURSE_COMBINATION',
                    displayTemplate: '{nurseA} and {nurseB} should not work together',
                    severity: 'SOFT',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nurseA', label: 'Nurse A', inputType: 'SELECT', optionGroup: 'NURSES'},
                        {key: 'nurseB', label: 'Nurse B', inputType: 'SELECT', optionGroup: 'NURSES'},
                    ],
                },
            ],
        });
        wardApiMocks.getShiftTeamNurses.mockResolvedValue([
            {
                nurseId: 1,
                name: 'Nurse A',
                isPreceptor: false,
                nurseShiftTypes: [
                    {wardShiftTypeId: 1, isPossible: true},
                    {wardShiftTypeId: 4, isPossible: true},
                ],
            },
            {
                nurseId: 2,
                name: 'Nurse B',
                isPreceptor: false,
                nurseShiftTypes: [
                    {wardShiftTypeId: 1, isPossible: true},
                    {wardShiftTypeId: 4, isPossible: true},
                ],
            },
        ] as never);
        wardApiMocks.getShiftTypes.mockResolvedValue(threeShiftWardShiftTypes as never);
    });

    afterEach(async () => {
        await i18n.changeLanguage('ko');
    });

    it.each(['flow', 'settings'] as const)(
        'filters and folds categories in %s without saving view changes or losing hidden rules on edit',
        async (variant) => {
            const originalRules = mockCategorizedConstraintRules();

            render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant={variant} />);

            const categories = await screen.findByRole('group', {name: '조건 카테고리'});
            const allCategory = within(categories).getByRole('button', {name: /^전체/});

            expect(allCategory).toHaveAttribute('aria-pressed', 'true');
            expect(allCategory).toHaveTextContent('7');
            expect(within(categories).getAllByRole('button')).toHaveLength(4);
            for (const categoryButton of within(categories).getAllByRole('button')) {
                expect(categoryButton).toBeVisible();
            }
            expect(screen.queryByText('카테고리를 바꿔도 모든 조건은 적용돼요.')).not.toBeInTheDocument();
            expect(screen.getByRole('region', {name: '연속 근무·휴무'})).toContainElement(
                document.getElementById('constraint-rule-saved-80'),
            );
            expect(screen.getByRole('region', {name: '야간·전환'}).querySelectorAll('[data-constraint-rule-id]')).toHaveLength(5);

            const pairCategory = within(categories).getByRole('button', {name: /^근무자 조합/});
            const pairGroup = screen.getByRole('region', {name: '근무자 조합'});
            const groupToggle = within(pairGroup).getByRole('button', {name: /근무자 조합/});

            await userEvent.click(groupToggle);
            expect(groupToggle).toHaveAttribute('aria-expanded', 'false');
            expect(document.getElementById('constraint-rule-saved-81')).not.toBeInTheDocument();
            expect(pairCategory).toHaveTextContent('1');
            expect(allCategory).toHaveTextContent('7');
            expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();

            await userEvent.click(pairCategory);
            expect(pairCategory).toHaveAttribute('aria-pressed', 'true');
            expect(document.getElementById('constraint-rule-saved-80')).not.toBeInTheDocument();
            expect(document.querySelectorAll('[data-constraint-rule-id]')).toHaveLength(1);
            await userEvent.click(within(screen.getByRole('region', {name: '근무자 조합'})).getByRole('checkbox', {name: '중요 표시'}));

            await waitFor(() => {
                const savedRules = getLastUpdatePayload()?.rules;

                expect(savedRules?.map((rule) => rule.shiftConstraintRuleId)).toEqual(
                    originalRules.map((rule) => rule.shiftConstraintRuleId),
                );
                expect(savedRules?.map((rule) => rule.sortOrder)).toEqual([1, 2, 3, 4, 5, 6, 7]);
                expect(savedRules?.find((rule) => rule.shiftConstraintRuleId === 81)).toMatchObject({severity: 'HARD'});
                expect(savedRules?.find((rule) => rule.shiftConstraintRuleId === 80)).toMatchObject({
                    params: {target: {type: 'ALL'}, count: 5},
                });
            });
        },
    );

    it('reveals an existing condition even when its category is folded and another category is selected', async () => {
        mockCategorizedConstraintRules();
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const categories = await screen.findByRole('group', {name: '조건 카테고리'});
        const workGroup = screen.getByRole('region', {name: '연속 근무·휴무'});

        await userEvent.click(within(workGroup).getByRole('button', {name: /연속 근무·휴무/}));
        await userEvent.click(within(categories).getByRole('button', {name: /^야간·전환/}));
        await userEvent.click(screen.getByRole('button', {name: '근무 조건 추가'}));

        const modal = screen.getByRole('button', {name: '닫기'}).closest('.fixed') as HTMLElement;

        await userEvent.click(within(modal).getByRole('button', {name: '연속 근무·휴무'}));
        const card = modal.querySelector<HTMLElement>('[data-constraint-template-card="CORE_MAX_CONTINUOUS_WORK"]')!;

        await userEvent.click(within(card).getByTitle('추가'));

        await waitFor(() => {
            const row = document.getElementById('constraint-rule-saved-80');

            expect(row).toHaveAttribute('data-highlighted', 'true');
            expect(within(row!).getByRole('button', {name: '모든 간호사'})).toHaveFocus();
        });
        expect(within(categories).getByRole('button', {name: /^연속 근무·휴무/})).toHaveAttribute('aria-pressed', 'true');
        await userEvent.click(within(categories).getByRole('button', {name: /^전체/}));
        expect(within(screen.getByRole('region', {name: '연속 근무·휴무'})).getByRole('button', {name: /연속 근무·휴무/})).toHaveAttribute(
            'aria-expanded',
            'true',
        );
        expect(scrollIntoViewMock).toHaveBeenCalledWith({block: 'center'});
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
    });

    it('shows and highlights a newly added condition when a different category is being viewed', async () => {
        mockCategorizedConstraintRules(false);
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const categories = await screen.findByRole('group', {name: '조건 카테고리'});

        await userEvent.click(within(categories).getByRole('button', {name: /^야간·전환/}));
        await userEvent.click(screen.getByRole('button', {name: '근무 조건 추가'}));
        const modal = screen.getByRole('button', {name: '닫기'}).closest('.fixed') as HTMLElement;

        await userEvent.click(within(modal).getByRole('button', {name: '근무자 조합'}));
        await userEvent.click(within(modal).getByTitle('추가'));

        await waitFor(() => {
            const pairGroup = screen.getByRole('region', {name: '근무자 조합'});

            expect(within(categories).getByRole('button', {name: /^근무자 조합/})).toHaveAttribute('aria-pressed', 'true');
            expect(pairGroup.querySelector('[data-constraint-rule-id]')).toHaveAttribute('data-highlighted', 'true');
            expect(within(pairGroup).getByRole('button', {name: 'Nurse A'})).toBeInTheDocument();
        });
        expect(scrollIntoViewMock).toHaveBeenCalledWith({block: 'center'});
        expect(within(categories).getByRole('button', {name: /^전체/})).toHaveTextContent('7');
        await waitFor(() => expect(getLastUpdatePayload()?.rules).toHaveLength(7));
    });

    it('returns to all conditions when the last condition in the selected category is deleted', async () => {
        mockCategorizedConstraintRules();
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const categories = await screen.findByRole('group', {name: '조건 카테고리'});

        await userEvent.click(within(categories).getByRole('button', {name: /^근무자 조합/}));
        await userEvent.click(within(screen.getByRole('region', {name: '근무자 조합'})).getByRole('button', {name: '근무 조건 삭제'}));

        await waitFor(() => {
            expect(within(categories).getByRole('button', {name: /^전체/})).toHaveAttribute('aria-pressed', 'true');
            expect(within(categories).getByRole('button', {name: /^전체/})).toHaveTextContent('6');
            expect(within(categories).queryByRole('button', {name: /^근무자 조합/})).not.toBeInTheDocument();
            expect(document.querySelectorAll('[data-constraint-rule-id]')).toHaveLength(6);
        });
        await waitFor(() => expect(getLastUpdatePayload()?.rules).toHaveLength(6));
    });

    it.each(['TWO', 'THREE', 'MIXED'] as const)('exposes monthly shift counts and saves each comparison for %s', async (rotationMode) => {
        const nightId = rotationMode === 'TWO' ? 5 : 3;

        wardApiMocks.getShiftTypes.mockResolvedValue([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValue({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode,
            options: {
                targets: [{type: 'NURSE', nurseId: 1, label: 'Nurse A'}],
                nurses: [{type: 'NURSE', nurseId: 1, label: 'Nurse A'}],
                shiftsWithAll: [
                    {type: 'ALL', label: '모든 근무'},
                    {type: 'SHIFT', wardShiftTypeId: rotationMode === 'TWO' ? 4 : 1, label: 'D'},
                    {type: 'SHIFT', wardShiftTypeId: nightId, label: 'N'},
                ],
                periods: [{type: 'MONTH', label: '한 달'}],
                countOperators: [
                    {type: 'MAX', label: '최대'},
                    {type: 'MIN', label: '최소'},
                    {type: 'EXACT', label: '정확히'},
                ],
                mixedAssignmentAggregations: [{type: 'EACH', label: '개인별'}],
            },
            templates: [
                {
                    templateCode: 'SHIFT_COUNT_PER_PERIOD',
                    category: 'FORBIDDEN_PATTERN',
                    severity: 'SOFT',
                    allowedSeverities: ['HARD', 'SOFT'],
                    defaultSeverity: 'SOFT',
                    displayTemplate: '{target}의 {shift} 근무는 {period}에 {operator} {count}회예요.',
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: '대상', inputType: 'SELECT', optionGroup: 'targets'},
                        {key: 'shift', label: '근무', inputType: 'SELECT', optionGroup: 'shiftsWithAll'},
                        {key: 'period', label: '기간', inputType: 'SELECT', optionGroup: 'periods'},
                        {key: 'operator', label: '조건', inputType: 'SELECT', optionGroup: 'countOperators'},
                        {key: 'aggregation', label: '집계', inputType: 'SELECT', optionGroup: 'mixedAssignmentAggregations'},
                        {key: 'count', label: '횟수', inputType: 'NUMBER', min: 0, max: 3100},
                    ],
                },
            ],
        } as never);
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);
        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));
        await userEvent.click(screen.getByRole('button', {name: '사람별 제한'}));

        const card = document.querySelector<HTMLElement>('[data-constraint-template-card="SHIFT_COUNT_PER_PERIOD"]')!;

        expect(card).toBeInTheDocument();
        await userEvent.click(within(card).getByTitle('추가'));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.some((r) => r.templateCode === 'SHIFT_COUNT_PER_PERIOD')).toBe(true));
        expect(getLastUpdatePayload()?.rules?.find((r) => r.templateCode === 'SHIFT_COUNT_PER_PERIOD')?.severity).toBe('HARD');
        await userEvent.click(within(screen.getByRole('region', {name: '사람별 제한'})).getByRole('button', {name: /모든 간호사|전체/}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: 'Nurse A'}));
        await waitFor(() =>
            expect(getLastUpdatePayload()?.rules?.find((r) => r.templateCode === 'SHIFT_COUNT_PER_PERIOD')?.params).toEqual(
                expect.objectContaining({target: {type: 'NURSE', nurseId: 1}, shift: {type: 'SHIFT', wardShiftTypeId: nightId}}),
            ),
        );

        for (const [label, type] of [
            ['최소', 'MIN'],
            ['정확히', 'EXACT'],
            ['최대', 'MAX'],
        ]) {
            const current = screen.getAllByRole('button').find((b) => ['최대', '최소', '정확히'].includes(b.textContent || ''))!;

            await userEvent.click(current);
            await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: label}));
            await waitFor(() =>
                expect(getLastUpdatePayload()?.rules?.find((r) => r.templateCode === 'SHIFT_COUNT_PER_PERIOD')?.params).toEqual(
                    expect.objectContaining({operator: {type}, period: {type: 'MONTH'}, aggregation: {type: 'EACH'}}),
                ),
            );
        }
    });

    it.each([
        ['ko', '같은 근무의 최소 21회가 최대 20회보다 커요. 최소 횟수를 20회 이하로 바꿔 주세요.', '최소 횟수 수정', '최대 횟수 수정'],
        [
            'en',
            'The minimum of 21 shifts exceeds the maximum of 20 for the same shift. Lower the minimum to 20 or less.',
            'Edit minimum',
            'Edit maximum',
        ],
        ['ja', '同じ勤務の最低21回が最大20回を超えています。最低回数を20回以下にしてください。', '最低回数を編集', '最大回数を編集'],
        ['zh', '同一班次的最少21次超过最多20次。请将最少次数改为20次或更少。', '修改最少次数', '修改最多次数'],
        ['zh-TW', '同一班別的最少21次超過最多20次。請將最少次數改為20次或更少。', '修改最少次數', '修改最多次數'],
        [
            'th',
            'จำนวนขั้นต่ำ 21 ครั้งมากกว่าสูงสุด 20 ครั้งสำหรับเวรเดียวกัน โปรดลดขั้นต่ำเหลือไม่เกิน 20 ครั้ง',
            'แก้ไขจำนวนขั้นต่ำ',
            'แก้ไขจำนวนสูงสุด',
        ],
        [
            'vi',
            'Số ca tối thiểu 21 vượt mức tối đa 20 cho cùng ca làm. Hãy giảm mức tối thiểu xuống không quá 20.',
            'Sửa số lần tối thiểu',
            'Sửa số lần tối đa',
        ],
    ])('shows both conflicting monthly bounds and edit actions in %s', async (language, message, editMinimum, editMaximum) => {
        await i18n.changeLanguage(language);
        wardApiMocks.getShiftConstraintRules.mockResolvedValue({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [21, 20].map((count, index) => ({
                shiftConstraintRuleId: 901 + index,
                templateCode: 'SHIFT_COUNT_PER_PERIOD',
                category: 'NURSE_LIMIT',
                severity: 'HARD' as const,
                sortOrder: index,
                selected: true,
                isImportant: true,
                isValid: true,
                params: {
                    target: {type: 'ALL'},
                    shift: {type: 'ALL'},
                    period: {type: 'MONTH'},
                    aggregation: {type: 'EACH'},
                    operator: {type: index === 0 ? 'MIN' : 'MAX'},
                    count,
                },
            })),
        });
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={11} variant="settings" />);
        expect(await screen.findByText(message)).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: editMinimum}));
        expect(scrollIntoViewMock).toHaveBeenCalled();
        expect(document.getElementById('constraint-rule-saved-901')).not.toBeNull();
        expect(screen.getByRole('button', {name: editMaximum})).toBeInTheDocument();
    });

    it('shows a constraint-shaped skeleton while rules are loading', () => {
        wardApiMocks.getShiftConstraintRules.mockReturnValueOnce(new Promise(() => {}));
        wardApiMocks.getShiftConstraintRuleCandidates.mockReturnValueOnce(new Promise(() => {}));

        render(<Constraints wardId={999} shiftTeamId={9990} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const skeleton = screen.getByTestId('make-shift-constraints-skeleton');

        expect(skeleton).toHaveAttribute('role', 'status');
        expect(skeleton).toHaveAttribute('aria-busy', 'true');
    });

    it('keeps the rule list empty when the server has no saved rules', async () => {
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        expect(await screen.findByText('근무 조건을 추가하면 여기에 보여요.')).toBeInTheDocument();

        expect(screen.queryByText((content) => content.includes('연속 근무는'))).not.toBeInTheDocument();
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
    });

    it('renders constraint templates from the active locale instead of Korean server templates', async () => {
        await i18n.changeLanguage('ja');

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);

        await waitFor(() => expect(document.body.textContent).toContain('N勤務後に最低'));
        expect(document.body.textContent).toContain('日の休みが必要です');
        expect(screen.queryByText((content) => content.includes('연속 근무는'))).not.toBeInTheDocument();
    });

    it('localizes two-shift night recovery templates instead of mixing Korean server text with Japanese options', async () => {
        await i18n.changeLanguage('ja');
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 2,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'TWO',
            options: {
                twoShiftNights: [
                    {
                        type: 'WARD_SHIFT_TYPE',
                        wardShiftTypeId: 5,
                        code: '夜勤',
                        name: '夜勤',
                        label: '夜勤',
                        classification: 'NIGHT',
                        rotationSystem: 'TWO',
                    },
                ],
                twoShiftNightContinuations: [
                    {
                        type: 'WARD_SHIFT_TYPE',
                        wardShiftTypeId: 6,
                        code: '夜勤終了日',
                        name: '夜勤終了日',
                        label: '夜勤終了日',
                        classification: 'NIGHT_CONTINUATION',
                        rotationSystem: 'TWO',
                    },
                ],
                offShifts: [
                    {
                        type: 'WARD_SHIFT_TYPE',
                        wardShiftTypeId: 7,
                        code: '休み',
                        name: '休み',
                        label: '休み',
                        classification: 'OFF',
                        rotationSystem: 'NONE',
                    },
                ],
            },
            templates: [
                {
                    templateCode: 'TWO_SHIFT_NIGHT_THEN_CONTINUATION',
                    category: 'CORE',
                    displayTemplate: '모든 간호사의 {nightShift} 다음 표시일에는 {nightContinuationShift}가 필요해요.',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nightShift', label: '야간 근무', inputType: 'SHIFT', optionGroup: 'twoShiftNights'},
                        {
                            key: 'nightContinuationShift',
                            label: '야간 후반부',
                            inputType: 'SHIFT',
                            optionGroup: 'twoShiftNightContinuations',
                        },
                    ],
                },
                {
                    templateCode: 'TWO_SHIFT_NIGHT_CONTINUATION_AFTER_MIN_OFF',
                    category: 'CORE',
                    displayTemplate: '모든 간호사의 {nightContinuationShift} 다음에는 최소 {count}일의 {offShift}가 필요해요.',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {
                            key: 'nightContinuationShift',
                            label: '야간 후반부',
                            inputType: 'SHIFT',
                            optionGroup: 'twoShiftNightContinuations',
                        },
                        {key: 'count', label: '휴무일', inputType: 'NUMBER', min: 1, max: 7},
                        {key: 'offShift', label: '휴무', inputType: 'SHIFT', optionGroup: 'offShifts'},
                    ],
                },
                {
                    templateCode: 'TWO_SHIFT_NIGHT_PAIR_MIN_OFF',
                    category: 'CORE',
                    displayTemplate: '모든 간호사는 연속 {nightShift} 근무 후 최소 {count}일의 {offShift}가 필요해요.',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nightShift', label: '야간 근무', inputType: 'SHIFT', optionGroup: 'twoShiftNights'},
                        {key: 'count', label: '오프 일수', inputType: 'NUMBER', min: 1, max: 8},
                        {key: 'offShift', label: '휴무', inputType: 'SHIFT', optionGroup: 'offShifts'},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);

        const continuationCard = await waitFor(() => {
            const card = document.querySelector<HTMLElement>('[data-constraint-template-card="TWO_SHIFT_NIGHT_THEN_CONTINUATION"]');

            expect(card).toBeInTheDocument();

            return card!;
        });
        const continuationOffCard = document.querySelector<HTMLElement>(
            '[data-constraint-template-card="TWO_SHIFT_NIGHT_CONTINUATION_AFTER_MIN_OFF"]',
        );
        const pairCard = document.querySelector<HTMLElement>('[data-constraint-template-card="TWO_SHIFT_NIGHT_PAIR_MIN_OFF"]');

        expect(continuationCard.textContent).toContain('すべての看護師の');
        expect(continuationCard.textContent).toContain('次の表示日には');
        expect(continuationCard.textContent).toContain('が必要です。');
        expect(continuationCard.textContent).not.toContain('모든 간호사는');
        expect(continuationCard.textContent).not.toContain('근무 후');
        expect(continuationOffCard?.textContent).toContain('後には最低');
        expect(continuationOffCard?.textContent).toContain('日の');
        expect(continuationOffCard?.textContent).not.toContain('모든 간호사의');
        expect(pairCard?.textContent).toContain('すべての看護師は連続した');
        expect(pairCard?.textContent).not.toContain('このうち初日は');
        expect(pairCard?.textContent).not.toContain('이 중 첫날은');
    });

    it('shows the recommended night-block recovery rule when night continuation exists', async () => {
        const nightContinuation = {
            wardShiftTypeId: 6,
            name: '야간 후반부',
            shortName: 'S',
            color: '#64748B',
            classification: 'NIGHT_CONTINUATION',
            rotationSystem: 'TWO',
            isActive: true,
        };
        const offShift = {
            wardShiftTypeId: 7,
            name: '휴무',
            shortName: 'O',
            color: '#94A3B8',
            classification: 'OFF',
            rotationSystem: 'NONE',
            isActive: true,
        };

        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...twoShiftWardShiftTypes, nightContinuation, offShift] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 2,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'TWO',
            options: {
                twoShiftNights: [
                    {
                        type: 'WARD_SHIFT_TYPE',
                        wardShiftTypeId: 5,
                        code: 'ⓝ',
                        name: '2교대 야간',
                        label: 'ⓝ',
                        classification: 'NIGHT',
                        rotationSystem: 'TWO',
                    },
                ],
                twoShiftNightContinuations: [
                    {
                        type: 'WARD_SHIFT_TYPE',
                        wardShiftTypeId: 6,
                        code: 'S',
                        name: '야간 후반부',
                        label: 'S',
                        classification: 'NIGHT_CONTINUATION',
                        rotationSystem: 'TWO',
                    },
                ],
                offShifts: [
                    {
                        type: 'WARD_SHIFT_TYPE',
                        wardShiftTypeId: 7,
                        code: 'O',
                        name: '휴무',
                        label: 'O',
                        classification: 'OFF',
                        rotationSystem: 'NONE',
                    },
                ],
            },
            templates: [
                {
                    templateCode: 'TWO_SHIFT_NIGHT_THEN_CONTINUATION',
                    category: 'CORE',
                    displayTemplate: '모든 간호사의 {nightShift} 다음 표시일에는 {nightContinuationShift}가 필요해요.',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nightShift', label: '야간 근무', inputType: 'SHIFT', optionGroup: 'twoShiftNights'},
                        {
                            key: 'nightContinuationShift',
                            label: '야간 후반부',
                            inputType: 'SHIFT',
                            optionGroup: 'twoShiftNightContinuations',
                        },
                    ],
                },
                {
                    templateCode: 'TWO_SHIFT_NIGHT_CONTINUATION_AFTER_MIN_OFF',
                    category: 'CORE',
                    displayTemplate: '모든 간호사의 {nightContinuationShift} 다음에는 최소 {count}일의 {offShift}가 필요해요.',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {
                            key: 'nightContinuationShift',
                            label: '야간 후반부',
                            inputType: 'SHIFT',
                            optionGroup: 'twoShiftNightContinuations',
                        },
                        {key: 'count', label: '휴무일', inputType: 'NUMBER', min: 1, max: 7},
                        {key: 'offShift', label: '휴무', inputType: 'SHIFT', optionGroup: 'offShifts'},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));

        const dialog = screen.getByRole('dialog');
        const sequenceCard = dialog.querySelector<HTMLElement>('[data-constraint-template-card="TWO_SHIFT_NIGHT_THEN_CONTINUATION"]');
        const minOffCard = dialog.querySelector<HTMLElement>(
            '[data-constraint-template-card="TWO_SHIFT_NIGHT_CONTINUATION_AFTER_MIN_OFF"]',
        );

        expect(sequenceCard).not.toBeNull();
        expect(minOffCard).not.toBeNull();
        expect(within(minOffCard!).getByText('야간 후반부')).toBeInTheDocument();
        expect(within(minOffCard!).getByText('휴무')).toBeInTheDocument();
        // 야간 후반부 슬롯은 고를 수 있는 값이 아니다. TWO_SHIFT_NIGHT_CONTINUATION_AFTER_MIN_OFF 는
        // FIXED_TWO_SHIFT_NIGHT_CONTINUATION_TEMPLATE_CODES 라, getFixedTwoShiftDutyOption 이 근무를
        // 확정하고 InlineDropdown 대신 DutyTypeBadge 를 그린다. 그래서 드롭다운은 휴무 하나뿐이다.
        expect(minOffCard!.querySelectorAll('button[aria-haspopup="listbox"]')).toHaveLength(1);
        expect(within(minOffCard!).getByText('야간 후반부').closest('button')).toBeNull();

        const offCount = within(minOffCard!).getByRole('spinbutton');

        expect(offCount).toHaveValue(1);
        expect(offCount).toHaveAttribute('min', '1');
        expect(offCount).toHaveAttribute('max', '7');
        await userEvent.clear(offCount);
        expect(offCount).toHaveValue(null);
        await userEvent.type(offCount, '2');
        expect(offCount).toHaveValue(2);
        await userEvent.click(within(minOffCard!).getByTitle('추가'));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules).toEqual([
                expect.objectContaining({
                    templateCode: 'TWO_SHIFT_NIGHT_CONTINUATION_AFTER_MIN_OFF',
                    severity: 'HARD',
                    params: {
                        nightContinuationShift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 6},
                        count: 2,
                        offShift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 7},
                    },
                }),
            ]);
        });
    });

    it('shows the recommended total-off recovery rule when night continuation is not configured', async () => {
        const offShift = {
            wardShiftTypeId: 7,
            name: '휴무',
            shortName: 'O',
            color: '#94A3B8',
            classification: 'OFF',
            rotationSystem: 'NONE',
            isActive: true,
        };

        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...twoShiftWardShiftTypes, offShift] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 2,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'TWO',
            options: {
                twoShiftNights: [
                    {
                        type: 'WARD_SHIFT_TYPE',
                        wardShiftTypeId: 5,
                        code: 'ⓝ',
                        name: '2교대 야간',
                        label: 'ⓝ',
                        classification: 'NIGHT',
                        rotationSystem: 'TWO',
                    },
                ],
                offShifts: [
                    {
                        type: 'WARD_SHIFT_TYPE',
                        wardShiftTypeId: 7,
                        code: 'O',
                        name: '휴무',
                        label: 'O',
                        classification: 'OFF',
                        rotationSystem: 'NONE',
                    },
                ],
            },
            templates: [
                {
                    templateCode: 'TWO_SHIFT_NIGHT_PAIR_MIN_OFF',
                    category: 'CORE',
                    displayTemplate: '모든 간호사는 연속 {nightShift} 근무 후 최소 {count}일의 {offShift}가 필요해요.',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nightShift', label: '야간 근무', inputType: 'SHIFT', optionGroup: 'twoShiftNights'},
                        {key: 'count', label: '오프 일수', inputType: 'NUMBER', min: 1, max: 8},
                        {key: 'offShift', label: '휴무', inputType: 'SHIFT', optionGroup: 'offShifts'},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));

        const dialog = screen.getByRole('dialog');
        const minOffCard = dialog.querySelector<HTMLElement>('[data-constraint-template-card="TWO_SHIFT_NIGHT_PAIR_MIN_OFF"]');

        expect(minOffCard).not.toBeNull();
        expect(within(minOffCard!).getByText('2교대 야간')).toBeInTheDocument();
        expect(within(minOffCard!).getByText('휴무')).toBeInTheDocument();
        expect(minOffCard!.querySelectorAll('button[aria-haspopup="listbox"]')).toHaveLength(1);

        const offCount = within(minOffCard!).getByRole('spinbutton');

        expect(offCount).toHaveValue(2);
        expect(offCount).toHaveAttribute('min', '1');
        expect(offCount).toHaveAttribute('max', '8');
        fireEvent.change(offCount, {target: {value: '3'}});
        await userEvent.click(within(minOffCard!).getByTitle('추가'));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules).toEqual([
                expect.objectContaining({
                    templateCode: 'TWO_SHIFT_NIGHT_PAIR_MIN_OFF',
                    severity: 'HARD',
                    params: {
                        nightShift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 5},
                        count: 3,
                        offShift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 7},
                    },
                }),
            ]);
        });
    });

    it('exposes the add modal as a bounded dialog, closes it with Escape, and restores focus', async () => {
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const openButton = await screen.findByRole('button', {name: '근무 조건 추가'});

        await waitFor(() => expect(openButton).toBeEnabled());
        await userEvent.click(openButton);

        const dialog = await screen.findByRole('dialog');
        const closeButton = within(dialog).getByRole('button', {name: '닫기'});

        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(dialog).toHaveAccessibleName('근무 조건 추가');
        expect(dialog).toHaveClass('h-[min(90dvh,900px)]', 'max-h-[calc(100dvh-1rem)]');
        await waitFor(() => expect(closeButton).toHaveFocus());

        await userEvent.keyboard('{Escape}');

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(openButton).toHaveFocus();
    });

    it.each([
        ['ko', '저장했어요. 아래 조건을 확인해 주세요.'],
        ['en', 'Saved. Review the rules below.'],
        ['ja', '保存しました。以下の勤務条件を確認してください。'],
        ['zh', '已保存。请检查以下排班规则。'],
        ['zh-TW', '已儲存。請檢查以下排班規則。'],
        ['th', 'บันทึกแล้ว โปรดตรวจสอบเงื่อนไขด้านล่าง'],
        ['vi', 'Đã lưu. Hãy kiểm tra các quy tắc bên dưới.'],
    ])('shows the localized saved-warning title in %s while keeping the server message unchanged', async (language, title) => {
        await i18n.changeLanguage(language);
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [],
            warnings: [
                {
                    code: 'SERVER_WARNING_SENTINEL',
                    message: 'SERVER_LOCALIZED_WARNING_SENTINEL',
                    relatedTemplateCodes: ['CORE_MAX_CONTINUOUS_WORK'],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const warningBanner = await screen.findByRole('status', {name: title});

        expect(warningBanner).toHaveAttribute('aria-live', 'polite');
        expect(within(warningBanner).getByText('SERVER_LOCALIZED_WARNING_SENTINEL')).toHaveAttribute(
            'data-warning-code',
            'SERVER_WARNING_SENTINEL',
        );
        expect(document.getElementById('make_constraint_add_button')).toBeEnabled();
    });

    it('shows a readable saved-warning message when the server returns a warning key', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [],
            warnings: [
                {
                    code: 'NURSE_SHIFT_PREFER_AVOID_CONFLICT',
                    message: 'shiftConstraintRule.warning.NURSE_SHIFT_PREFER_AVOID_CONFLICT',
                    relatedTemplateCodes: ['NURSE_PREFER_SHIFT', 'NURSE_AVOID_SHIFT'],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        expect(
            await screen.findByText('같은 간호사의 같은 근무에 선호와 회피가 함께 설정되어 있어요. 둘 중 하나를 삭제해 주세요.'),
        ).toHaveAttribute('data-warning-code', 'NURSE_SHIFT_PREFER_AVOID_CONFLICT');
        expect(screen.queryByText('shiftConstraintRule.warning.NURSE_SHIFT_PREFER_AVOID_CONFLICT')).not.toBeInTheDocument();
    });

    it.each([
        [
            'ko',
            '연속 근무 제한보다 더 일한 뒤 쉬도록 설정되어 있어요. 휴무 기준의 근무일 수를 줄여 주세요.',
            '확인이 필요한 근무 조건이 있어요. 설정한 간호사·날짜·횟수를 확인해 주세요.',
        ],
        [
            'en',
            'Time off is set to start beyond the consecutive work limit. Lower the number of work days before time off.',
            'A shift rule needs review. Check its nurses, dates, and counts.',
        ],
        [
            'ja',
            '連続勤務の上限を超えてから休む設定になっています。休みまでの勤務日数を減らしてください。',
            '確認が必要な勤務条件があります。対象の看護師・日付・回数を確認してください。',
        ],
        ['zh', '休息前的工作天数超过连续工作上限。请减少休息前的工作天数。', '有排班规则需要确认。请检查设置的护士、日期和次数。'],
        ['zh-TW', '休息前的工作天數超過連續工作上限。請減少休息前的工作天數。', '有排班規則需要確認。請檢查設定的護理師、日期和次數。'],
        [
            'th',
            'ตั้งให้หยุดหลังทำงานเกินขีดจำกัดวันทำงานต่อเนื่อง โปรดลดจำนวนวันทำงานก่อนหยุด',
            'มีเงื่อนไขเวรที่ต้องตรวจสอบ โปรดตรวจสอบพยาบาล วันที่ และจำนวนครั้งที่ตั้งไว้',
        ],
        [
            'vi',
            'Số ngày làm trước khi nghỉ vượt giới hạn làm liên tiếp. Hãy giảm số ngày làm trước khi nghỉ.',
            'Có quy tắc xếp ca cần xem lại. Hãy kiểm tra điều dưỡng, ngày và số lần đã đặt.',
        ],
    ])('localizes every saved-warning fallback in %s without leaking message keys', async (language, workRestMessage, unknownMessage) => {
        await i18n.changeLanguage(language);

        const codes = [
            'MAX_WORK_BELOW_WORK_OFF_TRIGGER',
            'EXACT_ONE_WITH_HARD_PRECEPTEE_COVERAGE',
            'NURSE_SHIFT_PREFER_AVOID_CONFLICT',
            'TWO_SHIFT_NIGHT_RECOVERY_CONFLICT',
            'STAFF_COUNT_CONFLICT',
            'NURSE_PAIR_SHIFT_CONFLICT',
            'NURSE_PAIR_DAY_CONFLICT',
            'PRECEPTOR_PAIR_CONFLICT',
            'MONTHLY_QUOTA_DISALLOWED_SHIFT',
            'INDIVIDUAL_HARD_BOUNDS_CONFLICT',
            'MIXED_PARTICIPATION_CONFLICT',
            'UNKNOWN_WARNING',
        ];

        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [],
            warnings: codes.map((code, index) => ({
                code,
                message: index % 4 === 0 ? `shiftConstraintRule.warning.${code}` : index % 4 === 1 ? '' : index % 4 === 2 ? '  ' : code,
                relatedTemplateCodes: [],
            })),
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const firstWarning = await screen.findByText(workRestMessage);
        const warningBanner = firstWarning.closest<HTMLElement>('[role="status"]')!;

        expect(within(warningBanner).getByText(unknownMessage)).toHaveAttribute('data-warning-code', 'UNKNOWN_WARNING');

        for (const code of codes) {
            const message = warningBanner.querySelector(`[data-warning-code="${code}"]`)?.textContent;

            expect(message, code).toBeTruthy();
            expect(message).not.toContain(code);
            expect(message).not.toMatch(/shiftConstraintRule\.warning|page\.makeShift|SOFT|HARD|{{/);

            if (language !== 'ko') expect(message).not.toMatch(/[가-힣]/);
        }

        expect(new Set(Array.from(warningBanner.querySelectorAll('[data-warning-code]'), (element) => element.textContent)).size).toBe(
            codes.length,
        );
        expect(document.getElementById('make_constraint_add_button')).toBeEnabled();
    });

    it('keeps previous warnings during an optimistic save and replaces them from the successful response', async () => {
        type TSaveResponse = Awaited<ReturnType<typeof WardAPI.updateShiftConstraintRules>>;

        let resolveSave!: (response: TSaveResponse) => void;

        const pendingSave = new Promise<TSaveResponse>((resolve) => {
            resolveSave = resolve;
        });

        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [],
            warnings: [
                {
                    code: 'PREVIOUS_WARNING',
                    message: 'PREVIOUS_WARNING_MESSAGE',
                    relatedTemplateCodes: ['CORE_MAX_CONTINUOUS_WORK'],
                },
            ],
        });
        wardApiMocks.updateShiftConstraintRules.mockReturnValueOnce(pendingSave);

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        expect(await screen.findByText('PREVIOUS_WARNING_MESSAGE')).toBeInTheDocument();

        await userEvent.click(document.getElementById('make_constraint_add_button') as HTMLButtonElement);
        await userEvent.click(screen.getAllByRole('button', {name: /^근무 조건 추가:/})[0]!);
        await waitFor(() => expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledTimes(1));

        expect(screen.getByText('PREVIOUS_WARNING_MESSAGE')).toBeInTheDocument();

        const savedRules = (getLastUpdatePayload()?.rules ?? []).map((rule, index) => ({
            ...rule,
            shiftConstraintRuleId: index + 100,
            category: 'CORE',
            displayText: '',
            isValid: true,
            invalidReason: null,
        }));

        resolveSave({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: savedRules,
            warnings: [
                {
                    code: 'LATEST_WARNING',
                    message: 'LATEST_WARNING_MESSAGE',
                    relatedTemplateCodes: ['CORE_MAX_CONTINUOUS_WORK', 'MIN_OFF_AFTER_CONSECUTIVE_WORK'],
                },
            ],
        });

        expect(await screen.findByText('LATEST_WARNING_MESSAGE')).toBeInTheDocument();
        expect(screen.queryByText('PREVIOUS_WARNING_MESSAGE')).not.toBeInTheDocument();
    });

    it('does not expose retired automatic two-shift settings', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce(twoShiftWardShiftTypes as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {targets: [{type: 'ALL', label: '전체'}]},
            templates: twoShiftConstraintTemplates,
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        expect(await screen.findByText('근무 조건을 추가하면 여기에 보여요.')).toBeInTheDocument();
        expect(screen.queryByRole('switch', {name: '2교대 자동 배치 사용'})).not.toBeInTheDocument();

        await userEvent.click(document.getElementById('make_constraint_add_button') as HTMLButtonElement);

        expect(screen.queryByRole('button', {name: '2교대'})).not.toBeInTheDocument();
        expect(screen.queryByText('TWO_SHIFT_MAX_LINES_SENTINEL')).not.toBeInTheDocument();
        expect(screen.queryByText('CORE_MIN_REST_HOURS_SENTINEL')).not.toBeInTheDocument();
        expect(screen.queryByText('MAX_MONTHLY_WORK_HOURS_SENTINEL')).not.toBeInTheDocument();
    });

    it('hides two-shift automation and its modal category for a three-shift-only ward', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce(threeShiftWardShiftTypes as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 91,
            shiftTeamId: 910,
            options: {targets: [{type: 'ALL', label: '전체'}]},
            templates: twoShiftConstraintTemplates,
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 91,
            shiftTeamId: 910,
            rules: [
                {
                    shiftConstraintRuleId: 1,
                    templateCode: 'TWO_SHIFT_MAX_LINES',
                    category: 'TWO_SHIFT',
                    severity: 'HARD',
                    sortOrder: 1,
                    params: {count: 2, unpaired: 1},
                    selected: true,
                    isImportant: true,
                },
            ],
        });

        render(<Constraints wardId={91} shiftTeamId={910} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        expect(screen.queryByRole('switch', {name: '2교대 자동 배치 사용'})).not.toBeInTheDocument();
        expect(screen.queryByText('하루 최대 2교대 세트 수')).not.toBeInTheDocument();

        await userEvent.click(addButton);

        expect(screen.queryByRole('button', {name: '2교대'})).not.toBeInTheDocument();
        expect(screen.queryByText('TWO_SHIFT_MAX_LINES_SENTINEL')).not.toBeInTheDocument();
        expect(screen.queryByText('CORE_MIN_REST_HOURS_SENTINEL')).not.toBeInTheDocument();
        expect(screen.queryByText('MAX_MONTHLY_WORK_HOURS_SENTINEL')).not.toBeInTheDocument();
    });

    it('shows the adaptive recovery rule first in two-shift recommendations', async () => {
        const standardTemplate = (templateCode: string, category: string) => ({
            templateCode,
            category,
            displayTemplate: `sentinel-${templateCode.toLowerCase()}`,
            severity: 'SOFT' as const,
            allowedSeverities: ['HARD' as const, 'SOFT' as const],
            supportedInGenerator: true,
            supportedInValidator: true,
            slots: ['CORE_MAX_CONTINUOUS_WORK', 'CORE_MAX_CONTINUOUS_NIGHT', 'CORE_MIN_CONTINUOUS_NIGHT'].includes(templateCode)
                ? [
                      {key: 'target', label: 'Target', inputType: 'SELECT' as const, optionGroup: 'TARGETS'},
                      {key: 'count', label: 'Count', inputType: 'NUMBER' as const, min: 1, max: 31},
                  ]
                : templateCode === 'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF'
                  ? [{key: 'target', label: 'Target', inputType: 'SELECT' as const, optionGroup: 'TARGETS'}]
                  : [],
        });
        const offShift = {
            wardShiftTypeId: 7,
            name: '휴무',
            shortName: 'O',
            color: '#94A3B8',
            classification: 'OFF',
            rotationSystem: 'NONE',
            isActive: true,
        };

        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...twoShiftWardShiftTypes, offShift] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 2,
            wardId: 92,
            shiftTeamId: 920,
            rotationMode: 'TWO',
            options: {
                twoShiftNights: [
                    {
                        type: 'WARD_SHIFT_TYPE',
                        wardShiftTypeId: 5,
                        code: 'ⓝ',
                        name: '2교대 야간',
                        label: 'ⓝ',
                        classification: 'NIGHT',
                        rotationSystem: 'TWO',
                    },
                ],
                offShifts: [
                    {
                        type: 'WARD_SHIFT_TYPE',
                        wardShiftTypeId: 7,
                        code: 'O',
                        name: '휴무',
                        label: 'O',
                        classification: 'OFF',
                        rotationSystem: 'NONE',
                    },
                ],
            },
            templates: [
                standardTemplate('CORE_MAX_CONTINUOUS_WORK', 'CORE'),
                standardTemplate('CORE_MAX_CONTINUOUS_NIGHT', 'CORE'),
                standardTemplate('CORE_MIN_CONTINUOUS_NIGHT', 'CORE'),
                {
                    templateCode: 'TWO_SHIFT_NIGHT_PAIR_MIN_OFF',
                    category: 'CORE',
                    displayTemplate: '모든 간호사는 연속 {nightShift} 근무 후 최소 {count}일의 {offShift}가 필요해요.',
                    severity: 'HARD' as const,
                    allowedSeverities: ['HARD' as const, 'SOFT' as const],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nightShift', label: '야간 근무', inputType: 'SHIFT' as const, optionGroup: 'twoShiftNights'},
                        {key: 'count', label: '오프 일수', inputType: 'NUMBER' as const, min: 1, max: 8},
                        {key: 'offShift', label: '휴무', inputType: 'SHIFT' as const, optionGroup: 'offShifts'},
                    ],
                },
                standardTemplate('CORE_MIN_OFF_AFTER_NIGHT', 'WORK_REST'),
                standardTemplate('FORBID_N_THEN_D', 'FORBIDDEN_PATTERN'),
            ],
        });

        render(<Constraints wardId={92} shiftTeamId={920} shiftTeams={[]} year={2026} month={6} variant="settings" />);
        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));

        const dialog = screen.getByRole('dialog');
        const recommendationCodes = [
            'TWO_SHIFT_NIGHT_PAIR_MIN_OFF',
            'FORBID_N_THEN_D',
            'CORE_MAX_CONTINUOUS_WORK',
            'CORE_MAX_CONTINUOUS_NIGHT',
            'CORE_MIN_CONTINUOUS_NIGHT',
        ];
        const recommendationCards = recommendationCodes.map((templateCode) => {
            const card = dialog.querySelector<HTMLElement>(`[data-constraint-template-card="${templateCode}"]`);

            expect(card).not.toBeNull();

            return card!;
        });

        expect(dialog.querySelectorAll('[data-constraint-template-card]')).toHaveLength(5);
        recommendationCards.slice(0, -1).forEach((card, index) => {
            expect(card.compareDocumentPosition(recommendationCards[index + 1]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        });
        expect(dialog.querySelector('[data-constraint-template-card="CORE_MIN_OFF_AFTER_NIGHT"]')).toBeNull();
        expect(within(recommendationCards[2]!).getByRole('spinbutton')).toHaveValue(4);
        expect(within(recommendationCards[3]!).getByRole('spinbutton')).toHaveValue(3);
        expect(within(recommendationCards[4]!).getByRole('spinbutton')).toHaveValue(1);

        const minOffCard = recommendationCards[0]!;
        const offCount = within(minOffCard).getByRole('spinbutton');

        expect(within(minOffCard).getByText('2교대 야간')).toBeInTheDocument();
        expect(within(minOffCard).getByText('휴무')).toBeInTheDocument();
        expect(offCount).toHaveValue(2);
        expect(offCount).toHaveAttribute('min', '1');
        expect(offCount).toHaveAttribute('max', '8');
        await userEvent.click(within(minOffCard).getByTitle('추가'));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules).toEqual([
                expect.objectContaining({
                    templateCode: 'TWO_SHIFT_NIGHT_PAIR_MIN_OFF',
                    severity: 'HARD',
                    params: {
                        nightShift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 5},
                        count: 2,
                        offShift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 7},
                    },
                }),
            ]);
        });
    });

    it('shows the important badge without a row recommendation badge for the two-shift N-to-D rule', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce(twoShiftWardShiftTypes as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 95,
            shiftTeamId: 950,
            rotationMode: 'TWO',
            options: {
                targets: [{type: 'ALL', label: '전체'}],
            },
            templates: [
                {
                    templateCode: 'FORBID_N_THEN_D',
                    category: 'FORBIDDEN_PATTERN',
                    displayTemplate: '{target}은 N 근무 다음 날 D 근무를 피해요.',
                    severity: 'HARD' as const,
                    allowedSeverities: ['HARD' as const],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [{key: 'target', label: '대상자', inputType: 'SELECT' as const, optionGroup: 'targets'}],
                },
            ],
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 95,
            shiftTeamId: 950,
            rules: [
                {
                    shiftConstraintRuleId: 70,
                    templateCode: 'FORBID_N_THEN_D',
                    category: 'FORBIDDEN_PATTERN',
                    severity: 'HARD',
                    sortOrder: 1,
                    params: {target: {type: 'ALL'}},
                    selected: true,
                    isImportant: true,
                    displayText: '전체은 N 근무 다음 날 D 근무를 피해요.',
                    isValid: true,
                    invalidReason: null,
                },
            ],
        });

        render(<Constraints wardId={95} shiftTeamId={950} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const row = await waitFor(() => {
            const element = document.getElementById('constraint-rule-saved-70');

            expect(element).not.toBeNull();

            return element as HTMLElement;
        });

        expect(within(row).queryByText('가능하면 맞추기')).not.toBeInTheDocument();
        expect(within(row).getByText('중요')).toBeInTheDocument();
        expect(within(row).queryByRole('checkbox')).not.toBeInTheDocument();
    });

    it.each(['THREE', 'MIXED'] as const)('keeps the shared existing rules available in %s catalogs', async (rotationMode) => {
        const template = (templateCode: string, category: string) => ({
            templateCode,
            category,
            displayTemplate: `sentinel-${templateCode.toLowerCase()}`,
            severity: 'SOFT' as const,
            allowedSeverities: ['HARD' as const, 'SOFT' as const],
            supportedInGenerator: true,
            supportedInValidator: true,
            slots:
                templateCode === 'CORE_MIN_OFF_AFTER_NIGHT'
                    ? [
                          {key: 'target', label: 'Target', inputType: 'SELECT' as const, optionGroup: 'TARGETS'},
                          {key: 'count', label: 'Count', inputType: 'NUMBER' as const, min: 1, max: 31},
                      ]
                    : templateCode === 'FORBID_N_THEN_D'
                      ? [{key: 'target', label: 'Target', inputType: 'SELECT' as const, optionGroup: 'TARGETS'}]
                      : [],
        });

        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 94,
            shiftTeamId: 940,
            rotationMode,
            options: {},
            templates: [
                template('MIN_OFF_AFTER_CONSECUTIVE_WORK', 'WORK_REST'),
                template('CORE_MIN_OFF_AFTER_NIGHT', 'WORK_REST'),
                template('FORBID_N_THEN_D', 'FORBIDDEN_PATTERN'),
            ],
        });

        render(<Constraints wardId={94} shiftTeamId={940} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await userEvent.click(
            await waitFor(() => {
                const button = document.getElementById('make_constraint_add_button');

                expect(button).toBeInTheDocument();

                return button as HTMLButtonElement;
            }),
        );
        await userEvent.click(screen.getByRole('button', {name: rotationMode === 'MIXED' ? '연속 근무/휴식' : '연속 근무·휴무'}));

        expect(screen.getByText(/일 이상 연속으로 근무하면/)).toBeInTheDocument();
        expect(screen.queryByText('sentinel-min_off_after_consecutive_work')).not.toBeInTheDocument();

        if (rotationMode === 'THREE') {
            await userEvent.click(screen.getByRole('button', {name: '추천 조건'}));
            expect(screen.getAllByTitle('추가')).toHaveLength(2);
        }

        await userEvent.click(screen.getByRole('button', {name: rotationMode === 'MIXED' ? '금지 패턴' : '야간·전환'}));

        if (rotationMode === 'MIXED') {
            expect(screen.getByRole('button', {name: /근무 조건 추가:.*야간 근무 다음 날 데이·주간 근무/})).toBeInTheDocument();
            expect(screen.getByRole('button', {name: /근무 조건 추가:.*야간 근무 후 최소.*휴무/})).toBeInTheDocument();
            expect(screen.queryByRole('button', {name: /근무 조건 추가:.*N.*다음 날.*D/})).not.toBeInTheDocument();
        } else {
            expect(screen.getByRole('button', {name: /근무 조건 추가:.*N.*다음 날.*D/})).toBeInTheDocument();
            expect(screen.getByRole('button', {name: /근무 조건 추가:.*N 근무 후 최소.*휴무/})).toBeInTheDocument();
        }

        expect(screen.getAllByRole('button', {name: '모든 간호사'}).length).toBeGreaterThan(0);

        await userEvent.click(
            screen.getByRole('button', {
                name: rotationMode === 'MIXED' ? /근무 조건 추가:.*야간 근무 다음 날 데이·주간 근무/ : /근무 조건 추가:.*N.*다음 날.*D/,
            }),
        );

        const importantToggle = await screen.findByRole('checkbox', {name: '중요 표시 해제'});

        expect(importantToggle).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('button', {name: '모든 간호사'})).toBeInTheDocument();
    });

    it('renders mixed night rules with group wording instead of two-shift shift names', async () => {
        const mixedTemplateCodes = [
            'CORE_MIN_NIGHT_INTERVAL',
            'CORE_MAX_CONTINUOUS_NIGHT',
            'CORE_MIN_CONTINUOUS_NIGHT',
            'CORE_MIN_OFF_AFTER_NIGHT',
            'FORBID_N_THEN_D',
            'FORBID_N_THEN_E',
            'FORBID_E_THEN_D',
            'FORBID_E_THEN_N',
            'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF',
        ];
        const categoryByCode: Record<string, string> = {
            FORBID_N_THEN_D: 'FORBIDDEN_PATTERN',
            FORBID_N_THEN_E: 'FORBIDDEN_PATTERN',
            FORBID_E_THEN_D: 'FORBIDDEN_PATTERN',
            FORBID_E_THEN_N: 'FORBIDDEN_PATTERN',
        };
        const template = (templateCode: string) => ({
            templateCode,
            category: categoryByCode[templateCode] ?? 'CORE',
            displayTemplate: `{target}는 2교대 야간 ${templateCode} SENTINEL`,
            severity: 'SOFT' as const,
            allowedSeverities: ['HARD' as const, 'SOFT' as const],
            supportedInGenerator: true,
            supportedInValidator: true,
            slots:
                templateCode.startsWith('FORBID_') || templateCode === 'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF'
                    ? [{key: 'target', label: 'Target', inputType: 'SELECT' as const, optionGroup: 'TARGETS'}]
                    : [
                          {key: 'target', label: 'Target', inputType: 'SELECT' as const, optionGroup: 'TARGETS'},
                          {key: 'count', label: 'Count', inputType: 'NUMBER' as const, min: 1, max: 31},
                      ],
        });

        wardApiMocks.getShiftTypes.mockResolvedValueOnce([
            ...twoShiftWardShiftTypes,
            {...threeShiftWardShiftTypes[0], name: '데이'},
            {...threeShiftWardShiftTypes[1], name: '이브닝'},
            {...threeShiftWardShiftTypes[2], name: '나이트'},
        ] as never);
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 95,
            shiftTeamId: 950,
            rules: mixedTemplateCodes.map((templateCode, index) => ({
                shiftConstraintRuleId: 300 + index,
                templateCode,
                category: categoryByCode[templateCode] ?? 'CORE',
                severity: 'SOFT' as const,
                sortOrder: index + 1,
                params: recommendedDefaultParamsByTemplateCode[templateCode],
                selected: true,
                isImportant: false,
                displayText: `모든 간호사는 2교대 야간 ${templateCode} OLD`,
                isValid: true,
                invalidReason: null,
            })),
        });
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 95,
            shiftTeamId: 950,
            rotationMode: 'MIXED',
            options: {
                targets: [{type: 'ALL', label: '모든 간호사'}],
            },
            templates: mixedTemplateCodes.map(template),
        });

        render(<Constraints wardId={95} shiftTeamId={950} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await waitFor(() => expect(document.body.textContent).toContain('야간 근무 사이에 최소'));

        expect(document.body.textContent).toContain('야간 근무를 최대');
        expect(document.body.textContent).toContain('연속 야간 근무 후 최소');
        expect(document.body.textContent).toContain('야간 근무 다음 날 데이·주간 근무');
        expect(document.body.textContent).toContain('이브닝 근무 다음 날 야간 근무');
        expect(screen.getAllByText('이브닝').some((node) => Boolean(node.closest('span[class*="text-white"]')))).toBe(true);
        expect(document.body.textContent).toContain('신청 휴무 전날에는 야간 근무를 하면 안 돼요');
        expect(document.body.textContent).not.toContain('2교대 야간');
        expect(document.body.textContent).not.toContain('2교대 주간');
        expect(document.body.textContent).not.toContain('N 근무 사이');
    });

    it('shows only the requested mixed-shift templates as recommendations', async () => {
        const recommendedOrder = [
            'FORBID_N_THEN_D',
            'FORBID_N_THEN_E',
            'FORBID_E_THEN_D',
            'CORE_MIN_OFF_AFTER_NIGHT',
            'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF',
        ];
        const oldRecommendedCodes = ['CORE_MAX_CONTINUOUS_WORK', 'CORE_MIN_NIGHT_INTERVAL', 'FORBID_E_THEN_N', 'CORE_MAX_CONTINUOUS_NIGHT'];
        const categoryByCode: Record<string, string> = {
            FORBID_N_THEN_D: 'FORBIDDEN_PATTERN',
            FORBID_N_THEN_E: 'FORBIDDEN_PATTERN',
            FORBID_E_THEN_D: 'FORBIDDEN_PATTERN',
            FORBID_E_THEN_N: 'FORBIDDEN_PATTERN',
        };
        const template = (templateCode: string) => ({
            templateCode,
            category: categoryByCode[templateCode] ?? 'CORE',
            displayTemplate: `sentinel-${templateCode.toLowerCase()}`,
            severity: 'SOFT' as const,
            allowedSeverities: ['HARD' as const, 'SOFT' as const],
            supportedInGenerator: true,
            supportedInValidator: true,
            slots:
                templateCode.startsWith('FORBID_') || templateCode === 'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF'
                    ? [{key: 'target', label: 'Target', inputType: 'SELECT' as const, optionGroup: 'TARGETS'}]
                    : [
                          {key: 'target', label: 'Target', inputType: 'SELECT' as const, optionGroup: 'TARGETS'},
                          {key: 'count', label: 'Count', inputType: 'NUMBER' as const, min: 1, max: 31},
                      ],
        });

        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 96,
            shiftTeamId: 960,
            rotationMode: 'MIXED',
            options: {
                targets: [{type: 'ALL', label: '모든 간호사'}],
            },
            templates: [...recommendedOrder, ...oldRecommendedCodes].map(template),
        });

        render(<Constraints wardId={96} shiftTeamId={960} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await userEvent.click(
            await waitFor(() => {
                const button = document.getElementById('make_constraint_add_button');

                expect(button).toBeInTheDocument();

                return button as HTMLButtonElement;
            }),
        );

        const dialog = screen.getByRole('dialog');
        const recommendationCards = Array.from(dialog.querySelectorAll<HTMLElement>('[data-constraint-template-card]'));

        expect(recommendationCards.map((card) => card.dataset.constraintTemplateCard)).toEqual(recommendedOrder);
        expect(screen.getAllByTitle('추가')).toHaveLength(5);
        oldRecommendedCodes.forEach((templateCode) => {
            expect(dialog.querySelector(`[data-constraint-template-card="${templateCode}"]`)).not.toBeInTheDocument();
        });
    });

    it('shows exactly the 19 three-shift rules without the removed monthly off, skills, and roles category', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 93,
            shiftTeamId: 930,
            rules: recommendedServerRules,
        });

        const categoryByCode: Record<string, string> = {
            STAFF_COUNT_BY_SHIFT: 'STAFFING_COUNT',
            CORE_MAX_CONTINUOUS_WORK: 'CORE',
            MIN_OFF_AFTER_CONSECUTIVE_WORK: 'WORK_REST',
            AVOID_ISOLATED_WORK_DAY: 'WORK_REST',
            AVOID_ISOLATED_OFF_DAY: 'WORK_REST',
            CORE_MIN_NIGHT_INTERVAL: 'CORE',
            CORE_MAX_CONTINUOUS_NIGHT: 'CORE',
            CORE_MIN_CONTINUOUS_NIGHT: 'FORBIDDEN_PATTERN',
            CORE_MIN_OFF_AFTER_NIGHT: 'CORE',
            FORBID_N_THEN_D: 'FORBIDDEN_PATTERN',
            FORBID_N_THEN_E: 'FORBIDDEN_PATTERN',
            FORBID_E_THEN_D: 'FORBIDDEN_PATTERN',
            FORBID_E_THEN_N: 'FORBIDDEN_PATTERN',
            CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF: 'CORE',
            NURSE_MAX_WEEKEND_HOLIDAY_SHIFTS: 'NURSE_LIMIT',
            NURSE_PREFER_SHIFT: 'NURSE_LIMIT',
            NURSE_AVOID_SHIFT: 'NURSE_LIMIT',
            PRECEPTEE_NOT_ALONE_SHIFT: 'ROLE_COVERAGE',
            PRECEPTOR_PRECEPTEE_SAME_SHIFT: 'ROLE_COVERAGE',
            NURSE_PAIR_NOT_SAME_SHIFT: 'NURSE_COMBINATION',
            NURSE_PAIR_PREFER_SAME_SHIFT: 'NURSE_COMBINATION',
        };
        const template = (templateCode: string, category: string, supported = true) => ({
            templateCode,
            category,
            displayTemplate: `sentinel-${templateCode.toLowerCase()}`,
            severity: 'SOFT' as const,
            allowedSeverities: ['HARD' as const, 'SOFT' as const],
            supportedInGenerator: supported,
            supportedInValidator: supported,
            slots: [],
        });

        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 93,
            shiftTeamId: 930,
            rotationMode: 'THREE',
            options: {},
            templates: [
                ...Object.entries(categoryByCode).map(([code, category]) => template(code, category)),
                template('EXACT_STAFF_BY_SHIFT', 'STAFFING_COUNT'),
                template('MAX_DAY_NIGHT_TRANSITIONS', 'FORBIDDEN_PATTERN'),
                template('MIN_CHARGE_NURSE_BY_SHIFT', 'ROLE_COVERAGE'),
                template('CORE_UNLISTED_SENTINEL', 'CORE'),
                template('UNSUPPORTED_SENTINEL', 'WORK_REST', false),
            ],
        });

        render(<Constraints wardId={93} shiftTeamId={930} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await waitFor(() => expect(screen.getAllByRole('checkbox', {name: '중요 표시 해제'})).toHaveLength(5));
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();

        await userEvent.click(
            await waitFor(() => {
                const button = document.getElementById('make_constraint_add_button');

                expect(button).toBeInTheDocument();

                return button as HTMLButtonElement;
            }),
        );

        const dialog = screen.getByRole('dialog');
        const scrollRegion = dialog.querySelector<HTMLElement>('[data-constraint-modal-scroll="true"]');
        const recommendationCards = dialog.querySelectorAll<HTMLElement>('[data-constraint-template-card]');

        expect(scrollRegion).toHaveClass(
            'overflow-y-auto',
            '[scrollbar-width:auto]',
            '[scrollbar-gutter:stable]',
            '[&::-webkit-scrollbar]:w-3',
        );
        expect(recommendationCards).toHaveLength(5);
        expect(dialog.querySelectorAll('[data-constraint-help-trigger]')).toHaveLength(5);
        recommendationCards.forEach((card) => expect(card).toHaveClass('py-1.5'));
        expect(within(recommendationCards[0]!).getByTitle('추가').firstElementChild).toHaveClass('size-8');
        expect(within(dialog).queryByText('중요')).not.toBeInTheDocument();
        expect(screen.getAllByTitle('추가')).toHaveLength(5);

        const recommendedOrder = [
            'CORE_MIN_OFF_AFTER_NIGHT',
            'FORBID_N_THEN_D',
            'FORBID_N_THEN_E',
            'FORBID_E_THEN_D',
            'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF',
        ].map((templateCode) => dialog.querySelector<HTMLElement>(`[data-constraint-template-card="${templateCode}"]`)!);

        recommendedOrder.slice(0, -1).forEach((template, index) => {
            expect(template.compareDocumentPosition(recommendedOrder[index + 1]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        });

        for (const removedRecommendedCode of [
            'STAFF_COUNT_BY_SHIFT',
            'CORE_MAX_CONTINUOUS_WORK',
            'CORE_MIN_NIGHT_INTERVAL',
            'CORE_MAX_CONTINUOUS_NIGHT',
            'MIN_MONTHLY_OFF',
            'MAX_MONTHLY_NIGHT_COUNT',
            'FORBID_E_THEN_N',
        ]) {
            expect(within(dialog).queryByText(`sentinel-${removedRecommendedCode.toLowerCase()}`)).not.toBeInTheDocument();
        }

        await userEvent.click(screen.getByRole('button', {name: '인원수'}));
        expect(dialog.querySelector('[data-constraint-template-card="STAFF_COUNT_BY_SHIFT"]')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: '연속 근무·휴무'}));
        expect(dialog.querySelector('[data-constraint-template-card="CORE_MAX_CONTINUOUS_WORK"]')).toBeInTheDocument();
        expect(dialog.querySelector('[data-constraint-template-card="MIN_MONTHLY_OFF"]')).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: '야간·전환'}));

        for (const normalCategoryCode of ['CORE_MIN_NIGHT_INTERVAL', 'CORE_MAX_CONTINUOUS_NIGHT', 'FORBID_E_THEN_N']) {
            expect(dialog.querySelector(`[data-constraint-template-card="${normalCategoryCode}"]`)).toBeInTheDocument();
        }

        expect(dialog.querySelector('[data-constraint-template-card="MAX_MONTHLY_NIGHT_COUNT"]')).not.toBeInTheDocument();

        let normalRuleCount = 0;
        let normalHelpCount = 0;

        for (const category of ['인원수', '연속 근무·휴무', '야간·전환', '사람별 제한', '근무자 조합']) {
            await userEvent.click(screen.getByRole('button', {name: category}));
            normalRuleCount += screen.queryAllByTitle('추가').length;
            normalHelpCount += dialog.querySelectorAll('[data-constraint-help-trigger]').length;
        }

        expect(normalRuleCount).toBe(20);
        expect(normalHelpCount).toBe(20);
        expect(screen.queryByRole('button', {name: '숙련도·역할'})).not.toBeInTheDocument();
        expect(document.body.textContent).not.toContain('sentinel-exact_staff_by_shift');
        expect(document.body.textContent).not.toContain('sentinel-max_day_night_transitions');
        expect(document.body.textContent).not.toContain('sentinel-min_charge_nurse_by_shift');
        expect(document.body.textContent).not.toContain('sentinel-core_unlisted_sentinel');
        expect(document.body.textContent).not.toContain('sentinel-unsupported_sentinel');
    });

    it('promotes an existing soft rule to important when it is added again from recommendations', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 51,
                    templateCode: 'CORE_MIN_OFF_AFTER_NIGHT',
                    category: 'CORE',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {target: {type: 'ALL'}, count: 2},
                    selected: true,
                    isImportant: false,
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await userEvent.click(await waitFor(() => document.getElementById('make_constraint_add_button') as HTMLButtonElement));

        const recommendedCard = screen
            .getByRole('dialog')
            .querySelector<HTMLElement>('[data-constraint-template-card="CORE_MIN_OFF_AFTER_NIGHT"]');

        expect(recommendedCard).not.toBeNull();
        await userEvent.click(within(recommendedCard!).getByTitle('추가'));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules).toEqual([
                expect.objectContaining({
                    shiftConstraintRuleId: 51,
                    templateCode: 'CORE_MIN_OFF_AFTER_NIGHT',
                    severity: 'HARD',
                    params: {target: {type: 'ALL'}, count: 2},
                }),
            ]);
        });
    });

    it('keeps the three-shift night interval rule optional and non-important', async () => {
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await userEvent.click(await waitFor(() => document.getElementById('make_constraint_add_button') as HTMLButtonElement));

        const dialog = screen.getByRole('dialog');

        expect(dialog.querySelector('[data-constraint-template-card="CORE_MIN_NIGHT_INTERVAL"]')).toBeNull();

        await userEvent.click(screen.getByRole('button', {name: '야간·전환'}));

        const nightIntervalCard = dialog.querySelector<HTMLElement>('[data-constraint-template-card="CORE_MIN_NIGHT_INTERVAL"]');

        expect(nightIntervalCard).not.toBeNull();
        await userEvent.click(within(nightIntervalCard!).getByTitle('추가'));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules).toEqual([
                expect.objectContaining({templateCode: 'CORE_MIN_NIGHT_INTERVAL', severity: 'SOFT', isImportant: false}),
            ]);
        });
    });

    it('unmarks the legacy default night interval rule for an existing three-shift team', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 98,
            shiftTeamId: 980,
            rules: [
                {
                    shiftConstraintRuleId: 99,
                    templateCode: 'CORE_MIN_NIGHT_INTERVAL',
                    category: 'CORE',
                    severity: 'HARD',
                    sortOrder: 1,
                    params: {target: {type: 'ALL'}, count: 5},
                    selected: true,
                    isImportant: true,
                },
                ...recommendedServerRules.map((rule, index) => ({
                    ...rule,
                    shiftConstraintRuleId: index + 100,
                    sortOrder: index + 2,
                })),
            ],
        });

        render(<Constraints wardId={98} shiftTeamId={980} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await waitFor(() => {
            const savedRules = getLastUpdatePayload()?.rules;

            expect(savedRules?.find((rule) => rule.templateCode === 'CORE_MIN_NIGHT_INTERVAL')).toEqual(
                expect.objectContaining({severity: 'SOFT', isImportant: false}),
            );
            expect(savedRules?.filter((rule) => rule.templateCode !== 'CORE_MIN_NIGHT_INTERVAL')).toHaveLength(5);
        });
    });

    it('prunes removed legacy defaults for an existing mixed-shift team', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 97,
            shiftTeamId: 970,
            rules: recommendedTemplateCodes.map((templateCode, index) => ({
                shiftConstraintRuleId: index + 200,
                templateCode,
                category: recommendedCategoryByTemplateCode[templateCode] ?? 'CORE',
                severity: 'HARD' as const,
                sortOrder: index + 1,
                params: recommendedDefaultParamsByTemplateCode[templateCode],
                selected: true,
                isImportant: true,
            })),
        });
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 97,
            shiftTeamId: 970,
            rotationMode: 'MIXED',
            options: {
                targets: [{type: 'ALL', label: '모든 간호사'}],
            },
            templates: recommendedTemplates,
        });

        render(<Constraints wardId={97} shiftTeamId={970} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await waitFor(() => {
            const savedRules = getLastUpdatePayload()?.rules;

            if (!savedRules) throw new Error('Expected mixed legacy defaults to be resaved');

            expect(savedRules.map((rule) => rule.templateCode)).toEqual([
                'FORBID_N_THEN_D',
                'FORBID_N_THEN_E',
                'FORBID_E_THEN_D',
                'CORE_MIN_OFF_AFTER_NIGHT',
                'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF',
            ]);
            expect(savedRules).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({templateCode: 'CORE_MIN_OFF_AFTER_NIGHT', severity: 'HARD', isImportant: true}),
                    expect.objectContaining({templateCode: 'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF', severity: 'HARD', isImportant: true}),
                ]),
            );
        });
    });

    it('removes retired role rules while preserving other hidden compatible rules on save', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'THREE',
            rules: [
                {
                    shiftConstraintRuleId: 1,
                    templateCode: 'NURSE_PAIR_NOT_SAME_SHIFT',
                    category: 'NURSE_COMBINATION',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {
                        nurseA: {type: 'NURSE', nurseId: 1},
                        nurseB: {type: 'NURSE', nurseId: 2},
                    },
                    selected: true,
                    isImportant: false,
                    displayText: 'VISIBLE_PAIR_SENTINEL',
                    isValid: true,
                    invalidReason: null,
                },
                {
                    shiftConstraintRuleId: 2,
                    templateCode: 'MIN_CHARGE_NURSE_BY_SHIFT',
                    category: 'ROLE_COVERAGE',
                    severity: 'SOFT',
                    sortOrder: 2,
                    params: {},
                    selected: true,
                    isImportant: false,
                    displayText: 'HIDDEN_CHARGE_SENTINEL',
                    isValid: true,
                    invalidReason: null,
                },
                {
                    shiftConstraintRuleId: 3,
                    templateCode: 'MAX_DAY_NIGHT_TRANSITIONS',
                    category: 'FORBIDDEN_PATTERN',
                    severity: 'SOFT',
                    sortOrder: 3,
                    params: {},
                    selected: true,
                    isImportant: false,
                    displayText: 'HIDDEN_TRANSITION_SENTINEL',
                    isValid: true,
                    invalidReason: null,
                },
                {
                    shiftConstraintRuleId: 4,
                    templateCode: 'MAX_CONSECUTIVE_WORK_DAYS',
                    category: 'WORK_REST',
                    severity: 'SOFT',
                    sortOrder: 4,
                    params: {count: 5},
                    selected: true,
                    isImportant: false,
                    displayText: 'VISIBLE_LEGACY_SENTINEL',
                    isValid: true,
                    invalidReason: null,
                },
            ],
        } as never);

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        expect(await screen.findByRole('button', {name: 'Nurse A'})).toBeInTheDocument();
        expect(screen.getByText('VISIBLE_LEGACY_SENTINEL')).toBeInTheDocument();
        expect(screen.queryByText('HIDDEN_CHARGE_SENTINEL')).not.toBeInTheDocument();
        expect(screen.queryByText('HIDDEN_TRANSITION_SENTINEL')).not.toBeInTheDocument();

        await userEvent.click(screen.getAllByRole('checkbox', {name: '중요 표시'})[0]!);

        await waitFor(() => {
            const savedCodes = getLastUpdatePayload()?.rules?.map((rule) => rule.templateCode);

            expect(savedCodes).toEqual(['NURSE_PAIR_NOT_SAME_SHIFT', 'MAX_DAY_NIGHT_TRANSITIONS', 'MAX_CONSECUTIVE_WORK_DAYS']);
        });
    });

    it('uses the stored ward rotation mode without rendering a temporary selector', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'TWO',
            options: {},
            templates: [],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await waitFor(() => {
            expect(wardApiMocks.getShiftConstraintRuleCandidates).toHaveBeenCalledWith(1, 10);
        });
        expect(screen.queryByRole('radio', {name: '2교대'})).not.toBeInTheDocument();
    });

    it('hides a legacy MIXED operation policy and omits only that policy from the next save', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 10,
                    templateCode: 'MIXED_OPERATION_POLICY',
                    category: 'MIXED_POLICY',
                    severity: 'HARD',
                    sortOrder: 1,
                    params: {strategy: {type: 'PLANNED_MIXED_WITH_FALLBACK'}},
                    selected: true,
                    isImportant: true,
                    displayText: 'LEGACY_MIXED_POLICY_SENTINEL',
                },
                {
                    shiftConstraintRuleId: 11,
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    category: 'WORK_REST',
                    severity: 'SOFT',
                    sortOrder: 2,
                    params: {target: {type: 'ALL'}, count: 5},
                    selected: true,
                    isImportant: false,
                    displayText: 'EXISTING_MIXED_RULE_SENTINEL',
                },
            ],
        });
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {},
            templates: [
                {
                    templateCode: 'MIXED_OPERATION_POLICY',
                    category: 'MIXED_POLICY',
                    displayTemplate: '{strategy}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [{key: 'strategy', label: 'Strategy', inputType: 'SELECT', optionGroup: 'strategies'}],
                },
                {
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    category: 'WORK_REST',
                    displayTemplate: '{target} {count}',
                    severity: 'SOFT',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'targets'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 31},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await waitFor(() => expect(document.getElementById('constraint-rule-saved-11')).toBeInTheDocument());
        expect(screen.queryByText('혼합교대 운영 방식')).not.toBeInTheDocument();
        expect(screen.queryByText('LEGACY_MIXED_POLICY_SENTINEL')).not.toBeInTheDocument();
        expect(screen.queryByRole('radio', {name: /3교대 우선·부족 시 2교대/})).not.toBeInTheDocument();

        await userEvent.click(document.getElementById('make_constraint_add_button') as HTMLButtonElement);

        expect(screen.queryByText('{strategy}')).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: '닫기'}));

        await userEvent.click(screen.getByRole('checkbox', {name: '중요 표시'}));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules).toEqual([
                expect.objectContaining({
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    severity: 'HARD',
                    params: {target: {type: 'ALL'}, count: 5},
                }),
            ]);
        });
    });

    it('saves MIXED participation with target options and exposes all four understandable modes', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftTeamNurses.mockResolvedValueOnce([
            {
                nurseId: 1,
                name: 'Nurse A',
                divisionNum: 1,
                isPreceptor: false,
                nurseShiftTypes: [
                    {wardShiftTypeId: 1, isPossible: true},
                    {wardShiftTypeId: 4, isPossible: true},
                ],
            },
            {
                nurseId: 2,
                name: 'Nurse B',
                divisionNum: 1,
                isPreceptor: false,
                nurseShiftTypes: [
                    {wardShiftTypeId: 1, isPossible: true},
                    {wardShiftTypeId: 4, isPossible: true},
                ],
            },
        ] as never);
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 10,
                    templateCode: 'MIXED_OPERATION_POLICY',
                    category: 'MIXED_POLICY',
                    severity: 'HARD',
                    sortOrder: 1,
                    params: {strategy: {type: 'PLANNED_MIXED_WITH_FALLBACK'}},
                    selected: true,
                    isImportant: true,
                },
            ],
        });
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {
                targets: [
                    {type: 'ALL', label: '모든 간호사'},
                    {type: 'DIVISION', divisionNum: 1, label: '신규 간호사 1'},
                ],
            },
            templates: [
                {
                    templateCode: 'MIXED_ROTATION_PARTICIPATION',
                    category: 'MIXED_PARTICIPATION',
                    displayTemplate: '{target} {participationMode} {dateScope}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'},
                        {
                            key: 'participationMode',
                            label: 'Participation',
                            inputType: 'SELECT',
                            optionGroup: 'participationModes',
                        },
                        {key: 'dateScope', label: 'Date', inputType: 'SELECT', optionGroup: 'dateScopes'},
                    ],
                },
            ],
        });

        render(
            <Constraints
                wardId={1}
                shiftTeamId={10}
                shiftTeams={[{shiftTeamId: 10, name: 'A Team', divisions: [{divisionNum: 1, name: '신규 간호사 1'}]}] as never}
                year={2026}
                month={6}
                variant="settings"
            />,
        );

        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));

        await userEvent.click(screen.getByRole('button', {name: '모든 간호사'}));

        const targetListbox = await screen.findByRole('listbox');

        expect(within(targetListbox).getByRole('option', {name: '모든 간호사'})).toBeInTheDocument();
        expect(within(targetListbox).getByRole('option', {name: '신규 간호사 1'})).toBeInTheDocument();
        expect(within(targetListbox).getByRole('option', {name: /Nurse A/})).toBeInTheDocument();
        await userEvent.click(within(targetListbox).getByRole('option', {name: '신규 간호사 1'}));

        const participationCard = document.querySelector<HTMLElement>('[data-constraint-template-card="MIXED_ROTATION_PARTICIPATION"]');
        const helpTrigger = participationCard?.querySelector<HTMLButtonElement>('[data-constraint-help-trigger]');

        expect(helpTrigger).toBeInTheDocument();
        await userEvent.hover(helpTrigger!);
        expect(await screen.findByRole('tooltip')).toHaveTextContent('신규 간호사 1');
        await userEvent.unhover(helpTrigger!);

        const participationButton = screen.getByRole('button', {name: '인력 부족 시 2교대 가능'});

        await userEvent.click(participationButton);

        const listbox = await screen.findByRole('listbox');

        expect(within(listbox).getByRole('option', {name: '3교대만'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '2교대만'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '계획에 따라 2·3교대'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '인력 부족 시 2교대 가능'})).toBeInTheDocument();
        await userEvent.click(within(listbox).getByRole('option', {name: '인력 부족 시 2교대 가능'}));

        await userEvent.click(screen.getByTitle('추가'));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules).toEqual([
                expect.objectContaining({
                    templateCode: 'MIXED_ROTATION_PARTICIPATION',
                    params: {
                        target: {type: 'DIVISION', divisionNum: 1},
                        participationMode: {type: 'FALLBACK_TWO'},
                        dateScope: {type: 'EVERYDAY'},
                    },
                }),
            ]);
        });
    });

    it('hides unsupported backup entry for a five-person time-window rule without changing the required count', async () => {
        const row = await renderSavedTimeWindowConstraint({count: 5, nurseIds: [1, 2, 3, 4, 5, 6].map(nurseParam)});

        expect(within(row).getByRole('spinbutton')).toHaveValue(5);
        expect(within(row).queryByRole('button', {name: /대체 팀차지:|대체 담당자:/})).not.toBeInTheDocument();
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
    });

    it('localizes time-window optional fields and accessible names in Japanese despite Korean server labels', async () => {
        await i18n.changeLanguage('ja');
        const row = await renderSavedTimeWindowConstraint();

        expect(row.textContent).not.toMatch(/[가-힣]/);
        expect(within(row).getByRole('button', {name: /時間帯別の必要人数: 対象の看護師:/})).toBeInTheDocument();
        expect(within(row).getByRole('button', {name: /時間帯別の必要人数: 代替担当者:/})).toBeInTheDocument();
        const addButton = document.getElementById('make_constraint_add_button') as HTMLButtonElement;

        await userEvent.click(addButton);
        const dialog = await screen.findByRole('dialog');
        const card = dialog.querySelector('[data-constraint-template-card="TIME_WINDOW_STAFF_COUNT"]') as HTMLElement;

        expect(card).toBeInTheDocument();
        expect(card.textContent).not.toMatch(/[가-힣]/);
        expect(within(card).getByRole('button', {name: /時間帯別の必要人数: 対象の看護師:/})).toBeInTheDocument();
        expect(within(card).getByRole('button', {name: /^制約条件を追加:/})).toHaveAttribute(
            'aria-label',
            expect.not.stringMatching(/[가-힣]/),
        );
    });

    it('offers time-window backups only after two explicit counted nurses are selected', async () => {
        const row = await renderSavedTimeWindowConstraint({nurseIds: [nurseParam(1)]});

        expect(within(row).queryByRole('button', {name: /대체 담당자:/})).not.toBeInTheDocument();
        await userEvent.click(within(row).getByRole('button', {name: /집계 대상:/}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: 'Nurse B'}));

        expect(within(row).getByRole('button', {name: /대체 담당자:/})).toBeInTheDocument();
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params.nurseIds).toEqual([nurseParam(1), nurseParam(2)]));
    });

    it('limits time-window backups to counted nurses and keeps at least one primary before saving', async () => {
        const row = await renderSavedTimeWindowConstraint();

        await userEvent.click(within(row).getByRole('button', {name: /대체 담당자:/}));
        const listbox = await screen.findByRole('listbox');

        expect(within(listbox).queryByRole('option', {name: 'Nurse C'})).not.toBeInTheDocument();
        await userEvent.click(within(listbox).getByRole('option', {name: 'Nurse B'}));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params.backupNurseIds).toEqual([nurseParam(2)]));
        const savedCalls = wardApiMocks.updateShiftConstraintRules.mock.calls.length;

        const lastPrimary = within(listbox).getByRole('option', {name: /^Nurse A/});

        expect(lastPrimary).toBeDisabled();
        await userEvent.click(lastPrimary);
        expect(lastPrimary).toHaveAttribute('aria-selected', 'false');
        expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledTimes(savedCalls);

        await userEvent.click(within(listbox).getByRole('option', {name: 'Nurse B'}));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params).not.toHaveProperty('backupNurseIds'));
        expect(getLastUpdatePayload()?.rules?.[0]?.params.nurseIds).toEqual([nurseParam(1), nurseParam(2)]);
    });

    it.each([
        {format: 'numeric', nurseIds: [1, 2], backupNurseIds: [2]},
        {format: 'plain nurse objects', nurseIds: [{nurseId: 1}, {nurseId: 2}], backupNurseIds: [{nurseId: 2}]},
        {format: 'spaced strings', nurseIds: [' 1 ', ' 2 '], backupNurseIds: [' 2 ']},
        {format: 'string nurse objects', nurseIds: [{nurseId: '1'}, {nurseId: '2'}], backupNurseIds: [{nurseId: '2'}]},
    ])(
        'shows and clears legacy $format time-window nurse references without losing the counted pool',
        async ({nurseIds, backupNurseIds}) => {
            const row = await renderSavedTimeWindowConstraint({nurseIds, backupNurseIds});

            expect(within(row).getByRole('button', {name: /집계 대상:/})).toHaveTextContent('Nurse A, Nurse B');
            const backup = within(row).getByRole('button', {name: /대체 담당자:/});

            expect(backup).toHaveTextContent('Nurse B');
            await userEvent.click(backup);
            const selected = within(await screen.findByRole('listbox')).getByRole('option', {name: 'Nurse B'});

            expect(selected).toHaveAttribute('aria-selected', 'true');
            await userEvent.click(selected);
            await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params).not.toHaveProperty('backupNurseIds'));
            const values = getLastUpdatePayload()?.rules?.[0]?.params.nurseIds as Array<number | string | {nurseId: number | string}>;

            expect(values.map((value) => Number(typeof value === 'object' ? value.nurseId : value))).toEqual([1, 2]);
        },
    );

    it.each([{type: ' min '}, ' min '])('canonicalizes a legacy time-window operator %j when clearing backups', async (operator) => {
        const row = await renderSavedTimeWindowConstraint({operator, backupNurseIds: [nurseParam(2)]});

        await userEvent.click(within(row).getByRole('button', {name: /대체 담당자:/}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: 'Nurse B'}));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params).not.toHaveProperty('backupNurseIds'));
        expect(getLastUpdatePayload()?.rules?.[0]?.params.operator).toEqual({type: 'MIN'});
        expect(getLastUpdatePayload()?.rules?.[0]?.params.count).toBe(1);
    });

    it('omits legacy null time-window optional nurse fields when editing and saving a staffing count', async () => {
        const row = await renderSavedTimeWindowConstraint({nurseIds: null, backupNurseIds: null});
        const count = within(row).getByRole('spinbutton');

        expect(count).toHaveValue(1);
        fireEvent.change(count, {target: {value: '2'}});
        fireEvent.blur(count);
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params.count).toBe(2));
        expect(getLastUpdatePayload()?.rules?.[0]?.params).not.toHaveProperty('nurseIds');
        expect(getLastUpdatePayload()?.rules?.[0]?.params).not.toHaveProperty('backupNurseIds');
        expect(count).toHaveValue(2);
    });

    it('lets a stale unknown backup be cleared without changing the staffing requirement or counted pool', async () => {
        const row = await renderSavedTimeWindowConstraint({
            count: 5,
            nurseIds: [1, 2, 3, 4, 5, 6].map(nurseParam),
            backupNurseIds: [nurseParam(999)],
        });

        await userEvent.click(within(row).getByRole('button', {name: /대체 담당자:/}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: '선택 해제'}));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params).not.toHaveProperty('backupNurseIds'));
        expect(getLastUpdatePayload()?.rules?.[0]?.params).toMatchObject({count: 5, nurseIds: [1, 2, 3, 4, 5, 6].map(nurseParam)});
        expect(within(row).getByRole('spinbutton')).toHaveValue(5);
        expect(within(row).queryByRole('button', {name: /대체 담당자:/})).not.toBeInTheDocument();
    });

    it('allows clearing a pre-existing invalid backup without weakening a five-person requirement', async () => {
        const row = await renderSavedTimeWindowConstraint({
            count: 5,
            nurseIds: [1, 2, 3, 4, 5, 6].map(nurseParam),
            backupNurseIds: [nurseParam(2)],
        });

        expect(within(row).getByRole('spinbutton')).toHaveValue(5);
        await userEvent.click(within(row).getByRole('button', {name: /대체 담당자:/}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: 'Nurse B'}));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params).not.toHaveProperty('backupNurseIds'));
        expect(getLastUpdatePayload()?.rules?.[0]?.params.count).toBe(5);
        expect(within(row).getByRole('spinbutton')).toHaveValue(5);
        expect(within(row).queryByRole('button', {name: /대체 담당자:/})).not.toBeInTheDocument();
    });

    it('blocks increasing a time-window count with backups and allows it after explicitly clearing them', async () => {
        const row = await renderSavedTimeWindowConstraint({nurseIds: [1, 2, 3, 4, 5, 6].map(nurseParam), backupNurseIds: [nurseParam(2)]});
        const count = within(row).getByRole('spinbutton');

        fireEvent.change(count, {target: {value: '5'}});
        fireEvent.blur(count);
        expect(count).toHaveValue(1);
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
        expect(toast.error).toHaveBeenCalled();

        await userEvent.click(within(row).getByRole('button', {name: /대체 담당자:/}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: 'Nurse B'}));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params).not.toHaveProperty('backupNurseIds'));

        fireEvent.change(count, {target: {value: '5'}});
        fireEvent.blur(count);
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params.count).toBe(5));
        expect(within(row).queryByRole('button', {name: /대체 담당자:/})).not.toBeInTheDocument();
    });

    it.each(['최대', '정확히'])('blocks switching to %s with time-window backups and allows it after clearing them', async (label) => {
        const row = await renderSavedTimeWindowConstraint({backupNurseIds: [nurseParam(2)]});

        await userEvent.click(within(row).getByRole('button', {name: '최소'}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: label}));
        expect(within(row).getByRole('button', {name: '최소'})).toBeInTheDocument();
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
        expect(toast.error).toHaveBeenCalled();

        await userEvent.click(within(row).getByRole('button', {name: /대체 담당자:/}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: 'Nurse B'}));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params).not.toHaveProperty('backupNurseIds'));
        await userEvent.click(within(row).getByRole('button', {name: '최소'}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: label}));
        await waitFor(() =>
            expect(getLastUpdatePayload()?.rules?.[0]?.params.operator).toEqual({type: label === '최대' ? 'MAX' : 'EXACT'}),
        );
        expect(within(row).queryByRole('button', {name: /대체 담당자:/})).not.toBeInTheDocument();
    });

    it('keeps a primary nurse when the counted pool is edited and allows removal after backups are cleared', async () => {
        const row = await renderSavedTimeWindowConstraint({backupNurseIds: [nurseParam(2)]});

        await userEvent.click(within(row).getByRole('button', {name: /집계 대상:/}));
        let listbox = await screen.findByRole('listbox');
        await userEvent.click(within(listbox).getByRole('option', {name: 'Nurse A'}));
        expect(within(listbox).getByRole('option', {name: 'Nurse A'})).toHaveAttribute('aria-selected', 'true');
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
        expect(toast.error).toHaveBeenCalled();

        await userEvent.click(within(row).getByRole('button', {name: /대체 담당자:/}));
        listbox = await screen.findByRole('listbox');
        await userEvent.click(within(listbox).getByRole('option', {name: 'Nurse B'}));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params).not.toHaveProperty('backupNurseIds'));
        await userEvent.click(within(row).getByRole('button', {name: /집계 대상:/}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: 'Nurse A'}));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params.nurseIds).toEqual([nurseParam(2)]));
        expect(within(row).queryByRole('button', {name: /대체 담당자:/})).not.toBeInTheDocument();
    });

    it.each([false, true])('preserves optional time-window candidates when configured=%s', async (configured) => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {
                nurses: [
                    {type: 'NURSE', nurseId: 1, label: 'Nurse A'},
                    {type: 'NURSE', nurseId: 2, label: 'Nurse B'},
                ],
            },
            templates: [
                {
                    templateCode: 'TIME_WINDOW_STAFF_COUNT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: '{dateScope} {startTime} {endTime} {operator} {count}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'dateScope', label: 'Date', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'nurseIds', label: '집계할 간호사', inputType: 'MULTI_SELECT', optionGroup: 'nurses', required: false},
                        {key: 'backupNurseIds', label: '대체 팀차지', inputType: 'MULTI_SELECT', optionGroup: 'nurses', required: false},
                        {key: 'startTime', label: '시작 시간', inputType: 'TIME'},
                        {key: 'endTime', label: '종료 시간', inputType: 'TIME'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 20},
                    ],
                },
                {
                    templateCode: 'UNLISTED_MIXED_SENTINEL',
                    category: 'STAFFING_COUNT',
                    displayTemplate: 'UNLISTED_MIXED_SENTINEL_TEXT',
                    severity: 'HARD',
                    allowedSeverities: ['HARD'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));

        expect(screen.queryByText('UNLISTED_MIXED_SENTINEL_TEXT')).not.toBeInTheDocument();
        expect(screen.getByLabelText('시간대별 필요 인원: 시작 시각')).toHaveValue('07:00');
        expect(screen.getByLabelText('시간대별 필요 인원: 종료 시각')).toHaveValue('15:00');

        if (configured) {
            const candidates = screen.getByRole('button', {name: /시간대별 필요 인원: 집계 대상:/});
            await userEvent.click(candidates);
            await userEvent.click(screen.getByRole('option', {name: 'Nurse A'}));
            await userEvent.click(screen.getByRole('option', {name: 'Nurse B'}));
            const backup = screen.getByRole('button', {name: /시간대별 필요 인원: 대체 담당자:/});
            await userEvent.click(backup);
            await userEvent.click(screen.getByRole('option', {name: 'Nurse B'}));
        }
        await userEvent.click(screen.getByTitle('추가'));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules).toEqual([
                expect.objectContaining({
                    templateCode: 'TIME_WINDOW_STAFF_COUNT',
                    params: {
                        dateScope: {type: 'EVERYDAY'},
                        startTime: '07:00',
                        endTime: '15:00',
                        operator: {type: 'MIN'},
                        count: 1,
                        ...(configured
                            ? {
                                  nurseIds: [
                                      {type: 'NURSE', nurseId: 1},
                                      {type: 'NURSE', nurseId: 2},
                                  ],
                                  backupNurseIds: [{type: 'NURSE', nurseId: 2}],
                              }
                            : {}),
                    },
                }),
            ]);
        });
    });

    it('keeps HARD-only and SOFT-only mixed templates at the server-declared severity without an editable toggle', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {
                targets: [{type: 'ALL', label: '전체'}],
                nurses: [{type: 'NURSE', nurseId: 1, label: 'Nurse A', name: 'Nurse A'}],
            },
            templates: [
                {
                    templateCode: 'MIN_REST_BETWEEN_SHIFTS',
                    category: 'MIXED_SAFETY',
                    displayTemplate: '{target} {minRestMinutes}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'targets'},
                        {key: 'minRestMinutes', label: 'Rest', inputType: 'NUMBER', min: 1, max: 2880},
                    ],
                },
                {
                    templateCode: 'MIXED_SHIFT_WORKLOAD_BALANCE',
                    category: 'MIXED_BALANCE',
                    displayTemplate: '{nurseIds} {metric} {period} {maxDifference}',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nurseIds', label: 'Nurses', inputType: 'MULTI_SELECT', optionGroup: 'nurses'},
                        {key: 'metric', label: 'Metric', inputType: 'SELECT', optionGroup: 'workloadMetrics'},
                        {key: 'period', label: 'Period', inputType: 'SELECT', optionGroup: 'periods'},
                        {key: 'maxDifference', label: 'Difference', inputType: 'NUMBER', min: 0, max: 100},
                    ],
                },
            ],
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 101,
                    templateCode: 'MIN_REST_BETWEEN_SHIFTS',
                    category: 'MIXED_SAFETY',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {target: {type: 'ALL'}, minRestMinutes: 660},
                    selected: true,
                    isImportant: false,
                },
                {
                    shiftConstraintRuleId: 102,
                    templateCode: 'MIXED_SHIFT_WORKLOAD_BALANCE',
                    category: 'MIXED_BALANCE',
                    severity: 'HARD',
                    sortOrder: 2,
                    params: {
                        nurseIds: [{type: 'NURSE', nurseId: 1}],
                        metric: {type: 'TWO_ASSIGNMENTS'},
                        period: {type: 'MONTH'},
                        maxDifference: 1,
                    },
                    selected: true,
                    isImportant: true,
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const restInput = await screen.findByDisplayValue('660');
        const restRow = document.getElementById('constraint-rule-saved-101') as HTMLElement;
        const balanceRow = document.getElementById('constraint-rule-saved-102') as HTMLElement;

        expect(within(restRow).queryByRole('checkbox')).not.toBeInTheDocument();
        expect(within(balanceRow).queryByRole('checkbox')).not.toBeInTheDocument();
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();

        await userEvent.click(restInput);
        await userEvent.keyboard('720');

        await waitFor(() => {
            const savedRules = getLastUpdatePayload()?.rules ?? [];

            expect(savedRules.find((rule) => rule.templateCode === 'MIN_REST_BETWEEN_SHIFTS')).toEqual(
                expect.objectContaining({severity: 'HARD', isImportant: true}),
            );
            expect(savedRules.find((rule) => rule.templateCode === 'MIXED_SHIFT_WORKLOAD_BALANCE')).toEqual(
                expect.objectContaining({severity: 'SOFT', isImportant: false}),
            );
        });
    });

    it('forces both two-shift count templates to SOFT for TARGET and restores editable severity for other operators', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {
                nurses: [{type: 'NURSE', nurseId: 1, label: 'Nurse A', name: 'Nurse A'}],
            },
            templates: [
                {
                    templateCode: 'TWO_SHIFT_DAILY_LINES',
                    category: 'MIXED_STAFFING',
                    displayTemplate: '{dateScope} {operator} {count} {unpairedMax}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'dateScope', label: 'Date', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'lineOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 0, max: 100},
                        {key: 'unpairedMax', label: 'Unpaired', inputType: 'NUMBER', min: 0, max: 100},
                    ],
                },
                {
                    templateCode: 'TWO_SHIFT_ASSIGNMENT_COUNT',
                    category: 'MIXED_PARTICIPATION',
                    displayTemplate: '{nurseIds} {aggregation} {shiftScope} {period} {operator} {count}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nurseIds', label: 'Nurses', inputType: 'MULTI_SELECT', optionGroup: 'nurses'},
                        {key: 'aggregation', label: 'Aggregation', inputType: 'SELECT', optionGroup: 'assignmentAggregations'},
                        {key: 'shiftScope', label: 'Scope', inputType: 'SELECT', optionGroup: 'twoShiftScopes'},
                        {key: 'period', label: 'Period', inputType: 'SELECT', optionGroup: 'periods'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'lineOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 0, max: 100},
                    ],
                },
            ],
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 200,
                    templateCode: 'MIXED_OPERATION_POLICY',
                    category: 'MIXED_POLICY',
                    severity: 'HARD',
                    sortOrder: 1,
                    params: {strategy: {type: 'PLANNED_MIXED_WITH_FALLBACK'}},
                    selected: true,
                    isImportant: true,
                },
                {
                    shiftConstraintRuleId: 201,
                    templateCode: 'TWO_SHIFT_DAILY_LINES',
                    category: 'MIXED_STAFFING',
                    severity: 'HARD',
                    sortOrder: 1,
                    params: {dateScope: {type: 'EVERYDAY'}, operator: {type: 'MIN'}, count: 1, unpairedMax: 0},
                    selected: true,
                    isImportant: true,
                },
                {
                    shiftConstraintRuleId: 202,
                    templateCode: 'TWO_SHIFT_ASSIGNMENT_COUNT',
                    category: 'MIXED_PARTICIPATION',
                    severity: 'HARD',
                    sortOrder: 2,
                    params: {
                        nurseIds: [{type: 'NURSE', nurseId: 1}],
                        aggregation: {type: 'PER_NURSE'},
                        shiftScope: {type: 'ALL_TWO'},
                        period: {type: 'MONTH'},
                        operator: {type: 'MIN'},
                        count: 1,
                    },
                    selected: true,
                    isImportant: true,
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const getRuleRow = (id: number) => document.getElementById(`constraint-rule-saved-${id}`) as HTMLElement;

        await waitFor(() => expect(within(getRuleRow(201)).getByRole('button', {name: '최소'})).toBeInTheDocument());
        expect(within(getRuleRow(201)).getByRole('checkbox')).toBeChecked();
        expect(within(getRuleRow(202)).getByRole('checkbox')).toBeChecked();

        await userEvent.click(within(getRuleRow(201)).getByRole('button', {name: '최소'}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: '목표'}));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules?.find((rule) => rule.templateCode === 'TWO_SHIFT_DAILY_LINES')).toEqual(
                expect.objectContaining({severity: 'SOFT', isImportant: false}),
            );
            expect(within(getRuleRow(201)).queryByRole('checkbox')).not.toBeInTheDocument();
            expect(within(getRuleRow(202)).getByRole('checkbox')).toBeChecked();
        });

        await userEvent.click(within(getRuleRow(202)).getByRole('button', {name: '최소'}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: '목표'}));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules?.find((rule) => rule.templateCode === 'TWO_SHIFT_ASSIGNMENT_COUNT')).toEqual(
                expect.objectContaining({severity: 'SOFT', isImportant: false}),
            );
            expect(within(getRuleRow(202)).queryByRole('checkbox')).not.toBeInTheDocument();
        });

        await userEvent.click(within(getRuleRow(201)).getByRole('button', {name: '목표'}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: '최소'}));

        const editableImportantToggle = await waitFor(() => within(getRuleRow(201)).getByRole('checkbox'));

        expect(editableImportantToggle).not.toBeChecked();
        expect(getLastUpdatePayload()?.rules?.find((rule) => rule.templateCode === 'TWO_SHIFT_DAILY_LINES')).toEqual(
            expect.objectContaining({severity: 'SOFT', isImportant: false}),
        );

        await userEvent.click(editableImportantToggle);

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules?.find((rule) => rule.templateCode === 'TWO_SHIFT_DAILY_LINES')).toEqual(
                expect.objectContaining({severity: 'HARD', isImportant: true}),
            );
        });
    });

    it('blocks marking nurse shift preference rules as important with a toast', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'THREE',
            options: {
                nurses: [{type: 'NURSE', nurseId: 1, label: '신규 간호사 1', name: '신규 간호사 1'}],
                dutyStrict: [{type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 1, label: '데이', name: '데이', code: 'D'}],
            },
            templates: [
                {
                    templateCode: 'NURSE_PREFER_SHIFT',
                    category: 'NURSE_LIMIT',
                    displayTemplate: '{nurse}는 {shift} 근무를 선호해요',
                    severity: 'SOFT',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nurse', label: '간호사', inputType: 'NURSE', optionGroup: 'nurses'},
                        {key: 'shift', label: '근무', inputType: 'SHIFT', optionGroup: 'dutyStrict'},
                    ],
                },
            ],
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 31,
                    templateCode: 'NURSE_PREFER_SHIFT',
                    category: 'NURSE_LIMIT',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {
                        nurse: {type: 'NURSE', nurseId: 1},
                        shift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 1},
                    },
                    selected: true,
                    isImportant: false,
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const ruleRow = await waitFor(() => {
            const row = document.getElementById('constraint-rule-saved-31');

            expect(row).toBeInTheDocument();

            return row as HTMLElement;
        });
        const importantToggle = within(ruleRow).getByRole('checkbox', {name: '중요 표시'});

        expect(importantToggle).toHaveAttribute('aria-disabled', 'true');

        await userEvent.click(importantToggle);

        expect(toast.error).toHaveBeenCalledWith('간호사별 근무 선호·회피 조건은 중요로 설정할 수 없어요.');
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
    });

    it('uses the real mixed candidate option groups from the server before fallback options', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {
                mixedStrategies: [{type: 'PLANNED_MIXED', label: 'SERVER_STRATEGY'}],
                mixedParticipationModes: [{type: 'THREE_ONLY', label: 'SERVER_PARTICIPATION'}],
                mixedCompositions: [{type: 'CLOSED', label: 'SERVER_COMPOSITION'}],
                mixedLineOperators: [{type: 'MAX', label: 'SERVER_OPERATOR'}],
                mixedAssignmentAggregations: [{type: 'GROUP_TOTAL', label: 'SERVER_AGGREGATION'}],
                mixedTwoShiftScopes: [{type: 'TWO_NIGHT', label: 'SERVER_SCOPE'}],
                mixedWorkloadMetrics: [{type: 'WEEKEND_TWO_ASSIGNMENTS', label: 'SERVER_METRIC'}],
            },
            templates: [
                {
                    templateCode: 'TWO_SHIFT_ASSIGNMENT_COUNT',
                    category: 'MIXED_PARTICIPATION',
                    displayTemplate: '{nurseIds} {aggregation} {shiftScope} {period} {operator} {count}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nurseIds', label: 'Nurses', inputType: 'MULTI_SELECT', optionGroup: 'nurses'},
                        {key: 'aggregation', label: 'Aggregation', inputType: 'SELECT', optionGroup: 'mixedAssignmentAggregations'},
                        {key: 'shiftScope', label: 'Scope', inputType: 'SELECT', optionGroup: 'mixedTwoShiftScopes'},
                        {key: 'period', label: 'Period', inputType: 'SELECT', optionGroup: 'periods'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'mixedLineOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 0, max: 100},
                    ],
                },
                {
                    templateCode: 'MIXED_SHIFT_WORKLOAD_BALANCE',
                    category: 'MIXED_BALANCE',
                    displayTemplate: '{nurseIds} {metric} {period} {maxDifference}',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nurseIds', label: 'Nurses', inputType: 'MULTI_SELECT', optionGroup: 'nurses'},
                        {key: 'metric', label: 'Metric', inputType: 'SELECT', optionGroup: 'mixedWorkloadMetrics'},
                        {key: 'period', label: 'Period', inputType: 'SELECT', optionGroup: 'periods'},
                        {key: 'maxDifference', label: 'Difference', inputType: 'NUMBER', min: 0, max: 100},
                    ],
                },
            ],
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 401,
                    templateCode: 'MIXED_OPERATION_POLICY',
                    category: 'MIXED_POLICY',
                    severity: 'HARD',
                    sortOrder: 1,
                    params: {strategy: {type: 'PLANNED_MIXED'}},
                    selected: true,
                    isImportant: true,
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));
        await userEvent.click(screen.getByRole('button', {name: '사람별 제한'}));

        expect(screen.getByRole('button', {name: '그룹 합계'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '2교대 야간'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '최대'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '간호사별'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '모든 2교대'})).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', {name: '공정성'}));
        expect(screen.getByRole('button', {name: '주말 2교대 횟수'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '2교대 횟수'})).not.toBeInTheDocument();
    });

    it('selects two nurses by default for mixed workload balance and disables add when fewer than two are available', async () => {
        const workloadTemplate = {
            templateCode: 'MIXED_SHIFT_WORKLOAD_BALANCE',
            category: 'MIXED_BALANCE',
            displayTemplate: '{nurseIds} {metric} {period} {maxDifference}',
            severity: 'SOFT' as const,
            allowedSeverities: ['SOFT' as const],
            supportedInGenerator: false,
            supportedInValidator: true,
            slots: [
                {key: 'nurseIds', label: 'Nurses', inputType: 'MULTI_SELECT', optionGroup: 'nurses'},
                {key: 'metric', label: 'Metric', inputType: 'SELECT', optionGroup: 'workloadMetrics'},
                {key: 'period', label: 'Period', inputType: 'SELECT', optionGroup: 'periods'},
                {key: 'maxDifference', label: 'Difference', inputType: 'NUMBER', min: 0, max: 100},
            ],
        };

        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {},
            templates: [workloadTemplate],
        });

        const {unmount} = render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));

        const enabledAddButton = screen.getByTitle('추가');

        expect(screen.getByRole('button', {name: '혼합교대 부담 균형: 간호사 선택: Nurse A, Nurse B'})).toBeInTheDocument();
        expect(enabledAddButton).toBeEnabled();
        await userEvent.click(enabledAddButton);

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules?.[0]).toEqual(
                expect.objectContaining({
                    templateCode: 'MIXED_SHIFT_WORKLOAD_BALANCE',
                    severity: 'SOFT',
                    isImportant: false,
                    params: expect.objectContaining({
                        nurseIds: [
                            {type: 'NURSE', nurseId: 1},
                            {type: 'NURSE', nurseId: 2},
                        ],
                    }),
                }),
            );
        });

        unmount();
        vi.clearAllMocks();
        wardApiMocks.getShiftConstraintRules.mockResolvedValue({schemaVersion: 1, wardId: 1, shiftTeamId: 10, rules: []});
        wardApiMocks.updateShiftConstraintRules.mockResolvedValue({schemaVersion: 1, wardId: 1, shiftTeamId: 10, rules: []});
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValue({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {},
            templates: [workloadTemplate],
        });
        wardApiMocks.getShiftTeamNurses.mockResolvedValue([{nurseId: 1, name: 'Nurse A', isPreceptor: false}] as never);
        wardApiMocks.getShiftTypes.mockResolvedValue([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));

        const disabledAddButton = screen.getByTitle('추가');
        const guidance = screen.getByText('가능 근무가 맞는 간호사를 2명 이상 선택해 주세요.');

        expect(disabledAddButton).toBeDisabled();
        expect(disabledAddButton).toHaveAttribute('aria-describedby', guidance.id);
    });

    it('fails closed and explains unavailable mixed-shift nurses when possible shifts are missing or incompatible', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftTeamNurses.mockResolvedValueOnce([
            {nurseId: 1, name: 'No Config', divisionNum: 1, isPreceptor: false},
            {
                nurseId: 2,
                name: 'Three Only',
                divisionNum: 1,
                isPreceptor: false,
                nurseShiftTypes: [{wardShiftTypeId: 1, isPossible: true}],
            },
            {
                nurseId: 3,
                name: 'Both Shifts',
                divisionNum: 2,
                isPreceptor: false,
                nurseShiftTypes: [
                    {wardShiftTypeId: 1, isPossible: true},
                    {wardShiftTypeId: 4, isPossible: true},
                ],
            },
        ] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {},
            templates: [
                {
                    templateCode: 'MIXED_ROTATION_PARTICIPATION',
                    category: 'MIXED_PARTICIPATION',
                    displayTemplate: '{target} {participationMode} {dateScope}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'},
                        {
                            key: 'participationMode',
                            label: 'Participation',
                            inputType: 'SELECT',
                            optionGroup: 'participationModes',
                        },
                        {key: 'dateScope', label: 'Date', inputType: 'SELECT', optionGroup: 'dateScopes'},
                    ],
                },
            ],
        });

        render(
            <Constraints
                wardId={1}
                shiftTeamId={10}
                shiftTeams={
                    [
                        {
                            shiftTeamId: 10,
                            name: 'A Team',
                            divisions: [
                                {divisionNum: 1, name: '신규 간호사 1'},
                                {divisionNum: 2, name: '신규 간호사 2'},
                            ],
                        },
                    ] as never
                }
                year={2026}
                month={6}
                variant="settings"
            />,
        );

        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));
        await userEvent.click(screen.getByRole('button', {name: '모든 간호사'}));

        const listbox = await screen.findByRole('listbox');
        const groupOneOption = within(listbox).getByRole('option', {name: /신규 간호사 1/});
        const groupTwoOption = within(listbox).getByRole('option', {name: /신규 간호사 2/});
        const noConfigOption = within(listbox).getByRole('option', {name: /No Config/});
        const threeOnlyOption = within(listbox).getByRole('option', {name: /Three Only/});
        const bothOption = within(listbox).getByRole('option', {name: /Both Shifts/});

        expect(groupOneOption).toBeDisabled();
        expect(groupOneOption).toHaveTextContent('가능 근무 설정 필요');
        expect(groupTwoOption).toBeEnabled();
        expect(noConfigOption).toBeDisabled();
        expect(noConfigOption).toHaveTextContent('가능 근무 설정 필요');
        expect(threeOnlyOption).toBeDisabled();
        expect(threeOnlyOption).toHaveTextContent('2교대와 3교대 가능 근무가 모두 필요해요.');
        expect(bothOption).toBeEnabled();
        expect(bothOption).toHaveAttribute('aria-selected', 'false');
    });

    it('shows mixed participation options without deleted mixed planning templates', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {},
            templates: [
                {
                    templateCode: 'MIXED_ROTATION_PARTICIPATION',
                    category: 'MIXED_PARTICIPATION',
                    displayTemplate: '{target} {participationMode} {dateScope}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'},
                        {
                            key: 'participationMode',
                            label: 'Participation',
                            inputType: 'SELECT',
                            optionGroup: 'mixedParticipationModes',
                        },
                        {key: 'dateScope', label: 'Date', inputType: 'SELECT', optionGroup: 'dateScopes'},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const openOptions = async (name: string) => {
            await userEvent.click(screen.getByRole('button', {name}));

            return screen.findByRole('listbox');
        };

        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));

        const listbox = await openOptions('인력 부족 시 2교대 가능');

        expect(within(listbox).getByRole('option', {name: '3교대만'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '2교대만'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '계획에 따라 2·3교대'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '인력 부족 시 2교대 가능'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '혼합 편성 계획'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '공정성'})).not.toBeInTheDocument();
    });

    it.each([
        ['ko', '혼합교대 운영 방식', '3교대 우선·부족 시 2교대'],
        ['en', 'Mixed-shift operating policy', 'Three-shift first then two-shift if needed'],
        ['ja', '混合交代の運用方式', '3交代優先・不足時は2交代'],
        ['zh', '混合轮班运行方式', '三班优先·不足时使用两班'],
        ['th', 'นโยบายการทำงานแบบผสม', 'ใช้ 3 กะก่อน·ขาดคนจึงใช้ 2 กะ'],
        ['vi', 'Chính sách vận hành ca hỗn hợp', 'Ưu tiên 3 ca·thiếu người mới dùng 2 ca'],
    ])('does not render the retired MIXED policy selector in %s', async (language, title, strategyLabel) => {
        await i18n.changeLanguage(language);
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {},
            templates: [],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await waitFor(() => expect(wardApiMocks.getShiftConstraintRuleCandidates).toHaveBeenCalledWith(1, 10));
        expect(screen.queryAllByRole('radio')).toHaveLength(0);
        expect(screen.queryByText(title)).not.toBeInTheDocument();
        expect(screen.queryByRole('radio', {name: new RegExp(strategyLabel)})).not.toBeInTheDocument();
        expect(document.body.textContent).not.toContain('THREE_BASE_FALLBACK_TWO');
    });

    it('imports only the exact three-shift allowlist from another team', async () => {
        const sourceRule = (shiftConstraintRuleId: number, templateCode: string, category: string) => ({
            shiftConstraintRuleId,
            templateCode,
            category,
            severity: 'SOFT' as const,
            sortOrder: shiftConstraintRuleId,
            params: {},
            selected: true,
            isImportant: false,
            displayText: templateCode,
            isValid: true,
            invalidReason: null,
        });

        wardApiMocks.getShiftConstraintRules
            .mockResolvedValueOnce({schemaVersion: 1, wardId: 1, shiftTeamId: 10, rules: []})
            .mockResolvedValueOnce({
                schemaVersion: 1,
                wardId: 1,
                shiftTeamId: 20,
                rules: [
                    sourceRule(1, 'CORE_MAX_CONTINUOUS_WORK', 'CORE'),
                    sourceRule(2, 'MIN_CHARGE_NURSE_BY_SHIFT', 'ROLE_COVERAGE'),
                    sourceRule(3, 'MAX_DAY_NIGHT_TRANSITIONS', 'FORBIDDEN_PATTERN'),
                    sourceRule(4, 'MAX_CONSECUTIVE_WORK_DAYS', 'WORK_REST'),
                ],
            });

        render(
            <Constraints
                wardId={1}
                shiftTeamId={10}
                shiftTeams={
                    [
                        {shiftTeamId: 10, name: 'A Team'},
                        {shiftTeamId: 20, name: 'B Team'},
                    ] as never
                }
                year={2026}
                month={6}
                variant="settings"
            />,
        );

        const importButton = await screen.findByRole('button', {name: '다른 팀 근무 조건 불러오기'});

        await waitFor(() => expect(importButton).toBeEnabled());
        await userEvent.click(importButton);

        const dialog = await screen.findByRole('dialog');

        await userEvent.click(within(dialog).getByRole('button', {name: '불러오기'}));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules?.map((rule) => rule.templateCode)).toEqual(['CORE_MAX_CONTINUOUS_WORK']);
        });
    });

    it('omits a legacy mixed operation policy while importing other compatible non-nurse rules', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([...threeShiftWardShiftTypes, ...twoShiftWardShiftTypes] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'MIXED',
            options: {},
            templates: [
                {
                    templateCode: 'MIXED_OPERATION_POLICY',
                    category: 'MIXED_POLICY',
                    displayTemplate: '{strategy}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [{key: 'strategy', label: 'Strategy', inputType: 'SELECT', optionGroup: 'strategies'}],
                },
                {
                    templateCode: 'MIXED_ROTATION_PARTICIPATION',
                    category: 'MIXED_PARTICIPATION',
                    displayTemplate: '{target} {participationMode} {dateScope}',
                    severity: 'HARD',
                    allowedSeverities: ['HARD'],
                    supportedInGenerator: false,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'},
                        {
                            key: 'participationMode',
                            label: 'Participation',
                            inputType: 'SELECT',
                            optionGroup: 'participationModes',
                        },
                        {key: 'dateScope', label: 'Date', inputType: 'SELECT', optionGroup: 'dateScopes'},
                    ],
                },
            ],
        });
        wardApiMocks.getShiftConstraintRules
            .mockResolvedValueOnce({schemaVersion: 1, wardId: 1, shiftTeamId: 10, rules: []})
            .mockResolvedValueOnce({
                schemaVersion: 1,
                wardId: 1,
                shiftTeamId: 20,
                rules: [
                    {
                        shiftConstraintRuleId: 301,
                        templateCode: 'MIXED_OPERATION_POLICY',
                        category: 'MIXED_POLICY',
                        severity: 'HARD',
                        sortOrder: 1,
                        params: {strategy: {type: 'PLANNED_MIXED'}},
                        selected: true,
                        isImportant: true,
                        displayText: 'PLANNED_POLICY_SENTINEL',
                    },
                    {
                        shiftConstraintRuleId: 302,
                        templateCode: 'MIXED_ROTATION_PARTICIPATION',
                        category: 'MIXED_PARTICIPATION',
                        severity: 'HARD',
                        sortOrder: 2,
                        params: {
                            nurseIds: [{type: 'NURSE', nurseId: 1}],
                            participationMode: {type: 'FLEX'},
                            dateScope: {type: 'EVERYDAY'},
                        },
                        selected: true,
                        isImportant: true,
                        displayText: 'FLEX_RULE_SENTINEL',
                    },
                    {
                        shiftConstraintRuleId: 303,
                        templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                        category: 'WORK_REST',
                        severity: 'SOFT',
                        sortOrder: 3,
                        params: {target: {type: 'ALL'}, count: 5},
                        selected: true,
                        isImportant: false,
                        displayText: 'IMPORTED_MIXED_RULE_SENTINEL',
                    },
                ],
            });

        render(
            <Constraints
                wardId={1}
                shiftTeamId={10}
                shiftTeams={
                    [
                        {shiftTeamId: 10, name: 'A Team'},
                        {shiftTeamId: 20, name: 'Mixed Team'},
                    ] as never
                }
                year={2026}
                month={6}
                variant="settings"
            />,
        );

        await userEvent.click(await screen.findByRole('button', {name: '다른 팀 근무 조건 불러오기'}));
        await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', {name: '불러오기'}));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules).toEqual([
                expect.objectContaining({
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    params: {target: {type: 'ALL'}, count: 5},
                }),
            ]);
            expect(screen.getByText('CORE_MAX_CONTINUOUS_WORK')).toBeInTheDocument();
        });

        expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('간호사별 근무 조건 1개는 제외했어요.'));

        expect(document.body.textContent).not.toContain('PLANNED_POLICY_SENTINEL');
        expect(screen.queryByText('혼합교대 운영 방식')).not.toBeInTheDocument();
        await userEvent.click(document.getElementById('make_constraint_add_button') as HTMLButtonElement);
        expect(document.body.textContent).not.toContain('{strategy}');
    });

    it('hides legacy bundled and fully duplicated templates from the add modal', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                targets: [{type: 'ALL', label: 'All'}],
            },
            templates: [
                {
                    templateCode: 'NURSE_PREFER_SHIFT',
                    category: 'NURSE_LIMIT',
                    displayTemplate: 'VISIBLE_RECOMMENDED_SENTINEL',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [],
                },
                {
                    templateCode: 'CORE_FORBIDDEN_DUTY_PATTERNS',
                    category: 'CORE',
                    displayTemplate: 'LEGACY_BUNDLE_SHOULD_HIDE',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [],
                },
                {
                    templateCode: 'MAX_CONSECUTIVE_WORK_DAYS',
                    category: 'WORK_REST',
                    displayTemplate: 'DUPLICATE_MAX_WORK_SHOULD_HIDE',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [],
                },
                {
                    templateCode: 'MAX_CONSECUTIVE_N',
                    category: 'WORK_REST',
                    displayTemplate: 'DUPLICATE_MAX_NIGHT_SHOULD_HIDE',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [],
                },
                {
                    templateCode: 'MIN_OFF_AFTER_N',
                    category: 'WORK_REST',
                    displayTemplate: 'DUPLICATE_OFF_AFTER_NIGHT_SHOULD_HIDE',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [],
                },
                {
                    templateCode: 'MIN_STAFF_WEEKEND_HOLIDAY_SHIFT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: 'DUPLICATE_WEEKEND_STAFFING_SHOULD_HIDE',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);

        expect(await screen.findByText('{nurse}')).toBeInTheDocument();
        expect(screen.queryByText('VISIBLE_RECOMMENDED_SENTINEL')).not.toBeInTheDocument();
        expect(screen.queryByText('LEGACY_BUNDLE_SHOULD_HIDE')).not.toBeInTheDocument();
        expect(screen.queryByText('DUPLICATE_MAX_WORK_SHOULD_HIDE')).not.toBeInTheDocument();
        expect(screen.queryByText('DUPLICATE_MAX_NIGHT_SHOULD_HIDE')).not.toBeInTheDocument();
        expect(screen.queryByText('DUPLICATE_OFF_AFTER_NIGHT_SHOULD_HIDE')).not.toBeInTheDocument();
        expect(screen.queryByText('DUPLICATE_WEEKEND_STAFFING_SHOULD_HIDE')).not.toBeInTheDocument();
        expect(screen.queryByText('CORE')).not.toBeInTheDocument();
    });

    it('keeps the add icon enabled after reopening so the same constraint can be added with another dropdown value', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                targets: [
                    {type: 'ALL', label: '전체'},
                    {type: 'NURSE', nurseId: 7, label: '홍길동'},
                ],
            },
            templates: [
                {
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    category: 'CORE',
                    displayTemplate: '{target} VISIBLE_RECOMMENDED_SENTINEL',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [{key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'}],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const openAddModal = async () => {
            const addButton = await waitFor(() => {
                const button = document.getElementById('make_constraint_add_button');

                expect(button).toBeInTheDocument();

                return button as HTMLButtonElement;
            });

            await userEvent.click(addButton);
        };

        await openAddModal();
        {
            const modalAddButtons = screen.getAllByRole('button', {name: /^근무 조건 추가:/});

            await userEvent.click(modalAddButtons[modalAddButtons.length - 1]!);
        }

        await waitFor(() => {
            expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledTimes(1);
            expect(screen.queryByRole('button', {name: '닫기'})).not.toBeInTheDocument();
        });

        await openAddModal();

        const modalAddButtons = screen.getAllByRole('button', {name: /^근무 조건 추가:/});
        const modalAddButton = modalAddButtons[modalAddButtons.length - 1]!;

        expect(screen.queryByText('추가됨')).not.toBeInTheDocument();
        expect(modalAddButton).toBeEnabled();
        expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledTimes(1);

        const targetButtons = screen.getAllByRole('button', {name: '모든 간호사'});

        await userEvent.click(targetButtons[targetButtons.length - 1]!);
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: '홍길동'}));
        await userEvent.click(modalAddButton);

        await waitFor(() => {
            expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledTimes(2);
            expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenLastCalledWith(
                1,
                10,
                expect.objectContaining({
                    rules: expect.arrayContaining([
                        expect.objectContaining({
                            params: expect.objectContaining({target: expect.objectContaining({type: 'ALL'})}),
                        }),
                        expect.objectContaining({
                            params: expect.objectContaining({
                                target: expect.objectContaining({type: 'NURSE', nurseId: 7}),
                            }),
                        }),
                    ]),
                }),
            );
        });
    });

    it.each([
        ['ko', '신규 간호사', '신규 간호사'],
        ['ja', '그룹2', 'グループ2'],
        ['en', '그룹2', 'Group 2'],
    ])(
        'offers localized division groups in %s target dropdowns without changing their saved identity',
        async (language, storedName, label) => {
            await i18n.changeLanguage(language);
            wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
                schemaVersion: 1,
                wardId: 1,
                shiftTeamId: 10,
                options: {
                    targets: [
                        {type: 'ALL', label: '전체'},
                        {type: 'DIVISION', label: storedName, divisionNum: 2},
                        {type: 'NURSE', nurseId: 7, label: '홍길동'},
                    ],
                },
                templates: [
                    {
                        templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                        category: 'CORE',
                        displayTemplate: '{target}은 {count}일 이상 연속으로 근무하면 안 돼요.',
                        severity: 'HARD',
                        allowedSeverities: ['HARD', 'SOFT'],
                        supportedInGenerator: true,
                        supportedInValidator: true,
                        slots: [
                            {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'},
                            {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 7},
                        ],
                    },
                ],
            });

            render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

            await userEvent.click(await screen.findByRole('button', {name: i18n.t('page.makeShift.constraints.action.add')}));
            await userEvent.click(await screen.findByRole('button', {name: i18n.t('page.makeShift.constraints.option.allPeople')}));

            const listbox = await screen.findByRole('listbox');

            expect(within(listbox).getByRole('option', {name: label})).toBeInTheDocument();

            await userEvent.click(within(listbox).getByRole('option', {name: label}));
            await userEvent.click(screen.getByTitle(i18n.t('page.makeShift.constraints.modal.addTitle')));

            await waitFor(() => {
                const savedRule = getLastUpdatePayload()?.rules?.[0];

                expect(savedRule).toMatchObject({
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    params: {target: {type: 'DIVISION', divisionNum: 2}, count: 5},
                });
                expect(JSON.stringify(savedRule?.params)).not.toMatch(/label|name|신규/);
            });
        },
    );

    it('closes the modal and moves focus to the existing editable rule when an exact duplicate is added', async () => {
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const openButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button') as HTMLButtonElement;

            expect(button).toBeEnabled();

            return button;
        });

        await userEvent.click(openButton);

        let modal = screen.getByRole('button', {name: '닫기'}).closest('.fixed') as HTMLElement;
        let modalAddButton = within(modal).getAllByTitle('추가')[0]!;

        await userEvent.click(modalAddButton);
        await waitFor(() => expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledTimes(1));

        const ruleRow = await waitFor(() => {
            const row = document.querySelector<HTMLElement>('[data-constraint-rule-id]');

            expect(row).toBeInTheDocument();

            return row!;
        });

        await userEvent.click(openButton);
        modal = screen.getByRole('button', {name: '닫기'}).closest('.fixed') as HTMLElement;
        modalAddButton = within(modal).getAllByTitle('추가')[0]!;

        await userEvent.click(modalAddButton);

        await waitFor(() => {
            expect(screen.queryByRole('button', {name: '닫기'})).not.toBeInTheDocument();
            expect(scrollIntoViewMock).toHaveBeenCalledWith({block: 'center'});
        });

        const firstParamEditor = within(ruleRow).getByRole('button', {name: '모든 간호사'});

        expect(firstParamEditor).toHaveFocus();
        expect(ruleRow).toHaveAttribute('data-highlighted', 'true');
        expect(openButton).toBeEnabled();
    });

    it('keeps the add icon enabled when the same template and params already exist with another severity', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 1,
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    category: 'CORE',
                    severity: 'HARD',
                    sortOrder: 1,
                    params: {},
                    selected: true,
                    isImportant: true,
                    displayText: 'VISIBLE_RECOMMENDED_SENTINEL',
                    isValid: true,
                    invalidReason: null,
                },
            ],
        });
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {},
            templates: [
                {
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    category: 'CORE',
                    displayTemplate: 'VISIBLE_RECOMMENDED_SENTINEL',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);

        const modalAddButtons = screen.getAllByRole('button', {name: /^근무 조건 추가:/});
        const modalAddButton = modalAddButtons[modalAddButtons.length - 1]!;

        expect(screen.queryByText('추가됨')).not.toBeInTheDocument();
        expect(modalAddButton).toBeEnabled();
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
    });

    it('treats nurse A+B and B+A as the same duplicate after reopening the add modal', async () => {
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const openButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button') as HTMLButtonElement;

            expect(button).toBeEnabled();

            return button;
        });

        await userEvent.click(openButton);

        let modal = screen.getByRole('button', {name: '닫기'}).closest('.fixed') as HTMLElement;

        await userEvent.click(within(modal).getByRole('button', {name: '근무자 조합'}));

        await userEvent.click(within(modal).getByTitle('추가'));
        await waitFor(() => expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledTimes(1));

        await waitFor(() => expect(screen.queryByRole('button', {name: '닫기'})).not.toBeInTheDocument());

        await userEvent.click(openButton);
        modal = screen.getByRole('button', {name: '닫기'}).closest('.fixed') as HTMLElement;
        await userEvent.click(within(modal).getByRole('button', {name: '근무자 조합'}));
        await userEvent.click(within(modal).getByRole('button', {name: 'Nurse A'}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: 'Nurse B'}));
        await userEvent.click(within(modal).getByTitle('추가'));

        expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(screen.queryByRole('button', {name: '닫기'})).not.toBeInTheDocument());
    });

    it('treats legacy minimum staffing and unified minimum staffing as the same duplicate', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 1,
                    templateCode: 'MIN_STAFF_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {shift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11, label: 'D 데이', code: 'D'}, count: 2},
                    selected: true,
                    isImportant: false,
                    displayText: 'D 근무에 최소 2명이 필요해요',
                    isValid: true,
                    invalidReason: null,
                },
            ],
        });
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                dateScopes: [{type: 'EVERYDAY', label: '매일'}],
                shifts: [{type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11, label: 'D 데이', code: 'D', name: '데이'}],
                staffCountOperators: [
                    {type: 'MIN', label: '최소'},
                    {type: 'EXACT', label: '정확히'},
                ],
            },
            templates: [
                {
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: '{dateScope} {shift} 근무 인원이 {operator} {count}명이어야 해요',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'dateScope', label: 'Date Scope', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'shift', label: 'Shift', inputType: 'SELECT', optionGroup: 'shifts'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 5},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);
        await userEvent.click(await screen.findByRole('button', {name: '정확히'}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: '최소'}));

        const modalAddButtons = screen.getAllByRole('button', {name: /^근무 조건 추가:/});
        const modalAddButton = modalAddButtons[modalAddButtons.length - 1]!;

        expect(screen.queryByText('추가됨')).not.toBeInTheDocument();
        expect(modalAddButton).toBeEnabled();
        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
    });

    it('blocks and highlights a non-recommended continuous-work rule when its legacy alias already exists', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 1,
                    templateCode: 'MAX_CONSECUTIVE_WORK_DAYS',
                    category: 'WORK_REST',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {target: {type: 'ALL'}, count: '5'},
                    selected: true,
                    isImportant: false,
                    displayText: 'LEGACY_MAX_WORK_SENTINEL',
                    isValid: true,
                    invalidReason: null,
                },
            ],
        });
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {targets: [{type: 'ALL', label: '모든 사람'}]},
            templates: [
                {
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    category: 'CORE',
                    displayTemplate: '{target}은 {count}일 이하로 연속 근무해요',
                    severity: 'SOFT',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 31},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const legacyCard = (await screen.findByText('LEGACY_MAX_WORK_SENTINEL')).closest('.grid') as HTMLElement;
        const openButton = document.getElementById('make_constraint_add_button') as HTMLButtonElement;

        await userEvent.click(openButton);
        await userEvent.click(screen.getByTitle('추가'));

        await waitFor(() => {
            expect(screen.queryByRole('button', {name: '닫기'})).not.toBeInTheDocument();
            expect(legacyCard).toHaveAttribute('data-highlighted', 'true');
        });

        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
        expect(scrollIntoViewMock).toHaveBeenCalledWith({block: 'center'});
        expect(openButton).toBeEnabled();
    });

    it('blocks and highlights a canonical work-rest rule matching the transformed legacy alias', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 1,
                    templateCode: 'OFF_AFTER_CONSECUTIVE_WORK',
                    category: 'WORK_REST',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {target: {type: 'ALL'}, count: 5},
                    selected: true,
                    isImportant: false,
                    displayText: 'LEGACY_OFF_AFTER_WORK_SENTINEL',
                    isValid: true,
                    invalidReason: null,
                },
            ],
        });
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {targets: [{type: 'ALL', label: '모든 사람'}]},
            templates: [
                {
                    templateCode: 'MIN_OFF_AFTER_CONSECUTIVE_WORK',
                    category: 'WORK_REST',
                    displayTemplate: '{target}은 {workCount}일 연속 근무 후 {offCount}일 휴무해요',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'},
                        {key: 'workCount', label: 'Work count', inputType: 'NUMBER', min: 1, max: 31},
                        {key: 'offCount', label: 'Off count', inputType: 'NUMBER', min: 1, max: 31},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const legacyCard = (await screen.findByText('LEGACY_OFF_AFTER_WORK_SENTINEL')).closest('.grid') as HTMLElement;
        const openButton = document.getElementById('make_constraint_add_button') as HTMLButtonElement;

        await userEvent.click(openButton);

        const modal = screen.getByRole('button', {name: '닫기'}).closest('.fixed') as HTMLElement;
        const offCountInput = within(modal).getAllByRole('spinbutton')[1]!;

        await userEvent.click(offCountInput);
        await userEvent.keyboard('1');
        await userEvent.click(within(modal).getByTitle('추가'));

        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
        expect(within(modal).getByTitle('추가')).toBeEnabled();
        expect(legacyCard).toHaveAttribute('data-highlighted', 'true');
    });

    it('shows recommended templates in their original modal categories too', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                targets: [{type: 'ALL', label: '모든 사람'}],
            },
            templates: [
                {
                    templateCode: 'FORBID_N_THEN_D',
                    category: 'FORBIDDEN_PATTERN',
                    displayTemplate: '{target}은 N나이트 다음 날 D데이 근무를 피해요.',
                    severity: 'SOFT',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [{key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'}],
                },
                {
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    category: 'CORE',
                    displayTemplate: '{target}은 {count}일 이상 연속으로 근무하면 안 돼요.',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 31},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);

        await waitFor(() => {
            expect(document.body.textContent).toContain('다음 날');
            expect(document.body.textContent).toContain('근무를 피해요');
        });

        await userEvent.click(screen.getByRole('button', {name: '야간·전환'}));

        expect(document.body.textContent).toContain('다음 날');
        expect(document.body.textContent).toContain('근무를 피해요');

        await userEvent.click(screen.getByRole('button', {name: '연속 근무·휴무'}));

        expect(document.body.textContent).toContain('최대 일까지 연속으로 근무');
        expect(screen.getByRole('spinbutton')).toHaveValue(5);

        const maxWorkCard = screen
            .getByRole('dialog')
            .querySelector<HTMLElement>('[data-constraint-template-card="CORE_MAX_CONTINUOUS_WORK"]');

        expect(maxWorkCard).not.toBeNull();
        await userEvent.click(within(maxWorkCard!).getByTitle('추가'));

        await waitFor(() => {
            expect(getLastUpdatePayload()?.rules).toEqual([
                expect.objectContaining({templateCode: 'CORE_MAX_CONTINUOUS_WORK', severity: 'SOFT', isImportant: false}),
            ]);
        });
    });

    it.each([
        ['ko', '日3 + 日2 합계'],
        ['en', '日3 + 日2 combined'],
        ['ja', '日3 + 日2 の合計'],
        ['zh', '日3 + 日2 合计'],
        ['zh-TW', '日3 + 日2 合計'],
        ['th', 'รวม 日3 + 日2'],
        ['vi', 'Tổng các ca 日3 + 日2'],
    ])('edits a saved mixed-rotation staffing total in %s', async (language, totalLabel) => {
        await i18n.changeLanguage(language);
        const shifts = [
            {wardShiftTypeId: 11, shortName: '日3', name: '日勤', rotationSystem: 'THREE', classification: 'DAY', isActive: true},
            {wardShiftTypeId: 21, shortName: '日2', name: '日勤', rotationSystem: 'TWO', classification: 'DAY', isActive: true},
            {wardShiftTypeId: 99, shortName: 'old', name: 'Old', rotationSystem: 'TWO', classification: 'DAY', isActive: false},
        ];
        wardApiMocks.getShiftTypes.mockResolvedValueOnce(shifts as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            rotationMode: 'MIXED',
            wardId: 1,
            shiftTeamId: 10,
            options: {staffingTargets: [{type: 'DIVISION', divisionNum: 1, label: 'グループA'}]},
            templates: [
                {
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    severity: 'HARD',
                    displayTemplate: '{target} {dateScope} {shift} {operator} {count}',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    supportsShiftTotal: true,
                    slots: [
                        {key: 'target', label: '', inputType: 'SELECT', optionGroup: 'staffingTargets'},
                        {key: 'dateScope', label: '', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'shift', label: '', inputType: 'SELECT', optionGroup: 'shifts'},
                        {key: 'operator', label: '', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: '', inputType: 'NUMBER', min: 1, max: 5},
                    ],
                },
            ],
        });
        const target = {type: 'DIVISION', divisionNum: 1};
        const shift = {type: 'SHIFT_TOTAL', wardShiftTypeIds: [11, 21]};
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 71,
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    severity: 'HARD',
                    sortOrder: 1,
                    selected: true,
                    isValid: true,
                    params: {target, shift, operator: {type: 'EXACT'}, count: 5, dateScope: {type: 'EVERYDAY'}},
                },
            ],
        });
        wardApiMocks.getShiftTeamNurses.mockResolvedValueOnce(
            Array.from({length: 5}, (_, i) => ({
                nurseId: i + 1,
                name: String(i),
                divisionNum: 1,
                isActive: true,
            })) as never,
        );
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);
        const trigger = await screen.findByRole('button', {name: (name) => name.includes(totalLabel)});
        await userEvent.click(trigger);
        const menu = await screen.findByRole('listbox');
        expect(menu).toHaveAttribute('aria-multiselectable', 'true');
        expect(within(menu).getAllByRole('option')).toHaveLength(2);
        expect(within(menu).getAllByRole('option', {selected: true})).toHaveLength(2);
        const first = within(menu).getByRole('option', {name: /日3/});
        await userEvent.click(first);
        await waitFor(() =>
            expect(getLastUpdatePayload()?.rules?.[0]?.params).toEqual(
                expect.objectContaining({
                    target,
                    count: 5,
                    shift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 21},
                }),
            ),
        );
        const currentMenu = screen.queryByRole('listbox');
        if (!currentMenu) await userEvent.click(await screen.findByRole('button', {name: (name) => name.includes('日2')}));
        await userEvent.click(await screen.findByRole('option', {name: /日3/}));
        await waitFor(() => expect(getLastUpdatePayload()?.rules?.[0]?.params).toEqual(expect.objectContaining({target, count: 5, shift})));
        await userEvent.keyboard('{Escape}');
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
        expect(await screen.findByRole('button', {name: (name) => name.includes(totalLabel)})).toBeInTheDocument();
    });

    it.each([false, true])('adds date-scoped staffing from the dialog (multiple shifts supported: %s)', async (supportsShiftTotal) => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([
            {wardShiftTypeId: 11, shortName: 'D', name: '데이', classification: 'DAY', rotationSystem: 'THREE', isActive: true},
            {wardShiftTypeId: 21, shortName: 'D12', name: '주간', classification: 'DAY', rotationSystem: 'TWO', isActive: true},
        ] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            rotationMode: 'MIXED',
            wardId: 1,
            shiftTeamId: 10,
            options: {
                dateScopes: [
                    {type: 'ALL', label: '모든날'},
                    {type: 'EVERYDAY', label: '매일'},
                    {type: 'WEEKDAY', label: '평일'},
                    {type: 'WEEKEND_OR_HOLIDAY', label: '주말/공휴일'},
                ],
                shifts: [
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11, label: 'D 데이', code: 'D', name: '데이'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 21, label: 'D12 주간', code: 'D12', name: '주간'},
                ],
                staffCountOperators: [
                    {type: 'MIN', label: '최소'},
                    {type: 'MAX', label: '최대'},
                    {type: 'EXACT', label: '정확히'},
                ],
            },
            templates: [
                {
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: '{dateScope}에는 {shift} 근무 인원이 {operator} {count}명이어야 해요',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportsShiftTotal,
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'dateScope', label: 'Date Scope', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'shift', label: 'Shift', inputType: 'SELECT', optionGroup: 'shifts'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 5},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);
        await userEvent.click(await screen.findByRole('button', {name: '매일'}));

        const listbox = await screen.findByRole('listbox');

        expect(listbox).toHaveClass('z-[2147483647]');
        expect(within(listbox).queryByRole('option', {name: '모든날'})).not.toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '매일'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '평일'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '주말/공휴일'})).toBeInTheDocument();

        await userEvent.click(within(listbox).getByRole('option', {name: '주말/공휴일'}));

        if (supportsShiftTotal) {
            await userEvent.click(await screen.findByTitle('여러 근무를 선택하면 인원을 합산해요.'));
            await userEvent.click(await screen.findByRole('option', {name: /D12/}));
            await userEvent.keyboard('{Escape}');
        }

        const modalAddButtons = screen.getAllByRole('button', {name: /^근무 조건 추가:/});

        await userEvent.click(modalAddButtons[modalAddButtons.length - 1]!);

        await waitFor(() => {
            expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledWith(
                1,
                10,
                expect.objectContaining({
                    rules: expect.arrayContaining([
                        expect.objectContaining({
                            templateCode: 'STAFF_COUNT_BY_SHIFT',
                            params: expect.objectContaining({
                                dateScope: {type: 'WEEKEND_OR_HOLIDAY'},
                                shift: supportsShiftTotal
                                    ? {type: 'SHIFT_TOTAL', wardShiftTypeIds: [11, 21]}
                                    : expect.objectContaining({type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11}),
                                operator: expect.objectContaining({type: 'EXACT'}),
                                count: 2,
                            }),
                        }),
                    ]),
                }),
            );
        });
    });

    it.each([
        {rotationMode: 'TWO', scenario: 'new'},
        {rotationMode: 'THREE', scenario: 'new'},
        {rotationMode: 'MIXED', scenario: 'new'},
        {rotationMode: 'THREE', scenario: 'existing max zero'},
        {rotationMode: 'THREE', scenario: 'no nurse'},
    ] as const)('separates personal restrictions for $rotationMode / $scenario', async ({rotationMode, scenario}) => {
        if (scenario === 'no nurse') wardApiMocks.getShiftTeamNurses.mockResolvedValueOnce([] as never);

        if (scenario === 'existing max zero') {
            wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
                schemaVersion: 1,
                wardId: 1,
                shiftTeamId: 10,
                rotationMode,
                rules: [
                    {
                        shiftConstraintRuleId: 91,
                        templateCode: 'STAFF_COUNT_BY_SHIFT',
                        category: 'STAFFING_COUNT',
                        severity: 'HARD',
                        sortOrder: 1,
                        selected: true,
                        isImportant: true,
                        params: {
                            target: {type: 'NURSE', nurseId: 7},
                            dateScope: {type: 'WEDNESDAY'},
                            shift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11},
                            operator: {type: 'MAX'},
                            count: 0,
                        },
                    },
                ],
            } as never);
        }

        wardApiMocks.getShiftTypes.mockResolvedValueOnce([
            {wardShiftTypeId: 11, shortName: 'D', name: '데이', classification: 'DAY', rotationSystem: 'THREE', isActive: true},
        ] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            rotationMode,
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                staffingTargets: [
                    {type: 'ALL', label: '모든 간호사'},
                    {type: 'DIVISION', divisionNum: 2, label: '신규 간호사'},
                    ...(scenario === 'no nurse' ? [] : [{type: 'NURSE', nurseId: 7, label: '김간호사'}]),
                ],
                dateScopes: [
                    {type: 'EVERYDAY', label: '매일'},
                    {type: 'WEDNESDAY', label: '수요일'},
                    {type: 'DAY_OF_MONTH', day: 15, label: '15일'},
                ],
                shifts: [
                    {type: 'ALL', label: '모든'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11, label: 'D 데이', code: 'D', name: '데이'},
                ],
                staffCountOperators: [
                    {type: 'MIN', label: '최소'},
                    {type: 'MAX', label: '최대'},
                    {type: 'EXACT', label: '정확히'},
                ],
            },
            templates: [
                {
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: '{target} 대상은 {dateScope} {shift} 근무 인원이 {operator} {count}명이어야 해요',
                    severity: 'SOFT',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'staffingTargets'},
                        {key: 'dateScope', label: 'Date Scope', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'shift', label: 'Shift', inputType: 'SELECT', optionGroup: 'shifts'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 5},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        if (scenario === 'existing max zero') {
            const row = await waitFor(() => {
                const savedRow = document.querySelector<HTMLElement>('[data-constraint-rule-id="saved-91"]');

                expect(savedRow).toBeInTheDocument();

                return savedRow!;
            });

            expect(within(row).queryByRole('spinbutton')).not.toBeInTheDocument();
            expect(within(row).getByText('근무를 배정하지 않아요.')).toBeInTheDocument();
            expect(screen.getByRole('region', {name: '사람별 제한'})).toContainElement(row);
            expect(screen.queryByRole('region', {name: '인원수'})).not.toBeInTheDocument();
            await userEvent.click(within(row).getByRole('button', {name: '수요일'}));
            await userEvent.click(screen.getByRole('option', {name: '매월 15일'}));
            await waitFor(() =>
                expect(getLastUpdatePayload()?.rules?.[0]?.params).toEqual(
                    expect.objectContaining({
                        target: {type: 'NURSE', nurseId: 7},
                        dateScope: {type: 'DAY_OF_MONTH', day: 15},
                        operator: {type: 'MAX'},
                        count: 0,
                    }),
                ),
            );

            return;
        }

        await userEvent.click(await screen.findByRole('button', {name: '근무 조건 추가'}));
        await userEvent.click(screen.getByRole('button', {name: '사람별 제한'}));

        const card = document.querySelector<HTMLElement>('[data-constraint-template-card="STAFF_COUNT_BY_SHIFT"]')!;

        if (scenario === 'no nurse') {
            expect(within(card).getByTitle('추가')).toBeDisabled();
            expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();

            return;
        }

        expect(within(card).getByRole('button', {name: '김간호사'})).toBeInTheDocument();
        expect(within(card).getByRole('button', {name: '날짜·요일별 배정 제한 설명 보기'})).toBeInTheDocument();
        expect(within(card).queryByRole('spinbutton')).not.toBeInTheDocument();
        expect(within(card).queryByRole('button', {name: '정확히'})).not.toBeInTheDocument();
        expect(within(card).getByText('근무를 배정하지 않아요.')).toBeInTheDocument();
        await userEvent.click(within(card).getByRole('button', {name: '김간호사'}));

        const targets = screen.getByRole('listbox');

        expect(within(targets).queryByRole('option', {name: '모든 간호사'})).not.toBeInTheDocument();
        expect(within(targets).queryByRole('option', {name: '신규 간호사'})).not.toBeInTheDocument();
        await userEvent.click(within(targets).getByRole('option', {name: '김간호사'}));
        await userEvent.click(within(card).getByRole('button', {name: '매일'}));
        await userEvent.click(screen.getByRole('option', {name: '수요일'}));
        // Tab changes must not turn staffing requirements into personal exclusions.
        await userEvent.click(screen.getByRole('button', {name: '인원수'}));
        expect(within(card).getByRole('spinbutton')).toHaveValue(2);
        expect(within(card).getByRole('button', {name: '모든 간호사'})).toBeInTheDocument();
        expect(within(card).queryByRole('button', {name: '날짜·요일별 배정 제한 설명 보기'})).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: '사람별 제한'}));
        expect(within(card).getByRole('button', {name: '수요일'})).toBeInTheDocument();

        await userEvent.click(within(card).getByTitle('추가'));
        await waitFor(() =>
            expect(getLastUpdatePayload()?.rules).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        templateCode: 'STAFF_COUNT_BY_SHIFT',
                        severity: 'HARD',
                        params: expect.objectContaining({
                            target: {type: 'NURSE', nurseId: 7},
                            dateScope: {type: 'WEDNESDAY'},
                            operator: {type: 'EXACT'},
                            count: 0,
                        }),
                    }),
                ]),
            ),
        );

        // Once saved, the same plain-language editor supports a numbered day.
        const row = document.querySelector<HTMLElement>('[data-constraint-rule-id]')!;

        expect(within(row).queryByRole('spinbutton')).not.toBeInTheDocument();
        expect(within(row).getByText('근무를 배정하지 않아요.')).toBeInTheDocument();
        await userEvent.click(within(row).getByRole('button', {name: '수요일'}));
        await userEvent.click(screen.getByRole('option', {name: '매월 15일'}));
        await waitFor(() =>
            expect(getLastUpdatePayload()?.rules?.find((rule) => rule.templateCode === 'STAFF_COUNT_BY_SHIFT')?.params).toEqual(
                expect.objectContaining({
                    target: {type: 'NURSE', nurseId: 7},
                    dateScope: {type: 'DAY_OF_MONTH', day: 15},
                    operator: {type: 'EXACT'},
                    count: 0,
                }),
            ),
        );
    });

    it('saves the unified staff-count-by-shift constraint with date scope and exact count defaults', async () => {
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([
            {wardShiftTypeId: 11, shortName: 'D', name: '데이', classification: 'DAY', rotationSystem: 'THREE', isActive: true},
        ] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                staffingTargets: [
                    {type: 'ALL', label: '모든 간호사'},
                    {type: 'DIVISION', divisionNum: 2, label: '신규 간호사'},
                    {type: 'NURSE', nurseId: 7, label: '김간호사'},
                ],
                dateScopes: [
                    {type: 'EVERYDAY', label: '매일'},
                    {type: 'WEEKEND_OR_HOLIDAY', label: '주말/공휴일'},
                ],
                shifts: [
                    {type: 'ALL', label: '모든'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11, label: 'D 데이', code: 'D', name: '데이'},
                ],
                staffCountOperators: [
                    {type: 'MIN', label: '최소'},
                    {type: 'MAX', label: '최대'},
                    {type: 'EXACT', label: '정확히'},
                ],
            },
            templates: [
                {
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: '{target} 대상은 {dateScope} {shift} 근무 인원이 {operator} {count}명이어야 해요',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'staffingTargets'},
                        {key: 'dateScope', label: 'Date Scope', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'shift', label: 'Shift', inputType: 'SELECT', optionGroup: 'shifts'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 5},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);

        await userEvent.click(await screen.findByRole('button', {name: '모든 간호사'}));

        const targetListbox = await screen.findByRole('listbox');

        expect(within(targetListbox).queryByRole('option', {name: '김간호사'})).not.toBeInTheDocument();
        await userEvent.click(within(targetListbox).getByRole('option', {name: '신규 간호사'}));

        expect(screen.getByRole('button', {name: '신규 간호사'})).toBeInTheDocument();
        expect(await screen.findByRole('button', {name: '매일'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '데이'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '정확히'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '모든'})).not.toBeInTheDocument();

        const modalAddButtons = screen.getAllByRole('button', {name: /^근무 조건 추가:/});

        await userEvent.click(modalAddButtons[modalAddButtons.length - 1]!);

        await waitFor(() => {
            expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledWith(
                1,
                10,
                expect.objectContaining({
                    rules: expect.arrayContaining([
                        expect.objectContaining({
                            templateCode: 'STAFF_COUNT_BY_SHIFT',
                            params: expect.objectContaining({
                                target: {type: 'DIVISION', divisionNum: 2},
                                dateScope: expect.objectContaining({type: 'EVERYDAY'}),
                                shift: expect.objectContaining({type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11}),
                                operator: expect.objectContaining({type: 'EXACT'}),
                                count: 2,
                            }),
                        }),
                    ]),
                }),
            );
        });
    });

    it('blocks a second staffing rule with the same scope shift and operator but a different count', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'THREE',
            rules: [
                ...recommendedServerRules,
                {
                    shiftConstraintRuleId: 90,
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    severity: 'SOFT',
                    sortOrder: 6,
                    params: {
                        dateScope: {type: 'EVERYDAY'},
                        shift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 1},
                        operator: {type: 'MIN'},
                        count: 1,
                    },
                    selected: true,
                    isImportant: false,
                    displayText: '매일 D 근무는 최소 1명',
                    isValid: true,
                    invalidReason: null,
                },
            ],
        } as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'THREE',
            options: {
                dateScopes: [{type: 'EVERYDAY', label: '매일'}],
                shifts: [{type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 1, label: 'D'}],
                staffCountOperators: [
                    {type: 'MIN', label: '최소'},
                    {type: 'EXACT', label: '정확히'},
                ],
            },
            templates: [
                {
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: '{dateScope} {shift} {operator} {count}',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'dateScope', label: 'Date Scope', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'shift', label: 'Shift', inputType: 'SELECT', optionGroup: 'shifts'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 0, max: 20},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const openButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button') as HTMLButtonElement;

            expect(button).toBeEnabled();

            return button;
        });

        const categories = screen.getByRole('group', {name: '조건 카테고리'});

        await userEvent.click(within(screen.getByRole('region', {name: '인원수'})).getByRole('button', {name: /인원수/}));
        await userEvent.click(within(categories).getByRole('button', {name: /^야간·전환/}));
        await userEvent.click(openButton);
        await userEvent.click(await screen.findByRole('button', {name: '정확히'}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: '최소'}));

        await userEvent.click(screen.getByTitle('추가'));

        await waitFor(() => {
            expect(screen.queryByRole('button', {name: '닫기'})).not.toBeInTheDocument();
            expect(scrollIntoViewMock).toHaveBeenCalledWith({block: 'center'});
        });

        expect(wardApiMocks.updateShiftConstraintRules).not.toHaveBeenCalled();
        expect(within(categories).getByRole('button', {name: /^인원수/})).toHaveAttribute('aria-pressed', 'true');
        expect(document.getElementById('constraint-rule-saved-90')).toHaveAttribute('data-highlighted', 'true');
        expect(openButton).toBeEnabled();
    });

    it('uses localized neutral options and limits three-shift staffing choices to active D E N shifts', async () => {
        await i18n.changeLanguage('en');
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([
            ...threeShiftWardShiftTypes.map((shiftType, index) => ({...shiftType, name: ['Day', 'Evening', 'Night'][index]})),
            {wardShiftTypeId: 4, shortName: '2D', name: 'Two-day', classification: 'DAY', rotationSystem: 'TWO', isActive: true},
            {wardShiftTypeId: 5, shortName: 'O', name: 'Off', classification: 'OFF', rotationSystem: 'NONE', isActive: true},
            {wardShiftTypeId: 6, shortName: 'EDU', name: 'Education', classification: 'OTHER_WORK', rotationSystem: 'NONE', isActive: true},
            {wardShiftTypeId: 7, shortName: 'ID', name: 'Inactive day', classification: 'DAY', rotationSystem: 'THREE', isActive: false},
            {wardShiftTypeId: 8, shortName: 'UE', name: 'Unscoped evening', classification: 'EVENING', isActive: true},
            {wardShiftTypeId: 9, shortName: 'UA', name: 'Unknown active', classification: 'DAY', rotationSystem: 'THREE'},
            {wardShiftTypeId: 10, shortName: 'TO', name: 'Three off', classification: 'OFF', rotationSystem: 'THREE', isActive: true},
        ] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'THREE',
            options: {
                dateScopes: [{type: 'EVERYDAY', label: '매일'}],
                shifts: [
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 1, label: '데이'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 2, label: '이브닝'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 3, label: '나이트'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 4, label: '2교대 주간'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 5, label: '휴무'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 6, label: '교육'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 7, label: '비활성 데이'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 8, label: '교대제 미지정 이브닝'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 9, label: '활성 여부 미지정 데이'},
                    {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 10, label: '3교대 휴무'},
                ],
                staffCountOperators: [{type: 'EXACT', label: '정확히'}],
            },
            templates: [
                {
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: '{target} {dateScope} {shift} {operator} {count}',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'staffingTargets'},
                        {key: 'dateScope', label: 'Date scope', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'shift', label: 'Shift', inputType: 'SELECT', optionGroup: 'shifts'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 0, max: 20},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button') as HTMLButtonElement;

            expect(button).toBeEnabled();

            return button;
        });

        await userEvent.click(addButton);

        expect(screen.getByRole('button', {name: 'Every day'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Exactly'})).toBeInTheDocument();
        expect(
            screen.getByRole('button', {
                name: /^Add constraint: For All nurses on Every day, exactly 2 nurses must be assigned to .+\.$/,
            }),
        ).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', {name: 'Day'}));

        const listbox = await screen.findByRole('listbox');

        expect(within(listbox).getByRole('option', {name: 'Day'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: 'Evening'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: 'Night'})).toBeInTheDocument();
        expect(
            within(listbox).queryByRole('option', {
                name: /2D|Two-day|Off|Education|Inactive day|Unscoped evening|Unknown active|Three off/,
            }),
        ).not.toBeInTheDocument();

        await userEvent.click(within(listbox).getByRole('option', {name: 'Evening'}));
        await userEvent.click(screen.getByTitle('Add'));

        await waitFor(() => {
            const savedPayload = getLastUpdatePayload();
            const serializedParams = JSON.stringify(savedPayload?.rules?.[0]?.params);

            expect(savedPayload?.rules?.[0]).toMatchObject({
                templateCode: 'STAFF_COUNT_BY_SHIFT',
                params: {
                    dateScope: {type: 'EVERYDAY'},
                    shift: {type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 2},
                    operator: {type: 'EXACT'},
                    count: 2,
                },
            });
            expect(serializedParams).not.toMatch(/매일|정확히|이브닝|label|name/);
        });

        await waitFor(() => expect(screen.queryByRole('button', {name: 'Close'})).not.toBeInTheDocument());

        await userEvent.click(addButton);

        const modal = screen.getByRole('button', {name: 'Close'}).closest('.fixed') as HTMLElement;

        await userEvent.click(within(modal).getByRole('button', {name: 'Day'}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: 'Night'}));
        await userEvent.click(within(modal).getByTitle('Add'));

        await waitFor(() => {
            const savedRules = getLastUpdatePayload()?.rules ?? [];

            expect(savedRules).toHaveLength(2);
            expect(savedRules.map((rule) => (rule.params.shift as {wardShiftTypeId?: number}).wardShiftTypeId)).toEqual([2, 3]);
        });
    });

    it('removes display-only metadata recursively before saving constraint params', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 71,
                    templateCode: 'NURSE_PAIR_NOT_SAME_SHIFT',
                    category: 'NURSE_COMBINATION',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {
                        nurseA: {
                            type: 'NURSE',
                            nurseId: 1,
                            label: '간호사 A',
                            name: 'Nurse A',
                            shortName: 'A',
                            color: '#FFFFFF',
                            presentation: {
                                label: '중첩 라벨',
                                name: 'Nested name',
                                shortName: 'Nested',
                                color: '#000000',
                                stableId: 'nurse-a',
                            },
                        },
                        nurseB: {type: 'NURSE', nurseId: 2, label: '간호사 B', name: 'Nurse B'},
                    },
                    selected: true,
                    isImportant: false,
                    displayText: 'Nurse A and Nurse B should not work together',
                    isValid: true,
                    invalidReason: null,
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const openButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button') as HTMLButtonElement;

            expect(button).toBeEnabled();

            return button;
        });

        await userEvent.click(openButton);
        await userEvent.click(screen.getAllByRole('button', {name: /^근무 조건 추가:/})[0]!);

        await waitFor(() => {
            const savedRule = getLastUpdatePayload()?.rules?.find((rule) => rule.templateCode === 'NURSE_PAIR_NOT_SAME_SHIFT');

            expect(savedRule?.params).toEqual({
                nurseA: {
                    type: 'NURSE',
                    nurseId: 1,
                    presentation: {stableId: 'nurse-a'},
                },
                nurseB: {type: 'NURSE', nurseId: 2},
            });
            expect(JSON.stringify(savedRule?.params)).not.toMatch(/label|name|shortName|color|간호사|Nested|#FFFFFF|#000000/);
        });
    });

    it('removes the all-days option from date-scope staffing dropdowns', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                dateScopes: [
                    {type: 'ALL', label: '모든날'},
                    {type: 'EVERYDAY', label: '매일'},
                    {type: 'DAY_OF_MONTH', day: 1, label: '1일'},
                    {type: 'DAY_OF_MONTH', day: 2, label: '2일'},
                ],
                shifts: [{type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11, label: 'D 데이', code: 'D', name: '데이'}],
                staffCountOperators: [{type: 'EXACT', label: '정확히'}],
            },
            templates: [
                {
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: '{dateScope}에는 {shift} 근무 인원이 {operator} {count}명이어야 해요',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'dateScope', label: 'Date Scope', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'shift', label: 'Shift', inputType: 'SELECT', optionGroup: 'shifts'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 5},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);
        await userEvent.click(await screen.findByRole('button', {name: '매일'}));

        const listbox = await screen.findByRole('listbox');

        expect(within(listbox).queryByRole('option', {name: '모든날'})).not.toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '매일'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '매월 1일'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: '매월 2일'})).toBeInTheDocument();
    });

    it('keeps leap-day but removes dates outside the selected month', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rotationMode: 'THREE',
            options: {
                dateScopes: [
                    {type: 'EVERYDAY', label: '매일'},
                    {type: 'DAY_OF_MONTH', day: 29, label: '29일'},
                    {type: 'DAY_OF_MONTH', day: 30, label: '30일'},
                    {type: 'DAY_OF_MONTH', day: 31, label: '31일'},
                ],
                shifts: [{type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 1, label: 'D'}],
                staffCountOperators: [{type: 'EXACT', label: '정확히'}],
            },
            templates: [
                {
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: '{dateScope} {shift} {operator} {count}',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'dateScope', label: 'Date Scope', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'shift', label: 'Shift', inputType: 'SELECT', optionGroup: 'shifts'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 0, max: 20},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2024} month={2} variant="settings" />);

        const openButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button') as HTMLButtonElement;

            expect(button).toBeEnabled();

            return button;
        });

        await userEvent.click(openButton);
        await userEvent.click(await screen.findByRole('button', {name: '매일'}));

        const listbox = await screen.findByRole('listbox');

        expect(within(listbox).getByRole('option', {name: '매월 29일'})).toBeInTheDocument();
        expect(within(listbox).queryByRole('option', {name: '매월 30일'})).not.toBeInTheDocument();
        expect(within(listbox).queryByRole('option', {name: '매월 31일'})).not.toBeInTheDocument();
    });

    it('does not duplicate monthly wording in date-scope staffing sentences', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                dateScopes: [
                    {type: 'EVERYDAY', label: '매일'},
                    {type: 'DAY_OF_MONTH', day: 1, label: '매월 1일'},
                ],
                shifts: [{type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11, label: 'D 데이', code: 'D', name: '데이'}],
                staffCountOperators: [{type: 'EXACT', label: '정확히'}],
            },
            templates: [
                {
                    templateCode: 'STAFF_COUNT_BY_SHIFT',
                    category: 'STAFFING_COUNT',
                    displayTemplate: '{dateScope}에는 {shift} 근무 인원이 {operator} {count}명이어야 해요',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'dateScope', label: 'Date Scope', inputType: 'SELECT', optionGroup: 'dateScopes'},
                        {key: 'shift', label: 'Shift', inputType: 'SELECT', optionGroup: 'shifts'},
                        {key: 'operator', label: 'Operator', inputType: 'SELECT', optionGroup: 'staffCountOperators'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 5},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);
        await userEvent.click(await screen.findByRole('button', {name: '매일'}));
        await userEvent.click(within(await screen.findByRole('listbox')).getByRole('option', {name: '매월 1일'}));

        expect(screen.getByRole('button', {name: '매월 1일'})).toBeInTheDocument();
        expect(document.body.textContent).toContain('매월 1일');
        expect(document.body.textContent).toContain('근무 인원이');
        expect(document.body.textContent).not.toContain('매월 매월');
        expect(document.body.textContent).not.toContain('1일일에는');
    });

    it('shows preceptor and preceptee badges in person target dropdowns using member-role details', async () => {
        wardApiMocks.getShiftTeamNurses.mockResolvedValueOnce([
            {nurseId: 1, name: '오지헌', isPreceptor: true, isPreceptee: true, memo: ''},
        ] as never);
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                targets: [
                    {type: 'ALL', label: '전체'},
                    {type: 'NURSE', nurseId: 1, label: '오지헌', name: '오지헌'},
                ],
            },
            templates: [
                {
                    templateCode: 'CORE_MAX_CONTINUOUS_WORK',
                    category: 'CORE',
                    displayTemplate: '{target}은 {count}일 이상 연속으로 근무하면 안 돼요.',
                    severity: 'HARD',
                    allowedSeverities: ['HARD', 'SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 31},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);
        await userEvent.click(await screen.findByRole('button', {name: '모든 간호사'}));

        const listbox = await screen.findByRole('listbox');
        const preceptorBadge = within(listbox).getByText('프리셉터');
        const allPeopleOption = within(listbox).getByRole('option', {name: '모든 간호사'});

        expect(allPeopleOption).toHaveClass('justify-start');
        expect(allPeopleOption).toHaveClass('text-left');
        expect(within(listbox).getByText('오지헌')).toBeInTheDocument();
        expect(preceptorBadge).toBeInTheDocument();
        expect(preceptorBadge).not.toHaveClass('ring-1');
        expect(within(listbox).getByText('프리셉티')).toBeInTheDocument();

        await userEvent.click(within(listbox).getByRole('option', {name: /오지헌/}));

        const selectedButton = screen.getByRole('button', {name: '오지헌'});

        expect(within(selectedButton).queryByText('프리셉터')).not.toBeInTheDocument();
        expect(within(selectedButton).queryByText('프리셉티')).not.toBeInTheDocument();
    });

    it('shows nurse role badges in constraint dropdown options', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                nurses: [
                    {
                        type: 'NURSE',
                        nurseId: 1,
                        label: '오지현',
                        name: '오지현',
                        isPreceptor: true,
                        isPreceptee: true,
                    },
                ],
            },
            templates: [
                {
                    templateCode: 'FORBID_N_THEN_D',
                    category: 'FORBIDDEN',
                    displayTemplate: '{target}은 N 다음날 D 근무를 피해요',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [{key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'NURSES'}],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);

        const selectedButton = screen.getByRole('button', {name: '오지현'});

        expect(within(selectedButton).queryByText('프리셉터')).not.toBeInTheDocument();
        expect(within(selectedButton).queryByText('프리셉티')).not.toBeInTheDocument();

        await userEvent.click(selectedButton);

        const listbox = await screen.findByRole('listbox');

        expect(within(listbox).getByText('오지현')).toBeInTheDocument();
        expect(within(listbox).getByText('프리셉터')).toBeInTheDocument();
        expect(within(listbox).getByText('프리셉티')).toBeInTheDocument();
    });

    it('hides proficiency constraints from the add modal', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                shiftsWithAll: [{type: 'WARD_SHIFT_TYPE', wardShiftTypeId: 11, label: 'N 나이트', code: 'N', name: '나이트'}],
                proficiencies: [{type: 'PROFICIENCY_AT_LEAST', label: '서버값'}],
                nurses: [
                    {type: 'NURSE', nurseId: 1, label: 'Nurse A', name: 'Nurse A'},
                    {type: 'NURSE', nurseId: 2, label: 'Nurse B', name: 'Nurse B'},
                ],
            },
            templates: [
                {
                    templateCode: 'MIN_PROFICIENCY_STAFF_BY_SHIFT',
                    category: 'PROFICIENCY',
                    displayTemplate: '{shift} 근무에는 LV{level} 이상 간호사가 {count}명 이상 있어야 해요',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'shift', label: 'Shift', inputType: 'SELECT', optionGroup: 'SHIFTS_WITH_ALL'},
                        {key: 'level', label: 'Level', inputType: 'SELECT', optionGroup: 'PROFICIENCIES'},
                        {key: 'count', label: 'Count', inputType: 'NUMBER', min: 1, max: 3},
                    ],
                },
                {
                    templateCode: 'NURSE_PAIR_NOT_SAME_SHIFT',
                    category: 'NURSE_COMBINATION',
                    displayTemplate: '{nurseA} and {nurseB} should not work together',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [
                        {key: 'nurseA', label: 'Nurse A', inputType: 'SELECT', optionGroup: 'NURSES'},
                        {key: 'nurseB', label: 'Nurse B', inputType: 'SELECT', optionGroup: 'NURSES'},
                    ],
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);

        expect(screen.queryByText((content) => content.includes('근무에는'))).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '서버값'})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Nurse A'})).toBeInTheDocument();
    });

    it('asks for confirmation before deleting or unmarking a recommended rule', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: recommendedServerRules,
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        expect(await screen.findAllByRole('button', {name: '모든 간호사'})).not.toHaveLength(0);

        await userEvent.click(screen.getAllByRole('button', {name: '근무 조건 삭제'})[0]!);
        expect(screen.getByText('권장 조건을 삭제할까요?')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', {name: '유지하기'}));
        await userEvent.click(screen.getAllByRole('checkbox', {name: '중요 표시 해제'})[0]!);

        expect(screen.getByText('중요 표시를 뺄까요?')).toBeInTheDocument();
    });

    it('saves important toggles as severity changes', async () => {
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 1,
                    templateCode: 'NURSE_PAIR_NOT_SAME_SHIFT',
                    category: 'NURSE_COMBINATION',
                    severity: 'HARD',
                    sortOrder: 1,
                    params: {
                        nurseA: {type: 'NURSE', nurseId: 1, label: 'Nurse A'},
                        nurseB: {type: 'NURSE', nurseId: 2, label: 'Nurse B'},
                    },
                    selected: true,
                    isImportant: true,
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        expect(await screen.findByRole('button', {name: 'Nurse A'})).toBeInTheDocument();

        await userEvent.click(screen.getAllByRole('checkbox', {name: '중요 표시 해제'})[0]!);

        await waitFor(() => {
            expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledWith(
                1,
                10,
                expect.objectContaining({
                    rules: expect.arrayContaining([
                        expect.objectContaining({
                            templateCode: 'NURSE_PAIR_NOT_SAME_SHIFT',
                            severity: 'SOFT',
                            isImportant: false,
                        }),
                    ]),
                }),
            );
        });
    });

    it('shows all nurses for the first worker-combination dropdown and excludes that nurse from the next dropdown', async () => {
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);
        await userEvent.click(screen.getByRole('button', {name: '근무자 조합'}));
        await userEvent.click(screen.getByRole('button', {name: 'Nurse A'}));

        let listbox = await screen.findByRole('listbox');

        expect(within(listbox).getByRole('option', {name: 'Nurse A'})).toBeInTheDocument();
        expect(within(listbox).getByRole('option', {name: 'Nurse B'})).toBeInTheDocument();

        await userEvent.click(within(listbox).getByRole('option', {name: 'Nurse B'}));
        await userEvent.click(screen.getByRole('button', {name: 'Nurse A'}));

        listbox = await screen.findByRole('listbox');

        expect(within(listbox).getByRole('option', {name: 'Nurse A'})).toBeInTheDocument();
        expect(within(listbox).queryByRole('option', {name: 'Nurse B'})).not.toBeInTheDocument();
    });

    it('saves changed rules through the shared shift constraint rules API', async () => {
        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="flow" />);

        const addButton = await waitFor(() => {
            const button = document.getElementById('make_constraint_add_button');

            expect(button).toBeInTheDocument();

            return button as HTMLButtonElement;
        });

        await userEvent.click(addButton);
        await userEvent.click(screen.getByRole('button', {name: '근무자 조합'}));
        await userEvent.click(document.querySelector<HTMLButtonElement>('button[title="추가"]')!);

        await waitFor(() => {
            expect(wardApiMocks.updateShiftConstraintRules).toHaveBeenCalledWith(
                1,
                10,
                expect.objectContaining({
                    rules: expect.arrayContaining([
                        expect.objectContaining({
                            templateCode: 'NURSE_PAIR_NOT_SAME_SHIFT',
                            severity: 'SOFT',
                            params: expect.objectContaining({
                                nurseA: expect.objectContaining({type: 'NURSE', nurseId: 1}),
                                nurseB: expect.objectContaining({type: 'NURSE', nurseId: 2}),
                            }),
                            selected: true,
                        }),
                    ]),
                }),
            );
        });
    });

    it('renders server rules with numeric params without crashing', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {},
            templates: [
                {
                    templateCode: 'SOFT_NO_N_TO_D',
                    category: 'FORBIDDEN',
                    displayTemplate: '{target}은 N 다음날 D 근무를 피해요',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [{key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'NURSES'}],
                },
            ],
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 20,
                    templateCode: 'SOFT_NO_N_TO_D',
                    category: 'FORBIDDEN',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {target: 1},
                    selected: true,
                    isImportant: false,
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        expect(await screen.findByRole('button', {name: 'Nurse A'})).toBeInTheDocument();
    });

    it('hides proficiency rules returned by the server', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                nurses: [{type: 'NURSE', nurseId: 1, label: 'Nurse A', name: 'Nurse A'}],
            },
            templates: [
                {
                    templateCode: 'NURSE_NOT_ALONE_N',
                    category: 'PROFICIENCY',
                    displayTemplate: '{nurse}은 혼자 N나이트 근무를 하면 안 돼요',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [{key: 'nurse', label: 'Nurse', inputType: 'SELECT', optionGroup: 'NURSES'}],
                },
            ],
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 22,
                    templateCode: 'NURSE_NOT_ALONE_N',
                    category: 'PROFICIENCY',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {nurse: {type: 'NURSE', nurseId: 1, label: 'Nurse A', name: 'Nurse A'}},
                    selected: true,
                    isImportant: false,
                },
            ],
        });

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await waitFor(() => {
            expect(document.getElementById('make_constraint_add_button')).toBeInTheDocument();
            expect(wardApiMocks.getShiftConstraintRules).toHaveBeenCalled();
        });

        await waitFor(() => {
            expect(screen.queryByRole('button', {name: 'Nurse A'})).not.toBeInTheDocument();
            expect(document.body.textContent).not.toContain('혼자');
        });
    });

    it('renders legacy forbidden pattern duty chips from configured ward shift types', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                targets: [{type: 'ALL', label: '전체'}],
            },
            templates: [
                {
                    templateCode: 'FORBID_N_THEN_D',
                    category: 'FORBIDDEN_PATTERN',
                    displayTemplate: '{target}은 N나이트 다음 날 D데이 근무를 피해요.',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [{key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'}],
                },
            ],
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 21,
                    templateCode: 'FORBID_N_THEN_D',
                    category: 'FORBIDDEN_PATTERN',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {target: {type: 'ALL'}},
                    selected: true,
                    isImportant: false,
                },
            ],
        });
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([
            {
                wardShiftTypeId: 101,
                name: '야간전담',
                shortName: 'Y',
                color: '#263238',
                isOff: false,
                classification: 'NIGHT',
                startTime: '21:00',
                endTime: '06:00',
                isDefault: false,
                isCounted: true,
            },
            {
                wardShiftTypeId: 102,
                name: '오전근무',
                shortName: 'M',
                color: '#1976D2',
                isOff: false,
                classification: 'DAY',
                startTime: '07:00',
                endTime: '15:00',
                isDefault: false,
                isCounted: true,
            },
        ]);

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await waitFor(() => {
            expect(document.body.textContent).toContain('야간전담');
            expect(document.body.textContent).toContain('오전근무');
            expect(document.body.textContent).not.toContain('N나이트');
            expect(document.body.textContent).not.toContain('D데이');
        });
        expect(screen.queryByText('Y')).not.toBeInTheDocument();
        expect(screen.queryByText('M')).not.toBeInTheDocument();
    });

    it('renders slash-prefixed Korean off text as the configured off shift type chip', async () => {
        wardApiMocks.getShiftConstraintRuleCandidates.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            options: {
                targets: [{type: 'ALL', label: '전체'}],
            },
            templates: [
                {
                    templateCode: 'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF',
                    category: 'FORBIDDEN_PATTERN',
                    displayTemplate: '신청한 /오프 전날에는 N나이트 근무를 하면 안 돼요.',
                    severity: 'SOFT',
                    allowedSeverities: ['SOFT'],
                    supportedInGenerator: true,
                    supportedInValidator: true,
                    slots: [{key: 'target', label: 'Target', inputType: 'SELECT', optionGroup: 'TARGETS'}],
                },
            ],
        });
        wardApiMocks.getShiftConstraintRules.mockResolvedValueOnce({
            schemaVersion: 1,
            wardId: 1,
            shiftTeamId: 10,
            rules: [
                {
                    shiftConstraintRuleId: 22,
                    templateCode: 'CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF',
                    category: 'FORBIDDEN_PATTERN',
                    severity: 'SOFT',
                    sortOrder: 1,
                    params: {target: {type: 'ALL'}},
                    selected: true,
                    isImportant: false,
                },
            ],
        });
        wardApiMocks.getShiftTypes.mockResolvedValueOnce([
            {
                wardShiftTypeId: 201,
                name: '휴무',
                shortName: 'R',
                color: '#6B7280',
                isOff: true,
                classification: 'OFF',
                startTime: '',
                endTime: '',
                isDefault: false,
                isCounted: false,
            },
            {
                wardShiftTypeId: 202,
                name: '야간전담',
                shortName: 'Y',
                color: '#263238',
                isOff: false,
                classification: 'NIGHT',
                startTime: '21:00',
                endTime: '06:00',
                isDefault: false,
                isCounted: true,
            },
        ]);

        render(<Constraints wardId={1} shiftTeamId={10} shiftTeams={[]} year={2026} month={6} variant="settings" />);

        await waitFor(() => {
            expect(document.body.textContent).toContain('휴무');
            expect(document.body.textContent).toContain('야간전담');
            expect(document.body.textContent).not.toContain('/오프');
            expect(document.body.textContent).not.toContain('N나이트');
        });
    });
});
