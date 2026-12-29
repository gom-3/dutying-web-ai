import type {TDutyDoc} from '@/features/shift-editor/model';
import {getFillableCells} from '@/features/shift-editor/model/cell-origin';

type TMaskDutyDocOptions = {
    hideFixed?: boolean;
    hideRequests?: boolean;
    /** 자동채우기가 새로 채울 칸을 비운다. */
    hideFillable?: boolean;
};

export function maskDutyDocFixedCells(doc: TDutyDoc): TDutyDoc {
    return maskDutyDocCells(doc, {hideFixed: true});
}

export function maskDutyDocCells(
    doc: TDutyDoc,
    {hideFixed = false, hideRequests = false, hideFillable = false}: TMaskDutyDocOptions,
): TDutyDoc {
    const fillableCells = hideFillable ? getFillableCells(doc) : null;

    return {
        ...doc,
        fixedCells: hideFixed ? {} : doc.fixedCells,
        requestCells: hideRequests ? {} : doc.requestCells,
        rows: doc.rows.map((row) => ({
            ...row,
            cells: row.cells.map((cell, colIdx) => {
                const date = doc.columns[colIdx];

                if (!date) return cell;

                const key = `${row.workerId}|${date}`;

                if (hideFixed && doc.fixedCells[key] === true) return null;

                if (hideRequests && doc.requestCells[key] === true) return null;

                if (fillableCells?.has(key)) return null;

                return cell;
            }),
        })),
    };
}
