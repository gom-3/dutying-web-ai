import {useRef} from 'react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {act, cleanup, fireEvent, render, screen} from '@/shared/util/test-utils';
import {useShiftEditorStore} from '../../model/store';
import type {TDutyDoc, TWorkKeyMap} from '../../model/types';
import {useShiftEditorKeyBindings} from '../../model/use-shift-editor-key-bindings';
import {WorkKeyInput} from '../work-key-input';

const types = [
    {shortName: 'D', name: 'Day', startTime: '07:00', endTime: '15:00'},
    {shortName: 'D1', name: 'Day one', startTime: '08:00', endTime: '16:00'},
    {shortName: 'D2', name: 'Day two', startTime: '09:00', endTime: '17:00'},
];
const defaultKeys: TWorkKeyMap = {d: ['D', 'D1', 'D2'], e: 'E'};

function Fixture({
    disabled = false,
    contextKey = 'ward:team:2026-11',
    workKeyMap = defaultKeys,
}: {
    disabled?: boolean;
    contextKey?: string;
    workKeyMap?: TWorkKeyMap;
}) {
    const editorRef = useRef<HTMLDivElement>(null);
    const {onKeyDown, onPasteCapture, workInput} = useShiftEditorKeyBindings({workKeyMap, disabled, contextKey});

    return (
        <div ref={editorRef} data-testid="editor" tabIndex={0} onKeyDown={onKeyDown} onPasteCapture={onPasteCapture}>
            <div data-row-index="0">
                <button data-duty-cell="true" data-day-index="0" type="button">
                    First cell
                </button>
            </div>
            <textarea aria-label="Chat" />
            <WorkKeyInput
                editorRef={editorRef}
                shiftTypes={types}
                controller={workInput}
                onKeyDown={onKeyDown}
                onPasteCapture={onPasteCapture}
                disabled={disabled}
                contextKey={contextKey}
            />
        </div>
    );
}

const doc = (): TDutyDoc => ({
    columns: ['2026-11-01', '2026-11-02', '2026-11-03'],
    rows: [{workerId: '1', cells: [null, null, null]}],
    workerMeta: {'1': {name: 'Nurse'}},
    fixedCells: {},
    requestCells: {},
});
const cells = () => useShiftEditorStore.getState().doc.rows[0]!.cells;
const input = () => screen.getByRole('combobox') as HTMLInputElement;

describe('WorkKeyInput', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        window.localStorage.clear();
        useShiftEditorStore.getState().reset();
        useShiftEditorStore.getState().setDoc(doc());
        useShiftEditorStore.getState().setSelection({type: 'single', anchor: {row: 0, col: 0}});
    });

    afterEach(() => {
        cleanup();
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
        window.localStorage.clear();
        useShiftEditorStore.getState().reset();
    });

    it('focuses the native grid input while preserving ordinary embedded text fields', () => {
        render(<Fixture />);

        act(() => screen.getByTestId('editor').focus());
        expect(document.activeElement).toBe(input());

        const chat = screen.getByRole('textbox', {name: 'Chat'});

        act(() => chat.focus());
        fireEvent.keyDown(chat, {key: 'd'});
        expect(document.activeElement).toBe(chat);
        expect(cells()).toEqual([null, null, null]);
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('keeps candidates uncommitted and confirms a chosen full code with one undo entry', () => {
        render(<Fixture />);
        fireEvent.keyDown(input(), {key: 'd'});

        expect(screen.getAllByRole('option')).toHaveLength(3);
        expect(screen.getByText('Day one')).toBeInTheDocument();
        expect(screen.getByText('08:00–16:00')).toBeInTheDocument();
        expect(cells()).toEqual([null, null, null]);
        expect(useShiftEditorStore.getState().history.past).toHaveLength(0);

        fireEvent.keyDown(input(), {key: 'ArrowDown'});
        fireEvent.keyDown(input(), {key: 'Enter'});

        expect(cells()).toEqual(['D1', null, null]);
        expect(useShiftEditorStore.getState().history.past).toHaveLength(1);
        expect(useShiftEditorStore.getState().selection).toEqual({type: 'single', anchor: {row: 0, col: 1}});
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

        fireEvent.keyDown(input(), {key: 'z', ctrlKey: true});
        expect(cells()).toEqual([null, null, null]);
    });

    it('selects an option by pointer once and leaves normal one-key entry immediate', () => {
        render(<Fixture />);
        fireEvent.keyDown(input(), {key: 'd'});
        const option = screen.getByRole('option', {name: /D2.*Day two/});

        fireEvent.pointerDown(option);
        fireEvent.click(option);

        expect(cells()).toEqual(['D2', null, null]);
        expect(useShiftEditorStore.getState().history.past).toHaveLength(1);
        fireEvent.keyDown(input(), {key: 'e'});
        expect(cells()).toEqual(['D2', 'E', null]);
    });

    it('keeps a new pending choice when rapid typing follows an immediately committed unique key', () => {
        render(<Fixture />);

        act(() => {
            fireEvent.keyDown(input(), {key: 'E'});
            fireEvent.keyDown(input(), {key: 'd'});
        });

        expect(cells()).toEqual(['E', null, null]);
        expect(screen.getAllByRole('option')).toHaveLength(3);
        expect(useShiftEditorStore.getState().selection).toEqual({type: 'single', anchor: {row: 0, col: 1}});

        fireEvent.keyDown(input(), {key: '2'});

        expect(cells()).toEqual(['E', 'D2', null]);
        expect(useShiftEditorStore.getState().history.past).toHaveLength(2);
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('waits for Japanese composition and consumes the following native input event once', () => {
        render(<Fixture workKeyMap={{日: ['日', '日勤']}} />);
        fireEvent.compositionStart(input());
        fireEvent.change(input(), {target: {value: '日'}});
        fireEvent.keyDown(input(), {key: 'Enter', isComposing: true});
        expect(cells()).toEqual([null, null, null]);

        fireEvent.compositionEnd(input(), {data: '日'});
        fireEvent.change(input(), {target: {value: '日'}});
        expect(screen.getAllByRole('option')).toHaveLength(2);
        expect(cells()).toEqual([null, null, null]);

        fireEvent.keyDown(input(), {key: 'Enter'});
        expect(cells()).toEqual(['日', null, null]);
        expect(useShiftEditorStore.getState().history.past).toHaveLength(1);
    });

    it.each<{text: string; keys: TWorkKeyMap; value: string}>([
        {text: '早', keys: {早: '早番'}, value: '早番'},
        {text: 'ㅇ', keys: {d: 'D'}, value: 'D'},
        {text: 'ﾊﾞ', keys: {バ: 'バン'}, value: 'バン'},
    ])('commits composed text $text only once while retaining legacy and width mappings', ({text, keys, value}) => {
        render(<Fixture workKeyMap={keys} />);
        fireEvent.compositionStart(input());
        fireEvent.change(input(), {target: {value: text}});
        fireEvent.compositionEnd(input(), {data: text});
        fireEvent.change(input(), {target: {value: text}});

        expect(cells()).toEqual([value, null, null]);
        expect(useShiftEditorStore.getState().history.past).toHaveLength(1);
    });

    it('enters and pastes three-character codes without truncating their values or splitting undo', () => {
        render(<Fixture workKeyMap={{d: ['D1', 'D10'], 日: '日勤A'}} />);
        fireEvent.keyDown(input(), {key: 'd'});
        fireEvent.keyDown(input(), {key: '1'});
        expect(cells()).toEqual([null, null, null]);
        fireEvent.keyDown(input(), {key: '0'});
        expect(cells()).toEqual(['D10', null, null]);

        fireEvent.paste(input(), {clipboardData: {getData: () => 'Ｄ１０\t日勤A'}});
        expect(cells()).toEqual(['D10', 'D10', '日勤A']);
        expect(useShiftEditorStore.getState().history.past).toHaveLength(2);
        fireEvent.keyDown(input(), {key: 'z', ctrlKey: true});
        expect(cells()).toEqual(['D10', null, null]);
    });

    it('handles paste through the ancestor and portal input as one transaction', () => {
        render(<Fixture />);
        fireEvent.keyDown(input(), {key: 'd'});
        fireEvent.paste(input(), {clipboardData: {getData: () => 'D1\tD2'}});

        expect(cells()).toEqual(['D1', 'D2', null]);
        expect(useShiftEditorStore.getState().history.past).toHaveLength(1);
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
        fireEvent.keyDown(input(), {key: 'z', ctrlKey: true});
        expect(cells()).toEqual([null, null, null]);
    });

    it('confirms a range once while preserving fixed and requested cells and its undo boundary', () => {
        const protectedDoc = doc();

        protectedDoc.rows[0]!.cells = ['E', 'N', 'O'];
        protectedDoc.fixedCells = {'1|2026-11-02': true};
        protectedDoc.requestCells = {'1|2026-11-03': true};
        useShiftEditorStore.getState().setDoc(protectedDoc);
        const selection = {type: 'range' as const, from: {row: 0, col: 0}, to: {row: 0, col: 2}};

        useShiftEditorStore.getState().setSelection(selection);
        render(<Fixture />);
        fireEvent.keyDown(input(), {key: 'd'});
        fireEvent.click(screen.getByRole('option', {name: /D1.*Day one/}));

        expect(cells()).toEqual(['D1', 'N', 'O']);
        expect(useShiftEditorStore.getState().selection).toEqual(selection);
        expect(useShiftEditorStore.getState().history.past).toHaveLength(1);
        fireEvent.keyDown(input(), {key: 'z', ctrlKey: true});
        expect(cells()).toEqual(['E', 'N', 'O']);
    });

    it('cancels pending input on outside click or disable and ignores late composition after context changes', () => {
        const fixture = render(<Fixture />);

        fireEvent.keyDown(input(), {key: 'd'});
        fireEvent.pointerDown(screen.getByRole('textbox', {name: 'Chat'}));
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
        expect(cells()).toEqual([null, null, null]);

        fireEvent.compositionStart(input());
        fireEvent.change(input(), {target: {value: 'D'}});
        fixture.rerender(<Fixture contextKey="ward:other-team:2026-12" />);
        fireEvent.compositionEnd(input(), {data: 'D'});
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
        expect(cells()).toEqual([null, null, null]);

        fireEvent.keyDown(input(), {key: 'd'});
        fixture.rerender(<Fixture disabled />);
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        expect(cells()).toEqual([null, null, null]);
    });
});
