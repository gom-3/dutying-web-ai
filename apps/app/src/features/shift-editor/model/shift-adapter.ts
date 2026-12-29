import type {TSnapshotCellDTO, TSnapshotRowOrderDTO, TWardShiftsDTO} from '@dutying/api/ward';
import type {TShift, TWardShiftType} from '@/entities';
import {getShiftShortNameEntryKey, getShiftShortNameValueKey} from '@/shared/lib/shift-short-name';
import type {TCellValue, TDutyDoc, TDutyShiftTypeRef, TWorkKeyMap} from './types';

type TWardShiftTypeMaps = {
    idToType: Map<number, TWardShiftType>;
    shortNameToType: Map<string, TWardShiftType>;
    normalizedShortNameToType: Map<string, TWardShiftType | null>;
};

export const LAST_SHIFT_CONTEXT_COUNT = 4;

type TShiftToDocOptions = {
    previousConfirmedShift?: TShift | null;
};

function formatDateKey(year: number, month: number, day: number): string {
    const yyyy = String(year);
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');

    return `${yyyy}-${mm}-${dd}`;
}

export function buildWardShiftTypeMaps(shift: TShift): TWardShiftTypeMaps {
    const idToType = new Map<number, TWardShiftType>();
    const shortNameToType = new Map<string, TWardShiftType>();
    const normalizedShortNameToType = new Map<string, TWardShiftType | null>();

    for (const t of shift.wardShiftTypes) {
        idToType.set(t.wardShiftTypeId, t);
        shortNameToType.set(t.shortName, t);
        const key = getShiftShortNameValueKey(t.shortName);
        const existing = normalizedShortNameToType.get(key);

        normalizedShortNameToType.set(key, existing === undefined || existing?.wardShiftTypeId === t.wardShiftTypeId ? t : null);
    }

    return {idToType, shortNameToType, normalizedShortNameToType};
}

export function buildDutyShiftTypeRefs(shift: TShift): TDutyShiftTypeRef[] {
    return shift.wardShiftTypes.map((shiftType) => ({
        wardShiftTypeId: shiftType.wardShiftTypeId,
        shortName: shiftType.shortName,
        classification: shiftType.classification,
        rotationSystem: shiftType.rotationSystem,
        isDefault: shiftType.isDefault,
    }));
}

function normalizeLastShiftIds(list: (number | null)[] | undefined): (number | null)[] {
    const sliced = (list ?? []).slice(-LAST_SHIFT_CONTEXT_COUNT);

    if (sliced.length >= LAST_SHIFT_CONTEXT_COUNT) return sliced;

    const padding: (number | null)[] = Array.from({length: LAST_SHIFT_CONTEXT_COUNT - sliced.length}, () => null);

    return padding.concat(sliced);
}

function findShiftRowByShiftNurseId(shift: TShift | null | undefined, shiftNurseId: number) {
    if (!shift) return null;

    for (const division of shift.divisionShiftNurses) {
        for (const row of division) {
            if (row.shiftNurse.shiftNurseId === shiftNurseId) return row;
        }
    }

    return null;
}

function resolveLastShiftIds(
    row: TShift['divisionShiftNurses'][number][number],
    previousConfirmedShift?: TShift | null,
): (number | null)[] {
    const previousRow =
        row.shiftNurse.nurseId == null
            ? undefined
            : previousConfirmedShift?.divisionShiftNurses.flat().find((previous) => previous.shiftNurse.nurseId === row.shiftNurse.nurseId);

    if (previousRow?.wardShiftList) {
        return normalizeLastShiftIds(previousRow.wardShiftList);
    }

    return normalizeLastShiftIds(row.lastWardShiftList);
}

/**
 * API가 근무 배정이 없어도 날짜/골격만 채운 `TShift`를 줄 때가 있어,
 * /duty 등에서 "근무표 없음"으로 취급할 때 사용한다.
 */
export function isDutyShiftWithoutAssignments(shift: TShift): boolean {
    if (!shift.days?.length) return true;

    const divisions = shift.divisionShiftNurses ?? [];

    for (const division of divisions) {
        for (const row of division) {
            if (!row.shiftNurse.isWorker) continue;

            for (const cell of row.wardShiftList ?? []) {
                if (cell != null) return false;
            }
        }
    }

    return true;
}

/** 모든 근무자(worker) 행의 날짜별 칸이 비어 있지 않을 때 true (골격만 있는 응답 / 미배정 칸이 하나라도 있으면 false). */
export function isDutyShiftFullyAssigned(shift: TShift): boolean {
    if (!shift.days?.length) return false;

    const dayCount = shift.days.length;
    const divisions = shift.divisionShiftNurses ?? [];

    let seenWorker = false;

    for (const division of divisions) {
        for (const row of division) {
            if (!row.shiftNurse.isWorker) continue;

            seenWorker = true;

            const list = row.wardShiftList ?? [];

            for (let j = 0; j < dayCount; j += 1) {
                if (list[j] == null) return false;
            }
        }
    }

    return seenWorker;
}

export function shiftToDoc(shift: TShift, year: number, month: number, options: TShiftToDocOptions = {}): TDutyDoc {
    const {idToType} = buildWardShiftTypeMaps(shift);
    const columns = shift.days.map((d) => formatDateKey(year, month, d.day));
    const workerMeta: TDutyDoc['workerMeta'] = {};
    const rows = shift.divisionShiftNurses.flatMap((division, divisionIdx) =>
        division
            .filter((row) => row.shiftNurse.isWorker)
            .map((row) => {
                const workerId = String(row.shiftNurse.shiftNurseId);
                const cells = row.wardShiftList.map((value) => {
                    if (value === null) return null;

                    const type = idToType.get(value);

                    return type?.shortName ?? null;
                });
                const lastCells = resolveLastShiftIds(row, options.previousConfirmedShift).map((value) => {
                    if (value === null) return null;

                    const type = idToType.get(value);

                    return type?.shortName ?? null;
                });

                workerMeta[workerId] = {
                    name: row.shiftNurse.name,
                    nurseId: row.shiftNurse.nurseId,
                    priority: row.shiftNurse.priority,
                    divisionNum: row.shiftNurse.divisionNum ?? divisionIdx + 1,
                    ...(row.shiftNurse.divisionName != null ? {divisionName: row.shiftNurse.divisionName} : {}),
                };

                const hasConfirmedContext = shift.previousConfirmedSnapshotId != null || options.previousConfirmedShift != null;

                return {
                    workerId,
                    lastCells,
                    cells,
                    ...(hasConfirmedContext ? {lastCellLocks: lastCells.map((cell) => cell !== null)} : {}),
                };
            }),
    );

    return {columns, rows, workerMeta, fixedCells: {}, requestCells: {}};
}

export function isDutyDocInScheduleScope(doc: TDutyDoc, shift: TShift, year: number, month: number): boolean {
    const expectedColumns = shift.days.map((d) => formatDateKey(year, month, d.day));

    if (doc.columns.length !== expectedColumns.length) return false;

    for (let i = 0; i < expectedColumns.length; i += 1) {
        if (doc.columns[i] !== expectedColumns[i]) return false;
    }

    const expectedWorkerIds = new Set<string>();

    for (const division of shift.divisionShiftNurses) {
        for (const row of division) {
            if (row.shiftNurse.isWorker) {
                expectedWorkerIds.add(String(row.shiftNurse.shiftNurseId));
            }
        }
    }

    if (doc.rows.length !== expectedWorkerIds.size) return false;

    for (const row of doc.rows) {
        if (!expectedWorkerIds.has(row.workerId)) return false;

        if (row.cells.length !== expectedColumns.length) return false;
    }

    return true;
}

function cellToWardShiftTypeId(cell: TCellValue, maps: TWardShiftTypeMaps): number | null {
    if (cell === null || cell === '') return null;

    const type = maps.shortNameToType.get(cell) ?? maps.normalizedShortNameToType.get(getShiftShortNameValueKey(cell));

    return type?.wardShiftTypeId ?? null;
}

function cellToWardShiftTypeIdPreservingOriginal(
    cell: TCellValue,
    originalWardShiftTypeId: number | null | undefined,
    maps: TWardShiftTypeMaps,
): number | null {
    const nextId = cellToWardShiftTypeId(cell, maps);

    if (nextId !== null || cell === null || cell === '') return nextId;

    return originalWardShiftTypeId != null && maps.idToType.has(originalWardShiftTypeId) ? originalWardShiftTypeId : null;
}

function buildSnapshotCellKey(shiftNurseId: number, date: string): string {
    return `${shiftNurseId}:${date}`;
}

function resolveSnapshotCellSource(params: {fixed: boolean; requested: boolean; ai: boolean; cell: TCellValue}): string {
    const {fixed, requested, ai, cell} = params;

    if (requested) return 'REQUEST';

    if (fixed) return 'FIXED';

    if (cell === null || cell === '') return 'EMPTY';

    return ai ? 'AI' : 'DRAFT';
}

export function docToShift(doc: TDutyDoc, originalShift: TShift): TShift {
    const maps = buildWardShiftTypeMaps(originalShift);
    const rowMap = new Map(doc.rows.map((row) => [row.workerId, row]));
    const nextDivisionShiftNurses = originalShift.divisionShiftNurses.map((division) =>
        division.map((row) => {
            if (!row.shiftNurse.isWorker) return row;

            const docRow = rowMap.get(String(row.shiftNurse.shiftNurseId));

            if (!docRow) return row;

            const nextWardShiftList = row.wardShiftList.map((_current, index) => {
                const cell = docRow.cells[index] ?? null;
                const nextId = cellToWardShiftTypeIdPreservingOriginal(cell, row.wardShiftList[index], maps);

                return nextId ?? null;
            });
            const nextLastWardShiftList = docRow.lastCells
                ? docRow.lastCells.map((cell) => cellToWardShiftTypeId(cell, maps) ?? null)
                : row.lastWardShiftList;

            return {...row, lastWardShiftList: nextLastWardShiftList, wardShiftList: nextWardShiftList};
        }),
    );

    return {...originalShift, divisionShiftNurses: nextDivisionShiftNurses};
}

export function docToWardShiftsDTO(doc: TDutyDoc, originalShift: TShift): TWardShiftsDTO {
    const maps = buildWardShiftTypeMaps(originalShift);
    const dto: TWardShiftsDTO = [];

    for (const row of doc.rows) {
        const shiftNurseId = Number(row.workerId);

        for (let colIdx = 0; colIdx < doc.columns.length; colIdx += 1) {
            const date = doc.columns[colIdx]!;
            const cell = row.cells[colIdx] ?? null;
            const originalRow = findShiftRowByShiftNurseId(originalShift, shiftNurseId);
            const wardShiftTypeId = cellToWardShiftTypeIdPreservingOriginal(cell, originalRow?.wardShiftList[colIdx], maps);

            dto.push({shiftNurseId, date, wardShiftTypeId});
        }
    }

    return dto;
}

export function docToFixedWardShiftsDTO(doc: TDutyDoc, originalShift: TShift): TWardShiftsDTO {
    const maps = buildWardShiftTypeMaps(originalShift);
    const dto: TWardShiftsDTO = [];

    for (const row of doc.rows) {
        const shiftNurseId = Number(row.workerId);
        const originalRow = findShiftRowByShiftNurseId(originalShift, shiftNurseId);

        for (let colIdx = 0; colIdx < doc.columns.length; colIdx += 1) {
            const date = doc.columns[colIdx]!;
            const lockKey = `${row.workerId}|${date}`;
            const fixed = doc.fixedCells[lockKey] === true && doc.requestCells[lockKey] !== true;
            const cell = fixed ? (row.cells[colIdx] ?? null) : null;
            const wardShiftTypeId = fixed ? cellToWardShiftTypeIdPreservingOriginal(cell, originalRow?.wardShiftList[colIdx], maps) : null;

            dto.push({shiftNurseId, date, wardShiftTypeId});
        }
    }

    return dto;
}

export function docToSnapshotCellsDTO(doc: TDutyDoc, originalShift: TShift): TSnapshotCellDTO[] {
    const maps = buildWardShiftTypeMaps(originalShift);
    const dto: TSnapshotCellDTO[] = [];

    for (const row of doc.rows) {
        const shiftNurseId = Number(row.workerId);
        const nurseId = doc.workerMeta[row.workerId]?.nurseId;

        for (let colIdx = 0; colIdx < doc.columns.length; colIdx += 1) {
            const date = doc.columns[colIdx]!;
            const cell = row.cells[colIdx] ?? null;
            const originalRow = findShiftRowByShiftNurseId(originalShift, shiftNurseId);
            const wardShiftTypeId = cellToWardShiftTypeIdPreservingOriginal(cell, originalRow?.wardShiftList[colIdx], maps);
            const lockKey = `${row.workerId}|${date}`;
            const requested = doc.requestCells[lockKey] === true;
            const fixed = doc.fixedCells[lockKey] === true && !requested;

            dto.push({
                cellKey: buildSnapshotCellKey(shiftNurseId, date),
                shiftNurseId,
                nurseId,
                date,
                wardShiftTypeId,
                shiftCode: cell ?? undefined,
                source: resolveSnapshotCellSource({fixed, requested, ai: doc.aiCells?.[lockKey] === true, cell}),
                fixed,
            });
        }
    }

    return dto;
}

/**
 * 전달 근무(직전 달 마지막 근무)를 검증/자동채우기 요청용 셀로 변환한다.
 *
 * 서버는 이번 달 격자(`docToSnapshotCellsDTO`)와 달리 이 셀들을 별도 `carryOverCells` 필드로 받아
 * 월 경계 제약(연속 근무·나이트 후 오프 등) 계산에만 쓰고 저장하지 않는다.
 *
 * `row.lastCells`는 시간순 오름차순으로, 마지막 원소가 직전 달 말일이다(서버 `/duty`가 마지막 4일을 그렇게 채운다).
 * 따라서 뒤에서부터 직전 달 말일→역순으로 날짜를 매핑한다. 왼쪽 패딩 null·빈칸·알 수 없는 근무코드는 보내지 않는다.
 */
export function docToCarryOverCellsDTO(doc: TDutyDoc, originalShift: TShift, year: number, month: number): TSnapshotCellDTO[] {
    const maps = buildWardShiftTypeMaps(originalShift);
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    // JS Date의 month 인자는 0-based라 (prevYear, prevMonth, 0)은 직전 달의 말일이 된다.
    const prevMonthLastDay = new Date(prevYear, prevMonth, 0).getDate();
    const dto: TSnapshotCellDTO[] = [];

    for (const row of doc.rows) {
        const lastCells = row.lastCells;

        if (!lastCells || lastCells.length === 0) continue;

        const shiftNurseId = Number(row.workerId);
        const nurseId = doc.workerMeta[row.workerId]?.nurseId;

        for (let offset = 0; offset < lastCells.length; offset += 1) {
            const cell = lastCells[lastCells.length - 1 - offset] ?? null;

            if (cell === null || cell === '') continue;

            const day = prevMonthLastDay - offset;

            if (day < 1) break;

            const wardShiftTypeId = cellToWardShiftTypeId(cell, maps);

            if (wardShiftTypeId === null) continue;

            const date = formatDateKey(prevYear, prevMonth, day);

            dto.push({
                cellKey: buildSnapshotCellKey(shiftNurseId, date),
                shiftNurseId,
                nurseId,
                date,
                wardShiftTypeId,
                shiftCode: cell,
                source: 'CARRY_OVER',
                fixed: true,
            });
        }
    }

    return dto;
}

export function docToSnapshotRowOrderDTO(doc: TDutyDoc): TSnapshotRowOrderDTO[] {
    return doc.rows.map((row, index) => {
        const shiftNurseId = Number(row.workerId);
        const meta = doc.workerMeta[row.workerId];
        const displayOrder = index + 1;

        return {
            shiftNurseId,
            nurseId: meta?.nurseId,
            displayOrder,
            priority: meta?.priority ?? displayOrder * 1024,
            divisionNum: meta?.divisionNum ?? 1,
            ...(meta?.divisionName != null ? {divisionName: meta.divisionName} : {}),
        };
    });
}

export function buildWorkKeyMap(shift?: TShift): TWorkKeyMap {
    if (!shift) return {};

    return shift.wardShiftTypes
        .filter((shiftType) => shiftType.isActive !== false)
        .reduce<TWorkKeyMap>((acc, shiftType) => {
            const normalizedShortName = shiftType.shortName.trim();
            const key = getShiftShortNameEntryKey(normalizedShortName);

            if (!key) return acc;

            const existing = acc[key];

            if (existing === undefined) acc[key] = normalizedShortName;
            else if (typeof existing === 'string') {
                if (existing !== normalizedShortName) acc[key] = [existing, normalizedShortName];
            } else if (Array.isArray(existing) && !existing.includes(normalizedShortName)) {
                acc[key] = [...existing, normalizedShortName];
            }

            return acc;
        }, {});
}
