import {describe, expect, it} from 'vitest';
import {applyParsedWardData, buildOnboardingParseDraftInjection, buildUploadedMonthlySchedulesFromParsedWardData} from '../adapter';
import {
    applyUploadedScheduleTemplateDraft,
    createEmptyShiftType,
    createInitialDraft,
    getScheduleInputDraft,
    goToStep,
    withScheduleInputUpdate,
    type TOnboardingWardDraft,
} from '../draft';
import {prepareOnboardingPhotoAppend, replaceOnboardingScheduleCode, resetOnboardingScheduleMonth} from '../schedule-import-recovery';

const month = {year: 2026, month: 11};
const monthKey = '2026-11';

function importedDraft() {
    const initial = {...createInitialDraft(), currentStep: 3 as const, wardName: 'West ward', hospitalName: 'Hospital'};
    const {parsedWardData} = buildOnboardingParseDraftInjection(
        {
            nurse_candidates: [
                {raw_name: '佐藤 美咲', assignments: {'1': 'D'}, unmapped_assignments: {'2': 'q', '3': 'Q', '2026-10-21': 'Q'}},
                {raw_name: '山田 花子', assignments: {'1': 'E'}, unmapped_assignments: {'2': 'q'}},
            ],
        },
        'first.png',
        {targetYear: month.year, targetMonth: month.month},
    );
    const months = buildUploadedMonthlySchedulesFromParsedWardData(parsedWardData);
    const schedule = months.find((candidate) => candidate.year === month.year && candidate.month === month.month)!;

    return withScheduleInputUpdate(
        initial,
        (source) =>
            applyUploadedScheduleTemplateDraft(applyParsedWardData(source, parsedWardData), {
                fileName: 'first.png',
                ...schedule,
                monthlySchedules: months,
            }).draft,
        {replace: true},
    );
}

function rows(draft: TOnboardingWardDraft, key = monthKey) {
    return draft.scheduleInputs[draft.teams[0]!.id]?.[key]?.rows ?? [];
}

function codes(draft: TOnboardingWardDraft) {
    return getScheduleInputDraft(draft).shiftTypes.map((type) => type.importedCode ?? type.shortName);
}

describe('onboarding imported schedule recovery', () => {
    it('clears only the selected month, including derived assignments, and removes only orphaned codes', () => {
        const initial = goToStep(importedDraft(), 4);
        const teamId = initial.teams[0]!.id;
        const custom = {...createEmptyShiftType(), shortName: 'T', name: 'Training'};
        const edited = {
            ...initial,
            shiftTypes: [...initial.shiftTypes, custom],
            teams: [...initial.teams, {id: 'other-team', name: 'North'}],
            scheduleInputs: {
                ...initial.scheduleInputs,
                'other-team': {'2026-11': {year: 2026, month: 11, rows: []}},
            },
        };
        const result = resetOnboardingScheduleMonth(edited, teamId, month);

        expect(result.wardName).toBe('West ward');
        expect(result.hospitalName).toBe('Hospital');
        expect(result.teams).toBe(edited.teams);
        expect(result.scheduleInputs['other-team']).toBe(edited.scheduleInputs['other-team']);
        expect(rows(result, '2026-10')).toBe(rows(edited, '2026-10'));
        expect(rows(result)).toEqual(rows(edited).map((row) => ({...row, shifts: {}})));
        expect(result.nurses.map((nurse) => nurse.id)).toEqual(edited.nurses.map((nurse) => nurse.id));
        expect(result.nurses.flatMap((nurse) => nurse.initialShifts)).toEqual([{date: '2026-10-21', shiftShortName: 'Q'}]);
        expect(codes(result)).toContain('Q');
        expect(codes(result)).not.toContain('q');
        expect(result.shiftTypes).toContain(custom);
        expect(resetOnboardingScheduleMonth(result, teamId, month)).toBe(result);
    });

    it('clears the file state and restores rotation defaults when the last imported grid is emptied', () => {
        const initial = importedDraft();
        const teamId = initial.teams[0]!.id;
        const onlyNovember = {
            ...initial,
            scheduleInputs: {[teamId]: {[monthKey]: initial.scheduleInputs[teamId]?.[monthKey]}},
            nurses: initial.nurses.map((nurse) => ({
                ...nurse,
                initialShifts: nurse.initialShifts.filter((shift) => shift.date.startsWith(monthKey)),
            })),
        };
        const result = resetOnboardingScheduleMonth(onlyNovember, teamId, month);

        expect(result.uploadedFileName).toBeNull();
        expect(codes(result)).toEqual(expect.arrayContaining(['D', 'E', 'N', 'O', 'A']));
        expect(codes(result)).not.toContain('q');
        expect(codes(result)).not.toContain('Q');
        expect(goToStep(result, 4).nurses[0]?.possibleShiftTypeIds.length).toBeGreaterThan(1);
    });

    it('restores the defaults when the last detected code is removed from a one-code photo', () => {
        const initial = importedDraft();
        const source = getScheduleInputDraft(initial);
        const teamId = initial.teams[0]!.id;
        const loneRow = {...rows(initial)[0]!, shifts: {'1': 'q'}};
        const onlyRaw = {
            ...initial,
            shiftTypes: [],
            scheduleInputs: {[teamId]: {[monthKey]: {...month, rows: [loneRow]}}},
            scheduleInputState: {
                ...initial.scheduleInputState!,
                shiftTypes: source.shiftTypes.filter((type) => type.importedCode === 'q'),
            },
            nurses: initial.nurses.slice(0, 1).map((nurse) => ({
                ...nurse,
                initialShifts: [{date: '2026-11-01', shiftShortName: 'q'}],
            })),
        };
        const result = replaceOnboardingScheduleCode(onlyRaw, teamId, month, 'q', '');

        expect(result.uploadedFileName).toBeNull();
        expect(rows(result)).toEqual([{...loneRow, shifts: {}}]);
        expect(codes(result)).toEqual(expect.arrayContaining(['D', 'E', 'N', 'O', 'A']));
        expect(codes(result)).not.toContain('q');
    });

    it('replaces exact readings in the selected grid while keeping other dates and case-distinct codes', () => {
        const initial = importedDraft();
        const teamId = initial.teams[0]!.id;
        const first = initial.nurses[0]!;
        const edited = {
            ...initial,
            nurses: [
                {...first, initialShifts: [...first.initialShifts, {date: '2026-11-29', shiftShortName: 'E'}]},
                ...initial.nurses.slice(1),
            ],
        };
        const result = replaceOnboardingScheduleCode(edited, teamId, month, 'q', 'D');

        expect(rows(result).map((row) => row.shifts)).toEqual([
            {'1': 'D', '2': 'D', '3': 'Q'},
            {'1': 'E', '2': 'D'},
        ]);
        expect(rows(result, '2026-10')).toBe(rows(edited, '2026-10'));
        expect(codes(result)).not.toContain('q');
        expect(codes(result)).toContain('Q');
        expect(result.nurses[0]?.initialShifts).toEqual([
            {date: '2026-10-21', shiftShortName: 'Q'},
            {date: '2026-11-01', shiftShortName: 'D'},
            {date: '2026-11-02', shiftShortName: 'D'},
            {date: '2026-11-03', shiftShortName: 'Q'},
            {date: '2026-11-29', shiftShortName: 'E'},
        ]);

        const cleared = replaceOnboardingScheduleCode(result, teamId, month, 'Q', '');

        expect(rows(cleared)[0]?.shifts).toEqual({'1': 'D', '2': 'D'});
        expect(codes(cleared)).toContain('Q');
    });

    it('adds new people and assignments without replacing occupied dates until confirmed', () => {
        const initial = importedDraft();
        const teamId = initial.teams[0]!.id;
        const result = prepareOnboardingPhotoAppend(initial, teamId, {
            ...month,
            fileName: 'second.png',
            teamSchedules: [
                {
                    teamName: 'OCR label',
                    rows: [
                        {name: '佐藤　美咲', shifts: {'1': 'N', '3': 'Q', '4': '◎', '31': 'x'}},
                        {name: '林 春子', shifts: {'1': 'D'}},
                    ],
                },
            ],
            importedCodes: ['◎', 'x'],
        });

        expect(result.status).toBe('ready');

        if (result.status !== 'ready') return;

        expect(result.conflicts).toEqual([{name: '佐藤 美咲', day: 1, existing: 'D', incoming: 'N'}]);
        expect(rows(result.draft)[0]?.shifts).toEqual({'1': 'D', '2': 'q', '3': 'Q', '4': '◎'});
        expect(rows(result.usePhoto)[0]?.shifts).toEqual({'1': 'N', '2': 'q', '3': 'Q', '4': '◎'});
        expect(rows(result.draft)[0]?.nurseId).toBe(rows(initial)[0]?.nurseId);
        expect(rows(result.draft)[1]).toBe(rows(initial)[1]);
        expect(rows(result.draft, '2026-10')).toBe(rows(initial, '2026-10'));
        expect(result.draft.teams).toBe(initial.teams);
        expect(result.draft.nurses.map((nurse) => nurse.name)).toEqual(['佐藤 美咲', '山田 花子', '林 春子']);
        expect(result.draft.nurses[2]?.initialShifts).toEqual([{date: '2026-11-01', shiftShortName: 'D'}]);
        expect(codes(result.draft)).toContain('◎');
        expect(codes(result.draft)).not.toContain('x');
    });

    it('leaves the current upload untouched if the added photo has no shifts or has ambiguous names or teams', () => {
        const initial = importedDraft();
        const teamId = initial.teams[0]!.id;
        const input = {...month, fileName: 'second.png'};
        const row = {name: '佐藤 美咲', shifts: {'15': 'N'}};

        expect(
            prepareOnboardingPhotoAppend(initial, teamId, {...input, teamSchedules: [{teamName: 'one', rows: [{...row, shifts: {}}]}]}),
        ).toEqual({status: 'invalid'});
        expect(prepareOnboardingPhotoAppend(initial, teamId, {...input, teamSchedules: [{teamName: 'one', rows: [row, row]}]})).toEqual({
            status: 'ambiguous',
        });
        expect(
            prepareOnboardingPhotoAppend(initial, teamId, {
                ...input,
                teamSchedules: [
                    {teamName: 'one', rows: [row]},
                    {teamName: 'two', rows: [row]},
                ],
            }),
        ).toEqual({status: 'ambiguous'});
        expect(rows(initial)[0]?.shifts).toEqual({'1': 'D', '2': 'q', '3': 'Q'});
    });

    it('rejects an identified photo for another existing team', () => {
        const initial = importedDraft();
        const draft = {...initial, teams: [...initial.teams, {id: 'east', name: 'East'}]};
        const result = prepareOnboardingPhotoAppend(draft, draft.teams[0]!.id, {
            ...month,
            fileName: 'east.png',
            teamSchedules: [{teamName: 'east', rows: [{name: '田中 美咲', shifts: {'1': 'E'}}]}],
        });

        expect(result).toEqual({status: 'ambiguous'});
        expect(rows(draft)).toBe(rows(initial));
    });

    it('shows an existing assignment from an older draft as an overlap before replacing it', () => {
        const initial = importedDraft();
        const nurse = initial.nurses[0]!;
        const draft = {
            ...initial,
            nurses: [
                {...nurse, initialShifts: [...nurse.initialShifts, {date: '2026-11-29', shiftShortName: 'E'}]},
                ...initial.nurses.slice(1),
            ],
        };
        const result = prepareOnboardingPhotoAppend(draft, draft.teams[0]!.id, {
            ...month,
            fileName: 'second.png',
            teamSchedules: [{teamName: 'OCR label', rows: [{name: nurse.name, shifts: {'29': 'N'}}]}],
        });

        expect(result.status).toBe('ready');

        if (result.status !== 'ready') return;

        expect(result.conflicts).toEqual([{name: nurse.name, day: 29, existing: 'E', incoming: 'N'}]);
        expect(rows(result.draft)[0]?.shifts['29']).toBe('E');
        expect(rows(result.usePhoto)[0]?.shifts['29']).toBe('N');
    });
});
