import type {TCellValue, TDutyDoc} from './types';

/**
 * AI가 칸을 쓴 뒤 그 칸이 AI의 것인가. 빈칸이거나 AI가 채웠던 칸을 쓴 경우만 그렇다.
 * 사람이 넣은 근무를 요청대로 바꾼 칸은 계속 사람의 칸이라, 다음 자동채우기도 건드리지 않는다.
 */
export function isAiCellAfterAiWrite(prev: TCellValue, prevAi: boolean, next: TCellValue): boolean {
    return next !== null && (prev === null || prevAi);
}

/** 사람이 그 칸에 적은 것이 변경인가. AI가 채운 칸이면 같은 근무를 다시 적어도 그때부터 사람의 칸이 된다. */
export function isHandWrittenChange(doc: TDutyDoc, key: string | null, prev: TCellValue, next: TCellValue): boolean {
    return prev !== next || (key !== null && doc.aiCells?.[key] === true);
}

function describeCells(doc: TDutyDoc) {
    return doc.rows.flatMap((row) =>
        doc.columns.map((date, col) => {
            const key = `${row.workerId}|${date}`;

            return {
                key,
                pinned: doc.fixedCells[key] === true || doc.requestCells[key] === true,
                refillable: row.cells[col] == null || doc.aiCells?.[key] === true,
            };
        }),
    );
}

/**
 * 자동채우기가 채우는 칸(`${workerId}|${date}`): 빈칸과 AI가 채운 칸.
 * 고정·신청 근무와 사람이 넣은 근무는 빠진다. 출처 기록이 없는 근무(옛 초안, 가져온 표)는 사람이 넣은 것으로 본다.
 */
export function getFillableCells(doc: TDutyDoc): Set<string> {
    return new Set(
        describeCells(doc)
            .filter(({pinned, refillable}) => refillable && !pinned)
            .map(({key}) => key),
    );
}

/**
 * AI에게 보낼 때 잠그는 칸. 버튼·대화·다시 채우기가 모두 이 판단 하나를 쓰고, 자동채우기가 채울 칸이 아니면 잠근다.
 *
 * 빈칸도 AI가 채운 칸도 없는 표만 다르다. 통째로 사람이 만든 표를 모두 잠그면 조절 요청을 하나도 들어줄 수 없어
 * 고정·신청 근무만 잠근다. 이런 표에는 채울 칸이 없으니 자동채우기는 시작하지 않는다.
 */
export function getLockedCells(doc: TDutyDoc): Set<string> {
    const cells = describeCells(doc);
    const handMade = cells.every(({refillable}) => !refillable);

    return new Set(cells.filter(({pinned, refillable}) => pinned || (!refillable && !handMade)).map(({key}) => key));
}
