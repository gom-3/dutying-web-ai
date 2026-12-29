import type {TSnapshotCellDTO, TSnapshotDetailRes, TSnapshotRowOrderDTO} from '@dutying/api/ward';
import type {TShift} from '@/entities';
import {buildDutyShiftTypeRefs, buildWardShiftTypeMaps, shiftToDoc} from './shift-adapter';
import type {TCellValue, TDutyDoc} from './types';

function cellValueFromSnapshotCell(
    cell: TSnapshotCellDTO | undefined,
    idToType: ReturnType<typeof buildWardShiftTypeMaps>['idToType'],
): string | null {
    if (cell?.wardShiftTypeId == null) return null;

    const currentShortName = idToType.get(cell.wardShiftTypeId)?.shortName;

    if (currentShortName) return currentShortName;

    return cell.shiftCode ?? null;
}

/**
 * 저장된 스냅샷 상세를 편집기 draft로 복원한다.
 * 고정·신청근무 잠금은 현재 화면 값을 유지하고, 누가 채운 칸인지는 저장된 `source`를 따른다.
 *
 * 그래서 값이 이 버전의 것이고 잠금이 지금 화면의 것인, 서로 어긋난 doc 이 나올 수 있다.
 * 그 어긋남(고정인데 빈 칸)은 store 로 들어가는 길목에서 `pruneEmptyFixedCells` 가 정리한다.
 */
export function snapshotDetailToDoc(
    detail: Pick<TSnapshotDetailRes, 'cells' | 'rowOrder' | 'staffingExceptionCarryOverCells'>,
    shift: TShift,
    year: number,
    month: number,
    locks: Pick<TDutyDoc, 'fixedCells' | 'requestCells'> & {
        lastCellsByWorkerId?: Record<string, TCellValue[]>;
        lastCellLocksByWorkerId?: Record<string, boolean[]>;
    },
): TDutyDoc {
    const base = shiftToDoc(shift, year, month);
    const {idToType} = buildWardShiftTypeMaps(shift);
    const cellByKey = new Map<string, TSnapshotCellDTO>(detail.cells.map((cell) => [`${cell.shiftNurseId}:${cell.date}`, cell]));
    const orderedRowIds = [...detail.rowOrder].sort((a, b) => a.displayOrder - b.displayOrder).map((item) => String(item.shiftNurseId));
    const baseRowIds = base.rows.map((row) => row.workerId);
    const rowIds = [...new Set([...orderedRowIds, ...baseRowIds])];
    const fixedCells: TDutyDoc['fixedCells'] = {...locks.fixedCells};
    const aiCells: NonNullable<TDutyDoc['aiCells']> = {};
    const carryOverByWorkerId = new Map<string, TSnapshotCellDTO[]>();
    const previousMonthLastDay = new Date(year, month - 1, 0).getDate();

    for (const cell of detail.staffingExceptionCarryOverCells ?? []) {
        const workerId = String(cell.shiftNurseId);
        const cells = carryOverByWorkerId.get(workerId) ?? [];

        cells.push(cell);
        carryOverByWorkerId.set(workerId, cells);
    }

    for (const cell of detail.cells) {
        const key = `${cell.shiftNurseId}|${cell.date}`;

        // 사람이 넣은 근무(DRAFT)는 AI에게 보낼 때만 잠근다. 사용자가 찍지 않은 고정 표시를 만들지 않는다.
        if (cell.fixed && cell.source !== 'DRAFT') fixedCells[key] = true;

        if (cell.source === 'AI' && cell.wardShiftTypeId != null) aiCells[key] = true;
    }

    const workerMeta: TDutyDoc['workerMeta'] = {...base.workerMeta};
    const applyRowMeta = (shiftNurseId: string, rowOrder?: TSnapshotRowOrderDTO) => {
        const workerId = shiftNurseId;
        const prev = workerMeta[workerId] ?? {name: ''};
        const nextMeta: TDutyDoc['workerMeta'][string] = {
            ...prev,
            nurseId: rowOrder?.nurseId ?? prev.nurseId,
            priority: rowOrder?.priority ?? prev.priority,
            divisionNum: rowOrder?.divisionNum ?? prev.divisionNum,
        };

        if (rowOrder?.divisionName != null || prev.divisionName != null) {
            nextMeta.divisionName = rowOrder?.divisionName ?? prev.divisionName;
        }

        workerMeta[workerId] = nextMeta;
    };

    for (const item of detail.rowOrder) {
        applyRowMeta(String(item.shiftNurseId), item);
    }

    const rows = rowIds.map((workerId) => {
        const baseRow = base.rows.find((row) => row.workerId === workerId);
        const cells = base.columns.map((date) => {
            const snapshotCell = cellByKey.get(`${workerId}:${date}`);

            if (snapshotCell) {
                return cellValueFromSnapshotCell(snapshotCell, idToType);
            }

            return baseRow?.cells[base.columns.indexOf(date)] ?? null;
        });
        const persistedLastCells = locks.lastCellsByWorkerId?.[workerId];
        const lastCellLocks = locks.lastCellLocksByWorkerId?.[workerId] ?? baseRow?.lastCellLocks;

        let lastCells = (persistedLastCells ?? baseRow?.lastCells)?.slice();

        if (detail.staffingExceptionCarryOverCells) {
            const carryOver = (carryOverByWorkerId.get(workerId) ?? []).map((cell) => ({
                offset: previousMonthLastDay - Number(cell.date.slice(-2)),
                value: cellValueFromSnapshotCell(cell, idToType),
            }));
            const width = Math.max(lastCells?.length ?? 0, ...carryOver.map(({offset}) => offset + 1));

            lastCells = Array.from<TCellValue>({length: width}).fill(null);

            for (const {offset, value} of carryOver) lastCells[width - offset - 1] = value;
        }

        return {workerId, lastCells, lastCellLocks: lastCellLocks?.slice(), cells};
    });

    return {
        columns: base.columns,
        rows,
        shiftTypeRefs: buildDutyShiftTypeRefs(shift),
        workerMeta,
        fixedCells,
        requestCells: {...locks.requestCells},
        aiCells,
    };
}
