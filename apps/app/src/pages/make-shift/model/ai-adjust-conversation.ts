import type {TAutofillResponse, TSnapshotCellDTO} from '@dutying/api/ward';
import type {TDutyDoc} from '@/features/shift-editor';
import {isAiCellAfterAiWrite} from '@/features/shift-editor/model/cell-origin';
import type {TInterpretCell} from './schedule-month-requests';

export type TAdjustChange = {name: string; date: string; before: string | null; after: string | null};
export type TAdjustApplyResult = {
    response: TAutofillResponse;
    changes: TAdjustChange[];
    applied: boolean;
    undoRevision?: number;
};

/** Stage explicit cell assignments without changing the editor or its undo history. */
export function prepareAdjustDoc(doc: TDutyDoc, cells: TInterpretCell[], shiftCodes: string[]): TDutyDoc {
    const next = {
        ...doc,
        rows: doc.rows.map((row) => ({...row, cells: [...row.cells]})),
        fixedCells: {...doc.fixedCells},
        aiCells: {...doc.aiCells},
    };

    for (const {nurseId, date, shiftCode} of cells) {
        const row = next.rows.find((entry) => doc.workerMeta[entry.workerId]?.nurseId === nurseId);
        const col = doc.columns.indexOf(date);

        if (!row || col < 0 || !shiftCodes.includes(shiftCode)) throw new Error('INVALID_CELL');

        const key = `${row.workerId}|${date}`;

        if ((doc.fixedCells[key] || doc.requestCells[key]) && row.cells[col] !== shiftCode) throw new Error('LOCKED_CELL');

        row.cells[col] = shiftCode;
        delete next.aiCells[key];

        if (!doc.requestCells[key]) next.fixedCells[key] = true;
    }

    return next;
}

export function mergeAdjustPatch(doc: TDutyDoc, cells: TSnapshotCellDTO[], shiftCodes: Map<number, string>): TDutyDoc {
    const next = {...doc, rows: doc.rows.map((row) => ({...row, cells: [...row.cells]})), aiCells: {...doc.aiCells}};

    for (const cell of cells) {
        const row = next.rows.find((entry) => entry.workerId === String(cell.shiftNurseId));
        const col = next.columns.indexOf(cell.date);
        const key = `${cell.shiftNurseId}|${cell.date}`;

        if (!row || col < 0 || next.fixedCells[key] || next.requestCells[key]) continue;

        const value = (cell.wardShiftTypeId != null ? shiftCodes.get(cell.wardShiftTypeId) : undefined) ?? cell.shiftCode ?? null;

        if (isAiCellAfterAiWrite(row.cells[col] ?? null, next.aiCells[key] === true, value)) next.aiCells[key] = true;
        else delete next.aiCells[key];

        row.cells[col] = value;
    }

    return next;
}

export function describeAdjustChanges(before: TDutyDoc, after: TDutyDoc): TAdjustChange[] {
    return after.rows.flatMap((row) => {
        const previous = before.rows.find((entry) => entry.workerId === row.workerId);

        return after.columns.flatMap((date, col) => {
            const oldValue = previous?.cells[before.columns.indexOf(date)] ?? null;
            const newValue = row.cells[col] ?? null;

            return oldValue === newValue
                ? []
                : [{name: after.workerMeta[row.workerId]?.name ?? row.workerId, date, before: oldValue, after: newValue}];
        });
    });
}

/** A delta such as “3 days” cannot be resolved by this stateless API without guessing. */
export function isIncompleteRevision(text: string): boolean {
    return /^(?:아니[,.]?\s*)?(?:그거|그건|그것|이거|똑같이|그대로|취소|더|덜|\d+\s*(?:일|번|명)(?:로|만|이내로)?)[.!?\s]*$/.test(
        text.trim(),
    );
}

/** The entire command must authorize only filling empty cells. */
export function isEmptyOnlyFillCommand(text: string): boolean {
    const command = text.trim();
    if (/^fill this month[’']s blanks and keep existing assignments[.!]?$/iu.test(command)) return true;
    if (/^기존 배정은 유지하고 이번 달 전체의 빈 칸을 채워 줘[.!。]?$/u.test(command)) return true;
    if (/^既存の割り当てを維持して今月全体の空欄を埋めて[。！!]?$/u.test(command)) return true;

    return /^(?:(?:수락(?:된|한)\s*)?(?:원티드|신청\s*근무|신청\s*휴무)(?:\s*한\s*(?:거|것))?(?:는|은|을|를)?\s*(?:그대로\s*두고|유지하고|보존하고)\s*[,，]?\s*)?빈\s*칸(?:만|을)?\s*채워\s*(?:줘요?|주세요)[.!。]?$/u.test(
        command,
    );
}

/** Only standalone generation commands; extra conditions and negation require interpretation. */
export function isPlainAutofillCommand(text: string): boolean {
    if (/^(?:이번\s*달\s*)?근무표(?:를)?\s*(?:다시\s*)?짜\s*(?:줘요?|주세요)[.!。]?$/u.test(text.trim())) return true;
    return /^(?:다시\s*)?(?:AI\s*채우기|채우기|자동완성|자동채우기|자동\s*채우기)\s*(?:해\s*줘|해주세요|해\s*주세요|해줘요)?[.!。]?$/iu.test(
        text.trim(),
    );
}

/** A standalone retry has no scheduling condition of its own. */
export function isBareAdjustmentRetry(text: string): boolean {
    const message = text
        .normalize('NFKC')
        .trim()
        .replace(/[.!?。！？]+$/u, '')
        .trim();

    return (
        /^(?:한\s*번\s*더|다시|재시도(?:를)?)\s*(?:해\s*(?:줘(?:요)?|주세요|주십시오|줄래요))?$/u.test(message) ||
        /^(?:please\s+)?(?:retry|try again|try it again|do it again|run it again|run again|retry it)(?:,?\s+please)?$/iu.test(message) ||
        /^(?:(?:もう\s*一度|もう\s*1度|再度|もう一回)\s*(?:(?:やって|試して)(?:\s*(?:ください|下さい))?|お願い(?:します)?|実行してください)?|再試行(?:してください|をお願いします)?)$/u.test(
            message,
        ) ||
        /^(?:请|請)?(?:再试一次|再試一次|重试|重試|再做一次)$/u.test(message) ||
        /^(?:vui lòng\s+)?(?:thử lại|làm lại)(?:\s+đi)?$/iu.test(message) ||
        /^(?:กรุณา)?(?:ลองอีกครั้ง|ลองใหม่|ทำอีกครั้ง)(?:ค่ะ|ครับ)?$/u.test(message)
    );
}

/** Only commands addressed to the conversation itself, never a compound scheduling request. */
export function rosterConversationInquiry(text: string): 'support' | 'explanation' | undefined {
    const message = text
        .trim()
        .replace(/[.?!。？！]+$/u, '')
        .replace(/\s+/gu, '');
    if (/^(?:빈칸을채우지않아)?고객(?:센터|지원)(?:에|로|으로)?(?:연결|알려|문의)(?:해)?(?:줘|죠|주세요)$/u.test(message)) return 'support';
    if (
        /^왜(?:근무표(?:가|를)?)?(?:실패(?:했어|했나요)|(?:수정|완성|채우기)(?:이|가)?안(?:돼|됐어|되나요))$/u.test(message) ||
        /^(?:어떤조건때문에채우기못하는지|어느부분에서근무표조건을어겼는지|왜근무표가수정이안되었는지)(?:알려줘|알려죠|알려주세요)$/u.test(
            message,
        ) ||
        /^(?:어떤이유로|왜)(?:근무표를?)?(?:완성|수정)하지못한거(?:야|예요)$/u.test(message)
    )
        return 'explanation';
}
