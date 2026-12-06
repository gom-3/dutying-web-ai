import {describe, expect, it} from 'vitest';
import {
    addNurseDraft,
    addShiftTypeDraft,
    addTeamDraft,
    applyScheduleInputDraft,
    applyUploadedScheduleTemplateDraft,
    buildCreateWardPayload,
    canComplete,
    canGoNext,
    createInitialDraft,
    DEFAULT_SHIFT_TYPE_COLORS,
    deleteTeamDraft,
    deleteShiftTypeDraft,
    ensureOnboardingAnnualLeave,
    getOnboardingInitialScheduleTarget,
    getOnboardingInitialScheduleTargets,
    getStepValidation,
    goToStep,
    MAX_ONBOARDING_SHIFT_TYPES,
    prepareManualEntryDraft,
    reorderNursesWithinTeam,
    reorderShiftTypes,
    type TOnboardingDraftLabels,
    updateNurseDraft,
    updateRotationModeDraft,
    updateTwoShiftNightRecoveryDisplayDraft,
    updateShiftTypeDraft,
} from '../model';

const localizedLabels: TOnboardingDraftLabels = {
    teamName: (index) => `Localized Team ${index}`,
    newNurseName: (index) => `Localized Nurse ${index}`,
    sampleNurseNames: {
        first: 'Sample One',
        second: 'Sample Two',
        skilled: 'Sample Skilled',
        off: 'Sample Rest',
    },
    shiftNames: {
        day: 'Morning',
        evening: 'Swing',
        night: 'Overnight',
        off: 'Rest',
        annualLeave: 'Annual leave',
        twoDay: 'Day (2)',
        twoNight: 'Night (2)',
        twoNightContinuation: 'Night finish',
    },
};

describe('OnboardingWardCreatePage model', () => {
    it('blocks an inactive shift name that the server would reject during ward creation', () => {
        const initial = createInitialDraft();
        const draft = {
            ...initial,
            currentStep: 5 as const,
            hospitalName: '病院',
            teams: initial.teams.slice(0, 1),
            nurses: initial.nurses.filter((nurse) => nurse.teamId === initial.teams[0]!.id),
            shiftTypes: [
                ...initial.shiftTypes,
                {...initial.shiftTypes[0]!, id: 'saved-inactive', name: 'Two-shift night', shortName: 'X', isActive: false},
            ],
        };

        expect(getStepValidation(draft, 4).issues).toContainEqual({
            code: 'invalid-shift-name',
            step: 4,
            targetId: 'saved-inactive',
        });
        expect(canComplete(draft)).toBe(false);
    });

    it('ignores an invalid inactive duplicate that is replaced by its active shift in the request', () => {
        const initial = createInitialDraft();
        const draft = {
            ...initial,
            currentStep: 5 as const,
            hospitalName: '病院',
            teams: initial.teams.slice(0, 1),
            nurses: initial.nurses.filter((nurse) => nurse.teamId === initial.teams[0]!.id),
            shiftTypes: [...initial.shiftTypes, {...initial.shiftTypes[0]!, id: 'old-day', name: 'Two-shift night', isActive: false}],
        };

        expect(getStepValidation(draft, 4).issues).toEqual([]);
        expect(canComplete(draft)).toBe(true);
    });

    it('allows an inactive retained shift without requiring working hours', () => {
        const initial = createInitialDraft();
        const draft = {
            ...initial,
            hospitalName: '病院',
            shiftTypes: [
                ...initial.shiftTypes,
                {
                    ...initial.shiftTypes[0]!,
                    id: 'inactive',
                    name: '過去の日勤',
                    shortName: 'X',
                    isActive: false,
                    startTime: '',
                    endTime: '',
                },
            ],
        };
        expect(getStepValidation(draft, 4).issues).toEqual([]);
    });

    it('validates only the first retained inactive row when saved codes are duplicated', () => {
        const initial = createInitialDraft();
        const draft = {
            ...initial,
            currentStep: 5 as const,
            hospitalName: '病院',
            teams: initial.teams.slice(0, 1),
            nurses: initial.nurses.filter((nurse) => nurse.teamId === initial.teams[0]!.id),
            shiftTypes: [
                ...initial.shiftTypes,
                {...initial.shiftTypes[0]!, id: 'retained', shortName: 'X', name: '過去の日勤', isActive: false},
                {...initial.shiftTypes[0]!, id: 'discarded-duplicate', shortName: 'X', name: 'Two-shift night', isActive: false},
            ],
        };

        expect(buildCreateWardPayload(draft).wardShiftTypes.filter((shift) => shift.shortName === 'X')).toEqual([
            expect.objectContaining({name: '過去の日勤'}),
        ]);
        expect(getStepValidation(draft, 4).issues).toEqual([]);
        expect(canComplete(draft)).toBe(true);
    });

    it('requires hospital name and keeps ward name optional on the first step', () => {
        const initialDraft = createInitialDraft();

        expect(getStepValidation(initialDraft, 1).issues).toEqual([{code: 'missing-hospital-name', step: 1}]);

        const withHospitalName = {
            ...initialDraft,
            hospitalName: '듀팅병원',
        };

        expect(getStepValidation(withHospitalName, 1).isValid).toBe(true);

        const withInvalidWardName = {
            ...withHospitalName,
            wardName: '病'.repeat(51),
        };

        expect(getStepValidation(withInvalidWardName, 1).issues).toEqual([{code: 'invalid-ward-name', step: 1}]);
    });

    it.each([
        {hospitalName: 'ศิริราช', wardName: 'หอผู้ป่วย 1'},
        {hospitalName: 'Bệnh viện Chợ Rẫy', wardName: 'Khoa Hồi sức'},
        {hospitalName: "St. Mary's", wardName: 'ICU-1 (East)'},
        {hospitalName: '𠮷田記念病院', wardName: '東・病棟'},
    ])('accepts international hospital and ward names: $hospitalName', ({hospitalName, wardName}) => {
        const draft = {...createInitialDraft(), hospitalName, wardName};

        expect(getStepValidation(draft, 1).isValid).toBe(true);
        expect(draft.hospitalName).toBe(hospitalName);
        expect(draft.wardName).toBe(wardName);
    });

    it('uses injected labels for default teams, nurses, and shifts', () => {
        const initialDraft = createInitialDraft(localizedLabels);

        expect(initialDraft.teams.map((team) => team.name)).toEqual(['Localized Team 1', 'Localized Team 2', 'Localized Team 3']);
        expect(initialDraft.shiftTypes.map((shiftType) => shiftType.name)).toEqual([
            'Morning',
            'Swing',
            'Overnight',
            'Rest',
            'Annual leave',
        ]);
        expect(initialDraft.nurses.map((nurse) => nurse.name)).toEqual(['Sample One', 'Sample Two', 'Sample Skilled', 'Sample Rest']);

        const {draft: teamDraft} = addTeamDraft(initialDraft, localizedLabels);
        const nurseDraft = addNurseDraft(initialDraft, initialDraft.teams[0]!.id, localizedLabels);
        const {draft: uploadedDraft} = applyUploadedScheduleTemplateDraft(
            prepareManualEntryDraft(initialDraft, localizedLabels),
            {
                fileName: 'template.xlsx',
                year: 2026,
                month: 6,
                teamSchedules: [{teamName: '', rows: [{name: 'Uploaded Nurse', shifts: {'1': 'O'}}]}],
            },
            localizedLabels,
        );

        expect(teamDraft.teams[teamDraft.teams.length - 1]?.name).toBe('Localized Team 4');
        expect(nurseDraft.nurses[nurseDraft.nurses.length - 1]?.name).toBe('Localized Nurse 1');
        expect(uploadedDraft.teams.map((team) => team.name)).toEqual(['Localized Team 1']);
    });

    it('seeds shift types from the selected rotation mode without classification collisions', () => {
        const initialDraft = createInitialDraft(localizedLabels);
        const twoShiftDraft = updateRotationModeDraft(initialDraft, 'TWO', localizedLabels);

        expect(twoShiftDraft.shiftTypes).toEqual([
            expect.objectContaining({
                name: 'Morning',
                shortName: 'D',
                classification: 'DAY',
                rotationSystem: 'TWO',
                startTime: '07:00',
                endTime: '19:00',
            }),
            expect.objectContaining({
                name: 'Overnight',
                shortName: 'N',
                classification: 'NIGHT',
                rotationSystem: 'TWO',
                startTime: '19:00',
                endTime: '07:00',
            }),
            expect.objectContaining({classification: 'OFF', rotationSystem: 'NONE'}),
            expect.objectContaining({classification: 'ANNUAL_LEAVE', rotationSystem: 'NONE'}),
        ]);

        const mixedDraft = updateRotationModeDraft(twoShiftDraft, 'MIXED', localizedLabels);

        expect(mixedDraft.shiftTypes.map(({classification, rotationSystem}) => ({classification, rotationSystem}))).toEqual([
            {classification: 'DAY', rotationSystem: 'THREE'},
            {classification: 'EVENING', rotationSystem: 'THREE'},
            {classification: 'NIGHT', rotationSystem: 'THREE'},
            {classification: 'DAY', rotationSystem: 'TWO'},
            {classification: 'NIGHT', rotationSystem: 'TWO'},
            {classification: 'OFF', rotationSystem: 'NONE'},
            {classification: 'ANNUAL_LEAVE', rotationSystem: 'NONE'},
        ]);
        expect(
            mixedDraft.shiftTypes.filter((shiftType) => shiftType.rotationSystem === 'TWO').map((shiftType) => shiftType.shortName),
        ).toEqual(['1', '2']);
        expect(mixedDraft.shiftTypes.filter((shiftType) => shiftType.rotationSystem === 'TWO').map((shiftType) => shiftType.name)).toEqual([
            'Day (2)',
            'Night (2)',
        ]);
        expect(getStepValidation({...mixedDraft, currentStep: 4}, 4).isValid).toBe(true);
    });

    it('requires a two-shift night recovery display and seeds only the selected shift type', () => {
        const twoShiftDraft = updateRotationModeDraft(createInitialDraft(localizedLabels), 'TWO', localizedLabels);

        expect(getStepValidation({...twoShiftDraft, currentStep: 2}, 2).issues).toEqual([
            {code: 'missing-two-shift-night-recovery-display', step: 2},
        ]);

        const withContinuation = updateTwoShiftNightRecoveryDisplayDraft(twoShiftDraft, 'NIGHT_CONTINUATION', localizedLabels);

        expect(getStepValidation({...withContinuation, currentStep: 2}, 2).isValid).toBe(true);
        expect(withContinuation.shiftTypes).toContainEqual(
            expect.objectContaining({
                classification: 'NIGHT',
                rotationSystem: 'TWO',
                startTime: '19:00',
                endTime: '00:00',
            }),
        );
        expect(withContinuation.shiftTypes).toContainEqual(
            expect.objectContaining({
                name: 'Night finish',
                classification: 'NIGHT_CONTINUATION',
                rotationSystem: 'TWO',
            }),
        );
        expect(getStepValidation({...withContinuation, currentStep: 4}, 4).isValid).toBe(true);

        const continuationShiftType = withContinuation.shiftTypes.find((shiftType) => shiftType.classification === 'NIGHT_CONTINUATION');

        expect(continuationShiftType).toBeDefined();

        const withoutRequiredContinuation = deleteShiftTypeDraft(withContinuation, continuationShiftType!.id);

        expect(getStepValidation({...withoutRequiredContinuation, currentStep: 4}, 4).issues).toContainEqual({
            code: 'missing-required-shift-types',
            step: 4,
        });

        const withDuplicateContinuation = {
            ...withContinuation,
            shiftTypes: [...withContinuation.shiftTypes, {...continuationShiftType!, id: 'shift-two-night-continuation-duplicate'}],
        };
        const withOff = updateTwoShiftNightRecoveryDisplayDraft(withDuplicateContinuation, 'OFF', localizedLabels);

        expect(withOff.shiftTypes.some((shiftType) => shiftType.classification === 'NIGHT_CONTINUATION')).toBe(false);
        expect(withOff.shiftTypes).toContainEqual(
            expect.objectContaining({
                classification: 'NIGHT',
                rotationSystem: 'TWO',
                startTime: '19:00',
                endTime: '07:00',
            }),
        );
        expect(withOff.shiftTypes).toContainEqual(expect.objectContaining({classification: 'OFF', rotationSystem: 'NONE'}));
        expect(getStepValidation({...withOff, currentStep: 4}, 4).isValid).toBe(true);
    });

    it('keeps a user-configured two-shift night time when night continuation is selected', () => {
        const twoShiftDraft = updateRotationModeDraft(createInitialDraft(localizedLabels), 'TWO', localizedLabels);
        const nightShiftType = twoShiftDraft.shiftTypes.find(
            (shiftType) => shiftType.classification === 'NIGHT' && shiftType.rotationSystem === 'TWO',
        );

        if (!nightShiftType) {
            throw new Error('two-shift night shift type is required for this test');
        }

        const configuredDraft = updateShiftTypeDraft(twoShiftDraft, nightShiftType.id, {startTime: '18:30', endTime: '06:30'});
        const withContinuation = updateTwoShiftNightRecoveryDisplayDraft(configuredDraft, 'NIGHT_CONTINUATION', localizedLabels);

        expect(withContinuation.shiftTypes.find((shiftType) => shiftType.id === nightShiftType.id)).toEqual(
            expect.objectContaining({startTime: '18:30', endTime: '06:30', autoSeeded: false}),
        );
    });

    it('does not add, delete, or convert shift rows after a user configures one', () => {
        const initialDraft = createInitialDraft(localizedLabels);
        const dayShift = initialDraft.shiftTypes.find((shiftType) => shiftType.classification === 'DAY');

        if (!dayShift) {
            throw new Error('default day shift type is required for this test');
        }

        const configuredDraft = updateShiftTypeDraft(initialDraft, dayShift.id, {shortName: 'A'});
        const nextDraft = updateRotationModeDraft(configuredDraft, 'TWO', localizedLabels);

        expect(nextDraft.rotationMode).toBe('TWO');
        expect(nextDraft.shiftTypes).toEqual(configuredDraft.shiftTypes);
        expect(nextDraft.nurses).toEqual(configuredDraft.nurses);
    });

    it('does not remove a previous-schedule row when the rotation mode changes', () => {
        const initialDraft = createInitialDraft(localizedLabels);
        const dayShift = initialDraft.shiftTypes.find((shiftType) => shiftType.classification === 'DAY');

        if (!dayShift) {
            throw new Error('default day shift type is required for this test');
        }

        const referencedDraft = {
            ...initialDraft,
            shiftTypes: initialDraft.shiftTypes.map((shiftType) =>
                shiftType.id === dayShift.id ? {...shiftType, protectedByPreviousSchedule: true} : shiftType,
            ),
        };
        const nextDraft = updateRotationModeDraft(referencedDraft, 'TWO', localizedLabels);

        expect(nextDraft.rotationMode).toBe('TWO');
        expect(nextDraft.shiftTypes).toEqual(referencedDraft.shiftTypes);
    });

    it('이전 근무표 근무를 매핑해도 사용자가 고른 병동 운영방식은 바꾸지 않는다', () => {
        const initialDraft = createInitialDraft();
        const withCustomShift = addShiftTypeDraft(initialDraft);
        const customShiftType = withCustomShift.shiftTypes[withCustomShift.shiftTypes.length - 1]!;
        const withPreviousScheduleShift = {
            ...withCustomShift,
            shiftTypes: withCustomShift.shiftTypes.map((shiftType) =>
                shiftType.id === customShiftType.id
                    ? {...shiftType, source: 'schedule-input' as const, protectedByPreviousSchedule: true}
                    : shiftType,
            ),
        };
        const mixedDraft = updateShiftTypeDraft(withPreviousScheduleShift, customShiftType.id, {
            classification: 'DAY',
            rotationSystem: 'TWO',
            isOff: false,
            isCounted: true,
            startTime: '07:00',
            endTime: '19:00',
            paidMinutes: 630,
        });

        expect(mixedDraft.rotationMode).toBe('THREE');
        expect(mixedDraft.shiftTypes.find((shiftType) => shiftType.id === customShiftType.id)).toEqual(
            expect.objectContaining({classification: 'DAY', rotationSystem: 'TWO'}),
        );
        expect(mixedDraft.shiftTypes[mixedDraft.shiftTypes.length - 1]?.id).toBe(customShiftType.id);
    });

    it('returns validation issues for invalid shift types', () => {
        const initialDraft = createInitialDraft();
        const extraShiftDraft = addShiftTypeDraft({
            ...initialDraft,
            currentStep: 4,
        });
        const validation = getStepValidation(extraShiftDraft, 4);

        expect(extraShiftDraft.shiftTypes[extraShiftDraft.shiftTypes.length - 1]).toEqual(
            expect.objectContaining({classification: 'OTHER_WORK', rotationSystem: 'NONE'}),
        );
        expect(validation.isValid).toBe(false);
        expect(validation.issues.map((issue) => issue.code)).toEqual(expect.arrayContaining(['missing-shift-short-name']));
        expect(canGoNext(extraShiftDraft)).toBe(false);
    });

    it('requires day, evening, night, and off classifications before continuing', () => {
        const initialDraft = createInitialDraft();
        const eveningShift = initialDraft.shiftTypes.find((shiftType) => shiftType.classification === 'EVENING');

        if (!eveningShift) {
            throw new Error('default evening shift type is required for this test');
        }

        const missingEveningDraft = updateShiftTypeDraft(
            {
                ...initialDraft,
                currentStep: 4,
            },
            eveningShift.id,
            {classification: 'OTHER_WORK'},
        );
        const validation = getStepValidation(missingEveningDraft, 4);

        expect(validation.issues).toEqual(expect.arrayContaining([{code: 'missing-required-shift-types', step: 4}]));
        expect(canGoNext(missingEveningDraft)).toBe(false);
    });

    it('requires exactly one active shift type for every required rotation and classification pair', () => {
        const initialDraft = createInitialDraft();
        const withExtraShift = addShiftTypeDraft({...initialDraft, currentStep: 4});
        const extraShift = withExtraShift.shiftTypes[withExtraShift.shiftTypes.length - 1]!;
        const duplicatedDayDraft = updateShiftTypeDraft(withExtraShift, extraShift.id, {
            name: '추가 데이',
            shortName: 'A',
            classification: 'DAY',
            rotationSystem: 'THREE',
            startTime: '07:00',
            endTime: '15:00',
        });
        const validation = getStepValidation(duplicatedDayDraft, 4);

        expect(validation.issues).toEqual(expect.arrayContaining([{code: 'duplicate-required-shift-types', step: 4}]));
        expect(canGoNext(duplicatedDayDraft)).toBe(false);
    });

    it('혼합 교대의 자유로운 교대제 선택은 유지하고 다음 단계에서 잘못된 조합을 막는다', () => {
        const mixedDraft = updateRotationModeDraft({...createInitialDraft(), currentStep: 4}, 'MIXED');
        const eveningShift = mixedDraft.shiftTypes.find(
            (shiftType) => shiftType.classification === 'EVENING' && shiftType.rotationSystem === 'THREE',
        );

        if (!eveningShift) {
            throw new Error('three-shift evening type is required for this test');
        }

        const invalidRotationDraft = updateShiftTypeDraft(mixedDraft, eveningShift.id, {rotationSystem: 'TWO'});

        expect(invalidRotationDraft.shiftTypes.find((shiftType) => shiftType.id === eveningShift.id)?.rotationSystem).toBe('TWO');
        expect(getStepValidation(invalidRotationDraft, 4).issues).toEqual(
            expect.arrayContaining([{code: 'invalid-shift-rotation', step: 4, targetId: eveningShift.id}]),
        );
        expect(canGoNext(invalidRotationDraft)).toBe(false);
    });

    it.each(['THREE', 'TWO'] as const)('blocks duplicate types with an incompatible imported rotation in a %s ward', (rotationMode) => {
        const draft = updateRotationModeDraft({...createInitialDraft(), currentStep: 4}, rotationMode);
        const day = draft.shiftTypes.find((shift) => shift.classification === 'DAY')!;
        const extra = {
            ...day,
            id: 'extra-day',
            name: '별도 주간',
            shortName: 'ⓓ',
            rotationSystem: rotationMode === 'THREE' ? ('TWO' as const) : ('THREE' as const),
        };
        const duplicated = {...draft, shiftTypes: [...draft.shiftTypes, extra]};

        expect(getStepValidation(duplicated).issues).toContainEqual({code: 'duplicate-required-shift-types', step: 4});
        expect(canGoNext(duplicated)).toBe(false);

        for (const patch of [{isActive: false}, {mappingStatus: 'UNASSIGNED' as const}]) {
            const ignored = {...draft, shiftTypes: [...draft.shiftTypes, {...extra, ...patch}]};

            expect(getStepValidation(ignored).issues).not.toContainEqual({code: 'duplicate-required-shift-types', step: 4});
        }
    });

    it('blocks duplicate shift short names', () => {
        const initialDraft = createInitialDraft();
        const firstShift = initialDraft.shiftTypes[0];
        const secondShift = initialDraft.shiftTypes[1];

        if (!firstShift || !secondShift) {
            throw new Error('base shift types are required for this test');
        }

        const duplicateDraft = updateShiftTypeDraft(
            {
                ...initialDraft,
                currentStep: 4,
            },
            secondShift.id,
            {
                name: firstShift.name,
                shortName: firstShift.shortName,
            },
        );
        const validation = getStepValidation(duplicateDraft, 4);

        expect(validation.issues).toEqual(
            expect.arrayContaining([
                {code: 'duplicate-shift-short-name', step: 4, targetId: firstShift.id},
                {code: 'duplicate-shift-short-name', step: 4, targetId: secondShift.id},
            ]),
        );
        expect(canGoNext(duplicateDraft)).toBe(false);
    });

    it('allows shift short names that share the same keyboard entry key', () => {
        const initialDraft = createInitialDraft();
        const firstShift = initialDraft.shiftTypes[0];
        const secondShift = initialDraft.shiftTypes[1];

        if (!firstShift || !secondShift) {
            throw new Error('base shift types are required for this test');
        }

        const duplicateDraft = updateShiftTypeDraft(
            {
                ...initialDraft,
                currentStep: 4,
            },
            secondShift.id,
            {
                name: 'Unique shift',
                shortName: `${firstShift.shortName}X`,
            },
        );
        const validation = getStepValidation(duplicateDraft, 4);

        expect(validation.issues).not.toContainEqual(expect.objectContaining({code: 'duplicate-shift-short-name'}));
        expect(canGoNext(duplicateDraft)).toBe(true);
    });

    it.each([
        {existingCode: 'A1', expectedAnnualLeave: 'A'},
        {existingCode: 'A', expectedAnnualLeave: 'L'},
    ])('reserves complete existing codes when restoring annual leave: $existingCode', ({existingCode, expectedAnnualLeave}) => {
        const initial = createInitialDraft();
        const customShift = {
            ...initial.shiftTypes[0]!,
            id: 'custom-shift',
            name: 'Custom',
            shortName: existingCode,
            classification: 'OTHER_WORK' as const,
            rotationSystem: 'NONE' as const,
            autoSeeded: false,
        };
        const initialShifts = [{date: '2026-11-01', shiftShortName: existingCode}];
        const draft = {
            ...initial,
            shiftTypes: [...initial.shiftTypes.filter((shift) => shift.classification !== 'ANNUAL_LEAVE'), customShift],
            nurses: initial.nurses.map((nurse) => ({...nurse, initialShifts})),
        };
        const restored = ensureOnboardingAnnualLeave(draft);

        expect(restored.shiftTypes.find((shift) => shift.classification === 'ANNUAL_LEAVE')?.shortName).toBe(expectedAnnualLeave);
        expect(restored.shiftTypes.find((shift) => shift.id === customShift.id)).toEqual(customShift);
        expect(restored.nurses.map((nurse) => nurse.initialShifts)).toEqual(draft.nurses.map((nurse) => nurse.initialShifts));
    });

    it('allows three-character keyboard abbreviations and blocks invalid first keys', () => {
        const initialDraft = createInitialDraft();
        const firstShift = initialDraft.shiftTypes[0];

        if (!firstShift) {
            throw new Error('base shift type is required for this test');
        }

        const symbolDraft = updateShiftTypeDraft(
            {
                ...initialDraft,
                currentStep: 4,
            },
            firstShift.id,
            {shortName: '_10'},
        );

        expect(getStepValidation(symbolDraft, 4).issues).not.toEqual(
            expect.arrayContaining([{code: 'invalid-shift-short-name', step: 4, targetId: firstShift.id}]),
        );

        const koreanDraft = updateShiftTypeDraft(symbolDraft, firstShift.id, {shortName: '교육'});

        expect(getStepValidation(koreanDraft, 4).issues).not.toEqual(
            expect.arrayContaining([{code: 'invalid-shift-short-name', step: 4, targetId: firstShift.id}]),
        );

        const invalidFirstKeyDraft = updateShiftTypeDraft(symbolDraft, firstShift.id, {shortName: '💡'});

        expect(getStepValidation(invalidFirstKeyDraft, 4).issues).toEqual(
            expect.arrayContaining([{code: 'invalid-shift-short-name', step: 4, targetId: firstShift.id}]),
        );

        const tooLongDraft = updateShiftTypeDraft(symbolDraft, firstShift.id, {shortName: 'ABCD'});

        expect(getStepValidation(tooLongDraft, 4).issues).toEqual(
            expect.arrayContaining([{code: 'invalid-shift-short-name', step: 4, targetId: firstShift.id}]),
        );
    });

    it('preserves an explicitly configured OFF abbreviation through edits and final payloads', () => {
        const initial = createInitialDraft();
        const teamId = initial.teams[0]!.id;
        const off = initial.shiftTypes.find((type) => type.classification === 'OFF')!;
        const schedule = {
            year: 2026,
            month: 11,
            rows: [{id: 'row', nurseId: null, name: '佐藤 美咲', divisionNum: 1, shifts: {'1': 'O', '2': 'D'}}],
        };
        const entered = applyScheduleInputDraft(initial, teamId, schedule);
        const renamed = updateShiftTypeDraft(entered, off.id, {shortName: 'OFF'});
        const restoredSchedule = renamed.scheduleInputs[teamId]!['2026-11']!;
        const updated = applyScheduleInputDraft(renamed, teamId, {
            ...restoredSchedule,
            rows: restoredSchedule.rows.map((row) => ({...row, shifts: {...row.shifts, '1': 'OFF'}})),
        });

        expect(updated.scheduleInputs[teamId]!['2026-11']!.rows[0]!.shifts).toEqual({'1': 'OFF', '2': 'D'});
        expect(updated.nurses[0]!.initialShifts).toEqual([
            {date: '2026-11-01', shiftShortName: 'OFF'},
            {date: '2026-11-02', shiftShortName: 'D'},
        ]);
        expect(updated.shiftTypes.filter((type) => type.classification === 'OFF')).toEqual([
            expect.objectContaining({id: off.id, shortName: 'OFF'}),
        ]);

        const payload = buildCreateWardPayload(updated);

        expect(payload.wardShiftTypes).toContainEqual(expect.objectContaining({shortName: 'OFF', classification: 'OFF'}));
        expect(payload.shiftTeams[0]!.nurses?.[0]?.initialShifts).toEqual(updated.nurses[0]!.initialShifts);
    });

    it('keeps the legacy raw OFF alias normalized to O until an explicit OFF type exists', () => {
        const initial = createInitialDraft();
        const teamId = initial.teams[0]!.id;
        const updated = applyScheduleInputDraft(initial, teamId, {
            year: 2026,
            month: 11,
            rows: [{id: 'raw-row', nurseId: null, name: '佐藤 美咲', divisionNum: 1, shifts: {'1': 'OFF'}}],
        });

        expect(updated.nurses[0]!.initialShifts).toEqual([{date: '2026-11-01', shiftShortName: 'O'}]);
        expect(updated.shiftTypes.find((type) => type.classification === 'OFF')?.shortName).toBe('O');
    });

    it('distinguishes an explicitly configured OFF work code from the O rest code', () => {
        const initial = addShiftTypeDraft(createInitialDraft());
        const custom = initial.shiftTypes.find((type) => !type.shortName)!;
        const configured = updateShiftTypeDraft(initial, custom.id, {
            shortName: 'OFF',
            name: 'サポート',
            classification: 'OTHER_WORK',
            rotationSystem: 'NONE',
            startTime: '09:00',
            endTime: '18:00',
        });
        const teamId = configured.teams[0]!.id;
        const entered = applyScheduleInputDraft(configured, teamId, {
            year: 2026,
            month: 11,
            rows: [{id: 'row', nurseId: null, name: '佐藤 美咲', divisionNum: 1, shifts: {'1': 'OFF', '2': 'O'}}],
        });
        const payload = buildCreateWardPayload(entered);

        expect(payload.wardShiftTypes).toEqual(
            expect.arrayContaining([
                expect.objectContaining({shortName: 'OFF', classification: 'OTHER_WORK'}),
                expect.objectContaining({shortName: 'O', classification: 'OFF'}),
            ]),
        );
        expect(payload.shiftTeams[0]?.nurses?.[0]?.initialShifts).toEqual([
            {date: '2026-11-01', shiftShortName: 'OFF'},
            {date: '2026-11-02', shiftShortName: 'O'},
        ]);
    });

    it('adds more than twenty shift types while preserving nurses and their existing schedules', () => {
        const initial = createInitialDraft();
        const draft = {
            ...initial,
            nurses: initial.nurses.map((nurse) => ({
                ...nurse,
                initialShifts: [{date: '2026-11-01', shiftShortName: 'D'}],
            })),
        };
        let next = draft;

        for (let count = draft.shiftTypes.length; count < 25; count += 1) {
            next = addShiftTypeDraft(next);
            expect(next.shiftTypes).toHaveLength(count + 1);
        }

        const addedIds = next.shiftTypes.slice(draft.shiftTypes.length).map((type) => type.id);

        expect(new Set(next.shiftTypes.map((type) => type.id)).size).toBe(25);
        expect(next.shiftTypes.slice(0, draft.shiftTypes.length)).toEqual(draft.shiftTypes);
        expect(next.nurses).toEqual(
            draft.nurses.map((nurse) => ({...nurse, possibleShiftTypeIds: [...nurse.possibleShiftTypeIds, ...addedIds]})),
        );
        expect(draft.shiftTypes).toHaveLength(initial.shiftTypes.length);
        expect(draft.nurses[0]?.possibleShiftTypeIds).toEqual(initial.nurses[0]?.possibleShiftTypeIds);
    });

    it('allows one hundred active shift types and keeps the draft intact at the shared limit', () => {
        expect(MAX_ONBOARDING_SHIFT_TYPES).toBe(100);
        let draft = createInitialDraft();

        for (let count = draft.shiftTypes.length; count < MAX_ONBOARDING_SHIFT_TYPES; count += 1) {
            draft = addShiftTypeDraft(draft);
        }

        expect(draft.shiftTypes).toHaveLength(100);
        expect(addShiftTypeDraft(draft)).toBe(draft);
    });

    it('can add a shift after importing more than ten source codes without changing imported cells', () => {
        const shifts = Object.fromEntries(Array.from({length: 16}, (_, index) => [String(index + 1), `X${index}`]));
        const {draft: imported} = applyUploadedScheduleTemplateDraft(prepareManualEntryDraft(createInitialDraft()), {
            fileName: 'many-shift-types.xlsx',
            year: 2026,
            month: 11,
            teamSchedules: [{teamName: '病棟', rows: [{name: '佐藤美咲', shifts}]}],
        });
        const added = addShiftTypeDraft(imported);
        const newType = added.shiftTypes[added.shiftTypes.length - 1]!;

        expect(imported.shiftTypes.length).toBeGreaterThan(10);
        expect(added.shiftTypes).toHaveLength(imported.shiftTypes.length + 1);
        expect(added.shiftTypes.slice(0, -1)).toEqual(imported.shiftTypes);
        expect(added.scheduleInputs).toEqual(imported.scheduleInputs);
        expect(added.nurses).toEqual(
            imported.nurses.map((nurse) => ({...nurse, possibleShiftTypeIds: [...nurse.possibleShiftTypeIds, newType.id]})),
        );
    });

    it('uses dedicated default colors for core and newly added shift types', () => {
        const draft = createInitialDraft();
        const withAdditionalShift = addShiftTypeDraft(draft);

        expect(draft.shiftTypes.map((shiftType) => shiftType.color)).toEqual([
            ...DEFAULT_SHIFT_TYPE_COLORS.slice(0, 4),
            DEFAULT_SHIFT_TYPE_COLORS[8],
        ]);
        expect(withAdditionalShift.shiftTypes[5]?.color).toBe(DEFAULT_SHIFT_TYPE_COLORS[5]);
        expect(
            withAdditionalShift.nurses.every((nurse) => nurse.possibleShiftTypeIds.includes(withAdditionalShift.shiftTypes[5]?.id ?? '')),
        ).toBe(true);
    });

    it('deletes a team and all nurses in that team', () => {
        const draft = createInitialDraft();
        const targetTeamId = draft.teams[0]?.id ?? '';
        const teamNurseIds = draft.nurses.filter((nurse) => nurse.teamId === targetTeamId).map((nurse) => nurse.id);
        const nextDraft = deleteTeamDraft(draft, targetTeamId);

        expect(nextDraft.teams.some((team) => team.id === targetTeamId)).toBe(false);
        expect(nextDraft.nurses.some((nurse) => teamNurseIds.includes(nurse.id))).toBe(false);
    });

    it('adds a nurse with all shift types selected by default', () => {
        const draft = createInitialDraft();
        const teamId = draft.teams[0]?.id ?? '';
        const nextDraft = addNurseDraft(draft, teamId);
        const addedNurse = nextDraft.nurses[nextDraft.nurses.length - 1];

        expect(addedNurse).toBeDefined();
        expect(addedNurse?.possibleShiftTypeIds).toEqual(nextDraft.shiftTypes.map((shiftType) => shiftType.id));
    });

    it('preserves existing team month schedules when another month is edited', () => {
        const draft = createInitialDraft();
        const teamId = draft.teams[0]?.id ?? '';
        const mayDraft = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [{id: 'may-row', nurseId: null, name: '김하늘', shifts: {'1': 'D'}}],
        });
        const juneDraft = applyScheduleInputDraft(mayDraft, teamId, {
            year: 2026,
            month: 6,
            rows: [{id: 'june-row', nurseId: null, name: '김하늘', shifts: {'1': 'E'}}],
        });

        expect(juneDraft.scheduleInputs[teamId]?.['2026-05']?.rows[0]?.shifts).toEqual({'1': 'D'});
        expect(juneDraft.scheduleInputs[teamId]?.['2026-06']?.rows[0]?.shifts).toEqual({'1': 'E'});
        expect(juneDraft.nurses.find((nurse) => nurse.name === '김하늘')?.possibleShiftTypeIds).toEqual(
            juneDraft.shiftTypes.map((shiftType) => shiftType.id),
        );
    });

    it('recalculates only the nurse whose working codes changed in the edited grid', () => {
        const original = createInitialDraft();
        const team = original.teams[0]!.id;
        const withRoster = applyScheduleInputDraft(original, team, {
            year: 2026,
            month: 11,
            rows: [
                {id: 'r1', nurseId: null, name: 'Kim', shifts: {'1': 'N', '2': 'O'}},
                {id: 'r2', nurseId: null, name: 'Lee', shifts: {'1': 'D', '2': 'E'}},
                {id: 'r3', nurseId: null, name: 'Park', shifts: {}},
            ],
        });
        const nurseStep = goToStep(withRoster, 5);
        const [kim, lee] = nurseStep.nurses;
        const night = nurseStep.shiftTypes.find((type) => type.shortName === 'N')!;
        const day = nurseStep.shiftTypes.find((type) => type.shortName === 'D')!;
        const edited = updateNurseDraft(updateNurseDraft(nurseStep, kim!.id, {possibleShiftTypeIds: [night.id, day.id]}), lee!.id, {
            possibleShiftTypeIds: [day.id],
        });
        const schedule = edited.scheduleInputs[team]!['2026-11']!;
        const corrected = applyScheduleInputDraft(edited, team, {
            ...schedule,
            rows: schedule.rows.map((row) => (row.nurseId === kim!.id ? {...row, shifts: {'1': 'E', '2': 'O'}} : row)),
        });
        const final = goToStep(corrected, 5);
        const work = final.nurses.map((nurse) =>
            final.shiftTypes.filter((type) => !type.isOff && nurse.possibleShiftTypeIds.includes(type.id)).map((type) => type.shortName),
        );

        expect(work).toEqual([['E'], ['D'], final.shiftTypes.filter((type) => !type.isOff).map((type) => type.shortName)]);
    });

    it('removes a schedule-derived nurse when their name cell is cleared', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]?.id ?? '';
        const withNurses = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {id: 'row-a', nurseId: null, name: 'Nurse A', shifts: {'1': 'D'}},
                {id: 'row-b', nurseId: null, name: 'Nurse B', shifts: {'1': 'E'}},
            ],
        });
        const [nurseARow, nurseBRow] = withNurses.scheduleInputs[teamId]?.['2026-05']?.rows ?? [];
        const clearedDraft = applyScheduleInputDraft(withNurses, teamId, {
            year: 2026,
            month: 5,
            rows: [{...nurseARow!, name: ''}, nurseBRow!],
        });

        expect(clearedDraft.nurses.map((nurse) => nurse.name)).toEqual(['Nurse B']);
        expect(clearedDraft.scheduleInputs[teamId]?.['2026-05']?.rows[0]?.nurseId).toBeNull();
    });

    it('blocks schedule input rows that have shifts without a nurse name', () => {
        const draft = {
            ...prepareManualEntryDraft(createInitialDraft()),
            currentStep: 3 as const,
        };
        const teamId = draft.teams[0]?.id ?? '';
        const invalidDraft = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [{id: 'row-a', nurseId: null, name: '', shifts: {'1': 'D'}}],
        });
        const validation = getStepValidation(invalidDraft, 3);

        expect(validation.isValid).toBe(false);
        expect(validation.issues).toEqual([{code: 'schedule-row-missing-nurse-name', step: 3, targetId: 'row-a'}]);
        expect(canGoNext(invalidDraft)).toBe(false);
    });

    it('keeps nurses that still appear in another schedule month', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]?.id ?? '';
        const mayDraft = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [{id: 'may-row', nurseId: null, name: 'Nurse A', shifts: {'1': 'D'}}],
        });
        const juneDraft = applyScheduleInputDraft(mayDraft, teamId, {
            year: 2026,
            month: 6,
            rows: [{id: 'june-row', nurseId: null, name: 'Nurse B', shifts: {'1': 'E'}}],
        });
        const clearedMayDraft = applyScheduleInputDraft(juneDraft, teamId, {
            year: 2026,
            month: 5,
            rows: [],
        });

        expect(clearedMayDraft.nurses.map((nurse) => nurse.name)).toEqual(['Nurse B']);
        expect(clearedMayDraft.scheduleInputs[teamId]?.['2026-06']?.rows[0]?.name).toBe('Nurse B');
    });

    it('clears sample nurses when starting manual entry without an upload', () => {
        const draft = createInitialDraft();
        const manualDraft = prepareManualEntryDraft(draft);

        expect(manualDraft.teams).toHaveLength(1);
        expect(manualDraft.nurses).toEqual([]);
        expect(manualDraft.constraintCandidates).toEqual([]);
    });

    it('removes deleted shift ids from nurse possible shifts', () => {
        const draft = createInitialDraft();
        const deletedShiftId = draft.shiftTypes[0]?.id ?? '';
        const nextDraft = deleteShiftTypeDraft(draft, deletedShiftId);

        expect(nextDraft.shiftTypes.some((shiftType) => shiftType.id === deletedShiftId)).toBe(false);
        expect(nextDraft.nurses.every((nurse) => !nurse.possibleShiftTypeIds.includes(deletedShiftId))).toBe(true);
    });

    it('allows abbreviation edits for a previous-schedule shift type while keeping deletion locked', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]!.id;
        const withPreviousShift = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [{id: 'row-1', nurseId: null, name: 'Nurse A', shifts: {'1': 'N'}}],
        });
        const previousShiftType = withPreviousShift.shiftTypes.find((shiftType) => shiftType.shortName === 'N')!;
        const withClassification = updateShiftTypeDraft(withPreviousShift, previousShiftType.id, {
            classification: 'DAY',
            isOff: false,
            isCounted: true,
        });
        const withRename = updateShiftTypeDraft(withClassification, previousShiftType.id, {shortName: 'F'});
        const withDeleteAttempt = deleteShiftTypeDraft(withRename, previousShiftType.id);

        expect(previousShiftType.protectedByPreviousSchedule).toBe(true);
        expect(withRename.shiftTypes.find((shiftType) => shiftType.id === previousShiftType.id)).toMatchObject({
            shortName: 'F',
            classification: 'DAY',
        });
        expect(withRename.scheduleInputs[teamId]?.['2026-05']?.rows[0]?.shifts).toEqual({'1': 'N'});
        expect(withDeleteAttempt.shiftTypes.some((shiftType) => shiftType.id === previousShiftType.id)).toBe(true);
    });

    it('flags empty teams and missing nurse names in nurse steps', () => {
        const draft = createInitialDraft();
        const {draft: draftWithTeam} = addTeamDraft({
            ...draft,
            currentStep: 5,
        });
        const nurseId = draftWithTeam.nurses[0]?.id ?? '';
        const invalidDraft = updateNurseDraft(draftWithTeam, nurseId, {name: ''});
        const validation = getStepValidation(invalidDraft, 5);

        expect(validation.isValid).toBe(false);
        expect(validation.issues.map((issue) => issue.code)).toEqual(expect.arrayContaining(['empty-team-nurses', 'missing-nurse-name']));
        expect(canGoNext(invalidDraft)).toBe(false);
    });

    it('rejects incomplete jamo and accepts complete single-character names', () => {
        const draft = createInitialDraft();
        const nurseId = draft.nurses[0]?.id ?? '';
        const jamoNameDraft = updateNurseDraft(
            {
                ...draft,
                currentStep: 5,
            },
            nurseId,
            {name: 'ㄱㅣㅁ'},
        );
        const shortKoreanNameDraft = updateNurseDraft(jamoNameDraft, nurseId, {name: '홍'});

        expect(getStepValidation(jamoNameDraft, 5).issues).toEqual(
            expect.arrayContaining([{code: 'invalid-nurse-name', step: 5, targetId: nurseId}]),
        );
        expect(getStepValidation(shortKoreanNameDraft, 5).issues).not.toEqual(
            expect.arrayContaining([{code: 'invalid-nurse-name', step: 5, targetId: nurseId}]),
        );
        expect(canGoNext(shortKoreanNameDraft)).toBe(false);
    });

    it('allows ordinary and normalized fullwidth spaces in nurse names', () => {
        const draft = {
            ...createInitialDraft(),
            currentStep: 5 as const,
        };
        const nurseId = draft.nurses[0]?.id ?? '';
        const validNames = [
            '신규 간호사 1',
            'Nurse 1',
            '山田 花子',
            '　山田　花子　',
            '김　길동',
            '佐藤・美咲',
            'ジョン・スミス',
            '木ノ内',
            'サハコタ',
            '野崎',
            '関根昌代',
            '佐藤蘭',
            '増田',
            'たなか',
            'ヤマダ',
            'ﾔﾏﾀﾞ･ﾀﾛｳ',
            'ＡＢ１２',
            '髙﨑',
            '𠮷田',
            '〇山',
            '山田\u{E0100}',
            'カ\u3099ナ',
            'セ\u309a',
            '山田゛',
            'ㇷ\u309a',
            'Nguyễn',
            'น้ำฝน',
        ];

        validNames.forEach((name) => {
            const validDraft = updateNurseDraft(draft, nurseId, {name});

            expect(getStepValidation(validDraft, 5).issues).not.toEqual(
                expect.arrayContaining([{code: 'invalid-nurse-name', step: 5, targetId: nurseId}]),
            );
        });
    });

    it('rejects unsupported nurse name separators and special characters', () => {
        const draft = {
            ...createInitialDraft(),
            currentStep: 5 as const,
        };
        const nurseId = draft.nurses[0]?.id ?? '';
        const invalidNames = [
            'Nurse_1',
            '김\t길동',
            '김\n길동',
            '\t山田',
            '山田\n',
            '山田\u200B花子',
            '🙂',
            '・',
            '\u3099',
            '゛',
            '\u0301山田',
            '山田 \u3099',
            '・ー･ｰﾞﾟ',
        ];

        invalidNames.forEach((name) => {
            const invalidDraft = updateNurseDraft(draft, nurseId, {name});

            expect(getStepValidation(invalidDraft, 5).issues).toEqual(
                expect.arrayContaining([{code: 'invalid-nurse-name', step: 5, targetId: nurseId}]),
            );
        });
    });

    it('allows off shifts without times but blocks working shifts without times', () => {
        const draft = createInitialDraft();
        const offShiftId = draft.shiftTypes.find((shiftType) => shiftType.isOff)?.id ?? '';
        const workingShiftId = draft.shiftTypes.find((shiftType) => !shiftType.isOff)?.id ?? '';
        const withoutOffTimes = updateShiftTypeDraft(draft, offShiftId, {startTime: '', endTime: ''});
        const withoutWorkingStartTime = updateShiftTypeDraft(withoutOffTimes, workingShiftId, {startTime: ''});
        const validation = getStepValidation(withoutWorkingStartTime, 4);

        expect(validation.issues).toEqual(expect.arrayContaining([{code: 'missing-shift-time', step: 4, targetId: workingShiftId}]));
        expect(validation.issues).not.toEqual(expect.arrayContaining([{code: 'missing-shift-time', step: 4, targetId: offShiftId}]));
    });

    it('flags invalid shift time format', () => {
        const draft = createInitialDraft();
        const workingShiftId = draft.shiftTypes.find((shiftType) => shiftType.classification === 'DAY')?.id ?? '';
        const invalidFormatDraft = updateShiftTypeDraft(
            {
                ...draft,
                currentStep: 4,
            },
            workingShiftId,
            {startTime: '24:00'},
        );
        const validation = getStepValidation(invalidFormatDraft, 4);

        expect(validation.issues).toEqual(expect.arrayContaining([{code: 'invalid-shift-time-format', step: 4, targetId: workingShiftId}]));
        expect(canGoNext(invalidFormatDraft)).toBe(false);
    });

    it('allows overnight shift times for any working shift type', () => {
        const draft = createInitialDraft();
        const dayShiftId = draft.shiftTypes.find((shiftType) => shiftType.classification === 'DAY')?.id ?? '';
        const overnightDraft = updateShiftTypeDraft(
            {
                ...draft,
                currentStep: 4,
            },
            dayShiftId,
            {
                startTime: '16:30',
                endTime: '00:30',
            },
        );
        const validation = getStepValidation(overnightDraft, 4);

        expect(validation.issues).not.toEqual(expect.arrayContaining([{code: 'invalid-shift-time-order', step: 4, targetId: dayShiftId}]));
        expect(canGoNext(overnightDraft)).toBe(true);
    });

    it('flags invalid shift time order when start and end times are the same', () => {
        const draft = createInitialDraft();
        const dayShiftId = draft.shiftTypes.find((shiftType) => shiftType.classification === 'DAY')?.id ?? '';
        const invalidOrderDraft = updateShiftTypeDraft(
            {
                ...draft,
                currentStep: 4,
            },
            dayShiftId,
            {
                startTime: '12:00',
                endTime: '12:00',
            },
        );
        const validation = getStepValidation(invalidOrderDraft, 4);

        expect(validation.issues).toEqual(expect.arrayContaining([{code: 'invalid-shift-time-order', step: 4, targetId: dayShiftId}]));
        expect(canGoNext(invalidOrderDraft)).toBe(false);
    });

    it('allows overnight order for night shifts', () => {
        const draft = createInitialDraft();
        const nightShiftId = draft.shiftTypes.find((shiftType) => shiftType.classification === 'NIGHT')?.id;
        const validation = getStepValidation(
            {
                ...draft,
                currentStep: 4,
            },
            3,
        );
        const nightOrderIssue = validation.issues.find(
            (issue) => issue.code === 'invalid-shift-time-order' && issue.targetId === nightShiftId,
        );

        expect(nightOrderIssue).toBeUndefined();
    });

    it('reports empty-team when all onboarding teams are removed', () => {
        const draft = createInitialDraft();
        const withoutTeams = {
            ...draft,
            currentStep: 5 as const,
            teams: [],
            nurses: [],
        };
        const validation = getStepValidation(withoutTeams, 5);

        expect(validation.isValid).toBe(false);
        expect(validation.issues).toEqual([{code: 'empty-team', step: 5}]);
        expect(canGoNext(withoutTeams)).toBe(false);
    });

    it('keeps nurse order changes scoped to the active team', () => {
        const draft = createInitialDraft();
        const activeTeamId = draft.teams[0]?.id ?? '';
        const otherTeamId = draft.teams[1]?.id ?? '';
        const otherTeamNurse = {
            ...draft.nurses[0]!,
            id: 'other-team-nurse',
            teamId: otherTeamId,
            name: '다른 팀 간호사',
        };
        const draftWithOtherTeamNurse = {
            ...draft,
            nurses: [...draft.nurses, otherTeamNurse],
        };
        const teamNursesBefore = draftWithOtherTeamNurse.nurses.filter((nurse) => nurse.teamId === activeTeamId);
        const reordered = reorderNursesWithinTeam(draftWithOtherTeamNurse, activeTeamId, {
            source: {droppableId: activeTeamId, index: 0},
            destination: {droppableId: activeTeamId, index: 1},
        });
        const teamNursesAfter = reordered.nurses.filter((nurse) => nurse.teamId === activeTeamId);

        expect(teamNursesAfter[0]?.id).toBe(teamNursesBefore[1]?.id);
        expect(reordered.nurses.find((nurse) => nurse.id === otherTeamNurse.id)?.teamId).toBe(otherTeamId);
    });

    it('reorders shift types while keeping their configuration intact', () => {
        const draft = createInitialDraft();
        const firstShiftType = draft.shiftTypes[0]!;
        const secondShiftType = draft.shiftTypes[1]!;
        const reordered = reorderShiftTypes(draft, {
            source: {droppableId: 'onboarding-shift-types', index: 0},
            destination: {droppableId: 'onboarding-shift-types', index: 1},
        });

        expect(reordered.shiftTypes.map((shiftType) => shiftType.id)).toEqual([
            secondShiftType.id,
            firstShiftType.id,
            ...draft.shiftTypes.slice(2).map((shiftType) => shiftType.id),
        ]);
        expect(reordered.shiftTypes[0]).toEqual(secondShiftType);
        expect(reordered.shiftTypes[1]).toEqual(firstShiftType);
    });

    it('keeps a cross-group shift type drag exactly where the user placed it', () => {
        const draft = createInitialDraft();
        const offShiftType = draft.shiftTypes[3]!;
        const reordered = reorderShiftTypes(draft, {
            source: {droppableId: 'onboarding-shift-types', index: 3},
            destination: {droppableId: 'onboarding-shift-types', index: 0},
        });

        expect(reordered.shiftTypes[0]).toEqual(offShiftType);
        expect(reordered.shiftTypes.slice(1).map((shiftType) => shiftType.id)).toEqual(
            draft.shiftTypes.filter((shiftType) => shiftType.id !== offShiftType.id).map((shiftType) => shiftType.id),
        );
    });

    it('reorders only active shift types when an archived type is present', () => {
        const draft = createInitialDraft();
        const archivedShiftType = {...draft.shiftTypes[1]!, id: 'archived-shift', isActive: false};
        const draftWithArchivedShiftType = {
            ...draft,
            shiftTypes: [draft.shiftTypes[0]!, archivedShiftType, draft.shiftTypes[2]!, draft.shiftTypes[3]!],
        };
        const reordered = reorderShiftTypes(draftWithArchivedShiftType, {
            source: {droppableId: 'onboarding-shift-types', index: 0},
            destination: {droppableId: 'onboarding-shift-types', index: 1},
        });

        expect(reordered.shiftTypes.map((shiftType) => shiftType.id)).toEqual([
            draft.shiftTypes[2]!.id,
            archivedShiftType.id,
            draft.shiftTypes[0]!.id,
            draft.shiftTypes[3]!.id,
        ]);
    });

    it('allows completion only when step 5 validation passes', () => {
        const draft = createInitialDraft();
        const withSecondTeamNurse = addNurseDraft(draft, draft.teams[1]!.id);
        const withAllTeamNurses = addNurseDraft(withSecondTeamNurse, draft.teams[2]!.id);
        const step4Draft = {
            ...withAllTeamNurses,
            currentStep: 5 as const,
            hospitalName: '듀팅병원',
            wardName: '중환자실',
        };
        const validNurseDraft = updateNurseDraft(step4Draft, step4Draft.nurses[0]!.id, {name: '홍길동'});

        expect(canComplete(validNurseDraft)).toBe(true);

        const invalidDraft = updateNurseDraft(validNurseDraft, validNurseDraft.nurses[0]!.id, {name: ''});

        expect(canComplete(invalidDraft)).toBe(false);
    });

    it('converts manual schedule input rows into initial shifts for save payload', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]!.id;
        const nextDraft = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: 'row-1',
                    nurseId: null,
                    name: '김하늘',
                    shifts: {
                        '1': 'D',
                        '2': '/',
                        '3': '-',
                        '4': 'OFF',
                        '5': '휴무',
                        '6': '교육',
                    },
                },
            ],
        });
        const nurse = nextDraft.nurses.find((candidate) => candidate.name === '김하늘');
        const customShiftType = nextDraft.shiftTypes.find((shiftType) => shiftType.shortName === '교육');

        expect(nurse?.initialShifts).toEqual([
            {date: '2026-05-01', shiftShortName: 'D'},
            {date: '2026-05-02', shiftShortName: '/'},
            {date: '2026-05-03', shiftShortName: '/'},
            {date: '2026-05-04', shiftShortName: '/'},
            {date: '2026-05-05', shiftShortName: '/'},
            {date: '2026-05-06', shiftShortName: '교육'},
        ]);
        expect(customShiftType).toEqual(
            expect.objectContaining({
                name: '교육',
                shortName: '교육',
                color: expect.stringMatching(/^#[0-9A-F]{6}$/),
                isOff: false,
                classification: 'OTHER_WORK',
            }),
        );
        expect(customShiftType?.color).not.toBe('#BFC7D4');
        expect(nextDraft.scheduleInputs[teamId]?.['2026-05']?.rows[0]?.nurseId).toBe(nurse?.id);
    });

    it('uses the uploaded off symbol as the representative off shift type', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const {draft: nextDraft} = applyUploadedScheduleTemplateDraft(draft, {
            fileName: 'schedule-template.xlsx',
            year: 2026,
            month: 5,
            teamSchedules: [
                {
                    teamName: 'Team A',
                    rows: [
                        {
                            name: 'Nurse A',
                            shifts: {'1': '/', '2': '/', '3': '-'},
                        },
                    ],
                },
            ],
        });

        expect(nextDraft.shiftTypes.some((shiftType) => shiftType.shortName === 'O')).toBe(false);
        expect(nextDraft.shiftTypes.find((shiftType) => shiftType.shortName === '/')).toEqual(
            expect.objectContaining({shortName: '/', isDefault: true, isOff: true, classification: 'OFF'}),
        );
    });

    it('syncs custom shift types discovered only from an uploaded schedule template', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const {draft: nextDraft} = applyUploadedScheduleTemplateDraft(draft, {
            fileName: 'schedule-template.xlsx',
            year: 2026,
            month: 5,
            teamSchedules: [
                {
                    teamName: 'Team A',
                    rows: [
                        {
                            name: 'Nurse A',
                            shifts: {'1': 'CCC', '2': 'AAA'},
                        },
                    ],
                },
            ],
        });
        const customShiftTypes = nextDraft.shiftTypes.filter((shiftType) => ['AAA', 'CCC'].includes(shiftType.shortName));
        const nurse = nextDraft.nurses.find((candidate) => candidate.name === 'Nurse A');
        const teamId = nextDraft.teams[0]?.id ?? '';

        expect(customShiftTypes.map((shiftType) => shiftType.shortName)).toEqual(['CCC', 'AAA']);
        expect(customShiftTypes.map((shiftType) => shiftType.color)).toEqual([DEFAULT_SHIFT_TYPE_COLORS[4], DEFAULT_SHIFT_TYPE_COLORS[5]]);
        expect(nurse?.possibleShiftTypeIds).toEqual(nextDraft.shiftTypes.map((shiftType) => shiftType.id));
        expect(nextDraft.scheduleInputs[teamId]?.['2026-05']?.rows[0]?.shifts).toEqual({'1': 'CCC', '2': 'AAA'});
    });

    it('removes schedule-generated shift types when the entered code is cleared', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]!.id;
        const withCustomShift = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: 'row-1',
                    nurseId: null,
                    name: 'Nurse A',
                    shifts: {'1': 'X'},
                },
            ],
        });
        const customShiftTypeId = withCustomShift.shiftTypes.find((shiftType) => shiftType.shortName === 'X')?.id;
        const storedRow = withCustomShift.scheduleInputs[teamId]?.['2026-05']?.rows[0];
        const clearedDraft = applyScheduleInputDraft(withCustomShift, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: storedRow?.id ?? 'row-1',
                    nurseId: storedRow?.nurseId ?? null,
                    name: 'Nurse A',
                    shifts: {},
                },
            ],
        });

        expect(customShiftTypeId).toBeTruthy();
        expect(clearedDraft.shiftTypes.find((shiftType) => shiftType.shortName === 'X')).toBeUndefined();
        expect(clearedDraft.nurses.every((nurse) => !nurse.possibleShiftTypeIds.includes(customShiftTypeId ?? ''))).toBe(true);
    });

    it('uses only the latest schedule input codes when a previous code is corrected', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]!.id;
        const withWrongCode = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: 'row-1',
                    nurseId: null,
                    name: 'Nurse A',
                    shifts: {'1': 'X'},
                },
            ],
        });
        const correctedDraft = applyScheduleInputDraft(withWrongCode, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: 'row-1',
                    nurseId: withWrongCode.scheduleInputs[teamId]?.['2026-05']?.rows[0]?.nurseId ?? null,
                    name: 'Nurse A',
                    shifts: {'1': 'Y'},
                },
            ],
        });
        const nurse = correctedDraft.nurses.find((candidate) => candidate.name === 'Nurse A');

        expect(correctedDraft.shiftTypes.find((shiftType) => shiftType.shortName === 'X')).toBeUndefined();
        expect(correctedDraft.shiftTypes.find((shiftType) => shiftType.shortName === 'Y')).toEqual(
            expect.objectContaining({source: 'schedule-input', protectedByPreviousSchedule: true}),
        );
        expect(correctedDraft.scheduleInputs[teamId]?.['2026-05']?.rows[0]?.shifts).toEqual({'1': 'Y'});
        expect(nurse?.initialShifts).toEqual([{date: '2026-05-01', shiftShortName: 'Y'}]);
    });

    it('keeps a previous-schedule shift type when deletion is requested', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]!.id;
        const withCustomShift = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: 'row-1',
                    nurseId: null,
                    name: 'Nurse A',
                    shifts: {'1': 'A'},
                },
            ],
        });
        const customShiftTypeId = withCustomShift.shiftTypes.find((shiftType) => shiftType.shortName === 'A')?.id ?? '';
        const mappedDraft = updateShiftTypeDraft(withCustomShift, customShiftTypeId, {
            classification: 'OTHER_WORK',
            rotationSystem: 'NONE',
            isOff: false,
            isCounted: true,
            startTime: '09:00',
            endTime: '18:00',
        });
        const archivedDraft = deleteShiftTypeDraft(mappedDraft, customShiftTypeId);
        const archivedShiftType = archivedDraft.shiftTypes.find((shiftType) => shiftType.id === customShiftTypeId);
        const nurse = archivedDraft.nurses.find((candidate) => candidate.name === 'Nurse A');

        expect(archivedShiftType).toEqual(expect.objectContaining({shortName: 'A', protectedByPreviousSchedule: true}));
        expect(nurse?.possibleShiftTypeIds).toContain(customShiftTypeId);
        expect(nurse?.initialShifts).toEqual([{date: '2026-05-01', shiftShortName: 'A'}]);
        expect(getStepValidation({...archivedDraft, currentStep: 4}, 4).issues).toEqual(
            expect.arrayContaining([expect.objectContaining({code: 'missing-required-shift-types'})]),
        );
    });

    it('keeps a protected previous-schedule type when a new type uses another code', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]!.id;
        const withCustomShift = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: 'row-1',
                    nurseId: null,
                    name: 'Nurse A',
                    shifts: {'1': 'A'},
                },
            ],
        });
        const archivedShiftTypeId = withCustomShift.shiftTypes.find((shiftType) => shiftType.shortName === 'A')?.id ?? '';
        const archivedDraft = deleteShiftTypeDraft(withCustomShift, archivedShiftTypeId);
        const withNewShiftRow = addShiftTypeDraft(archivedDraft);
        const newShiftTypeId = withNewShiftRow.shiftTypes.find((shiftType) => shiftType.shortName === '')?.id ?? '';
        const restoredDraft = updateShiftTypeDraft(withNewShiftRow, newShiftTypeId, {shortName: 'B'});

        expect(restoredDraft.shiftTypes.filter((shiftType) => shiftType.shortName === 'A')).toHaveLength(1);
        expect(restoredDraft.shiftTypes.find((shiftType) => shiftType.id === archivedShiftTypeId)).toEqual(
            expect.objectContaining({shortName: 'A', protectedByPreviousSchedule: true}),
        );
        expect(restoredDraft.shiftTypes.find((shiftType) => shiftType.id === newShiftTypeId)).toEqual(
            expect.objectContaining({shortName: 'B'}),
        );
    });

    it('keeps user-configured shift types even if their schedule code is cleared', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]!.id;
        const withCustomShift = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: 'row-1',
                    nurseId: null,
                    name: 'Nurse A',
                    shifts: {'1': 'X'},
                },
            ],
        });
        const customShiftTypeId = withCustomShift.shiftTypes.find((shiftType) => shiftType.shortName === 'X')?.id ?? '';
        const userConfiguredDraft = updateShiftTypeDraft(withCustomShift, customShiftTypeId, {
            classification: 'OTHER_WORK',
            rotationSystem: 'NONE',
            isOff: false,
            isCounted: true,
            startTime: '09:00',
            endTime: '18:00',
        });
        const storedRow = userConfiguredDraft.scheduleInputs[teamId]?.['2026-05']?.rows[0];
        const clearedDraft = applyScheduleInputDraft(userConfiguredDraft, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: storedRow?.id ?? 'row-1',
                    nurseId: storedRow?.nurseId ?? null,
                    name: 'Nurse A',
                    shifts: {},
                },
            ],
        });

        expect(clearedDraft.shiftTypes.find((shiftType) => shiftType.id === customShiftTypeId)).toEqual(
            expect.objectContaining({
                name: 'X',
                shortName: 'X',
                startTime: '09:00',
                endTime: '18:00',
            }),
        );
    });

    it('keeps the source grid unchanged while resolving configured shift codes', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]!.id;
        const withCustomShift = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: 'row-1',
                    nurseId: null,
                    name: 'Nurse A',
                    shifts: {'1': 'R', '2': 'D'},
                },
            ],
        });
        const customShiftTypeId = withCustomShift.shiftTypes.find((shiftType) => shiftType.shortName === 'R')?.id ?? '';
        const renamedDraft = updateShiftTypeDraft(withCustomShift, customShiftTypeId, {
            shortName: 'F',
            startTime: '09:00',
            endTime: '18:00',
        });
        const nurse = renamedDraft.nurses.find((candidate) => candidate.name === 'Nurse A');

        expect(renamedDraft.shiftTypes.find((shiftType) => shiftType.id === customShiftTypeId)).toEqual(
            expect.objectContaining({
                name: 'R',
                shortName: 'F',
                startTime: '09:00',
                endTime: '18:00',
            }),
        );
        expect(renamedDraft.scheduleInputs[teamId]?.['2026-05']?.rows[0]?.shifts).toEqual({'1': 'R', '2': 'D'});
        expect(nurse?.initialShifts).toEqual([
            {date: '2026-05-01', shiftShortName: 'F'},
            {date: '2026-05-02', shiftShortName: 'D'},
        ]);
    });

    it('remaps nurse history without rewriting the source grid when a protected abbreviation changes', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]!.id;
        const withCustomShift = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 5,
            rows: [
                {
                    id: 'row-1',
                    nurseId: null,
                    name: 'Nurse A',
                    shifts: {'1': 'R'},
                },
            ],
        });
        const customShiftTypeId = withCustomShift.shiftTypes.find((shiftType) => shiftType.shortName === 'R')?.id ?? '';
        const temporarilyEmptyDraft = updateShiftTypeDraft(withCustomShift, customShiftTypeId, {shortName: ''});
        const renamedDraft = updateShiftTypeDraft(temporarilyEmptyDraft, customShiftTypeId, {
            shortName: 'F',
            startTime: '09:00',
            endTime: '18:00',
        });
        const nurse = renamedDraft.nurses.find((candidate) => candidate.name === 'Nurse A');

        expect(temporarilyEmptyDraft.scheduleInputs[teamId]?.['2026-05']?.rows[0]?.shifts).toEqual({'1': 'R'});
        expect(renamedDraft.scheduleInputs[teamId]?.['2026-05']?.rows[0]?.shifts).toEqual({'1': 'R'});
        expect(nurse?.initialShifts).toEqual([{date: '2026-05-01', shiftShortName: 'F'}]);
    });

    it('resolves the onboarding initial schedule target from the entered schedule month and created ward team', () => {
        const draft = prepareManualEntryDraft(createInitialDraft());
        const teamId = draft.teams[0]!.id;
        const nextDraft = applyScheduleInputDraft(draft, teamId, {
            year: 2026,
            month: 6,
            rows: [
                {
                    id: 'row-1',
                    nurseId: null,
                    name: '김하늘',
                    shifts: {'1': 'D'},
                },
            ],
        });

        expect(
            getOnboardingInitialScheduleTarget(nextDraft, {
                preferredTeamId: teamId,
                createdWard: {shiftTeams: [{shiftTeamId: 77, name: nextDraft.teams[0]?.name}]},
            }),
        ).toEqual({
            teamId,
            year: 2026,
            month: 6,
            shiftTeamId: 77,
        });
    });

    it('resolves onboarding initial schedule targets for every team with an entered schedule', () => {
        const baseDraft = {
            ...createInitialDraft(),
            teams: [
                {id: 'team-a', name: 'A Team'},
                {id: 'team-b', name: 'B Team'},
                {id: 'team-c', name: 'C Team'},
            ],
            nurses: [],
            scheduleInputs: {},
        };
        const withATeam = applyScheduleInputDraft(baseDraft, 'team-a', {
            year: 2026,
            month: 6,
            rows: [{id: 'row-a', nurseId: null, name: 'A Nurse', shifts: {'1': 'D'}}],
        });
        const withBTeam = applyScheduleInputDraft(withATeam, 'team-b', {
            year: 2026,
            month: 6,
            rows: [{id: 'row-b', nurseId: null, name: 'B Nurse', shifts: {'1': 'E'}}],
        });
        const withCTeam = applyScheduleInputDraft(withBTeam, 'team-c', {
            year: 2026,
            month: 6,
            rows: [{id: 'row-c', nurseId: null, name: 'C Nurse', shifts: {'1': 'N'}}],
        });

        expect(
            getOnboardingInitialScheduleTargets(withCTeam, {
                preferredTeamId: 'team-c',
                createdWard: {
                    shiftTeams: [
                        {shiftTeamId: 101, name: 'A Team'},
                        {shiftTeamId: 102, name: 'B Team'},
                        {shiftTeamId: 103, name: 'C Team'},
                    ],
                },
            }),
        ).toEqual([
            {teamId: 'team-c', year: 2026, month: 6, shiftTeamId: 103},
            {teamId: 'team-a', year: 2026, month: 6, shiftTeamId: 101},
            {teamId: 'team-b', year: 2026, month: 6, shiftTeamId: 102},
        ]);
    });

    it('blocks completion when an earlier required step is invalid', () => {
        const draft = createInitialDraft();
        const withSecondTeamNurse = addNurseDraft(draft, draft.teams[1]!.id);
        const withAllTeamNurses = addNurseDraft(withSecondTeamNurse, draft.teams[2]!.id);
        const invalidShiftDraft = addShiftTypeDraft({
            ...withAllTeamNurses,
            currentStep: 5,
            hospitalName: '듀팅병원',
            wardName: '중환자실',
        });

        expect(getStepValidation(invalidShiftDraft, 4).isValid).toBe(false);
        expect(getStepValidation(invalidShiftDraft, 5).isValid).toBe(true);
        expect(canComplete(invalidShiftDraft)).toBe(false);
    });
});
