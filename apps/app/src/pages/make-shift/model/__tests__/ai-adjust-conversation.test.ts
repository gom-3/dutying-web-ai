import {describe, expect, it} from 'vitest';
import type {TDutyDoc} from '@/features/shift-editor';
import {
    describeAdjustChanges,
    isBareAdjustmentRetry,
    isEmptyOnlyFillCommand,
    isPlainAutofillCommand,
    mergeAdjustPatch,
    prepareAdjustDoc,
    rosterConversationInquiry,
} from '../ai-adjust-conversation';
import {semanticFillPolicy} from '../conversation-presentation';

const doc: TDutyDoc = {
    columns: ['2026-10-01', '2026-10-02'],
    rows: [{workerId: '10', cells: ['D', 'N']}],
    workerMeta: {'10': {name: '김서현', nurseId: 1}},
    fixedCells: {},
    requestCells: {},
};

describe('staged adjustment cells', () => {
    it('stages cells and locks without mutating the current draft', () => {
        const staged = prepareAdjustDoc(doc, [{nurseId: 1, date: '2026-10-01', shiftCode: 'O'}], ['D', 'N', 'O']);

        expect(doc.rows[0]!.cells).toEqual(['D', 'N']);
        expect(doc.fixedCells).toEqual({});
        expect(staged.rows[0]!.cells).toEqual(['O', 'N']);
        expect(staged.fixedCells).toEqual({'10|2026-10-01': true});
    });
    it.each([
        {nurseId: 999, date: '2026-10-01', shiftCode: 'O'},
        {nurseId: 1, date: '2026-11-01', shiftCode: 'O'},
        {nurseId: 1, date: '2026-10-01', shiftCode: 'UNKNOWN'},
    ])('rejects unresolved cell selectors without partially applying valid cells', (cell) => {
        expect(() => prepareAdjustDoc(doc, [{nurseId: 1, date: '2026-10-01', shiftCode: 'O'}, cell], ['D', 'N', 'O'])).toThrow(
            'INVALID_CELL',
        );
        expect(doc.rows[0]!.cells).toEqual(['D', 'N']);
    });
    it.each(['fixedCells', 'requestCells'] as const)('protects %s from conflicting instructions', (field) => {
        const locked = {...doc, [field]: {'10|2026-10-01': true}} as TDutyDoc;

        expect(() => prepareAdjustDoc(locked, [{nurseId: 1, date: '2026-10-01', shiftCode: 'O'}], ['D', 'N', 'O'])).toThrow('LOCKED_CELL');
    });
    it('merges the patch around staged locks and describes the actual before/after changes', () => {
        const staged = prepareAdjustDoc(doc, [{nurseId: 1, date: '2026-10-01', shiftCode: 'O'}], ['D', 'N', 'O']);
        const patched = mergeAdjustPatch(
            staged,
            [
                {shiftNurseId: 10, date: '2026-10-01', shiftCode: 'N'},
                {shiftNurseId: 10, date: '2026-10-02', wardShiftTypeId: 20},
            ] as never,
            new Map([[20, 'D']]),
        );

        expect(patched.rows[0]!.cells).toEqual(['O', 'D']);
        expect(describeAdjustChanges(doc, patched)).toEqual([
            {name: '김서현', date: '2026-10-01', before: 'D', after: 'O'},
            {name: '김서현', date: '2026-10-02', before: 'N', after: 'D'},
        ]);
    });
});

describe('standalone autofill commands', () => {
    it.each([
        'AI 채우기',
        'ai 채우기 해줘',
        '다시 채우기 해주세요.',
        'AI 채우기 해줘',
        '자동완성 해줘',
        '다시 자동채우기 해주세요.',
        '자동완성',
        ' 자동 채우기 해 줘! ',
    ])('recognizes %s', (text) => {
        expect(isPlainAutofillCommand(text)).toBe(true);
    });
    it.each(['자동완성 하지마', '자동완성 해줘. OFF는 10개', '김간호사 야간 줄이고 자동완성 해줘', '아니요', '다시', ''])(
        'keeps interpretation for %s',
        (text) => {
            expect(isPlainAutofillCommand(text)).toBe(false);
        },
    );
});

describe('standalone adjustment retries', () => {
    it.each([
        'もう一度やってください。',
        'もう１度お願いします',
        '다시 해 주세요',
        'Please try again',
        '請再試一次',
        'Vui lòng thử lại',
        'กรุณาลองอีกครั้ง',
    ])('recognizes %s', (text) => expect(isBareAdjustmentRetry(text)).toBe(true));

    it.each(['もう一度やってください。夜勤は減らして', 'Please try again, and keep Monday off', '다시 자동완성 해줘'])(
        'leaves %s as a scheduling request',
        (text) => expect(isBareAdjustmentRetry(text)).toBe(false),
    );
});

describe('explicit replies to the missing-input question', () => {
    it.each([
        '기존 배정은 유지하고 이번 달 전체의 빈 칸을 채워 줘',
        'Fill this month’s blanks and keep existing assignments',
        '既存の割り当てを維持して今月全体の空欄を埋めて',
    ])('recognizes %s as permission to fill blanks only', (reply) => {
        expect(isEmptyOnlyFillCommand(reply)).toBe(true);
        expect(semanticFillPolicy({start: 0, end: reply.length, quote: reply})).toBe('EMPTY_ONLY');
    });

    it.each([
        '기존 배정은 유지하고 이번 달 전체의 빈 칸을 채워 줘. 12일 휴무는 빼 줘',
        'Do not fill this month’s blanks and keep existing assignments',
        '기존 배정은 유지하고 빈 칸을 채워 줘',
        '既存の割り当てを維持して今月全体の空欄を埋めて、12日は変更して',
    ])('keeps %s in interpretation', (reply) => {
        expect(isEmptyOnlyFillCommand(reply)).toBe(false);
    });
});

describe('roster conversation inquiries', () => {
    it.each([
        ['어떤 조건때문에 채우기 못하는지 알려죠', 'explanation'],
        ['왜 근무표가 수정이 안되었는지 알려줘', 'explanation'],
        ['어느 부분에서 근무표 조건을 어겼는지 알려줘', 'explanation'],
        ['왜 실패했어?', 'explanation'],
        ['고객지원에 알려줘', 'support'],
        ['어떤 이유로 완성하지 못한거야?', 'explanation'],
        ['빈칸을 채우지 않아 고객지원에 알려줘', 'support'],
        ['고객센터 연결해줘', 'support'],
        ['왜 수정이 안됐어? 이번에는 나이트 두 명으로 채워줘', undefined],
        ['고객센터 연결하고 근무표도 채워줘', undefined],
    ])('%s', (text, expected) => expect(rosterConversationInquiry(text!)).toBe(expected));
});

it('opens preparation for an explicit plain rebuild without interpreting it again', () => {
    expect(isPlainAutofillCommand('근무표 다시 짜주세요')).toBe(true);
    expect(isPlainAutofillCommand('프리셉티끼리 겹치지 않게 근무표 다시 짜주세요')).toBe(false);
});
