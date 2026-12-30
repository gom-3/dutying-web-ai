import type {TSnapshotCellDTO} from '@dutying/api/ward';
import {beforeEach, describe, expect, it} from 'vitest';
import type {TShift} from '@/entities';
import {act, renderHook} from '@/shared/util/test-utils';
import {getFillableCells, getLockedCells} from '../cell-origin';
import {docToLockedCellKeys} from '../schedule-authoring';
import {docToSnapshotCellsDTO, docToSnapshotRowOrderDTO} from '../shift-adapter';
import {snapshotDetailToDoc} from '../snapshot-to-doc';
import {useShiftEditorStore} from '../store';
import type {TDutyDoc} from '../types';
import {useShiftEditorCommands} from '../use-shift-editor-commands';

const [first, second, third] = ['2026-03-01', '2026-03-02', '2026-03-03'] as const;
const shift = {
    days: [{day: 1}, {day: 2}, {day: 3}],
    lastDays: [],
    wardShiftTypes: [
        {wardShiftTypeId: 1, shortName: 'D'},
        {wardShiftTypeId: 2, shortName: 'E'},
        {wardShiftTypeId: 3, shortName: 'N'},
    ],
    divisionShiftNurses: [
        [{shiftNurse: {shiftNurseId: 1, nurseId: 11, name: 'A', isWorker: true}, lastWardShiftList: [], wardShiftList: [null, null, null]}],
    ],
} as unknown as TShift;
const roster = (cells: (string | null)[], extra: Partial<TDutyDoc> = {}): TDutyDoc => ({
    columns: [first, second, third],
    rows: [{workerId: '1', cells}],
    workerMeta: {1: {name: 'A', nurseId: 11}},
    fixedCells: {},
    requestCells: {},
    ...extra,
});
const aiWrites = (cells: Record<string, number | null>): TSnapshotCellDTO[] =>
    Object.entries(cells).map(([date, wardShiftTypeId]) => ({shiftNurseId: 1, date, wardShiftTypeId, source: 'AI', fixed: false}));
const editor = () => useShiftEditorStore.getState().doc;
const open = (doc = editor()) => [...getFillableCells(doc)].map((key) => key.split('|')[1]);
const setup = (doc: TDutyDoc) => {
    const {result} = renderHook(() => useShiftEditorCommands());

    act(() => result.current.init(doc));

    return result.current;
};

describe('사람이 넣은 칸은 지키고 AI가 채운 칸만 다시 채운다', () => {
    beforeEach(() => {
        window.localStorage.clear();
        useShiftEditorStore.getState().reset();
    });

    it('첫 자동채우기 전에 넣은 칸을 잠근다', () => {
        const commands = setup(roster([null, null, null]));

        act(() => commands.setCells([{row: 0, col: 0}], 'D'));
        expect(docToLockedCellKeys(editor())).toEqual([`1:${first}`]);
        expect(open()).toEqual([second, third]);
    });

    it('AI 초안 뒤에 고친 칸만 사람의 칸이 되고 나머지는 다시 채운다', () => {
        const commands = setup(roster(['D', null, null]));

        act(() => commands.applyChangedCells(aiWrites({[second]: 2, [third]: 3}), shift));
        expect(open()).toEqual([second, third]);
        act(() => commands.setCells([{row: 0, col: 1}], 'N'));
        expect(open()).toEqual([third]);
    });

    it('AI가 채운 것과 같은 근무를 다시 적거나 붙여 넣어도 사람의 칸이 된다', () => {
        const commands = setup(roster(['D', null, null]));

        act(() => commands.applyChangedCells(aiWrites({[second]: 2, [third]: 3}), shift));
        act(() => commands.setCells([{row: 0, col: 1}], 'E'));
        expect(open()).toEqual([third]);
        act(() => commands.select({row: 0, col: 2}));
        act(() => commands.paste({width: 1, height: 1, cells: [['N']]}));
        expect(editor().rows[0]!.cells).toEqual(['D', 'E', 'N']);
        expect(open()).toEqual([]);
    });

    it('되돌리기와 다시 하기는 값과 함께 출처도 돌려놓는다', () => {
        const commands = setup(roster(['D', null, null]));

        act(() => commands.applyChangedCells(aiWrites({[second]: 2, [third]: 3}), shift));
        act(() => commands.setCells([{row: 0, col: 1}], 'N'));
        act(() => commands.undo());
        expect(open()).toEqual([second, third]);
        act(() => commands.redo());
        expect(open()).toEqual([third]);
        act(() => commands.undo());
        act(() => commands.undo());
        expect(editor()).toEqual(roster(['D', null, null]));
    });

    it('새로고침해도 출처가 남는다', () => {
        const commands = setup(roster(['D', null, null]));

        act(() => commands.applyChangedCells(aiWrites({[second]: 2, [third]: 3}), shift));
        act(() => commands.setCells([{row: 0, col: 2}], 'E'));
        act(() => commands.persistImmediate());

        const saved = commands.getPersisted()!;

        act(() => useShiftEditorStore.getState().reset());
        act(() => commands.hydrate(saved));
        expect(open()).toEqual([second]);
    });

    it('저장한 표를 다른 기기에서 열어도 출처가 남고, 찍지 않은 고정 표시는 생기지 않는다', () => {
        const doc = roster(['D', 'E', 'N'], {fixedCells: {[`1|${third}`]: true}, aiCells: {[`1|${second}`]: true}});
        const cells = docToSnapshotCellsDTO(doc, shift);

        expect(cells.map(({source}) => source)).toEqual(['DRAFT', 'AI', 'FIXED']);

        const locked = new Set(docToLockedCellKeys(doc));
        const sent = cells.map((cell) => ({...cell, fixed: locked.has(`1:${cell.date}`)}));
        const restored = snapshotDetailToDoc({cells: sent, rowOrder: docToSnapshotRowOrderDTO(doc)}, shift, 2026, 3, {
            fixedCells: {},
            requestCells: {},
        });

        expect(restored.fixedCells).toEqual(doc.fixedCells);
        expect(open(restored)).toEqual([second]);
        expect(docToLockedCellKeys(restored)).toEqual(docToLockedCellKeys(doc));
    });

    it('요청대로 바꾼 사람의 칸은 계속 사람의 칸이다', () => {
        const commands = setup(roster(['D', null, null]));

        act(() => commands.applyChangedCells(aiWrites({[first]: 2, [second]: 3}), shift));
        expect(editor().rows[0]!.cells).toEqual(['E', 'N', null]);
        expect(open()).toEqual([second, third]);
    });

    it('사용자가 표를 비우면 그 칸도 새로 채운다', () => {
        const commands = setup(roster(['D', 'E', 'N'], {fixedCells: {[`1|${third}`]: true}}));

        act(() => commands.clearUnlockedCells());
        expect(open()).toEqual([first, second]);
    });

    it('출처 기록이 없는 옛 초안은 모두 지키고 빈칸만 채운다', () => {
        expect(open(roster(['D', 'E', null]))).toEqual([third]);
        expect(getLockedCells(roster(['D', 'E', null])).size).toBe(2);
    });

    it('통째로 사람이 만든 표는 채울 칸이 없고, 조절은 고정·신청 근무만 지킨다', () => {
        const doc = roster(['D', 'E', 'N'], {fixedCells: {[`1|${first}`]: true}, requestCells: {[`1|${second}`]: true}});

        expect(open(doc)).toEqual([]);
        expect(docToLockedCellKeys(doc)).toEqual([`1:${first}`, `1:${second}`]);
    });

    it('AI가 채운 칸을 모두 고정하면 사람이 넣은 칸도 열지 않는다', () => {
        const doc = roster(['D', 'E', 'N'], {
            fixedCells: {[`1|${second}`]: true, [`1|${third}`]: true},
            aiCells: {[`1|${second}`]: true, [`1|${third}`]: true},
        });

        expect(open(doc)).toEqual([]);
        expect(docToLockedCellKeys(doc)).toEqual([`1:${first}`, `1:${second}`, `1:${third}`]);
    });
});
