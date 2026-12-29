import {describe, expect, it} from 'vitest';
import type {TDutyDoc} from '@/features/shift-editor/model';
import {maskDutyDocCells, maskDutyDocFixedCells} from '../mask-duty-doc-non-fixed';

describe('maskDutyDocFixedCells', () => {
    it('hides fixed cells while keeping requested and editable assignments visible', () => {
        const doc: TDutyDoc = {
            columns: ['2026-07-01', '2026-07-02', '2026-07-03'],
            rows: [
                {
                    workerId: '10',
                    cells: ['D', 'E', 'N'],
                },
            ],
            workerMeta: {'10': {name: 'Kim'}},
            fixedCells: {'10|2026-07-01': true},
            requestCells: {'10|2026-07-02': true},
        };
        const masked = maskDutyDocFixedCells(doc);

        expect(masked.rows[0]?.cells).toEqual([null, 'E', 'N']);
        expect(masked.fixedCells).toEqual({});
    });

    it('hides requested shift cells and display flags', () => {
        const doc: TDutyDoc = {
            columns: ['2026-07-01', '2026-07-02'],
            rows: [
                {
                    workerId: '10',
                    cells: ['D', 'E'],
                },
            ],
            workerMeta: {'10': {name: 'Kim'}},
            fixedCells: {},
            requestCells: {'10|2026-07-02': true},
        };
        const masked = maskDutyDocCells(doc, {hideRequests: true});

        expect(masked.rows[0]?.cells).toEqual(['D', null]);
        expect(masked.requestCells).toEqual({});
    });

    it('hides only the shifts autofill made while keeping fixed, requested and entered shifts visible', () => {
        const doc: TDutyDoc = {
            columns: ['2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04'],
            rows: [
                {
                    workerId: '10',
                    cells: ['D', 'E', 'N', 'N'],
                },
            ],
            workerMeta: {'10': {name: 'Kim'}},
            fixedCells: {'10|2026-07-01': true},
            requestCells: {'10|2026-07-02': true},
            aiCells: {'10|2026-07-01': true, '10|2026-07-04': true},
        };
        const masked = maskDutyDocCells(doc, {hideFillable: true});

        expect(masked.rows[0]?.cells).toEqual(['D', 'E', 'N', null]);
        expect(masked.fixedCells).toEqual(doc.fixedCells);
        expect(masked.requestCells).toEqual(doc.requestCells);
    });
});
