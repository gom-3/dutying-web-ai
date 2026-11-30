import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {act, renderHook} from '@/shared/util/test-utils';
import type {TClipboardPayload} from '../types';
import {useShiftEditorKeyBindings} from '../use-shift-editor-key-bindings';

const commands = {
    moveSelection: vi.fn(),
    selectAll: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    clearSelectionCells: vi.fn(),
    copy: vi.fn<() => TClipboardPayload | null>(),
    paste: vi.fn(),
    setSelectionValue: vi.fn(),
};

vi.mock('../use-shift-editor-commands', () => ({
    useShiftEditorCommands: () => commands,
}));

vi.mock('../store', () => {
    const state = {
        doc: {
            columns: ['2026-03-01'],
            rows: [{workerId: '1', cells: [null]}],
        },
        selection: {type: 'single' as const, anchor: {row: 0, col: 0}},
    };
    const useShiftEditorStore = (selector: (s: typeof state) => unknown) => selector(state);

    return {
        useShiftEditorStore: Object.assign(useShiftEditorStore, {getState: () => state}),
    };
});

function createKeyboardEvent(
    key: string,
    nativeOverrides: Partial<KeyboardEvent> = {},
): React.KeyboardEvent & {preventDefault: ReturnType<typeof vi.fn>} {
    const preventDefault = vi.fn();

    return {
        preventDefault,
        nativeEvent: {
            key,
            shiftKey: false,
            altKey: false,
            ctrlKey: false,
            metaKey: false,
            ...nativeOverrides,
        },
    } as unknown as React.KeyboardEvent & {preventDefault: ReturnType<typeof vi.fn>};
}

function createPasteEvent(text: string): React.ClipboardEvent & {preventDefault: ReturnType<typeof vi.fn>} {
    const preventDefault = vi.fn();

    return {
        preventDefault,
        clipboardData: {
            getData: vi.fn(() => text),
        },
    } as unknown as React.ClipboardEvent & {preventDefault: ReturnType<typeof vi.fn>};
}

describe('useShiftEditorKeyBindings', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('navigator', {
            clipboard: {
                writeText: vi.fn().mockResolvedValue(undefined),
                readText: vi.fn().mockResolvedValue('O\tN\nE'),
            },
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it.each([
        ['Ｄ', {d: 'D'}, 'D'],
        ['日', {日: '日勤'}, '日勤'],
        ['ﾊﾞ', {バ: 'バン'}, 'バン'],
    ])('recognizes width variants and Japanese work keys: %s', async (key, workKeyMap, value) => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap}));

        await result.current.onKeyDown(createKeyboardEvent(key));
        expect(commands.setSelectionValue).toHaveBeenCalledWith(value);
    });

    it('maps arrow keys to selection movement and passes shift/meta modifiers through', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings());
        const event = createKeyboardEvent('ArrowRight', {shiftKey: true, metaKey: true});

        await result.current.onKeyDown(event);

        expect(event.preventDefault).toHaveBeenCalled();
        expect(commands.moveSelection).toHaveBeenCalledWith('right', true, true);
    });

    it('keeps an exact one-letter shift pending when it is also a prefix and accepts its full two-letter alternative', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap: {d: ['D1', 'D', 'D2']}}));

        await act(() => result.current.onKeyDown(createKeyboardEvent('D')));
        expect(result.current.workInput.pending).toMatchObject({query: 'd', candidates: ['D', 'D1', 'D2'], activeIndex: 0});
        expect(commands.setSelectionValue).not.toHaveBeenCalled();
        expect(commands.moveSelection).not.toHaveBeenCalled();

        await act(() => result.current.onKeyDown(createKeyboardEvent('２')));
        expect(commands.setSelectionValue).toHaveBeenCalledExactlyOnceWith('D2');
        expect(commands.moveSelection).toHaveBeenCalledExactlyOnceWith('right', false, false);
        expect(result.current.workInput.pending).toBeNull();
    });

    it('keeps a two-character code pending while three-character extensions remain available', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap: {d: ['D1', 'D10', 'D11']}}));

        await act(() => result.current.onKeyDown(createKeyboardEvent('d')));
        await act(() => result.current.onKeyDown(createKeyboardEvent('1')));
        expect(result.current.workInput.pending).toMatchObject({query: 'd1', candidates: ['D1', 'D10', 'D11'], activeIndex: 0});
        expect(commands.setSelectionValue).not.toHaveBeenCalled();

        await act(() => result.current.onKeyDown(createKeyboardEvent('０')));
        expect(commands.setSelectionValue).toHaveBeenCalledExactlyOnceWith('D10');
        expect(commands.moveSelection).toHaveBeenCalledExactlyOnceWith('right', false, false);
    });

    it.each(['Enter', 'Tab'])('confirms D1 explicitly without committing its D10 extension using %s', async (key) => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap: {d: ['D1', 'D10']}}));

        await act(() => result.current.onKeyDown(createKeyboardEvent('d')));
        await act(() => result.current.onKeyDown(createKeyboardEvent('1')));
        await act(() => result.current.onKeyDown(createKeyboardEvent(key)));
        expect(commands.setSelectionValue).toHaveBeenCalledExactlyOnceWith('D1');
    });

    it('waits for the complete three-character Japanese code during composition', () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap: {早: ['早出', '早出1']}}));

        act(() => result.current.workInput.onTextInput('早出'));
        expect(result.current.workInput.pending?.candidates).toEqual(['早出', '早出1']);
        expect(commands.setSelectionValue).not.toHaveBeenCalled();
        act(() => result.current.workInput.onTextInput('早出1'));
        expect(commands.setSelectionValue).toHaveBeenCalledExactlyOnceWith('早出1');
    });

    it.each(['Enter', 'Tab'])('confirms an explicitly typed full one-letter code with %s', async (key) => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap: {d: ['D', 'D1']}}));

        await act(() => result.current.onKeyDown(createKeyboardEvent('d')));
        await act(() => result.current.onKeyDown(createKeyboardEvent(key)));

        expect(commands.setSelectionValue).toHaveBeenCalledExactlyOnceWith('D');
        expect(result.current.workInput.pending).toBeNull();
    });

    it('requires choosing a candidate when the typed prefix has no full match and keeps Tab navigation', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap: {d: ['D1', 'D2']}}));

        await act(() => result.current.onKeyDown(createKeyboardEvent('d')));
        await act(() => result.current.onKeyDown(createKeyboardEvent('Enter')));

        expect(result.current.workInput.pending?.activeIndex).toBe(-1);
        expect(commands.setSelectionValue).not.toHaveBeenCalled();

        await act(() => result.current.onKeyDown(createKeyboardEvent('Tab')));
        expect(commands.setSelectionValue).not.toHaveBeenCalled();
        expect(commands.moveSelection).toHaveBeenCalledExactlyOnceWith('right', false, false);
        expect(result.current.workInput.pending).toBeNull();
    });

    it('chooses with arrows and confirms Shift+Tab to the previous cell without writing during navigation', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap: {d: ['D1', 'D2']}}));

        await act(() => result.current.onKeyDown(createKeyboardEvent('d')));
        await act(() => result.current.onKeyDown(createKeyboardEvent('ArrowDown')));
        await act(() => result.current.onKeyDown(createKeyboardEvent('ArrowDown')));
        expect(commands.setSelectionValue).not.toHaveBeenCalled();
        expect(commands.moveSelection).not.toHaveBeenCalled();

        await act(() => result.current.onKeyDown(createKeyboardEvent('Tab', {shiftKey: true})));
        expect(commands.setSelectionValue).toHaveBeenCalledExactlyOnceWith('D2');
        expect(commands.moveSelection).toHaveBeenCalledExactlyOnceWith('left', false, false);
    });

    it('cancels invalid queries without clearing the existing value and edits the pending buffer with Backspace', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap: {d: ['D1', 'D2']}}));

        await act(() => result.current.onKeyDown(createKeyboardEvent('d')));
        await act(() => result.current.onKeyDown(createKeyboardEvent('x')));
        expect(result.current.workInput.pending?.candidates).toEqual([]);
        await act(() => result.current.onKeyDown(createKeyboardEvent('Backspace')));
        expect(result.current.workInput.pending?.candidates).toEqual(['D1', 'D2']);
        await act(() => result.current.onKeyDown(createKeyboardEvent('Escape')));

        expect(result.current.workInput.pending).toBeNull();
        expect(commands.setSelectionValue).not.toHaveBeenCalled();
        expect(commands.clearSelectionCells).not.toHaveBeenCalled();
    });

    it('uses completed Japanese composition text and ignores composing Enter and repeated shortcut keydown', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap: {日: ['日勤', '日短']}}));

        await act(() => result.current.onKeyDown(createKeyboardEvent('Enter', {isComposing: true})));
        expect(commands.setSelectionValue).not.toHaveBeenCalled();

        act(() => result.current.workInput.onTextInput('日'));
        await act(() => result.current.onKeyDown(createKeyboardEvent('日', {repeat: true})));
        expect(result.current.workInput.pending?.query).toBe('日');
        act(() => result.current.workInput.onTextInput('日短'));
        expect(commands.setSelectionValue).toHaveBeenCalledExactlyOnceWith('日短');
    });

    it('cancels a pending choice when disabled or when the catalogue changes', async () => {
        const {result, rerender} = renderHook(({disabled, workKeyMap}) => useShiftEditorKeyBindings({disabled, workKeyMap}), {
            initialProps: {disabled: false, workKeyMap: {d: ['D1', 'D2']}},
        });

        await act(() => result.current.onKeyDown(createKeyboardEvent('d')));
        rerender({disabled: true, workKeyMap: {d: ['D1', 'D2']}});
        expect(result.current.workInput.pending).toBeNull();
        act(() => result.current.workInput.choose('D1'));
        expect(commands.setSelectionValue).not.toHaveBeenCalled();

        rerender({disabled: false, workKeyMap: {d: ['D1', 'D2']}});
        await act(() => result.current.onKeyDown(createKeyboardEvent('d')));
        rerender({disabled: false, workKeyMap: {d: ['D2']}});
        expect(result.current.workInput.pending).toBeNull();
    });

    it('preserves Korean composition shortcuts and pastes only full-code matches from a native input', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap: {d: ['D1', 'D2'], 日: ['日勤', '日短']}}));

        act(() => result.current.workInput.onTextInput('ㅇ'));
        expect(result.current.workInput.pending?.candidates).toEqual(['D1', 'D2']);

        const input = document.createElement('input');

        input.setAttribute('data-shift-work-input', '');
        const event = {...createPasteEvent('Ｄ２\td1\tD\t日短'), target: input};

        act(() => result.current.onPasteCapture(event));
        expect(commands.paste).toHaveBeenCalledExactlyOnceWith({width: 4, height: 1, cells: [['D2', 'D1', 'D', '日短']]});
        expect(result.current.workInput.pending).toBeNull();
        expect(commands.setSelectionValue).not.toHaveBeenCalled();
    });

    it.each([
        [{r: 'OFF'}, 'OFF'],
        [{r: null}, null],
    ])('preserves injected scalar alias maps during Korean composition: %j', (workKeyMap, value) => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({workKeyMap}));

        act(() => result.current.workInput.onTextInput('ㄱ'));

        expect(commands.setSelectionValue).toHaveBeenCalledExactlyOnceWith(value);
        expect(commands.moveSelection).toHaveBeenCalledExactlyOnceWith('right', false, false);
        expect(result.current.workInput.pending).toBeNull();
    });

    it('cancels a pending candidate immediately when changing the schedule context', async () => {
        const {result, rerender} = renderHook(({contextKey}) => useShiftEditorKeyBindings({workKeyMap: {d: ['D1', 'D2']}, contextKey}), {
            initialProps: {contextKey: 'ward:teamA:2026:11'},
        });

        await act(() => result.current.onKeyDown(createKeyboardEvent('d')));
        const staleChoice = result.current.workInput.choose;

        rerender({contextKey: 'ward:teamB:2026:11'});
        expect(result.current.workInput.pending).toBeNull();
        act(() => staleChoice('D1'));
        expect(commands.setSelectionValue).not.toHaveBeenCalled();
    });

    it('handles select-all, undo/redo, and delete shortcuts', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings());

        await result.current.onKeyDown(createKeyboardEvent('a', {ctrlKey: true}));
        await result.current.onKeyDown(createKeyboardEvent('z', {metaKey: true}));
        await result.current.onKeyDown(createKeyboardEvent('Z', {metaKey: true, shiftKey: true}));
        await result.current.onKeyDown(createKeyboardEvent('y', {ctrlKey: true}));
        await result.current.onKeyDown(createKeyboardEvent('Delete'));

        expect(commands.selectAll).toHaveBeenCalledTimes(1);
        expect(commands.undo).toHaveBeenCalledTimes(1);
        expect(commands.redo).toHaveBeenCalledTimes(2);
        expect(commands.clearSelectionCells).toHaveBeenCalledTimes(1);
        expect(commands.moveSelection).not.toHaveBeenCalled();
    });

    it('clears the selected single cell and moves left on backspace', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings());

        await result.current.onKeyDown(createKeyboardEvent('Backspace'));

        expect(commands.clearSelectionCells).toHaveBeenCalledTimes(1);
        expect(commands.moveSelection).toHaveBeenCalledWith('left', false, false);
    });

    it('moves the selection with Tab / Shift+Tab like spreadsheet column navigation', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings());

        await result.current.onKeyDown(createKeyboardEvent('Tab'));
        await result.current.onKeyDown(createKeyboardEvent('Tab', {shiftKey: true}));

        expect(commands.moveSelection).toHaveBeenNthCalledWith(1, 'right', false, false);
        expect(commands.moveSelection).toHaveBeenNthCalledWith(2, 'left', false, false);
    });

    it('interprets Korean IME keys through the work key map', async () => {
        const {result} = renderHook(() =>
            useShiftEditorKeyBindings({
                workKeyMap: {d: 'D'},
            }),
        );

        await result.current.onKeyDown(createKeyboardEvent('ㅇ'));

        expect(commands.setSelectionValue).toHaveBeenCalledWith('D');
        expect(commands.moveSelection).toHaveBeenCalledWith('right', false, false);
    });

    it('uses shifted symbol keys as work shortcuts', async () => {
        const {result} = renderHook(() =>
            useShiftEditorKeyBindings({
                workKeyMap: {_: '_11', o: 'OFF'},
            }),
        );

        await result.current.onKeyDown(createKeyboardEvent('_', {shiftKey: true}));

        expect(commands.setSelectionValue).toHaveBeenCalledWith('_11');
        expect(commands.moveSelection).toHaveBeenCalledWith('right', false, false);
    });

    it('copies and cuts selected cells through the clipboard API', async () => {
        commands.copy.mockReturnValue({
            width: 2,
            height: 2,
            cells: [
                ['D', null],
                ['N', 'O'],
            ],
        });

        const {result} = renderHook(() => useShiftEditorKeyBindings());

        await result.current.onKeyDown(createKeyboardEvent('c', {ctrlKey: true}));
        await result.current.onKeyDown(createKeyboardEvent('x', {metaKey: true}));

        expect(navigator.clipboard.writeText).toHaveBeenNthCalledWith(1, 'D\t\nN\tO');
        expect(navigator.clipboard.writeText).toHaveBeenNthCalledWith(2, 'D\t\nN\tO');
        expect(commands.clearSelectionCells).toHaveBeenCalledTimes(1);
    });

    it('pastes normalized TSV from onPasteCapture only (Ctrl+V does not use readText)', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings());

        await result.current.onKeyDown(createKeyboardEvent('v', {ctrlKey: true}));

        expect(commands.paste).not.toHaveBeenCalled();
        expect(navigator.clipboard.readText).not.toHaveBeenCalled();

        result.current.onPasteCapture(createPasteEvent('A\tB\r\nC'));

        expect(commands.paste).toHaveBeenCalledTimes(1);
        expect(commands.paste).toHaveBeenCalledWith({
            width: 2,
            height: 2,
            cells: [
                ['A', 'B'],
                ['C', null],
            ],
        });
    });

    it('blocks keyboard and paste edits while disabled', async () => {
        const {result} = renderHook(() => useShiftEditorKeyBindings({disabled: true}));
        const keyEvent = createKeyboardEvent('d');
        const pasteEvent = createPasteEvent('D');

        await result.current.onKeyDown(keyEvent);
        result.current.onPasteCapture(pasteEvent);

        expect(keyEvent.preventDefault).not.toHaveBeenCalled();
        expect(pasteEvent.preventDefault).toHaveBeenCalled();
        expect(commands.setSelectionValue).not.toHaveBeenCalled();
        expect(commands.moveSelection).not.toHaveBeenCalled();
        expect(commands.clearSelectionCells).not.toHaveBeenCalled();
        expect(commands.paste).not.toHaveBeenCalled();
    });

    it('runs beforeHandlers before built-in bindings and stops when handled', async () => {
        const beforeHandler = vi.fn(() => true);
        const {result} = renderHook(() =>
            useShiftEditorKeyBindings({
                beforeHandlers: [beforeHandler],
            }),
        );
        const event = createKeyboardEvent('ArrowLeft');

        await result.current.onKeyDown(event);

        expect(beforeHandler).toHaveBeenCalled();
        expect(event.preventDefault).toHaveBeenCalled();
        expect(commands.moveSelection).not.toHaveBeenCalled();
    });
});
