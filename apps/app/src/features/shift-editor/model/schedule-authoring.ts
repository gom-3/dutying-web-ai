import type {TAutofillDTO, TSaveSnapshotDTO, TSnapshotCellDTO, TValidateSnapshotDTO} from '@dutying/api/ward';
import type {TShift} from '@/entities';
import {getLockedCells} from './cell-origin';
import {docToCarryOverCellsDTO, docToSnapshotCellsDTO, docToSnapshotRowOrderDTO} from './shift-adapter';
import type {TDutyDoc} from './types';

/** AI가 바꾸면 안 되는 칸을 서버 키(`${shiftNurseId}:${date}`)로 바꾼다. */
export function docToLockedCellKeys(doc: TDutyDoc): string[] {
    return [...getLockedCells(doc)].map((key) => key.replace('|', ':'));
}

export function buildValidateSnapshotDTO(params: {
    validationPhase?: TValidateSnapshotDTO['validationPhase'];
    staffingExceptionOperationId?: string;
    year: number;
    month: number;
    draftRevision: number;
    rulesHash: string;
    doc: TDutyDoc;
    originalShift: TShift;
}): TValidateSnapshotDTO {
    const {year, month, draftRevision, rulesHash, doc, originalShift} = params;

    return {
        validationPhase: params.validationPhase ?? 'DRAFT',
        ...(params.staffingExceptionOperationId ? {staffingExceptionOperationId: params.staffingExceptionOperationId} : {}),
        year,
        month,
        draftRevision,
        rulesHash,
        cells: docToSnapshotCellsDTO(doc, originalShift),
        rowOrder: docToSnapshotRowOrderDTO(doc),
        carryOverCells: docToCarryOverCellsDTO(doc, originalShift, year, month),
    };
}

export function buildAutofillDTO(params: {
    year: number;
    month: number;
    draftRevision: number;
    rulesHash: string;
    doc: TDutyDoc;
    originalShift: TShift;
    prompt?: string;
    idempotencyKey?: string;
    target?: TAutofillDTO['target'];
    adjust?: TAutofillDTO['adjust'];
}): TAutofillDTO {
    const {year, month, draftRevision, rulesHash, doc, originalShift, prompt, target, adjust, idempotencyKey} = params;

    return {
        year,
        month,
        prompt,
        draftRevision,
        rulesHash,
        rowOrder: docToSnapshotRowOrderDTO(doc),
        cells: docToSnapshotCellsDTO(doc, originalShift),
        carryOverCells: docToCarryOverCellsDTO(doc, originalShift, year, month),
        lockedCellKeys: docToLockedCellKeys(doc),
        ...(adjust ? {adjust} : {target}),
        ...(idempotencyKey ? {idempotencyKey} : {}),
        returnMode: 'PATCH',
    };
}

export function buildSaveSnapshotDTO(params: {
    snapshotId?: number;
    staffingExceptionOperationId?: string;
    title: string;
    year: number;
    month: number;
    doc: TDutyDoc;
    originalShift: TShift;
    prompt?: string;
    baseHash?: string;
}): TSaveSnapshotDTO {
    const {snapshotId, title, year, month, doc, originalShift, prompt, baseHash, staffingExceptionOperationId} = params;

    return {
        snapshotId,
        title,
        year,
        month,
        prompt,
        baseHash,
        cells: docToSnapshotCellsDTO(doc, originalShift),
        rowOrder: docToSnapshotRowOrderDTO(doc),
        ...(staffingExceptionOperationId
            ? {staffingExceptionOperationId, carryOverCells: docToCarryOverCellsDTO(doc, originalShift, year, month)}
            : {}),
    };
}

export function workspaceCellsToFixedCells(cells: TSnapshotCellDTO[]): Record<string, true> {
    const fixed: Record<string, true> = {};

    for (const cell of cells) {
        if (!cell.fixed) continue;

        fixed[`${cell.shiftNurseId}|${cell.date}`] = true;
    }

    return fixed;
}
