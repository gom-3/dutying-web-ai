import type {DropResult} from '@hello-pangea/dnd';
import {act} from 'react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import {FileAPI} from '@/shared/api';
import type * as SharedApiModule from '@/shared/api';
import {trackProductOutcome} from '@/shared/util/growth-analytics';
import {renderHook, waitFor} from '@/shared/util/test-utils';
import {createInitialDraft, DEFAULT_SHIFT_TYPE_COLORS, getScheduleInputDraft, getScheduleMonthKey, MAX_ONBOARDING_TEAMS} from '../draft';
import type {TAssistedOnboarding} from '../intake';
import useOnboardingWardWizard from '../use-onboarding-ward-wizard';

const toastSuccess = vi.fn();
const toastError = vi.fn();
const mockCreateWard = vi.fn();
const mockCreateOnboardingWardDraft = vi.fn();
const mockGetOnboardingWardDraft = vi.fn();
const mockSaveOnboardingWardDraft = vi.fn();
const mockPreviewOnboardingScheduleInput = vi.fn();
const mockCompleteOnboardingWardDraft = vi.fn();
const mockParseOnboardingWardExcel = vi.fn();

vi.mock('@/shared/util/growth-analytics', () => ({trackProductOutcome: vi.fn()}));

vi.mock('react-hot-toast', () => ({
    default: {
        success: (...args: unknown[]) => toastSuccess(...args),
        error: (...args: unknown[]) => toastError(...args),
    },
}));

vi.mock('@/features/register', () => ({
    default: () => ({
        actions: {
            createWard: mockCreateWard,
            createOnboardingWardDraft: mockCreateOnboardingWardDraft,
            getOnboardingWardDraft: mockGetOnboardingWardDraft,
            saveOnboardingWardDraft: mockSaveOnboardingWardDraft,
            previewOnboardingScheduleInput: mockPreviewOnboardingScheduleInput,
            completeOnboardingWardDraft: mockCompleteOnboardingWardDraft,
        },
    }),
}));

vi.mock('@/shared/api', async () => {
    const actual = (await vi.importActual('@/shared/api')) as typeof SharedApiModule;

    return {
        ...actual,
        FileAPI: {
            ...actual.FileAPI,
            parseOnboardingWardExcel: (...args: unknown[]) => mockParseOnboardingWardExcel(...args),
            archiveOnboardingRoster: vi.fn().mockResolvedValue('roster-archive-id'),
            recordBrowserExcelImport: vi.fn().mockResolvedValue(undefined),
        },
    };
});

const uploadFile = async (
    applyUploadedFile: ReturnType<typeof useOnboardingWardWizard>['applyUploadedFile'],
    file: File,
    options?: {targetYear?: number; targetMonth?: number},
) => {
    await act(async () => {
        await applyUploadedFile(file, options);
    });
};
const createScheduleTemplateFile = async (
    rows: string[][] = [
        ['홍길동', 'A팀', 'D', 'E', 'N'],
        ['김철수', 'B팀', 'O', 'D', 'E'],
    ],
) => {
    const Excel = await import('exceljs');
    const workbook = new Excel.Workbook();
    const worksheet = workbook.addWorksheet('근무표');

    worksheet.addRow(['간호사', '팀명', '1', '2', '3']);
    rows.forEach((row) => worksheet.addRow(row));

    const buffer = await workbook.xlsx.writeBuffer();

    return new File([buffer as BlobPart], 'schedule-template.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
};
const draftWardResponse = {
    wardId: 10,
    name: '중환자실',
    hospitalName: '듀팅병원',
    setupStatus: 'SETUP_IN_PROGRESS',
    wardShiftTypes: [],
    shiftTeams: [],
};

describe('useOnboardingWardWizard upload flow', () => {
    beforeEach(() => {
        vi.mocked(trackProductOutcome).mockClear();
        mockCreateWard.mockReset();
        mockCreateOnboardingWardDraft.mockReset();
        mockCompleteOnboardingWardDraft.mockReset();
        mockGetOnboardingWardDraft.mockReset();
        mockSaveOnboardingWardDraft.mockReset();
        mockPreviewOnboardingScheduleInput.mockReset();
        mockGetOnboardingWardDraft.mockResolvedValue(null);
        mockCreateOnboardingWardDraft.mockResolvedValue(draftWardResponse);
        mockSaveOnboardingWardDraft.mockResolvedValue({ward: draftWardResponse, draftPayload: null});
        mockParseOnboardingWardExcel.mockReset();
        toastSuccess.mockReset();
        toastError.mockReset();
        window.history.replaceState(null, '', window.location.pathname);
    });

    it.each(['excel', 'photo'] as const)('keeps the original %s shift abbreviations in an assisted draft', async (format) => {
        const assisted: TAssistedOnboarding = {
            review: {
                name: '3병동',
                hospitalName: '햇살병원',
                nurses: [{name: '김민정', allowed: ['D', 'O']}],
                minimums: {D: 1},
                details: {
                    shifts: [{code: 'D', sourceShortName: '주', name: '주간', start: '07:00', end: '15:00'}],
                    maxConsecutiveWork: null,
                    restAfterNight: null,
                },
                note: null,
                originals: [],
                wardId: null,
            },
            downloadOriginal: vi.fn(),
            complete: vi.fn(),
        };

        mockParseOnboardingWardExcel.mockResolvedValue({
            hospitalName: '파일에서 읽은 병원',
            nurse_candidates: [{raw_name: '김민정', unmapped_assignments: {'1': '밤', '2': '쉼'}}],
        });

        const {result} = renderHook(() => useOnboardingWardWizard({assisted}));

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));

        const day = result.current.draft.shiftTypes.find((shift) => shift.shortName === '주');

        expect(day?.name).toBe('주간');
        expect(result.current.draft.nurses[0]?.possibleShiftTypeIds).toContain(day?.id);

        const file =
            format === 'excel'
                ? await createScheduleTemplateFile([['김민정', '간호사 1팀', '밤', '쉼', '주']])
                : new File(['test'], 'schedule.png', {type: 'image/png'});

        await uploadFile(result.current.applyUploadedFile, file, {targetYear: 2026, targetMonth: 10});

        const schedule = getScheduleInputDraft(result.current.draft);

        expect(schedule.shiftTypes.map((shift) => shift.importedCode ?? shift.shortName)).toEqual(expect.arrayContaining(['밤', '쉼']));
        expect(schedule.hospitalName).toBe('햇살병원');
    });

    it('keeps an existing Japanese hospital name longer than the former 20-character UI limit', async () => {
        const hospitalName = '独立行政法人国立病院機構東京医療センター（本院）';
        const {result} = renderHook(() => useOnboardingWardWizard({initialHospitalName: hospitalName}));

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        expect(result.current.draft.hospitalName).toBe(hospitalName);
    });

    it('restores sparse legacy group numbers together with their schedule references', async () => {
        const saved = createInitialDraft();
        const team = saved.teams[0]!;

        saved.teams = [
            {
                ...team,
                divisions: [
                    {divisionNum: 1, name: '그룹1'},
                    {divisionNum: 6, name: '그룹6'},
                    {divisionNum: 8, name: '夜勤チーム'},
                ],
            },
        ];
        saved.nurses = saved.nurses.slice(0, 2).map((nurse, index) => ({...nurse, teamId: team.id, divisionNum: index ? 8 : 6}));
        saved.scheduleInputs = {
            [team.id]: {
                '2026-11': {
                    year: 2026,
                    month: 11,
                    rows: saved.nurses.map((nurse) => ({
                        id: `row-${nurse.id}`,
                        nurseId: nurse.id,
                        name: nurse.name,
                        divisionNum: nurse.divisionNum,
                        shifts: {'1': 'D'},
                    })),
                },
            },
        };
        mockGetOnboardingWardDraft.mockResolvedValue({ward: draftWardResponse, draftPayload: {flowVersion: 2, draft: saved}});

        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draft.nurses.map((nurse) => nurse.divisionNum)).toEqual([1, 2]));
        expect(result.current.draft.teams[0]!.divisions).toEqual([
            {divisionNum: 1, name: '그룹1'},
            {divisionNum: 2, name: '夜勤チーム'},
        ]);
        expect(result.current.draft.scheduleInputs[team.id]?.['2026-11']?.rows.map((row) => row.divisionNum)).toEqual([1, 2]);
    });

    it('creates a draft ward before moving from identity to upload step', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.updateWardIdentity({hospitalName: '듀팅병원', wardName: '중환자실'});
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        expect(mockCreateOnboardingWardDraft).toHaveBeenCalledWith({
            hospitalName: '듀팅병원',
            name: '중환자실',
            rotationMode: 'THREE',
            draftPayload: expect.objectContaining({
                draft: expect.objectContaining({
                    hospitalName: '듀팅병원',
                    wardName: '중환자실',
                }),
            }),
        });
        expect(result.current.draft.currentStep).toBe(2);
        expect(result.current.draftCreationStatus).toBe('created');
        expect(trackProductOutcome).toHaveBeenCalledExactlyOnceWith('ward_first_save_succeeded');
        await act(async () => {
            await result.current.goNextStep();
        });
        expect(mockSaveOnboardingWardDraft).toHaveBeenCalled();
        expect(trackProductOutcome).toHaveBeenCalledExactlyOnceWith('ward_first_save_succeeded');
    });

    it.each(['rejected request', 'missing ward ID'])('tracks a failed first save and a successful retry for a %s', async (failure) => {
        if (failure === 'rejected request') {
            mockCreateOnboardingWardDraft.mockRejectedValueOnce(new Error('request failed'));
        } else {
            mockCreateOnboardingWardDraft.mockResolvedValueOnce({});
        }

        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => result.current.updateWardIdentity({hospitalName: '듀팅병원', wardName: '중환자실'}));

        await act(async () => {
            await result.current.goNextStep();
        });
        expect(result.current.draft.currentStep).toBe(1);
        expect(trackProductOutcome).toHaveBeenCalledExactlyOnceWith('ward_first_save_failed');

        await act(async () => {
            await result.current.goNextStep();
        });
        expect(result.current.draft.currentStep).toBe(2);
        expect(trackProductOutcome).toHaveBeenNthCalledWith(2, 'ward_first_save_succeeded');
    });

    it('keeps shift type edits when returning to schedule input and saves them in the draft', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => result.current.updateWardIdentity({hospitalName: '듀팅병원', wardName: '중환자실'}));
        await act(async () => {
            await result.current.goNextStep();
        });
        await act(async () => {
            await result.current.goNextStep();
        });
        await act(async () => {
            await result.current.skipOrComplete();
        });
        expect(result.current.draft.currentStep).toBe(4);

        const shiftTypeId = result.current.draft.shiftTypes[0]!.id;

        act(() => result.current.updateShiftType(shiftTypeId, {name: '수정한 낮근무'}));

        const editedDraft = result.current.draft;

        act(() => result.current.goPreviousStep());

        expect(result.current.draft).toEqual({...editedDraft, currentStep: 3});
        await waitFor(() => {
            const saved =
                mockSaveOnboardingWardDraft.mock.calls[mockSaveOnboardingWardDraft.mock.calls.length - 1]?.[1]?.draftPayload?.draft;

            expect(saved?.currentStep).toBe(3);
            expect(saved?.shiftTypes.find((shift: {id: string}) => shift.id === shiftTypeId)?.name).toBe('수정한 낮근무');
        });
    });

    it('keeps hospital ward creation on the scoped actions and pre-fills the hospital name', async () => {
        const scopedCreate = vi.fn().mockResolvedValue(draftWardResponse);
        const scopedRestore = vi.fn().mockResolvedValue(null);
        const actions = {
            createWard: mockCreateWard,
            createOnboardingWardDraft: scopedCreate,
            getOnboardingWardDraft: scopedRestore,
            saveOnboardingWardDraft: mockSaveOnboardingWardDraft,
            previewOnboardingScheduleInput: mockPreviewOnboardingScheduleInput,
            completeOnboardingWardDraft: mockCompleteOnboardingWardDraft,
        };
        const {result} = renderHook(() => useOnboardingWardWizard({actions, initialHospitalName: '듀팅병원'}));

        await waitFor(() => expect(scopedRestore).toHaveBeenCalledOnce());
        act(() => result.current.updateWardIdentity({wardName: '중환자실'}));
        await act(async () => {
            await result.current.goNextStep();
        });

        expect(scopedCreate).toHaveBeenCalledWith(expect.objectContaining({hospitalName: '듀팅병원', name: '중환자실'}));
        expect(mockGetOnboardingWardDraft).not.toHaveBeenCalled();
        expect(mockCreateOnboardingWardDraft).not.toHaveBeenCalled();
    });

    it('protects an existing hospital setup after restore failure until the user retries successfully', async () => {
        const scopedRestore = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValue(null);
        const scopedCreate = vi.fn().mockResolvedValue(draftWardResponse);
        const actions = {
            createWard: mockCreateWard,
            createOnboardingWardDraft: scopedCreate,
            getOnboardingWardDraft: scopedRestore,
            saveOnboardingWardDraft: mockSaveOnboardingWardDraft,
            previewOnboardingScheduleInput: mockPreviewOnboardingScheduleInput,
            completeOnboardingWardDraft: mockCompleteOnboardingWardDraft,
        };
        const {result} = renderHook(() => useOnboardingWardWizard({actions, initialHospitalName: '듀팅병원', requireDraftRestore: true}));

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('error'));
        act(() => result.current.updateWardIdentity({wardName: '중환자실'}));
        await act(async () => {
            await result.current.goNextStep();
        });
        expect(scopedCreate).not.toHaveBeenCalled();
        expect(result.current.draft.currentStep).toBe(1);

        act(() => result.current.retryDraftRestore());
        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        await act(async () => {
            await result.current.goNextStep();
        });
        expect(scopedCreate).toHaveBeenCalledOnce();
        expect(result.current.draft.currentStep).toBe(2);
    });

    it('keeps an explicitly configured OFF code through schedule save without legacy alias preview', async () => {
        const saved = createInitialDraft();

        saved.currentStep = 3;
        saved.wardName = '東病棟';
        saved.hospitalName = 'サンプル病院';
        saved.shiftTypes = saved.shiftTypes.map((type) =>
            type.classification === 'OFF' ? {...type, shortName: 'OFF', mappingStatus: 'CONFIRMED'} : type,
        );
        mockGetOnboardingWardDraft.mockResolvedValue({ward: draftWardResponse, draftPayload: {flowVersion: 2, draft: saved}});

        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));

        const teamId = result.current.activeTeamId;

        act(() =>
            result.current.updateScheduleInput(teamId, {
                year: 2026,
                month: 11,
                rows: [{id: 'explicit-off-row', nurseId: null, name: '佐藤 美咲', shifts: {'1': 'OFF'}}],
            }),
        );
        await act(async () => {
            await result.current.goNextStep();
        });

        expect(mockPreviewOnboardingScheduleInput).not.toHaveBeenCalled();

        const payload = mockSaveOnboardingWardDraft.mock.lastCall?.[1]?.draftPayload.draft;

        expect(payload.nurses[0].initialShifts).toEqual([{date: '2026-11-01', shiftShortName: 'OFF'}]);
        expect(payload.scheduleInputs[teamId]['2026-11'].rows[0].shifts).toEqual({'1': 'OFF'});
        expect(result.current.draft.currentStep).toBe(4);
    });

    it('previews manual schedule input on the server, saves it, and reloads before moving to shift types', async () => {
        let savedDraftPayload: unknown = null;

        mockGetOnboardingWardDraft.mockImplementation(() =>
            Promise.resolve(savedDraftPayload ? {ward: draftWardResponse, draftPayload: savedDraftPayload} : null),
        );
        mockSaveOnboardingWardDraft.mockImplementation((_wardId, draftDTO) => {
            savedDraftPayload = draftDTO.draftPayload;

            return Promise.resolve({ward: draftWardResponse, draftPayload: savedDraftPayload});
        });
        mockPreviewOnboardingScheduleInput.mockResolvedValue({
            targetYear: 2026,
            targetMonth: 5,
            nurses: [
                {
                    name: '김하늘',
                    displayOrder: 1,
                    initialShifts: [
                        {date: '2026-05-01', shiftShortName: 'R'},
                        {date: '2026-05-02', shiftShortName: 'Z'},
                        {date: '2026-05-03', shiftShortName: 'A'},
                        {date: '2026-05-04', shiftShortName: 'Y'},
                        {date: '2026-05-05', shiftShortName: 'O'},
                    ],
                },
            ],
            wardShiftTypes: [
                {name: '데이', shortName: 'D', color: '#4DC2AD', isOff: false, isDefault: true, classification: 'DAY'},
                {name: '이브닝', shortName: 'E', color: '#FF8BA5', isOff: false, isDefault: true, classification: 'EVENING'},
                {name: '나이트', shortName: 'N', color: '#3580FF', isOff: false, isDefault: true, classification: 'NIGHT'},
                {name: '오프', shortName: 'O', color: '#465B7A', isOff: true, isDefault: true, classification: 'OFF'},
                {name: 'R', shortName: 'R', color: '#94A3B8', isOff: false, isDefault: false, classification: 'OTHER_WORK'},
                {name: 'Z', shortName: 'Z', color: '#94A3B8', isOff: false, isDefault: false, classification: 'OTHER_WORK'},
                {name: 'A', shortName: 'A', color: '#94A3B8', isOff: false, isDefault: false, classification: 'OTHER_WORK'},
                {name: 'Y', shortName: 'Y', color: '#94A3B8', isOff: false, isDefault: false, classification: 'OTHER_WORK'},
            ],
            warnings: [],
            unresolvedCodes: [],
        });

        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.updateWardIdentity({hospitalName: '듀팅병원', wardName: '중환자실'});
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        const teamId = result.current.activeTeamId;

        act(() => {
            result.current.updateScheduleInput(teamId, {
                year: 2026,
                month: 5,
                rows: [
                    {
                        id: 'row-1',
                        nurseId: null,
                        name: '김하늘',
                        shifts: {
                            '1': 'R',
                            '2': 'Z',
                            '3': 'A',
                            '4': 'Y',
                            '5': '/',
                        },
                    },
                ],
            });
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        const previewRequest = mockPreviewOnboardingScheduleInput.mock.calls[0]?.[0];
        const savedDraft =
            mockSaveOnboardingWardDraft.mock.calls[mockSaveOnboardingWardDraft.mock.calls.length - 1]?.[1]?.draftPayload?.draft;

        expect(mockPreviewOnboardingScheduleInput).toHaveBeenCalledTimes(1);
        expect(previewRequest).toEqual(
            expect.objectContaining({
                targetYear: 2026,
                targetMonth: 5,
                nurseNameBlock: '김하늘',
            }),
        );
        expect(previewRequest.dutyBlock.split('\t').slice(0, 5)).toEqual(['R', 'Z', 'A', 'Y', '/']);
        expect(mockSaveOnboardingWardDraft).toHaveBeenCalled();
        expect(mockGetOnboardingWardDraft).toHaveBeenCalledTimes(1);
        expect(savedDraft.currentStep).toBe(4);
        expect(result.current.draft.currentStep).toBe(4);
        expect(result.current.draft.shiftTypes.map((shiftType) => shiftType.shortName)).toEqual(['/', 'R', 'Z', 'A', 'Y', 'L']);
        expect(
            result.current.draft.shiftTypes
                .filter((shiftType) => shiftType.classification !== 'ANNUAL_LEAVE')
                .every((shiftType) => shiftType.source === 'schedule-input'),
        ).toBe(true);

        const customShiftColors = result.current.draft.shiftTypes.slice(1).map((shiftType) => shiftType.color);

        expect(customShiftColors).not.toContain('#94A3B8');
        expect(new Set(customShiftColors).size).toBe(customShiftColors.length);

        const previewedNurse = result.current.draft.nurses.find((nurse) => nurse.name === '김하늘');

        expect(previewedNurse?.possibleShiftTypeIds).toEqual(
            expect.arrayContaining(result.current.draft.shiftTypes.map((shiftType) => shiftType.id)),
        );
        expect(previewedNurse?.possibleShiftTypeIds).toHaveLength(result.current.draft.shiftTypes.length);
        expect(previewedNurse?.initialShifts).toEqual([
            {date: '2026-05-01', shiftShortName: 'R'},
            {date: '2026-05-02', shiftShortName: 'Z'},
            {date: '2026-05-03', shiftShortName: 'A'},
            {date: '2026-05-04', shiftShortName: 'Y'},
            {date: '2026-05-05', shiftShortName: '/'},
        ]);
    });

    it('uses only the corrected schedule codes when moving to shift types', async () => {
        let savedDraftPayload: unknown = null;

        mockGetOnboardingWardDraft.mockImplementation(() =>
            Promise.resolve(savedDraftPayload ? {ward: draftWardResponse, draftPayload: savedDraftPayload} : null),
        );
        mockSaveOnboardingWardDraft.mockImplementation((_wardId, draftDTO) => {
            savedDraftPayload = draftDTO.draftPayload;

            return Promise.resolve({ward: draftWardResponse, draftPayload: savedDraftPayload});
        });
        mockPreviewOnboardingScheduleInput.mockImplementation((request) =>
            Promise.resolve({
                targetYear: request.targetYear,
                targetMonth: request.targetMonth,
                nurses: [
                    {
                        name: '김하늘',
                        displayOrder: 1,
                        initialShifts: [{date: '2026-05-01', shiftShortName: 'Y'}],
                    },
                ],
                wardShiftTypes: [
                    {name: '데이', shortName: 'D', color: '#4DC2AD', isOff: false, isDefault: true, classification: 'DAY'},
                    {name: '이브닝', shortName: 'E', color: '#FF8BA5', isOff: false, isDefault: true, classification: 'EVENING'},
                    {name: '나이트', shortName: 'N', color: '#3580FF', isOff: false, isDefault: true, classification: 'NIGHT'},
                    {name: '오프', shortName: 'O', color: '#465B7A', isOff: true, isDefault: true, classification: 'OFF'},
                    {name: 'Y', shortName: 'Y', color: '#94A3B8', isOff: false, isDefault: false, classification: 'OTHER_WORK'},
                ],
                warnings: [],
                unresolvedCodes: [],
            }),
        );

        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.updateWardIdentity({hospitalName: '듀팅병원', wardName: '중환자실'});
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        const teamId = result.current.activeTeamId;

        act(() => {
            result.current.updateScheduleInput(teamId, {
                year: 2026,
                month: 5,
                rows: [{id: 'row-1', nurseId: null, name: '김하늘', shifts: {'1': 'X'}}],
            });
        });

        const rowAfterWrongCode = result.current.draft.scheduleInputs[teamId]?.['2026-05']?.rows[0];

        act(() => {
            result.current.updateScheduleInput(teamId, {
                year: 2026,
                month: 5,
                rows: [{id: 'row-1', nurseId: rowAfterWrongCode?.nurseId ?? null, name: '김하늘', shifts: {'1': 'Y'}}],
            });
        });

        expect(result.current.draft.shiftTypes.some((shiftType) => shiftType.shortName === 'X')).toBe(false);
        expect(result.current.draft.shiftTypes.some((shiftType) => shiftType.shortName === 'Y')).toBe(false);
        expect(getScheduleInputDraft(result.current.draft).shiftTypes.some((shiftType) => shiftType.shortName === 'X')).toBe(false);
        expect(getScheduleInputDraft(result.current.draft).shiftTypes.some((shiftType) => shiftType.shortName === 'Y')).toBe(true);

        await act(async () => {
            await result.current.goNextStep();
        });

        const previewRequest = mockPreviewOnboardingScheduleInput.mock.calls[0]?.[0];

        expect(previewRequest.dutyBlock.split('\t')[0]).toBe('Y');
        expect(result.current.draft.currentStep).toBe(4);
        expect(result.current.draft.shiftTypes.some((shiftType) => shiftType.shortName === 'X')).toBe(false);
        expect(result.current.draft.shiftTypes.some((shiftType) => shiftType.shortName === 'Y')).toBe(true);
        expect(result.current.draft.nurses.find((nurse) => nurse.name === '김하늘')?.initialShifts).toEqual([
            {date: '2026-05-01', shiftShortName: 'Y'},
        ]);
    });

    it('preserves edited shift types when returning from schedule input and entering shift types again', async () => {
        let savedDraftPayload: unknown = null;

        mockGetOnboardingWardDraft.mockImplementation(() =>
            Promise.resolve(savedDraftPayload ? {ward: draftWardResponse, draftPayload: savedDraftPayload} : null),
        );
        mockSaveOnboardingWardDraft.mockImplementation((_wardId, draftDTO) => {
            savedDraftPayload = draftDTO.draftPayload;

            return Promise.resolve({ward: draftWardResponse, draftPayload: savedDraftPayload});
        });
        mockPreviewOnboardingScheduleInput.mockResolvedValue({
            targetYear: 2026,
            targetMonth: 5,
            nurses: [
                {
                    name: '김하늘',
                    displayOrder: 1,
                    initialShifts: [{date: '2026-05-01', shiftShortName: 'R'}],
                },
            ],
            wardShiftTypes: [
                {name: '데이', shortName: 'D', color: '#4DC2AD', isOff: false, isDefault: true, classification: 'DAY'},
                {name: '이브닝', shortName: 'E', color: '#FF8BA5', isOff: false, isDefault: true, classification: 'EVENING'},
                {name: '나이트', shortName: 'N', color: '#3580FF', isOff: false, isDefault: true, classification: 'NIGHT'},
                {name: '오프', shortName: 'O', color: '#465B7A', isOff: true, isDefault: true, classification: 'OFF'},
                {name: 'R', shortName: 'R', color: '#94A3B8', isOff: false, isDefault: false, classification: 'OTHER_WORK'},
            ],
            warnings: [],
            unresolvedCodes: [],
        });

        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.updateWardIdentity({hospitalName: '듀팅병원', wardName: '중환자실'});
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        const teamId = result.current.activeTeamId;

        act(() => {
            result.current.updateScheduleInput(teamId, {
                year: 2026,
                month: 5,
                rows: [
                    {
                        id: 'row-1',
                        nurseId: null,
                        name: '김하늘',
                        shifts: {'1': 'R'},
                    },
                ],
            });
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        const initialShiftTypes = result.current.draft.shiftTypes.map((shiftType) => ({...shiftType}));
        const rShiftType = result.current.draft.shiftTypes.find((shiftType) => shiftType.shortName === 'R');

        act(() => {
            result.current.updateShiftType(rShiftType?.id ?? '', {name: '사용자 수정 근무'});
            result.current.addShiftType();
        });

        expect(result.current.draft.shiftTypes).toHaveLength(initialShiftTypes.length + 1);

        act(() => {
            result.current.goPreviousStep();
        });

        expect(result.current.draft.currentStep).toBe(3);

        await act(async () => {
            await result.current.goNextStep();
        });

        expect(result.current.draft.currentStep).toBe(4);
        expect(result.current.draft.shiftTypes).toHaveLength(initialShiftTypes.length + 1);
        expect(result.current.draft.shiftTypes.find((shiftType) => shiftType.shortName === 'R')?.name).toBe('사용자 수정 근무');
        expect(mockPreviewOnboardingScheduleInput).toHaveBeenCalledTimes(1);
    });

    it('does not leave schedule input when a row has shifts but no nurse name', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.updateWardIdentity({hospitalName: '테스트 병원', wardName: '테스트 병동'});
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        const teamId = result.current.activeTeamId;

        act(() => {
            result.current.updateScheduleInput(teamId, {
                year: 2026,
                month: 5,
                rows: [{id: 'row-1', nurseId: null, name: '', shifts: {'1': 'D'}}],
            });
        });

        mockSaveOnboardingWardDraft.mockClear();
        mockGetOnboardingWardDraft.mockClear();
        mockPreviewOnboardingScheduleInput.mockClear();

        await act(async () => {
            await result.current.goNextStep();
        });

        expect(result.current.canGoNext).toBe(false);
        expect(result.current.currentStepValidation.issues).toEqual([
            {code: 'schedule-row-missing-nurse-name', step: 3, targetId: 'row-1'},
        ]);
        expect(result.current.draft.currentStep).toBe(3);
        expect(mockPreviewOnboardingScheduleInput).not.toHaveBeenCalled();
        expect(mockSaveOnboardingWardDraft).not.toHaveBeenCalled();
        expect(mockGetOnboardingWardDraft).not.toHaveBeenCalled();
    });

    it('previews and persists every schedule month for a team', async () => {
        let savedDraftPayload: unknown = null;

        mockGetOnboardingWardDraft.mockImplementation(() =>
            Promise.resolve(savedDraftPayload ? {ward: draftWardResponse, draftPayload: savedDraftPayload} : null),
        );
        mockSaveOnboardingWardDraft.mockImplementation((_wardId, draftDTO) => {
            savedDraftPayload = draftDTO.draftPayload;

            return Promise.resolve({ward: draftWardResponse, draftPayload: savedDraftPayload});
        });
        mockPreviewOnboardingScheduleInput.mockImplementation((request) =>
            Promise.resolve({
                targetYear: request.targetYear,
                targetMonth: request.targetMonth,
                nurses: [
                    {
                        name: '김하늘',
                        displayOrder: 1,
                        initialShifts: [
                            {
                                date: `${request.targetYear}-${String(request.targetMonth).padStart(2, '0')}-01`,
                                shiftShortName: request.targetMonth === 5 ? 'D' : 'E',
                            },
                        ],
                    },
                ],
                wardShiftTypes: [
                    {name: '데이', shortName: 'D', color: '#4DC2AD', isOff: false, isDefault: true, classification: 'DAY'},
                    {name: '이브닝', shortName: 'E', color: '#FF8BA5', isOff: false, isDefault: true, classification: 'EVENING'},
                    {name: '나이트', shortName: 'N', color: '#3580FF', isOff: false, isDefault: true, classification: 'NIGHT'},
                    {name: '오프', shortName: 'O', color: '#465B7A', isOff: true, isDefault: true, classification: 'OFF'},
                ],
                warnings: [],
                unresolvedCodes: [],
            }),
        );

        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.updateWardIdentity({hospitalName: '듀팅병원', wardName: '중환자실'});
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        const teamId = result.current.activeTeamId;

        act(() => {
            result.current.updateScheduleInput(teamId, {
                year: 2026,
                month: 5,
                rows: [{id: 'may-row', nurseId: null, name: '김하늘', shifts: {'1': 'D'}}],
            });
            result.current.updateScheduleInput(teamId, {
                year: 2026,
                month: 6,
                rows: [{id: 'june-row', nurseId: null, name: '김하늘', shifts: {'1': 'E'}}],
            });
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        expect(mockPreviewOnboardingScheduleInput).toHaveBeenCalledTimes(2);
        expect(mockPreviewOnboardingScheduleInput.mock.calls.map(([request]) => request.targetMonth)).toEqual([5, 6]);
        expect(result.current.draft.scheduleInputs[teamId]?.['2026-05']).toBeDefined();
        expect(result.current.draft.scheduleInputs[teamId]?.['2026-06']).toBeDefined();
        expect(result.current.draft.nurses.find((nurse) => nurse.name === '김하늘')?.initialShifts).toEqual([
            {date: '2026-05-01', shiftShortName: 'D'},
            {date: '2026-06-01', shiftShortName: 'E'},
        ]);
    });

    it('returns to the rejected shift step, retains entered nurses, and replaces the existing API toast', async () => {
        await i18n.changeLanguage('ja');

        try {
            const saved = {...createInitialDraft(), currentStep: 5 as const, hospitalName: '病院', wardName: '第１病棟'};

            mockGetOnboardingWardDraft.mockResolvedValueOnce({
                ward: draftWardResponse,
                draftPayload: {flowVersion: 2, draft: saved, selectedTeamId: saved.teams[0]!.id, sortMode: 'manual'},
            });
            mockCompleteOnboardingWardDraft.mockRejectedValueOnce({
                toastId: 'original-api-toast',
                responseBody: {code: 'INVALID_TYPE_VALUE', errors: [{field: 'wardShiftTypes[0].name', messageKey: 'Size'}]},
            });

            const {result} = renderHook(() => useOnboardingWardWizard());

            await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));

            const nurses = result.current.draft.nurses;

            await act(async () => {
                await result.current.complete();
            });

            expect(mockCompleteOnboardingWardDraft).toHaveBeenCalledOnce();
            expect(result.current.submissionStatus).toBe('error');
            expect(result.current.draft.currentStep).toBe(4);
            expect(result.current.draft.nurses).toEqual(nurses);
            expect(toastError).toHaveBeenCalledWith(expect.stringContaining('12'), {id: 'original-api-toast'});
            expect(toastSuccess).not.toHaveBeenCalled();
        } finally {
            await act(async () => {
                await i18n.changeLanguage('ko');
            });
        }
    });

    it('retains partial measurement coverage when an old draft is restored, edited and submitted', async () => {
        const savedDraft = {
            ...createInitialDraft(),
            onboardingSignals: undefined,
            currentStep: 5 as const,
            hospitalName: '듀팅병원',
            wardName: '내과',
        };

        mockGetOnboardingWardDraft.mockResolvedValueOnce({
            ward: draftWardResponse,
            draftPayload: {flowVersion: 2, draft: savedDraft, draftWardId: 10, selectedTeamId: savedDraft.teams[0].id, sortMode: 'manual'},
        });
        mockCompleteOnboardingWardDraft.mockResolvedValueOnce(draftWardResponse);

        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draft.currentStep).toBe(5));
        expect(result.current.draft.onboardingSignals).toBeUndefined();
        act(() => {
            const nurse = result.current.draft.nurses[0];

            result.current.updateNurse(nurse.id, {possibleShiftTypeIds: nurse.possibleShiftTypeIds.slice(0, 1)});
        });
        await act(async () => {
            await result.current.complete();
        });
        expect(mockCompleteOnboardingWardDraft).toHaveBeenCalledWith(
            10,
            expect.objectContaining({
                onboardingSignals: expect.objectContaining({coverageComplete: false, possibleShiftsEdited: true}),
            }),
            {navigateOnLinked: false},
        );
    });

    it('restores the current ward draft from the server when mounting the wizard', async () => {
        const savedDraft = {
            ...createInitialDraft(),
            currentStep: 2 as const,
            hospitalName: '듀팅병원',
            wardName: '중환자실',
        };

        mockGetOnboardingWardDraft.mockResolvedValueOnce({
            ward: draftWardResponse,
            draftPayload: {
                draft: savedDraft,
                draftWardId: 10,
                selectedTeamId: savedDraft.teams[0]?.id ?? '',
                sortMode: 'manual',
            },
        });

        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draft.currentStep).toBe(3));

        expect(result.current.draft.hospitalName).toBe('듀팅병원');
        expect(result.current.draft.wardName).toBe('중환자실');
        expect(result.current.draftCreationStatus).toBe('created');
    });

    it('restores legacy drafts with a collision-free annual leave without changing existing assignments', async () => {
        const initial = createInitialDraft();
        const savedDraft = {
            ...initial,
            currentStep: 4 as const,
            hospitalName: 'Hospital',
            shiftTypes: initial.shiftTypes.filter((shift) => shift.classification !== 'ANNUAL_LEAVE'),
        };

        savedDraft.shiftTypes.push({
            ...savedDraft.shiftTypes[0]!,
            id: 'custom-a',
            name: 'Custom',
            shortName: 'A',
            classification: 'OTHER_WORK',
            rotationSystem: 'NONE',
            autoSeeded: false,
        });
        savedDraft.nurses[0]!.initialShifts = [{date: '2026-10-01', shiftShortName: 'A'}];
        mockGetOnboardingWardDraft.mockResolvedValueOnce({
            ward: draftWardResponse,
            draftPayload: {
                flowVersion: 2,
                draft: savedDraft,
                draftWardId: 10,
                selectedTeamId: savedDraft.teams[0]!.id,
                sortMode: 'manual',
            },
        });

        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draft.currentStep).toBe(4));
        expect(result.current.draft.shiftTypes.find((shift) => shift.classification === 'ANNUAL_LEAVE')?.shortName).toBe('L');
        expect(result.current.draft.nurses[0]!.initialShifts).toEqual([{date: '2026-10-01', shiftShortName: 'A'}]);
        expect(result.current.draft.shiftTypes.find((shift) => shift.id === 'custom-a')?.classification).toBe('OTHER_WORK');
    });

    it('starts from identity when entering create flow with reset state even if a later draft exists', async () => {
        const savedDraft = {
            ...createInitialDraft(),
            currentStep: 2 as const,
            hospitalName: 'Hospital',
            wardName: 'Ward',
        };

        window.history.replaceState({usr: {resetOnboardingWardCreateStep: true}}, '', window.location.pathname);
        mockGetOnboardingWardDraft.mockResolvedValueOnce({
            ward: draftWardResponse,
            draftPayload: {
                draft: savedDraft,
                draftWardId: 10,
                selectedTeamId: savedDraft.teams[1]?.id ?? '',
                sortMode: 'manual',
            },
        });

        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draftCreationStatus).toBe('created'));

        expect(result.current.draft.currentStep).toBe(1);
        expect(result.current.draft.hospitalName).toBe('Hospital');
        expect(result.current.draft.wardName).toBe('Ward');
        expect(result.current.activeTeamId).toBe(savedDraft.teams[1]?.id);
    });

    it('saves changed identity and rotation mode to the existing server draft', async () => {
        const savedDraft = {
            ...createInitialDraft(),
            hospitalName: '듀팅병원',
            wardName: '중환자실',
        };

        mockGetOnboardingWardDraft.mockResolvedValueOnce({
            ward: draftWardResponse,
            draftPayload: {
                draft: savedDraft,
                draftWardId: 10,
                selectedTeamId: savedDraft.teams[0]?.id ?? '',
                sortMode: 'manual',
            },
        });

        const {result, unmount} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draftCreationStatus).toBe('created'));

        act(() => {
            result.current.updateWardIdentity({wardName: '응급실'});
            result.current.updateRotationMode('TWO');
        });

        await waitFor(() =>
            expect(mockSaveOnboardingWardDraft).toHaveBeenCalledWith(
                10,
                expect.objectContaining({
                    name: '응급실',
                    hospitalName: '듀팅병원',
                    rotationMode: 'TWO',
                    draftPayload: expect.objectContaining({
                        draft: expect.objectContaining({
                            wardName: '응급실',
                            rotationMode: 'TWO',
                        }),
                    }),
                }),
            ),
        );

        unmount();
    });

    it('stores parsed draft data and success feedback when the upload succeeds without warnings', async () => {
        mockParseOnboardingWardExcel.mockResolvedValue({
            wardName: '중환자실',
            hospitalName: '듀팅병원',
            shiftTypes: [
                {name: '데이', shortName: 'D'},
                {name: '오프', shortName: 'O', isOff: true},
            ],
            teams: [{name: 'A팀'}],
            nurses: [
                {
                    name: '신규 간호사',
                    teamName: 'A팀',
                    possibleShiftShortNames: ['D'],
                    employmentDate: '2025-01-01',
                    assignments: {'2025-03-01': 'D'},
                },
            ],
            constraint_candidates: [
                {
                    key: 'required_staff',
                    template_code: 'MIN_STAFF_BY_SHIFT',
                    params: {staffing: [{shift: 'D', count: 2}]},
                    severity_recommendation: 'HARD_AFTER_CONFIRM',
                    confidence: 0.9,
                    evidence_summary: 'D 근무 최소 2명을 관찰했어요.',
                },
            ],
        });

        const {result} = renderHook(() => useOnboardingWardWizard());

        await uploadFile(result.current.applyUploadedFile, new File(['mock'], 'march-duty.xlsx', {type: 'application/vnd.ms-excel'}));

        expect(result.current.uploadStatus).toBe('success');
        expect(result.current.uploadError).toBeNull();
        expect(result.current.uploadWarnings).toEqual([]);
        expect(result.current.draft.uploadedFileName).toBe('march-duty.xlsx');
        expect(result.current.draft.wardName).toBe('중환자실');
        expect(result.current.draft.hospitalName).toBe('듀팅병원');
        expect(getScheduleInputDraft(result.current.draft).shiftTypes.map((shiftType) => shiftType.shortName)).toEqual(['D', 'O', 'A']);
        expect(getScheduleInputDraft(result.current.draft).shiftTypes.map((shiftType) => shiftType.name)).toEqual(['데이', '오프', '연차']);
        expect(getScheduleInputDraft(result.current.draft).shiftTypes.map((shiftType) => shiftType.color)).toEqual([
            DEFAULT_SHIFT_TYPE_COLORS[0],
            DEFAULT_SHIFT_TYPE_COLORS[3],
            DEFAULT_SHIFT_TYPE_COLORS[8],
        ]);
        expect(result.current.draft.teams.map((team) => team.name)).toEqual(['A팀']);
        expect(result.current.draft.nurses.map((nurse) => nurse.name)).toEqual(['신규 간호사']);
        expect(result.current.draft.nurses[0]?.initialShifts).toEqual([{date: '2025-03-01', shiftShortName: 'D'}]);
        expect(result.current.draft.constraintCandidates).toHaveLength(1);
        expect(result.current.draft.constraintCandidates[0]).toMatchObject({
            templateCode: 'MIN_STAFF_BY_SHIFT',
            // HARD_AFTER_CONFIRM 은 확인 전까지 SOFT 다.
            severity: 'SOFT',
            severityRecommendation: 'HARD_AFTER_CONFIRM',
            selected: true,
        });
        expect(toastSuccess).toHaveBeenCalledWith('근무표 파일을 반영했어요.');
        expect(toastError).not.toHaveBeenCalled();
    });

    it('prefills readable image cells in the selected month and leaves unreadable cells empty', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const file = new File(['mock image'], 'roster.PNG', {type: 'image/png'});

        mockParseOnboardingWardExcel.mockResolvedValue({
            nurses: [{name: '홍길동', assignments: {'2026-11-01': 'D', '2026-11-04': 'N'}}],
            quality_report: {warnings: ['Review the image result']},
        });

        await uploadFile(result.current.applyUploadedFile, file, {targetYear: 2026, targetMonth: 11});

        expect(mockParseOnboardingWardExcel).toHaveBeenCalledWith(file, {targetYear: 2026, targetMonth: 11}, 'roster-archive-id');

        const team = result.current.draft.teams[0];
        const roster = result.current.draft.scheduleInputs[team.id]?.[getScheduleMonthKey(2026, 11)];

        expect(roster?.rows[0]).toMatchObject({name: '홍길동', shifts: {'1': 'D', '4': 'N'}});
        expect(result.current.uploadStatus).toBe('warning');
    });

    const november = {targetYear: 2026, targetMonth: 11};
    const photo = (name: string) => new File(['photo'], name, {type: 'image/png'});
    const nurse = (name: string, assignments: Record<string, string>, teamName?: string) => ({name, assignments, teamName});

    it('initializes from the first readable November photo and retries only the failed pages', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const files = [photo('timeout.png'), photo('november.png'), photo('wrong-month.png')];
        const rows = () => {
            const {draft} = result.current;

            return draft.scheduleInputs[draft.teams[0]!.id]?.['2026-11']?.rows;
        };

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel
            .mockRejectedValueOnce(Object.assign(new Error('timeout'), {serverCode: 'ONBOARDING_IMAGE_TIMEOUT'}))
            .mockResolvedValueOnce({nurses: [nurse('미나', {'2026-11-05': 'D', '2026-12-01': 'E'})]})
            .mockResolvedValueOnce({nurses: [nurse('다른 달', {'2026-12-03': 'N'})]});

        await act(async () => {
            expect(await result.current.applyUploadedFiles(files, november, true)).toBe(false);
        });

        expect(result.current.photoBatch).toMatchObject({
            current: 3,
            total: 3,
            applied: 1,
            failures: [{fileName: 'timeout.png'}, {fileName: 'wrong-month.png'}],
        });
        expect(rows()).toMatchObject([{name: '미나', shifts: {'5': 'D'}}]);
        expect(Object.keys(result.current.draft.scheduleInputs[result.current.draft.teams[0]!.id]!)).toEqual(['2026-11']);

        mockParseOnboardingWardExcel
            .mockResolvedValueOnce({nurses: [nurse('미나', {'2026-11-06': 'N'})]})
            .mockResolvedValueOnce({nurses: [nurse('유미', {'2026-11-07': 'E'})]});
        await act(async () => {
            expect(await result.current.retryPhotoBatch()).toBe(true);
        });

        expect(mockParseOnboardingWardExcel.mock.calls.map(([file]) => file.name)).toEqual([
            'timeout.png',
            'november.png',
            'wrong-month.png',
            'timeout.png',
            'wrong-month.png',
        ]);
        expect(rows()).toMatchObject([
            {name: '미나', shifts: {'5': 'D', '6': 'N'}},
            {name: '유미', shifts: {'7': 'E'}},
        ]);
        expect(result.current.photoBatch).toBeNull();
    });

    it('keeps the original total after repeated retries and adds a distinct named team only when the rows are unambiguous', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel
            .mockResolvedValueOnce({nurses: [nurse('미나', {'2026-11-01': 'D'}, 'A')]})
            .mockRejectedValueOnce(new Error('timeout'))
            .mockResolvedValueOnce({nurses: [nurse('유미', {'2026-11-01': 'N'}, 'B')]})
            .mockResolvedValueOnce({nurses: [nurse('유미', {'2026-11-02': 'D'}, 'C')]});

        await act(async () => {
            expect(await result.current.applyUploadedFiles([photo('A.png'), photo('later.png'), photo('B.png')], november)).toBe(false);
        });
        await act(async () => {
            expect(await result.current.retryPhotoBatch()).toBe(false);
        });

        expect(result.current.photoBatch).toMatchObject({current: 3, total: 3, applied: 2, failures: [{fileName: 'later.png'}]});
        expect(result.current.draft.teams.map((team) => team.name)).toEqual(['A', 'B']);

        const team = result.current.draft.teams[1]!;

        expect(result.current.draft.scheduleInputs[team.id]?.['2026-11']?.rows).toMatchObject([{name: '유미', shifts: {'1': 'N'}}]);
    });

    it('preserves earlier assignments, divisions and eligibility when a later team introduces the first raw symbol', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel.mockResolvedValueOnce({nurses: [nurse('미나', {'2026-11-01': 'D'}, '1팀')]}).mockResolvedValueOnce({
            teams: [{name: '2팀', divisions: [{divisionNum: 1, name: '외래'}]}],
            nurses: [{...nurse('유미', {'2026-11-02': 'N'}, '2팀'), memo: '메모', unmapped_assignments: {'2026-11-03': '◎'}}],
        });

        await act(async () => {
            expect(await result.current.applyUploadedFiles([photo('1.png'), photo('2.png')], november)).toBe(true);
        });

        const {draft} = result.current;
        const original = draft.nurses.find((nurse) => nurse.name === '미나')!;
        const added = draft.nurses.find((nurse) => nurse.name === '유미')!;
        const types = getScheduleInputDraft(draft).shiftTypes;
        const possible = (ids: string[]) => ids.map((id) => types.find((type) => type.id === id)?.shortName);

        expect(draft.teams[1]?.divisions).toEqual([{divisionNum: 1, name: '외래'}]);
        expect(added.memo).toBe('메모');
        expect(added.teamId).toBe(draft.teams[1]?.id);
        expect(original.initialShifts).toEqual([{date: '2026-11-01', shiftShortName: 'D'}]);
        expect(added.initialShifts).toEqual([
            {date: '2026-11-02', shiftShortName: 'N'},
            {date: '2026-11-03', shiftShortName: '◎'},
        ]);
        expect(possible(original.possibleShiftTypeIds)).toContain('D');
        expect(possible(added.possibleShiftTypeIds)).toEqual(expect.arrayContaining(['N', '◎']));
        expect(possible(added.possibleShiftTypeIds)).not.toContain(undefined);
        expect(draft.scheduleInputState?.replaceOnEntry).toBe(true);
    });

    it('rejects an over-limit first page without importing any of its teams', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel
            .mockResolvedValueOnce({
                nurses: Array.from({length: MAX_ONBOARDING_TEAMS + 1}, (_, index) => nurse('미나', {'2026-11-01': 'D'}, String(index))),
            })
            .mockResolvedValueOnce({nurses: [nurse('유미', {'2026-11-02': 'N'}, 'B')]});

        await act(async () => {
            expect(await result.current.applyUploadedFiles([photo('many.png'), photo('B.png')], november)).toBe(false);
        });

        expect(result.current.draft.teams.map((team) => team.name)).toEqual(['B']);
        expect(result.current.photoBatch?.failures).toMatchObject([
            {fileName: 'many.png', message: i18n.t('page.onboardingWardCreate.toast.maxTeams', {count: MAX_ONBOARDING_TEAMS})},
        ]);
    });

    it('leaves the draft intact on total failure and rejects mixed file selections before uploading', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const files = [photo('1.png'), photo('2.png')];

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));

        const original = result.current.draft;

        mockParseOnboardingWardExcel.mockRejectedValue(new Error('timeout'));
        await act(async () => {
            expect(await result.current.applyUploadedFiles(files, november, true)).toBe(false);
        });

        expect(result.current.draft).toEqual(original);
        expect(result.current.photoBatch).toMatchObject({applied: 0, failures: [{fileName: '1.png'}, {fileName: '2.png'}]});
        await act(async () => {
            expect(await result.current.applyUploadedFiles([...files, new File(['xlsx'], 'excel.xlsx')], november)).toBe(false);
        });

        expect(mockParseOnboardingWardExcel).toHaveBeenCalledTimes(2);
        expect(result.current.draft).toEqual(original);
        expect(result.current.photoBatch).toBeNull();
        expect(result.current.uploadStatus).toBe('error');
    });

    it('retries an entirely failed batch and appends both photos to the selected existing team', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel.mockResolvedValueOnce({
            nurses: [nurse('미나', {'2026-11-01': 'D'}, 'A'), nurse('유미', {'2026-11-01': 'N'}, 'B')],
        });
        await uploadFile(result.current.applyUploadedFile, photo('initial.png'), november);

        const original = result.current.draft;
        const team = original.teams.find((team) => team.name === 'B')!;

        mockParseOnboardingWardExcel
            .mockRejectedValueOnce(new Error('timeout'))
            .mockRejectedValueOnce(new Error('timeout'))
            .mockResolvedValueOnce({nurses: [nurse('유미', {'2026-11-02': 'N'})]})
            .mockResolvedValueOnce({nurses: [nurse('사라', {'2026-11-02': 'D'})]});
        await act(async () => {
            expect(await result.current.applyUploadedFiles([photo('1.png'), photo('2.png')], november, false, team.id)).toBe(false);
        });

        expect(result.current.draft).toEqual(original);
        await act(async () => {
            expect(await result.current.retryPhotoBatch()).toBe(true);
        });

        expect(result.current.draft.scheduleInputs[original.teams[0]!.id]).toEqual(original.scheduleInputs[original.teams[0]!.id]);
        expect(result.current.draft.scheduleInputs[team.id]?.['2026-11']?.rows).toMatchObject([
            {name: '유미', shifts: {'1': 'N', '2': 'N'}},
            {name: '사라', shifts: {'2': 'D'}},
        ]);
    });

    it('routes named teams independently and keeps a cancelled conflict available without re-reading its photo', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const files = [photo('teams.png'), photo('B.png'), photo('ambiguous.png')];
        const roster = (teamName: string) => {
            const {draft} = result.current;

            return draft.scheduleInputs[draft.teams.find((team) => team.name === teamName)!.id]?.['2026-11']?.rows;
        };

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel
            .mockResolvedValueOnce({nurses: [nurse('미나', {'2026-11-01': 'D'}, 'A'), nurse('유미', {'2026-11-01': 'D'}, 'B')]})
            .mockResolvedValueOnce({nurses: [nurse('유미', {'2026-11-01': 'N', '2026-11-02': 'D'}, 'B')]})
            .mockResolvedValueOnce({nurses: [nurse('신규', {'2026-11-02': 'E'})]});

        let upload!: Promise<boolean>;

        act(() => {
            upload = result.current.applyUploadedFiles(files, november);
        });
        await waitFor(() =>
            expect(result.current.pendingPhotoAppend?.conflicts).toMatchObject([{name: '유미', day: 1, existing: 'D', incoming: 'N'}]),
        );
        expect(result.current.pendingPhotoAppend?.input.month).toBe(11);
        await act(async () => {
            result.current.cancelPhotoAppend();
            expect(await upload).toBe(false);
        });

        expect(roster('B')).toMatchObject([{name: '유미', shifts: {'1': 'D'}}]);
        expect(result.current.photoBatch).toMatchObject({applied: 1, failures: [{fileName: 'B.png'}, {fileName: 'ambiguous.png'}]});

        mockParseOnboardingWardExcel.mockResolvedValueOnce({nurses: [nurse('신규', {'2026-11-02': 'E'}, 'A')]});
        act(() => {
            upload = result.current.retryPhotoBatch();
        });
        await waitFor(() => expect(result.current.pendingPhotoAppend).toBeTruthy());
        await act(async () => {
            result.current.resolvePhotoAppend(false);
            expect(await upload).toBe(true);
        });

        expect(mockParseOnboardingWardExcel).toHaveBeenCalledTimes(4);
        expect(roster('A')).toMatchObject([
            {name: '미나', shifts: {'1': 'D'}},
            {name: '신규', shifts: {'2': 'E'}},
        ]);
        expect(roster('B')).toMatchObject([{name: '유미', shifts: {'1': 'D', '2': 'D'}}]);
    });

    it('releases a conflict and abandons the remaining pages when its batch is dismissed', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel
            .mockResolvedValueOnce({nurses: [nurse('미나', {'2026-11-01': 'D'})]})
            .mockResolvedValueOnce({nurses: [nurse('미나', {'2026-11-01': 'N'})]});

        let upload!: Promise<boolean>;

        act(() => {
            upload = result.current.applyUploadedFiles([photo('1.png'), photo('2.png'), photo('3.png')], november);
        });
        await waitFor(() => expect(result.current.pendingPhotoAppend).toBeTruthy());

        const before = result.current.draft;

        await act(async () => {
            result.current.clearUploadFeedback();
            expect(await upload).toBe(false);
        });

        expect(result.current.draft).toEqual(before);
        expect(result.current.pendingPhotoAppend).toBeNull();
        expect(result.current.photoBatch).toBeNull();
        expect(mockParseOnboardingWardExcel).toHaveBeenCalledTimes(2);
    });

    it.each([13, 68])('sends a readable JPEG with the selected month for a %i MiB photo', async (size) => {
        const file = new File([new Uint8Array(1)], 'large.png', {type: 'image/png'});

        Object.defineProperty(file, 'size', {value: size * 1024 * 1024});

        const jpeg = new Blob(['compressed'], {type: 'image/jpeg'});
        const close = vi.fn();
        const bitmap = {width: 4000, height: 3000, close};
        const createBitmap = vi.fn().mockResolvedValue(bitmap);
        const drawImage = vi.fn();
        const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({fillRect: vi.fn(), drawImage} as never);
        const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(jpeg));

        vi.stubGlobal('createImageBitmap', createBitmap);

        try {
            mockParseOnboardingWardExcel.mockResolvedValue({
                nurses: [{name: '홍길동', assignments: {'2026-11-01': 'D'}}],
            });

            const {result} = renderHook(() => useOnboardingWardWizard());
            const options = {targetYear: 2026, targetMonth: 11};

            await uploadFile(result.current.applyUploadedFile, file, options);

            expect(createBitmap).toHaveBeenCalledWith(file);
            expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 2048, 1536);
            expect(close).toHaveBeenCalledOnce();

            const [upload, period] = mockParseOnboardingWardExcel.mock.calls[0];

            const archiveCalls = vi.mocked(FileAPI.archiveOnboardingRoster).mock.calls;
            expect(archiveCalls[archiveCalls.length - 1]?.[0]).toBe(size > 50 ? upload : file);
            expect(upload).toMatchObject({name: 'large.jpg', type: 'image/jpeg', size: jpeg.size});
            expect(period).toEqual(options);
            expect(result.current.uploadStatus).toBe('success');
        } finally {
            vi.unstubAllGlobals();
            getContext.mockRestore();
            encode.mockRestore();
        }
    });

    it('passes target month options to onboarding upload parsing', async () => {
        mockParseOnboardingWardExcel.mockResolvedValue({
            nurse_candidates: [],
            shift_type_candidates: [],
            constraint_candidates: [],
        });

        const {result} = renderHook(() => useOnboardingWardWizard());
        const file = new File(['mock'], 'no-month-duty.xls', {type: 'application/vnd.ms-excel'});

        await uploadFile(result.current.applyUploadedFile, file, {targetYear: 2026, targetMonth: 6});

        expect(mockParseOnboardingWardExcel).toHaveBeenCalledWith(file, {targetYear: 2026, targetMonth: 6}, 'roster-archive-id');
    });

    it('fills teams, nurses, and schedule cells from the uploaded schedule template', async () => {
        mockParseOnboardingWardExcel.mockResolvedValue({
            nurse_candidates: [],
            shift_type_candidates: [],
            constraint_candidates: [],
        });

        const {result} = renderHook(() => useOnboardingWardWizard());
        const file = await createScheduleTemplateFile();
        const monthKey = getScheduleMonthKey(2026, 6);

        await uploadFile(result.current.applyUploadedFile, file, {targetYear: 2026, targetMonth: 6});

        expect(result.current.draft.onboardingSignals).toMatchObject({excelImported: true, shiftTypesEdited: false});
        expect(result.current.draft.uploadedFileName).toBe('schedule-template.xlsx');
        expect(result.current.draft.teams.map((team) => team.name)).toEqual(['A팀', 'B팀']);
        expect(result.current.draft.nurses.map((nurse) => nurse.name)).toEqual(['홍길동', '김철수']);

        const [firstTeam, secondTeam] = result.current.draft.teams;

        expect(result.current.activeTeamId).toBe(firstTeam?.id);
        expect(firstTeam ? result.current.draft.scheduleInputs[firstTeam.id]?.[monthKey]?.rows[0] : undefined).toMatchObject({
            name: '홍길동',
            shifts: {
                '1': 'D',
                '2': 'E',
                '3': 'N',
            },
        });
        expect(secondTeam ? result.current.draft.scheduleInputs[secondTeam.id]?.[monthKey]?.rows[0] : undefined).toMatchObject({
            name: '김철수',
            shifts: {
                '1': 'O',
                '2': 'D',
                '3': 'E',
            },
        });
    });

    it('applies the local schedule immediately without waiting for server analysis', async () => {
        mockParseOnboardingWardExcel.mockRejectedValue(new Error('분석 서버에서 파일을 읽지 못했어요.'));

        const {result} = renderHook(() => useOnboardingWardWizard());
        const file = await createScheduleTemplateFile();
        const monthKey = getScheduleMonthKey(2026, 6);

        await uploadFile(result.current.applyUploadedFile, file, {targetYear: 2026, targetMonth: 6});

        expect(result.current.uploadStatus).toBe('success');
        expect(result.current.uploadError).toBeNull();
        expect(mockParseOnboardingWardExcel).not.toHaveBeenCalled();
        expect(result.current.draft.uploadedFileName).toBe('schedule-template.xlsx');
        expect(result.current.draft.teams.map((team) => team.name)).toEqual(['A팀', 'B팀']);
        expect(result.current.draft.nurses.map((nurse) => nurse.name)).toEqual(['홍길동', '김철수']);
        expect(result.current.draft.scheduleInputs[result.current.draft.teams[0]!.id]?.[monthKey]?.rows[0]).toMatchObject({
            name: '홍길동',
            shifts: {'1': 'D', '2': 'E', '3': 'N'},
        });
        expect(toastSuccess).toHaveBeenCalledWith('근무표 파일을 반영했어요.');
        expect(toastError).not.toHaveBeenCalled();
    });

    it('keeps one team and turns file groups into divisions for a hospital roster file', async () => {
        // 병원 원본 근무표는 서식 좌표(A=이름, B=팀)와 어긋나 클라이언트 파서가 읽지 못한다.
        // 그때 서버 분석 결과로 팀·간호사·근무표 칸을 모두 채워야 한다.
        const Excel = await import('exceljs');
        const workbook = new Excel.Workbook();
        const worksheet = workbook.addWorksheet('간호팀');

        worksheet.addRow(['', '2026년 06월 근무 일정표-3병동']);
        worksheet.addRow(['', '구분', '일자', 1, 2, 3]);
        worksheet.addRow(['', 'RN', '김간호', 'D', 'E', 'N']);

        const file = new File([(await workbook.xlsx.writeBuffer()) as BlobPart], '3병동 근무표.xlsx', {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });

        mockParseOnboardingWardExcel.mockResolvedValue({
            teams: [
                {
                    name: '',
                    divisions: [
                        {divisionNum: 1, name: 'RN'},
                        {divisionNum: 2, name: 'N-RN'},
                    ],
                },
            ],
            nurses: [
                {name: '김간호', divisionNum: 1, possibleShiftShortNames: ['D', 'E'], assignments: {'1': 'D', '2': 'E', '3': 'N'}},
                {name: '박간호', divisionNum: 2, possibleShiftShortNames: ['N'], assignments: {'1': 'N', '2': 'O'}},
            ],
        });

        const {result} = renderHook(() => useOnboardingWardWizard());
        const monthKey = getScheduleMonthKey(2026, 6);

        await uploadFile(result.current.applyUploadedFile, file, {targetYear: 2026, targetMonth: 6});

        expect(mockParseOnboardingWardExcel).toHaveBeenCalled();
        // 근무표 한 장은 근무팀 하나다. 조는 팀을 쪼개지 않고 그룹 구분선으로 들어간다.
        expect(result.current.draft.teams).toHaveLength(1);
        expect(result.current.draft.teams[0]?.divisions?.map((division) => division.name)).toEqual(['RN', 'N-RN']);
        expect(result.current.draft.nurses.map((nurse) => [nurse.name, nurse.divisionNum])).toEqual([
            ['김간호', 1],
            ['박간호', 2],
        ]);
        expect(new Set(result.current.draft.nurses.map((nurse) => nurse.teamId)).size).toBe(1);
        expect(result.current.draft.scheduleInputs[result.current.draft.teams[0]!.id]?.[monthKey]?.rows[0]).toMatchObject({
            name: '김간호',
            divisionNum: 1,
            shifts: {'1': 'D', '2': 'E', '3': 'N'},
        });

        const shortNameById = new Map(
            getScheduleInputDraft(result.current.draft).shiftTypes.map((shiftType) => [shiftType.id, shiftType.shortName]),
        );
        const nightNurse = result.current.draft.nurses.find((nurse) => nurse.name === '박간호');

        // 나이트 전담에게 D/E 까지 열어두면 첫 자동생성부터 병동 운영과 어긋난다.
        expect(nightNurse?.possibleShiftTypeIds.map((id) => shortNameById.get(id))).toEqual(['N', 'O', 'A']);
        // The actual third-day N also counts when the parser's summary only listed D and E.
        expect(result.current.draft.nurses[0]?.possibleShiftTypeIds.map((id) => shortNameById.get(id))).toEqual(['D', 'E', 'N', 'O', 'A']);
    });

    it('keeps a cleared uploaded schedule nurse out of the next registration step', async () => {
        let savedDraftPayload: unknown = null;

        mockGetOnboardingWardDraft.mockImplementation(() =>
            Promise.resolve(savedDraftPayload ? {ward: draftWardResponse, draftPayload: savedDraftPayload} : null),
        );
        mockSaveOnboardingWardDraft.mockImplementation((_wardId, draftDTO) => {
            savedDraftPayload = draftDTO.draftPayload;

            return Promise.resolve({ward: draftWardResponse, draftPayload: savedDraftPayload});
        });
        mockParseOnboardingWardExcel.mockResolvedValue({
            nurse_candidates: [],
            shift_type_candidates: [],
            constraint_candidates: [],
        });
        mockPreviewOnboardingScheduleInput.mockImplementation((request) =>
            Promise.resolve({
                targetYear: request.targetYear,
                targetMonth: request.targetMonth,
                nurses: request.nurseNameBlock.split('\n').map((name: string, index: number) => ({
                    name,
                    displayOrder: index + 1,
                    initialShifts: [
                        {date: `${request.targetYear}-${String(request.targetMonth).padStart(2, '0')}-01`, shiftShortName: 'D'},
                    ],
                })),
                wardShiftTypes: [
                    {name: 'Day', shortName: 'D', color: '#4DC2AD', isOff: false, isDefault: true, classification: 'DAY'},
                    {name: 'Evening', shortName: 'E', color: '#FF8BA5', isOff: false, isDefault: true, classification: 'EVENING'},
                    {name: 'Night', shortName: 'N', color: '#3580FF', isOff: false, isDefault: true, classification: 'NIGHT'},
                    {name: 'Off', shortName: 'O', color: '#465B7A', isOff: true, isDefault: true, classification: 'OFF'},
                ],
                warnings: [],
                unresolvedCodes: [],
            }),
        );

        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.updateWardIdentity({hospitalName: 'Test Hospital', wardName: 'Test Ward'});
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        const file = await createScheduleTemplateFile([
            ['Nurse A', 'A Team', 'D', 'E', 'N'],
            ['Nurse B', 'A Team', 'E', 'N', 'O'],
        ]);
        const monthKey = getScheduleMonthKey(2026, 6);

        await uploadFile(result.current.applyUploadedFile, file, {targetYear: 2026, targetMonth: 6});

        const teamId = result.current.activeTeamId;
        const [nurseARow, nurseBRow] = result.current.draft.scheduleInputs[teamId]?.[monthKey]?.rows ?? [];

        act(() => {
            result.current.updateScheduleInput(teamId, {
                year: 2026,
                month: 6,
                rows: [{...nurseARow!, name: '', shifts: {}}, nurseBRow!],
            });
        });

        expect(result.current.draft.nurses.map((nurse) => nurse.name)).toEqual(['Nurse B']);

        await act(async () => {
            await result.current.goNextStep();
        });

        expect(mockPreviewOnboardingScheduleInput).toHaveBeenCalledTimes(1);
        expect(mockPreviewOnboardingScheduleInput.mock.calls[0]?.[0].nurseNameBlock).toBe('Nurse B');
        expect(result.current.draft.currentStep).toBe(4);
        expect(result.current.draft.nurses.map((nurse) => nurse.name)).toEqual(['Nurse B']);
    });

    it('uses the default nurse team when every uploaded team name is empty', async () => {
        mockParseOnboardingWardExcel.mockResolvedValue({
            nurse_candidates: [],
            shift_type_candidates: [],
            constraint_candidates: [],
        });

        const {result} = renderHook(() => useOnboardingWardWizard());
        const file = await createScheduleTemplateFile([
            ['홍길동', '', 'D', 'E', 'N'],
            ['김철수', '', 'O', 'D', 'E'],
        ]);
        const monthKey = getScheduleMonthKey(2026, 6);

        await uploadFile(result.current.applyUploadedFile, file, {targetYear: 2026, targetMonth: 6});

        expect(result.current.draft.teams.map((team) => team.name)).toEqual(['간호사 1팀']);
        expect(result.current.draft.nurses.map((nurse) => nurse.name)).toEqual(['홍길동', '김철수']);

        const [team] = result.current.draft.teams;

        expect(team ? result.current.draft.scheduleInputs[team.id]?.[monthKey]?.rows : undefined).toEqual([
            expect.objectContaining({
                name: '홍길동',
                shifts: {
                    '1': 'D',
                    '2': 'E',
                    '3': 'N',
                },
            }),
            expect.objectContaining({
                name: '김철수',
                shifts: {
                    '1': 'O',
                    '2': 'D',
                    '3': 'E',
                },
            }),
        ]);
    });

    it('updates uploaded constraint candidate selection and staffing counts', async () => {
        mockParseOnboardingWardExcel.mockResolvedValue({
            constraint_candidates: [
                {
                    key: 'required_staff',
                    template_code: 'MIN_STAFF_BY_SHIFT',
                    params: {staffing: [{shift: 'D', count: 2}]},
                    severity_recommendation: 'SOFT',
                    evidence_summary: 'D 근무 최소 2명을 관찰했어요.',
                },
                {
                    key: 'max_work',
                    template_code: 'MAX_CONSECUTIVE_WORK_DAYS',
                    params: {target: 'ALL', count: 5},
                    severity_recommendation: 'HARD_AFTER_CONFIRM',
                    evidence_summary: '최대 연속 근무 5일을 관찰했어요.',
                },
            ],
        });

        const {result} = renderHook(() => useOnboardingWardWizard());

        await uploadFile(result.current.applyUploadedFile, new File(['mock'], 'march-duty.xlsx', {type: 'application/vnd.ms-excel'}));

        const [staffingCandidate, maxWorkCandidate] = result.current.draft.constraintCandidates;

        act(() => {
            result.current.toggleConstraintCandidate(staffingCandidate?.id ?? '', false);
            result.current.updateConstraintCandidateSeverity(maxWorkCandidate?.id ?? '', 'SOFT');
            result.current.updateConstraintCandidateStaffingCount(staffingCandidate?.id ?? '', 0, 3);
            result.current.updateConstraintCandidateCount(maxWorkCandidate?.id ?? '', 6);
        });

        expect(result.current.draft.constraintCandidates[0]?.selected).toBe(false);
        expect(result.current.draft.constraintCandidates[0]?.params).toEqual({staffing: [{shift: 'D', count: 3}]});
        expect(result.current.draft.constraintCandidates[1]?.severity).toBe('SOFT');
        expect(result.current.draft.constraintCandidates[1]?.params).toEqual({target: 'ALL', count: 6});
    });

    it('stores partial draft data and warning feedback when the upload succeeds with warnings', async () => {
        mockParseOnboardingWardExcel.mockResolvedValue({
            nurses: [{name: '신규 간호사', teamName: 'A팀'}],
            warnings: ['2행 데이터를 해석하지 못했어요.'],
        });

        const {result} = renderHook(() => useOnboardingWardWizard());

        await uploadFile(result.current.applyUploadedFile, new File(['mock'], 'march-duty.xlsx', {type: 'application/vnd.ms-excel'}));

        expect(result.current.uploadStatus).toBe('warning');
        expect(result.current.uploadError).toBeNull();
        expect(result.current.uploadWarnings).toEqual(['2행 데이터를 해석하지 못했어요.']);
        expect(result.current.draft.uploadedFileName).toBe('march-duty.xlsx');
        expect(result.current.draft.teams.map((team) => team.name)).toEqual(['A팀']);
        expect(result.current.draft.nurses.map((nurse) => nurse.name)).toEqual(['신규 간호사']);
        expect(toastSuccess).toHaveBeenCalledWith('근무표 파일을 반영했어요.');
        expect(toastError).not.toHaveBeenCalled();
    });

    it('clears sample nurses when users skip the optional upload step', async () => {
        let savedDraftPayload: unknown = null;

        mockGetOnboardingWardDraft.mockImplementation(() =>
            Promise.resolve(savedDraftPayload ? {ward: draftWardResponse, draftPayload: savedDraftPayload} : null),
        );
        mockSaveOnboardingWardDraft.mockImplementation((_wardId, draftDTO) => {
            savedDraftPayload = draftDTO.draftPayload;

            return Promise.resolve({ward: draftWardResponse, draftPayload: savedDraftPayload});
        });

        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.updateWardIdentity({hospitalName: '듀팅병원', wardName: '중환자실'});
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        act(() => {
            result.current.skipOrComplete();
        });

        await waitFor(() => expect(result.current.draft.currentStep).toBe(4));
        expect(result.current.draft.teams.map((team) => team.name)).toEqual(['간호사 1팀']);
        expect(result.current.draft.nurses).toEqual([]);

        await act(async () => {
            await result.current.goNextStep();
        });

        expect(result.current.draft.currentStep).toBe(5);
        expect(result.current.canComplete).toBe(false);
    });

    it('saves edited custom leave shift types before moving from shift types to nurses', async () => {
        let savedDraftPayload: unknown = null;

        mockGetOnboardingWardDraft.mockImplementation(() =>
            Promise.resolve(savedDraftPayload ? {ward: draftWardResponse, draftPayload: savedDraftPayload} : null),
        );
        mockSaveOnboardingWardDraft.mockImplementation((_wardId, draftDTO) => {
            savedDraftPayload = draftDTO.draftPayload;

            return Promise.resolve({ward: draftWardResponse, draftPayload: savedDraftPayload});
        });

        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.updateWardIdentity({hospitalName: '듀팅병원', wardName: '응급실'});
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        act(() => {
            result.current.skipOrComplete();
        });

        await waitFor(() => expect(result.current.draft.currentStep).toBe(3));

        act(() => {
            result.current.addShiftType();
        });

        const rShiftTypeId = result.current.draft.shiftTypes[result.current.draft.shiftTypes.length - 1]?.id;

        act(() => {
            result.current.updateShiftType(rShiftTypeId ?? '', {
                name: 'R',
                shortName: 'R',
                startTime: '',
                endTime: '',
                isOff: true,
                classification: 'OTHER_LEAVE',
            });
        });

        await act(async () => {
            await result.current.goNextStep();
        });

        const savedDraft =
            mockSaveOnboardingWardDraft.mock.calls[mockSaveOnboardingWardDraft.mock.calls.length - 1]?.[1]?.draftPayload?.draft;
        const savedRShiftType = savedDraft?.shiftTypes?.find((shiftType: {shortName?: string}) => shiftType.shortName === 'R');

        expect(result.current.draft.currentStep).toBe(4);
        expect(savedDraft.currentStep).toBe(4);
        expect(savedRShiftType).toEqual(expect.objectContaining({isOff: true, classification: 'OTHER_LEAVE'}));
    });

    it('preserves the draft and stores failure feedback when the parse request fails', async () => {
        mockParseOnboardingWardExcel.mockRejectedValue(new Error('업로드한 파일 형식이 올바르지 않습니다.'));

        const {result} = renderHook(() => useOnboardingWardWizard());
        const initialDraft = result.current.draft;

        await uploadFile(result.current.applyUploadedFile, new File(['mock'], 'march-duty.xlsx', {type: 'application/vnd.ms-excel'}));

        expect(result.current.uploadStatus).toBe('error');
        expect(result.current.uploadError).toBe('업로드한 파일 형식이 올바르지 않습니다.');
        expect(result.current.uploadWarnings).toEqual([]);
        expect(result.current.draft).toEqual(initialDraft);
        expect(toastError).not.toHaveBeenCalled();
        expect(toastSuccess).not.toHaveBeenCalled();
    });

    it('short-circuits with the unsupported file message before calling the parse api', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const initialDraft = result.current.draft;

        await uploadFile(result.current.applyUploadedFile, new File(['mock'], 'march-duty.txt', {type: 'text/plain'}));

        expect(mockParseOnboardingWardExcel).not.toHaveBeenCalled();
        expect(result.current.uploadStatus).toBe('error');
        expect(result.current.uploadError).toBe('엑셀(.xlsx, .xls)이나 JPG, PNG 이미지를 올려 주세요.');
        expect(result.current.uploadWarnings).toEqual([]);
        expect(result.current.draft).toEqual(initialDraft);
        expect(toastError).not.toHaveBeenCalled();
        expect(toastSuccess).not.toHaveBeenCalled();
    });
    it('keeps photo selection order when the first page succeeds only on retry, including saved drafts', async () => {
        const saved = createInitialDraft();

        mockGetOnboardingWardDraft.mockResolvedValue({ward: draftWardResponse, draftPayload: {flowVersion: 2, draft: saved}});

        const {result, unmount} = renderHook(() => useOnboardingWardWizard());
        const files = [photo('z-first.png'), photo('a-second.png')];
        const names = ['佐藤 美咲', '李 珍', '青木 優', '林 春子'];

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel
            .mockRejectedValueOnce(new Error('timeout'))
            .mockResolvedValueOnce({nurses: names.slice(2).map((name) => nurse(name, {'2026-11-02': 'N'}))})
            .mockResolvedValueOnce({nurses: names.slice(0, 2).map((name) => nurse(name, {'2026-11-01': 'D'}))});

        await act(async () => {
            expect(await result.current.applyUploadedFiles(files, november, true)).toBe(false);
        });

        const teamId = result.current.draft.teams[0]!.id;
        const secondPage = result.current.draft.scheduleInputs[teamId]!['2026-11']!;
        const editedRow = {...secondPage.rows[0]!, shifts: {'2': 'E', '3': 'D'}};
        const october = {year: 2026, month: 10, rows: [{...editedRow, shifts: {'1': 'O'}}]};

        act(() => {
            result.current.updateScheduleInput(teamId, {...secondPage, rows: [editedRow, ...secondPage.rows.slice(1)]});
            result.current.updateScheduleInput(teamId, october);
        });

        const edited = result.current.draft.scheduleInputs[teamId]!['2026-11']!.rows[0]!;

        await act(async () => {
            expect(await result.current.retryPhotoBatch()).toBe(true);
        });

        const imported = result.current.draft;
        const rows = imported.scheduleInputs[teamId]!['2026-11']!.rows;

        expect(rows.map((row) => row.name)).toEqual(names);
        expect(imported.nurses.map((nurse) => nurse.name)).toEqual(names);
        expect(rows[2]).toEqual(edited);
        expect(imported.scheduleInputs[teamId]!['2026-10']).toEqual(october);
        expect(mockParseOnboardingWardExcel.mock.calls.map(([file]) => file)).toEqual([...files, files[0]]);

        await waitFor(() => {
            const payload = mockSaveOnboardingWardDraft.mock.lastCall?.[1]?.draftPayload;

            expect(payload?.draft.nurses.map((nurse: {name: string}) => nurse.name)).toEqual(names);
            expect(payload?.draft.scheduleInputs[teamId]['2026-11'].rows.map((row: {name: string}) => row.name)).toEqual(names);
        });

        const draftPayload = mockSaveOnboardingWardDraft.mock.lastCall![1].draftPayload;

        unmount();
        mockGetOnboardingWardDraft.mockResolvedValue({ward: draftWardResponse, draftPayload});

        const restored = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(restored.result.current.draftRestoreStatus).toBe('ready'));
        expect(restored.result.current.draft.nurses.map((nurse) => nurse.name)).toEqual(names);
        expect(restored.result.current.draft.scheduleInputs[teamId]!['2026-11']!.rows.map((row) => row.name)).toEqual(names);
    });

    it('keeps all three pages in selection order across multiple rounds of partial retries', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const files = [photo('3.png'), photo('2.png'), photo('1.png')];
        const names = ['田中 美咲', '김민지', 'Alice'];
        const attempts = [0, 0, 0];

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel.mockImplementation(async (file: File) => {
            const page = files.findIndex((source) => source.name === file.name);

            attempts[page]! += 1;

            if ((page === 0 && attempts[page]! < 3) || (page === 2 && attempts[page] === 1)) throw new Error('timeout');

            return {nurses: [nurse(names[page]!, {'2026-11-01': 'D'})]};
        });

        const rowNames = () => {
            const {draft} = result.current;

            return draft.scheduleInputs[draft.teams[0]!.id]!['2026-11']!.rows.map((row) => row.name);
        };

        await act(async () => {
            expect(await result.current.applyUploadedFiles(files, november)).toBe(false);
        });
        expect(rowNames()).toEqual([names[1]]);

        await act(async () => {
            expect(await result.current.retryPhotoBatch()).toBe(false);
        });
        expect(rowNames()).toEqual(names.slice(1));
        expect(result.current.photoBatch).toMatchObject({total: 3, applied: 2, failures: [{fileName: files[0]!.name}]});

        await act(async () => {
            expect(await result.current.retryPhotoBatch()).toBe(true);
        });

        expect(rowNames()).toEqual(names);
        expect(result.current.draft.nurses.map((nurse) => nurse.name)).toEqual(names);
        expect(mockParseOnboardingWardExcel.mock.calls.map(([file]) => file)).toEqual([...files, files[0], files[2], files[0]]);
    });

    it('places a shared nurse at their first photo occurrence without duplicating their shifts on retry', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel
            .mockRejectedValueOnce(new Error('timeout'))
            .mockResolvedValueOnce({nurses: [nurse('佐藤 美咲', {'2026-11-02': 'N'}), nurse('青木 優', {'2026-11-01': 'E'})]})
            .mockResolvedValueOnce({nurses: [nurse('田中 優', {'2026-11-01': 'D'}), nurse('佐藤　美咲', {'2026-11-01': 'D'})]});

        await act(async () => {
            expect(await result.current.applyUploadedFiles([photo('first.png'), photo('second.png')], november)).toBe(false);
        });

        const sharedNurseId = result.current.draft.nurses[0]!.id;

        await act(async () => {
            expect(await result.current.retryPhotoBatch()).toBe(true);
        });

        const {draft} = result.current;
        const rows = draft.scheduleInputs[draft.teams[0]!.id]!['2026-11']!.rows;

        expect(rows.map((row) => row.name)).toEqual(['田中 優', '佐藤 美咲', '青木 優']);
        expect(draft.nurses.map((nurse) => nurse.name)).toEqual(rows.map((row) => row.name));
        expect(rows[1]).toMatchObject({nurseId: sharedNurseId, shifts: {'1': 'D', '2': 'N'}});
        expect(new Set(rows.map((row) => row.nurseId)).size).toBe(3);
    });

    it('preserves the existing roster before the newly appended pages when the first page is retried', async () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        await waitFor(() => expect(result.current.draftRestoreStatus).toBe('ready'));
        mockParseOnboardingWardExcel
            .mockResolvedValueOnce({nurses: [nurse('미나', {'2026-11-01': 'D'}, 'A'), nurse('유미', {'2026-11-01': 'N'}, 'B')]})
            .mockRejectedValueOnce(new Error('timeout'))
            .mockResolvedValueOnce({nurses: [nurse('제인', {'2026-11-02': 'N'})]})
            .mockResolvedValueOnce({nurses: [nurse('사라', {'2026-11-02': 'D'})]});
        await uploadFile(result.current.applyUploadedFile, photo('initial.png'), november);

        const original = result.current.draft;
        const team = original.teams.find((team) => team.name === 'B')!;

        await act(async () => {
            expect(await result.current.applyUploadedFiles([photo('first.png'), photo('second.png')], november, false, team.id)).toBe(
                false,
            );
        });
        await act(async () => {
            expect(await result.current.retryPhotoBatch()).toBe(true);
        });

        const {draft} = result.current;

        expect(draft.nurses.map((nurse) => nurse.name)).toEqual(['미나', '유미', '사라', '제인']);
        expect(draft.scheduleInputs[team.id]!['2026-11']!.rows.map((row) => row.name)).toEqual(['유미', '사라', '제인']);
        expect(draft.scheduleInputs[original.teams[0]!.id]).toEqual(original.scheduleInputs[original.teams[0]!.id]);
        expect(draft.nurses.slice(0, 2)).toEqual(original.nurses);
    });
});

describe('useOnboardingWardWizard sorting and drag behavior', () => {
    it('switches back to manual and keeps off nurses below on nurses when dragging during 가나다 순', () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.setSortMode('name');
        });

        const activeTeamId = result.current.activeTeamId;

        act(() => {
            result.current.handleNurseDragEnd({
                source: {droppableId: activeTeamId, index: 0},
                destination: {droppableId: activeTeamId, index: 3},
            } as DropResult);
        });

        expect(result.current.sortMode).toBe('manual');
        expect(result.current.draft.nurses.filter((nurse) => nurse.teamId === activeTeamId).map((nurse) => nurse.name)).toEqual([
            '이서윤',
            '홍길동',
            '김하늘',
            '박연우',
        ]);
    });

    it('inserts nurse right below the last on nurse when isWorker is turned off in manual sort', () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const activeTeamId = result.current.activeTeamId;
        const targetNurse = result.current.draft.nurses.find((nurse) => nurse.teamId === activeTeamId && nurse.name === '홍길동');

        expect(targetNurse).toBeDefined();

        act(() => {
            result.current.updateNurse(targetNurse?.id ?? '', {isWorker: false});
        });

        expect(result.current.draft.nurses.filter((nurse) => nurse.teamId === activeTeamId).map((nurse) => nurse.name)).toEqual([
            '김하늘',
            '이서윤',
            '홍길동',
            '박연우',
        ]);
    });

    it('keeps the moved nurse at the top of off group when multiple off nurses exist', () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const activeTeamId = result.current.activeTeamId;
        const targetNurse = result.current.draft.nurses.find((nurse) => nurse.teamId === activeTeamId && nurse.name === '김하늘');

        expect(targetNurse).toBeDefined();

        act(() => {
            result.current.updateNurse(targetNurse?.id ?? '', {isWorker: false});
        });

        expect(result.current.draft.nurses.filter((nurse) => nurse.teamId === activeTeamId).map((nurse) => nurse.name)).toEqual([
            '홍길동',
            '이서윤',
            '김하늘',
            '박연우',
        ]);
    });

    it('inserts off nurse at the bottom of on group when isWorker is turned on in manual sort', () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const activeTeamId = result.current.activeTeamId;
        const offNurse = result.current.draft.nurses.find((nurse) => nurse.teamId === activeTeamId && nurse.name === '박연우');
        const onToOffNurse = result.current.draft.nurses.find((nurse) => nurse.teamId === activeTeamId && nurse.name === '김하늘');

        expect(offNurse).toBeDefined();
        expect(onToOffNurse).toBeDefined();

        act(() => {
            result.current.updateNurse(onToOffNurse?.id ?? '', {isWorker: false});
        });

        act(() => {
            result.current.updateNurse(offNurse?.id ?? '', {isWorker: true});
        });

        expect(result.current.draft.nurses.filter((nurse) => nurse.teamId === activeTeamId).map((nurse) => nurse.name)).toEqual([
            '홍길동',
            '이서윤',
            '박연우',
            '김하늘',
        ]);
    });

    it('keeps order unchanged when manual drag tries to cross the on/off boundary', () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const activeTeamId = result.current.activeTeamId;

        act(() => {
            result.current.handleNurseDragEnd({
                source: {droppableId: activeTeamId, index: 0},
                destination: {droppableId: activeTeamId, index: 3},
            } as DropResult);
        });

        expect(result.current.draft.nurses.filter((nurse) => nurse.teamId === activeTeamId).map((nurse) => nurse.name)).toEqual([
            '홍길동',
            '김하늘',
            '이서윤',
            '박연우',
        ]);
    });

    it('deletes nurse and shows delete toast', () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const activeTeamId = result.current.activeTeamId;
        const targetNurse = result.current.draft.nurses.find((nurse) => nurse.teamId === activeTeamId && nurse.name === '김하늘');

        expect(targetNurse).toBeDefined();

        act(() => {
            result.current.deleteNurse(targetNurse?.id ?? '');
        });

        expect(result.current.draft.nurses.some((nurse) => nurse.id === targetNurse?.id)).toBe(false);
        expect(toastSuccess).toHaveBeenCalledWith('간호사를 삭제했어요.');
    });

    it('does not move nurse order when isWorker is turned off in non-manual sort', () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const activeTeamId = result.current.activeTeamId;
        const targetNurse = result.current.draft.nurses.find((nurse) => nurse.teamId === activeTeamId && nurse.name === '홍길동');

        expect(targetNurse).toBeDefined();

        act(() => {
            result.current.setSortMode('name');
        });

        act(() => {
            result.current.updateNurse(targetNurse?.id ?? '', {isWorker: false});
        });

        expect(result.current.draft.nurses.filter((nurse) => nurse.teamId === activeTeamId).map((nurse) => nurse.name)).toEqual([
            '홍길동',
            '김하늘',
            '이서윤',
            '박연우',
        ]);
    });
});

describe('useOnboardingWardWizard add nurse behavior', () => {
    beforeEach(() => {
        toastSuccess.mockReset();
        toastError.mockReset();
    });

    it('adds nurse to the active team and shows team-specific toast', () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const activeTeamId = result.current.activeTeamId;
        const activeTeamName = result.current.draft.teams.find((team) => team.id === activeTeamId)?.name ?? '선택한 팀';
        const previousNurseCount = result.current.draft.nurses.filter((nurse) => nurse.teamId === activeTeamId).length;

        act(() => {
            result.current.addNurse();
        });

        const nextNurseCount = result.current.draft.nurses.filter((nurse) => nurse.teamId === activeTeamId).length;

        expect(nextNurseCount).toBe(previousNurseCount + 1);
        expect(toastSuccess).toHaveBeenCalledWith(`${activeTeamName}에 간호사를 추가했어요.`, {position: 'bottom-center'});
        expect(toastError).not.toHaveBeenCalled();
    });

    it('auto-creates a team and adds a nurse when no team exists', () => {
        const {result} = renderHook(() => useOnboardingWardWizard());

        act(() => {
            result.current.deleteActiveTeam();
        });
        act(() => {
            result.current.deleteActiveTeam();
        });
        act(() => {
            result.current.deleteActiveTeam();
        });

        expect(result.current.draft.teams).toHaveLength(0);
        expect(result.current.draft.nurses).toHaveLength(0);

        act(() => {
            result.current.addNurse();
        });

        expect(result.current.draft.teams).toHaveLength(1);
        expect(result.current.draft.nurses).toHaveLength(1);
        expect(result.current.draft.nurses[0]?.teamId).toBe(result.current.draft.teams[0]?.id);
        expect(toastSuccess).toHaveBeenCalledWith('간호사 1팀을 추가하고 간호사도 등록했어요.', {position: 'bottom-center'});
    });
});

describe('useOnboardingWardWizard add team behavior', () => {
    beforeEach(() => {
        toastSuccess.mockReset();
        toastError.mockReset();
    });

    it('adds a new team and shows bottom toast guidance', () => {
        const {result} = renderHook(() => useOnboardingWardWizard());
        const previousTeamCount = result.current.draft.teams.length;

        act(() => {
            result.current.addTeam();
        });

        expect(result.current.draft.teams).toHaveLength(previousTeamCount + 1);
        expect(toastSuccess).toHaveBeenCalledWith('간호사 4팀을 추가했어요.', {position: 'bottom-center'});
        expect(toastError).not.toHaveBeenCalled();
    });
});
