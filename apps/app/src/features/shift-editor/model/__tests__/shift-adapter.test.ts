import {describe, expect, it} from 'vitest';
import type {TShift} from '@/entities';
import {pruneEmptyFixedCells} from '../prune-empty-fixed-cells';
import {docToLockedCellKeys} from '../schedule-authoring';
import {
    buildWorkKeyMap,
    docToCarryOverCellsDTO,
    docToFixedWardShiftsDTO,
    docToShift,
    docToSnapshotCellsDTO,
    docToWardShiftsDTO,
    isDutyDocInScheduleScope,
    isDutyShiftFullyAssigned,
    isDutyShiftWithoutAssignments,
    shiftToDoc,
} from '../shift-adapter';
import {snapshotDetailToDoc} from '../snapshot-to-doc';

function createShift(): TShift {
    return {
        lastDays: [],
        days: [
            {day: 1, dayType: 'workday'},
            {day: 2, dayType: 'workday'},
        ],
        wardShiftTypes: [
            {
                wardShiftTypeId: 10,
                name: 'Day',
                shortName: 'D',
                startTime: '07:00',
                endTime: '15:00',
                color: '#fff',
                isDefault: true,
                isOff: false,
                isCounted: true,
                classification: 'DAY',
            },
            {
                wardShiftTypeId: 20,
                name: 'Off',
                shortName: 'O',
                startTime: '00:00',
                endTime: '00:00',
                color: '#000',
                isDefault: true,
                isOff: true,
                isCounted: false,
                classification: 'OFF',
            },
            {
                wardShiftTypeId: 30,
                name: 'Training',
                shortName: 'TR',
                startTime: '09:00',
                endTime: '18:00',
                color: '#ccc',
                isDefault: false,
                isOff: false,
                isCounted: false,
                classification: 'OTHER_WORK',
            },
        ],
        divisionShiftNurses: [
            [
                {
                    shiftNurse: {
                        shiftNurseId: 1,
                        name: 'Kim',
                        carried: 0,
                        divisionNum: 0,
                        priority: 0,
                        isWorker: true,
                        nurseId: 100,
                    },
                    lastWardShiftList: [],
                    lastWardReqShiftList: [],
                    wardShiftList: [10, null],
                    wardReqShiftList: [],
                },
                {
                    shiftNurse: {
                        shiftNurseId: 2,
                        name: 'Lee',
                        carried: 0,
                        divisionNum: 0,
                        priority: 1,
                        isWorker: false as never,
                        nurseId: 101,
                    },
                    lastWardShiftList: [],
                    lastWardReqShiftList: [],
                    wardShiftList: [20, 10],
                    wardReqShiftList: [],
                },
            ],
        ],
    };
}

describe('shift-adapter', () => {
    it('detects empty shift payloads from API shape', () => {
        expect(isDutyShiftWithoutAssignments(createShift())).toBe(false);

        const noWorkers: TShift = {
            ...createShift(),
            divisionShiftNurses: [[]],
        };

        expect(isDutyShiftWithoutAssignments(noWorkers)).toBe(true);

        const onlyNullCells: TShift = {
            ...createShift(),
            divisionShiftNurses: [
                [
                    {
                        ...createShift().divisionShiftNurses[0]![0]!,
                        wardShiftList: [null, null],
                    },
                ],
            ],
        };

        expect(isDutyShiftWithoutAssignments(onlyNullCells)).toBe(true);
    });

    it('detects fully assigned worker grids', () => {
        expect(isDutyShiftFullyAssigned(createShift())).toBe(false);

        const full: TShift = {
            ...createShift(),
            divisionShiftNurses: [
                [
                    {
                        ...createShift().divisionShiftNurses[0]![0]!,
                        wardShiftList: [10, 20],
                    },
                ],
            ],
        };

        expect(isDutyShiftFullyAssigned(full)).toBe(true);

        const noWorkers: TShift = {
            ...createShift(),
            divisionShiftNurses: [[]],
        };

        expect(isDutyShiftFullyAssigned(noWorkers)).toBe(false);
    });

    it('checks that a draft belongs to the current schedule scope', () => {
        const shift = createShift();
        const doc = shiftToDoc(shift, 2026, 9);

        expect(isDutyDocInScheduleScope(doc, shift, 2026, 9)).toBe(true);
        expect(isDutyDocInScheduleScope(doc, shift, 2026, 8)).toBe(false);

        expect(isDutyDocInScheduleScope({...doc, rows: [{...doc.rows[0]!, workerId: '999'}]}, shift, 2026, 9)).toBe(false);
        expect(isDutyDocInScheduleScope({...doc, columns: ['2026-09-01']}, shift, 2026, 9)).toBe(false);
    });

    it('converts only worker rows into editor doc', () => {
        const doc = shiftToDoc(createShift(), 2026, 3);

        expect(doc.columns).toEqual(['2026-03-01', '2026-03-02']);
        expect(doc.rows).toEqual([{workerId: '1', lastCells: [null, null, null, null], cells: ['D', null]}]);
        expect(doc.workerMeta).toEqual({
            1: {name: 'Kim', nurseId: 100, priority: 0, divisionNum: 0},
        });
    });

    it('matches confirmed previous rows by nurse ID after monthly row IDs and order change', () => {
        const current = createShift();
        current.divisionShiftNurses[0][0].shiftNurse.shiftNurseId = 201;
        const previous: TShift = {
            ...createShift(),
            divisionShiftNurses: [
                [
                    {
                        ...createShift().divisionShiftNurses[0][0],
                        shiftNurse: {...createShift().divisionShiftNurses[0][0].shiftNurse, nurseId: 999},
                        wardShiftList: [20, 20, 20, 20],
                    },
                    {...createShift().divisionShiftNurses[0][0], wardShiftList: [10, 20, 10, 20]},
                ],
            ],
        };
        const doc = shiftToDoc(current, 2026, 11, {previousConfirmedShift: previous});
        expect(doc.rows[0]).toMatchObject({workerId: '201', lastCells: ['D', 'O', 'D', 'O'], lastCellLocks: [true, true, true, true]});
    });

    it.each([
        [2026, 1, '2025-12-31'],
        [2024, 3, '2024-02-29'],
    ])('keeps actual previous dates for %i/%i', (year, month, lastDate) => {
        const shift = createShift();
        shift.previousConfirmedSnapshotId = 5;
        shift.divisionShiftNurses[0][0].lastWardShiftList = [null, null, 10, 20];
        const doc = shiftToDoc(shift, year, month);
        const carry = docToCarryOverCellsDTO(doc, shift, year, month);
        expect(carry.find((cell) => cell.shiftCode === 'O')?.date).toBe(lastDate);
        expect(carry.every((cell) => cell.shiftNurseId === 1 && cell.nurseId === 100)).toBe(true);
    });

    it('uses the previous confirmed schedule as the last-shift context', () => {
        const previousShift: TShift = {
            ...createShift(),
            days: [
                {day: 1, dayType: 'workday'},
                {day: 2, dayType: 'workday'},
                {day: 3, dayType: 'workday'},
                {day: 4, dayType: 'workday'},
                {day: 5, dayType: 'workday'},
            ],
            divisionShiftNurses: [
                [
                    {
                        ...createShift().divisionShiftNurses[0]![0]!,
                        shiftNurse: {...createShift().divisionShiftNurses[0]![0]!.shiftNurse, shiftNurseId: 99999},
                        wardShiftList: [10, 20, 30, 10, 20],
                    },
                ],
            ],
        };
        const doc = shiftToDoc(createShift(), 2026, 4, {previousConfirmedShift: previousShift});

        expect(doc.rows[0]?.lastCells).toEqual(['O', 'TR', 'D', 'O']);
    });

    it('renders snapshot cells with the current short name when the shift type id is unchanged', () => {
        const shift = createShift();

        shift.wardShiftTypes = shift.wardShiftTypes.map((shiftType) =>
            shiftType.wardShiftTypeId === 20 ? {...shiftType, shortName: '-'} : shiftType,
        );

        const doc = snapshotDetailToDoc(
            {
                rowOrder: [{shiftNurseId: 1, nurseId: 100, displayOrder: 1, priority: 0, divisionNum: 1}],
                cells: [
                    {
                        shiftNurseId: 1,
                        nurseId: 100,
                        date: '2026-03-01',
                        wardShiftTypeId: 20,
                        shiftCode: 'O',
                    },
                ],
            },
            shift,
            2026,
            3,
            {fixedCells: {}, requestCells: {}},
        );

        expect(doc.rows[0]?.cells).toEqual(['-', null]);
        expect(doc.shiftTypeRefs?.find((shiftType) => shiftType.wardShiftTypeId === 20)?.shortName).toBe('-');
    });

    it('옛 버전을 불러와 값이 사라진 칸은 잠금이 떨어져 요청에 실리지 않는다', () => {
        // 화면에서 고정해 둔 칸이, 그 칸이 비어 있던 옛 버전을 불러오면 "고정인데 빈 칸" 이 된다.
        // 그대로 자동완성에 실리면 엔진이 immutable_empty_cell 로 그 달 전체를 반려한다.
        const shift = createShift();
        const merged = snapshotDetailToDoc(
            {
                rowOrder: [{shiftNurseId: 1, nurseId: 100, displayOrder: 1, priority: 0, divisionNum: 1}],
                cells: [{shiftNurseId: 1, nurseId: 100, date: '2026-03-01', wardShiftTypeId: null}],
            },
            shift,
            2026,
            3,
            {fixedCells: {'1|2026-03-01': true}, requestCells: {}},
        );

        expect(merged.rows[0]?.cells[0]).toBeNull();

        const pruned = pruneEmptyFixedCells(merged);

        expect(pruned.fixedCells).toEqual({});
        expect(docToLockedCellKeys(pruned)).toEqual([]);
    });

    it('converts editor doc back to ward shifts dto', () => {
        const shift = createShift();
        const doc = {
            columns: ['2026-03-01', '2026-03-02'],
            rows: [{workerId: '1', cells: ['O', 'D']}],
            workerMeta: {1: {name: 'Kim'}},
            fixedCells: {},
            requestCells: {},
        };

        expect(docToWardShiftsDTO(doc, shift)).toEqual([
            {shiftNurseId: 1, date: '2026-03-01', wardShiftTypeId: 20},
            {shiftNurseId: 1, date: '2026-03-02', wardShiftTypeId: 10},
        ]);
    });

    it('converts only fixed cells for the fixed-shifts step dto', () => {
        const shift = createShift();
        const doc = {
            columns: ['2026-03-01', '2026-03-02'],
            rows: [{workerId: '1', cells: ['O', 'D']}],
            workerMeta: {1: {name: 'Kim'}},
            fixedCells: {'1|2026-03-01': true as const},
            requestCells: {'1|2026-03-02': true as const},
        };

        expect(docToFixedWardShiftsDTO(doc, shift)).toEqual([
            {shiftNurseId: 1, date: '2026-03-01', wardShiftTypeId: 20},
            {shiftNurseId: 1, date: '2026-03-02', wardShiftTypeId: null},
        ]);
    });

    it('does not convert requested cells as fixed when a cell is marked both fixed and requested', () => {
        const shift = createShift();
        const doc = {
            columns: ['2026-03-01'],
            rows: [{workerId: '1', cells: ['O']}],
            workerMeta: {1: {name: 'Kim'}},
            fixedCells: {'1|2026-03-01': true as const},
            requestCells: {'1|2026-03-01': true as const},
        };

        expect(docToFixedWardShiftsDTO(doc, shift)).toEqual([{shiftNurseId: 1, date: '2026-03-01', wardShiftTypeId: null}]);
        expect(docToSnapshotCellsDTO(doc, shift)[0]).toMatchObject({
            source: 'REQUEST',
            fixed: false,
        });
    });

    it('builds rich snapshot cells for Spring schedule authoring', () => {
        const shift = createShift();
        const doc = {
            columns: ['2026-03-01', '2026-03-02'],
            rows: [{workerId: '1', cells: ['O', null]}],
            workerMeta: {1: {name: 'Kim', nurseId: 100, priority: 0, divisionNum: 1}},
            fixedCells: {'1|2026-03-01': true as const},
            requestCells: {'1|2026-03-02': true as const},
        };

        expect(docToSnapshotCellsDTO(doc, shift)).toEqual([
            {
                cellKey: '1:2026-03-01',
                shiftNurseId: 1,
                nurseId: 100,
                date: '2026-03-01',
                wardShiftTypeId: 20,
                shiftCode: 'O',
                source: 'FIXED',
                fixed: true,
            },
            {
                cellKey: '1:2026-03-02',
                shiftNurseId: 1,
                nurseId: 100,
                date: '2026-03-02',
                wardShiftTypeId: null,
                shiftCode: undefined,
                source: 'REQUEST',
                fixed: false,
            },
        ]);
    });

    it('maps carry-over cells onto the last calendar days of the previous month, right-aligned', () => {
        const shift = createShift();
        const doc = {
            columns: ['2026-04-01'],
            rows: [{workerId: '1', lastCells: ['D', 'O', 'TR', 'D'], cells: [null]}],
            workerMeta: {1: {name: 'Kim', nurseId: 100, priority: 0, divisionNum: 1}},
            fixedCells: {},
            requestCells: {},
        };

        // 2026-04 기준 직전 달은 2026-03(말일 31). 마지막 원소가 말일에 매핑된다.
        expect(docToCarryOverCellsDTO(doc, shift, 2026, 4)).toEqual([
            {
                cellKey: '1:2026-03-31',
                shiftNurseId: 1,
                nurseId: 100,
                date: '2026-03-31',
                wardShiftTypeId: 10,
                shiftCode: 'D',
                source: 'CARRY_OVER',
                fixed: true,
            },
            {
                cellKey: '1:2026-03-30',
                shiftNurseId: 1,
                nurseId: 100,
                date: '2026-03-30',
                wardShiftTypeId: 30,
                shiftCode: 'TR',
                source: 'CARRY_OVER',
                fixed: true,
            },
            {
                cellKey: '1:2026-03-29',
                shiftNurseId: 1,
                nurseId: 100,
                date: '2026-03-29',
                wardShiftTypeId: 20,
                shiftCode: 'O',
                source: 'CARRY_OVER',
                fixed: true,
            },
            {
                cellKey: '1:2026-03-28',
                shiftNurseId: 1,
                nurseId: 100,
                date: '2026-03-28',
                wardShiftTypeId: 10,
                shiftCode: 'D',
                source: 'CARRY_OVER',
                fixed: true,
            },
        ]);
    });

    it('skips left-padding blanks and unknown carry-over codes', () => {
        const shift = createShift();
        const doc = {
            columns: ['2026-04-01'],
            // 왼쪽 두 칸은 패딩 null, 'ZZ'는 알 수 없는 코드
            rows: [{workerId: '1', lastCells: [null, 'ZZ', 'O', 'D'], cells: [null]}],
            workerMeta: {1: {name: 'Kim', nurseId: 100, priority: 0, divisionNum: 1}},
            fixedCells: {},
            requestCells: {},
        };

        expect(docToCarryOverCellsDTO(doc, shift, 2026, 4)).toEqual([
            {
                cellKey: '1:2026-03-31',
                shiftNurseId: 1,
                nurseId: 100,
                date: '2026-03-31',
                wardShiftTypeId: 10,
                shiftCode: 'D',
                source: 'CARRY_OVER',
                fixed: true,
            },
            {
                cellKey: '1:2026-03-30',
                shiftNurseId: 1,
                nurseId: 100,
                date: '2026-03-30',
                wardShiftTypeId: 20,
                shiftCode: 'O',
                source: 'CARRY_OVER',
                fixed: true,
            },
        ]);
    });

    it('rolls over to the previous December for January and emits nothing without carry-over data', () => {
        const shift = createShift();
        const withCarry = {
            columns: ['2026-01-01'],
            rows: [{workerId: '1', lastCells: ['D'], cells: [null]}],
            workerMeta: {1: {name: 'Kim', nurseId: 100, priority: 0, divisionNum: 1}},
            fixedCells: {},
            requestCells: {},
        };

        expect(docToCarryOverCellsDTO(withCarry, shift, 2026, 1)).toEqual([
            {
                cellKey: '1:2025-12-31',
                shiftNurseId: 1,
                nurseId: 100,
                date: '2025-12-31',
                wardShiftTypeId: 10,
                shiftCode: 'D',
                source: 'CARRY_OVER',
                fixed: true,
            },
        ]);

        const noCarry = {
            columns: ['2026-04-01'],
            rows: [{workerId: '1', lastCells: [null, null, null, null], cells: [null]}],
            workerMeta: {1: {name: 'Kim'}},
            fixedCells: {},
            requestCells: {},
        };

        expect(docToCarryOverCellsDTO(noCarry, shift, 2026, 4)).toEqual([]);
    });

    it('builds work key map from the first character of each short name', () => {
        const shift = createShift();

        shift.wardShiftTypes = [
            shift.wardShiftTypes[0]!,
            {...shift.wardShiftTypes[1]!, shortName: 'OFF'},
            shift.wardShiftTypes[2]!,
            {
                wardShiftTypeId: 40,
                name: 'Custom',
                shortName: '_11',
                startTime: '09:00',
                endTime: '18:00',
                color: '#ddd',
                isDefault: false,
                isOff: false,
                isCounted: false,
                classification: 'OTHER_WORK',
            },
        ];

        expect(buildWorkKeyMap(shift)).toEqual({
            _: '_11',
            d: 'D',
            o: 'OFF',
            t: 'TR',
        });
    });

    it('retains every shared-prefix candidate and saves the exact selected full code', () => {
        const shift = createShift();
        const base = shift.wardShiftTypes[0]!;

        shift.wardShiftTypes = ['D', 'D1', 'D2', '日勤', '日短', 'ⓓ'].map((shortName, index) => ({
            ...base,
            wardShiftTypeId: 100 + index,
            shortName,
        }));

        expect(buildWorkKeyMap(shift)).toEqual({d: ['D', 'D1', 'D2'], 日: ['日勤', '日短'], 'ⓓ': 'ⓓ'});

        const doc = shiftToDoc(shift, 2026, 3);

        doc.rows[0]!.cells[0] = 'D2';
        doc.rows[0]!.cells[1] = '日短';
        expect(docToShift(doc, shift).divisionShiftNurses[0]?.[0]?.wardShiftList.slice(0, 2)).toEqual([102, 104]);
    });

    it('round-trips distinct two- and three-character codes by their exact shift type IDs', () => {
        const shift = createShift();
        const base = shift.wardShiftTypes[0]!;

        shift.wardShiftTypes = ['D1', 'D10', '日勤A'].map((shortName, index) => ({...base, wardShiftTypeId: 100 + index, shortName}));
        const doc = shiftToDoc(shift, 2026, 3);

        doc.rows[0]!.cells[0] = 'D1';
        doc.rows[0]!.cells[1] = 'Ｄ１０';
        const saved = docToShift(doc, shift);

        expect(saved.divisionShiftNurses[0]?.[0]?.wardShiftList.slice(0, 2)).toEqual([100, 101]);
        const restored = shiftToDoc(saved, 2026, 3);

        expect(restored.rows[0]?.cells.slice(0, 2)).toEqual(['D1', 'D10']);
        restored.rows[0]!.cells[0] = '日勤A';
        const japanese = docToShift(restored, saved);

        expect(japanese.divisionShiftNurses[0]?.[0]?.wardShiftList[0]).toBe(102);
        expect(shiftToDoc(japanese, 2026, 3).rows[0]?.cells[0]).toBe('日勤A');
    });

    it('excludes inactive shift types from keyboard entry candidates', () => {
        const shift = createShift();

        shift.wardShiftTypes = [
            shift.wardShiftTypes[0]!,
            {
                ...shift.wardShiftTypes[2]!,
                wardShiftTypeId: 40,
                name: 'Archived',
                shortName: 'A',
                isActive: false,
            },
        ];

        expect(buildWorkKeyMap(shift)).toEqual({d: 'D'});
    });

    it('projects editor doc back onto worker rows while preserving non-worker rows', () => {
        const shift = createShift();
        const doc = {
            columns: ['2026-03-01', '2026-03-02'],
            rows: [{workerId: '1', cells: ['O', 'TR']}],
            workerMeta: {1: {name: 'Kim'}},
            fixedCells: {},
            requestCells: {},
        };
        const nextShift = docToShift(doc, shift);

        expect(nextShift.divisionShiftNurses[0]?.[0]?.wardShiftList).toEqual([20, 30]);
        expect(nextShift.divisionShiftNurses[0]?.[1]?.wardShiftList).toEqual([20, 10]);
    });

    it('preserves the original shift type id when a stale editor cell no longer maps by short name', () => {
        const shift = createShift();

        shift.divisionShiftNurses[0]![0]!.wardShiftList = [20, 10];
        shift.wardShiftTypes = shift.wardShiftTypes.map((shiftType) =>
            shiftType.wardShiftTypeId === 20 ? {...shiftType, shortName: '-'} : shiftType,
        );

        const doc = {
            columns: ['2026-03-01', '2026-03-02'],
            rows: [{workerId: '1', cells: ['O', 'D']}],
            workerMeta: {1: {name: 'Kim'}},
            fixedCells: {},
            requestCells: {},
        };

        expect(docToWardShiftsDTO(doc, shift)).toEqual([
            {shiftNurseId: 1, date: '2026-03-01', wardShiftTypeId: 20},
            {shiftNurseId: 1, date: '2026-03-02', wardShiftTypeId: 10},
        ]);
    });
});

it('restores the exact saved cells and fixed markers after later manual edits and AI pins', () => {
    const shift = createShift();
    const before = shiftToDoc(shift, 2026, 3);
    before.rows[0]!.cells = ['D', 'O'];
    before.fixedCells = {[`${before.rows[0]!.workerId}|2026-03-01`]: true};
    const saved = {cells: docToSnapshotCellsDTO(before, shift), rowOrder: []};
    const restored = snapshotDetailToDoc(saved, shift, 2026, 3, {fixedCells: {}, requestCells: before.requestCells});
    expect(restored.rows.map((row) => row.cells)).toEqual(before.rows.map((row) => row.cells));
    expect(restored.fixedCells).toEqual(before.fixedCells);
});
