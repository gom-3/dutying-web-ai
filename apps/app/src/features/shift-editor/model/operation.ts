import type {TDutyDoc, TOperation, TReorderRowsOp, TSetCellsOp} from './types';
import {getDutyCellLockKey, writeDutyCell} from './duty-doc-cells';

export function invertSetCellsOp(op: TSetCellsOp): TSetCellsOp {
    return {
        kind: 'setCells',
        cells: op.cells.map((cell) => ({
            row: cell.row,
            col: cell.col,
            prev: cell.next,
            next: cell.prev,
            prevAi: cell.nextAi,
            nextAi: cell.prevAi,
        })),
        fixedDelta: op.fixedDelta?.map((d) => ({key: d.key, prev: d.next, next: d.prev})),
    };
}

export function invertReorderRowsOp(op: TReorderRowsOp): TReorderRowsOp {
    return {
        kind: 'reorderRows',
        prevOrder: op.nextOrder,
        nextOrder: op.prevOrder,
    };
}

export function invertOperation(op: TOperation): TOperation {
    switch (op.kind) {
        case 'setCells':
            return invertSetCellsOp(op);
        case 'reorderRows':
            return invertReorderRowsOp(op);
    }
}

function applySetCellsOp(doc: TDutyDoc, op: TSetCellsOp): TDutyDoc {
    const hasCellChanges = op.cells.length > 0;
    const hasFixedDelta = !!op.fixedDelta && op.fixedDelta.length > 0;

    if (!hasCellChanges && !hasFixedDelta) return doc;

    const nextRows = doc.rows.slice();
    const nextAiCells = {...doc.aiCells};

    for (const {row, col, next, nextAi} of op.cells) {
        const r = nextRows[row];

        if (!r) continue;

        nextRows[row] = writeDutyCell(r, col, next);

        const key = getDutyCellLockKey(doc, row, col);

        if (key === null) continue;

        if (nextAi) nextAiCells[key] = true;
        else delete nextAiCells[key];
    }

    let nextFixedCells = doc.fixedCells;

    if (hasFixedDelta) {
        nextFixedCells = {...doc.fixedCells};

        for (const {key, next} of op.fixedDelta!) {
            if (next) nextFixedCells[key] = true;
            else delete nextFixedCells[key];
        }
    }

    return {
        ...doc,
        rows: nextRows,
        fixedCells: nextFixedCells,
        aiCells: Object.keys(nextAiCells).length > 0 ? nextAiCells : undefined,
    };
}

function applyReorderRowsOp(doc: TDutyDoc, op: TReorderRowsOp): TDutyDoc {
    if (op.prevOrder.length !== doc.rows.length || op.nextOrder.length !== doc.rows.length) return doc;

    if (new Set(op.prevOrder).size !== op.prevOrder.length || new Set(op.nextOrder).size !== op.nextOrder.length) return doc;

    const prevIndexByRow = new Map(op.prevOrder.map((rowIdx, position) => [rowIdx, position]));
    const nextRows = op.nextOrder.map((rowIdx) => {
        const currentPosition = prevIndexByRow.get(rowIdx);

        if (currentPosition === undefined) return null;

        return doc.rows[currentPosition] ?? null;
    });

    if (nextRows.some((row) => row === null)) return doc;

    return {...doc, rows: nextRows as TDutyDoc['rows']};
}

export function applyOperation(doc: TDutyDoc, op: TOperation): TDutyDoc {
    switch (op.kind) {
        case 'setCells':
            return applySetCellsOp(doc, op);
        case 'reorderRows':
            return applyReorderRowsOp(doc, op);
    }
}
