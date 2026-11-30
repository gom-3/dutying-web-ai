import {koToEn} from '@dutying/utils/ko-to-en';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {normalizeInputWidth} from '@/shared/lib/input-width';
import {getShiftShortNameValueKey} from '@/shared/lib/shift-short-name';
import {useShiftEditorStore} from './store';
import type {TClipboardPayload, TDutyDoc, TSelection, TWorkKeyMap} from './types';
import {useShiftEditorCommands} from './use-shift-editor-commands';

export type TShiftEditorKeyBindingsOptions = {
    /**
     * Ignore spreadsheet-style keyboard and paste edits while an async writer owns the document.
     */
    disabled?: boolean;
    contextKey?: string;
    /**
     * 사용자별 근무 키 매핑 주입.
     * 예) { d: "D", e: "E", n: "N", o: "O" }
     */
    workKeyMap?: TWorkKeyMap;
    /**
     * ctrl/cmd 없이도 x/c/v로 잘라내기/복사/붙여넣기 허용 여부.
     * 기본은 false (근무키 입력과 충돌 방지).
     */
    allowUnmodifiedClipboardShortcuts?: boolean;
    /**
     * 기본 바인딩보다 먼저 실행되는 커스텀 핸들러.
     * true를 리턴하면 이벤트를 소비(handled)한 것으로 간주.
     */
    beforeHandlers?: Array<(e: KeyboardEvent) => boolean>;
};

export type TWorkInputPending = {query: string; candidates: string[]; activeIndex: number};
export type TWorkInputController = {
    pending: TWorkInputPending | null;
    onTextInput: (text: string) => void;
    choose: (value: string) => void;
    cancel: () => void;
};
type TPendingInput = TWorkInputPending & {doc: TDutyDoc; selection: TSelection; mapSignature: string; contextKey?: string};

function isMetaOrCtrl(e: KeyboardEvent): boolean {
    return e.metaKey || e.ctrlKey;
}

/**
 * 키 입력이 텍스트 편집 요소(input/textarea/select/contenteditable)에서 났는지.
 * 에디터 루트 컨테이너가 onKeyDown 을 받으므로, 그 안에 놓인 문장 입력창의 Backspace·방향키·근무키가
 * 셀 편집으로 새지 않도록 여기서 걸러낸다.
 */
export function isEditableEventTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;

    if (target.isContentEditable) return true;

    const tag = target.tagName;

    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function normalizeKey(key: string): string {
    // 한글 IME 입력도 영문 키로 normalize (예: 'ㅇ' -> 'd')
    const widthNormalized = normalizeInputWidth(key);
    const normalized = widthNormalized.length === 1 ? koToEn(widthNormalized) : widthNormalized;

    return normalized.length === 1 ? normalized.toLowerCase() : normalized;
}

function toDirection(key: string): 'left' | 'right' | 'up' | 'down' | null {
    switch (key) {
        case 'ArrowLeft':
            return 'left';
        case 'ArrowRight':
            return 'right';
        case 'ArrowUp':
            return 'up';
        case 'ArrowDown':
            return 'down';
        default:
            return null;
    }
}

function payloadToTSV(payload: TClipboardPayload): string {
    return payload.cells.map((row) => row.map((v) => v ?? '').join('\t')).join('\n');
}

function tsvToPayload(text: string): TClipboardPayload {
    const rows = text
        .replace(/\r/g, '')
        .split('\n')
        .filter((x) => x.length > 0)
        .map((line) => line.split('\t').map((cell) => cell.trim()));
    const height = rows.length;
    const width = Math.max(0, ...rows.map((r) => r.length));
    const cells = rows.map((r) => {
        const row: (string | null)[] = [];

        for (let i = 0; i < width; i++) {
            const raw = r[i];

            row.push(raw !== undefined && raw !== '' ? raw : null);
        }

        return row;
    });

    return {width, height, cells};
}

export function useShiftEditorKeyBindings(opts: TShiftEditorKeyBindingsOptions = {}) {
    const commands = useShiftEditorCommands();
    const doc = useShiftEditorStore((s) => s.doc);
    const selection = useShiftEditorStore((s) => s.selection);
    const mapSignature = JSON.stringify(opts.workKeyMap ?? {d: 'D', e: 'E', n: 'N', o: 'O'});
    const workKeyMap = useMemo(() => {
        const map: TWorkKeyMap = JSON.parse(mapSignature);
        const normalized: TWorkKeyMap = {};

        for (const [key, value] of Object.entries(map)) {
            const entryKey = normalizeInputWidth(key).toLowerCase();
            const existing = normalized[entryKey];

            if (existing === undefined) normalized[entryKey] = value;
            else {
                const candidates = [...(Array.isArray(existing) ? existing : [existing]), ...(Array.isArray(value) ? value : [value])];

                normalized[entryKey] = [...new Set(candidates.filter((candidate): candidate is string => typeof candidate === 'string'))];
            }
        }

        return normalized;
    }, [mapSignature]);
    const pasteCodes = useMemo(() => {
        const exact = new Set(Object.values(workKeyMap).flatMap((value) => (typeof value === 'string' ? [value] : (value ?? []))));
        const normalized = new Map<string, string | null>();

        for (const value of exact) {
            const key = getShiftShortNameValueKey(value);

            normalized.set(key, normalized.has(key) ? null : value);
        }

        return {exact, normalized};
    }, [workKeyMap]);
    const disabled = opts.disabled ?? false;
    const contextKey = opts.contextKey;
    const allowUnmodifiedClipboardShortcuts = opts.allowUnmodifiedClipboardShortcuts ?? false;
    const beforeHandlers = opts.beforeHandlers;
    const [pending, setPending] = useState<TPendingInput | null>(null);
    const pendingRef = useRef<TPendingInput | null>(null);
    const updatePending = useCallback((value: TPendingInput | null) => {
        pendingRef.current = value;
        setPending(value);
    }, []);
    const cancel = useCallback(() => updatePending(null), [updatePending]);

    useEffect(() => {
        const input = pendingRef.current;

        if (
            input &&
            (disabled ||
                input.doc !== doc ||
                input.selection !== selection ||
                input.mapSignature !== mapSignature ||
                input.contextKey !== contextKey)
        ) {
            cancel();
        }
    }, [doc, selection, mapSignature, contextKey, disabled, cancel]);

    useEffect(
        () => () => {
            pendingRef.current = null;
        },
        [],
    );

    const currentPending = useCallback(() => {
        const input = pendingRef.current;
        const state = useShiftEditorStore.getState();

        return input &&
            input.doc === state.doc &&
            input.selection === state.selection &&
            input.mapSignature === mapSignature &&
            input.contextKey === contextKey
            ? input
            : null;
    }, [mapSignature, contextKey]);
    const writeValue = useCallback(
        (value: string | null, direction: 'left' | 'right' = 'right') => {
            if (disabled) return;

            const selectionBefore = useShiftEditorStore.getState().selection;

            cancel();
            commands.setSelectionValue(value);

            if (selectionBefore?.type === 'single') commands.moveSelection(direction, false, false);
        },
        [disabled, cancel, commands],
    );
    const choose = useCallback(
        (value: string) => {
            if (currentPending()?.candidates.includes(value)) writeValue(value);
        },
        [currentPending, writeValue],
    );
    const onTextInput = useCallback(
        (text: string) => {
            if (disabled || !text) {
                cancel();

                return;
            }

            let query = normalizeInputWidth(text);
            let firstKey = Array.from(query)[0]?.toLowerCase() ?? '';

            if (workKeyMap[firstKey] === undefined) {
                const shortcutKey = normalizeKey(firstKey);

                if (workKeyMap[shortcutKey] !== undefined) {
                    query = shortcutKey + Array.from(query).slice(1).join('');
                    firstKey = shortcutKey;
                }
            }
            const group = workKeyMap[firstKey];

            if (group !== undefined && !Array.isArray(group) && Array.from(query).length === 1) {
                writeValue(group as string | null);

                return;
            }

            const candidates = (typeof group === 'string' ? [group] : (group ?? []))
                .filter((value) => getShiftShortNameValueKey(value).startsWith(getShiftShortNameValueKey(query)))
                .sort(
                    (left, right) =>
                        Number(getShiftShortNameValueKey(right) === getShiftShortNameValueKey(query)) -
                        Number(getShiftShortNameValueKey(left) === getShiftShortNameValueKey(query)),
                );

            if (candidates.length === 1) {
                writeValue(candidates[0]!);

                return;
            }

            const state = useShiftEditorStore.getState();

            if (!state.selection) return;

            updatePending({
                query,
                candidates,
                activeIndex: candidates.findIndex((value) => getShiftShortNameValueKey(value) === getShiftShortNameValueKey(query)),
                doc: state.doc,
                selection: state.selection,
                mapSignature,
                contextKey,
            });
        },
        [disabled, cancel, workKeyMap, writeValue, updatePending, mapSignature, contextKey],
    );
    const onKeyDown = useCallback(
        async (e: React.KeyboardEvent) => {
            if (disabled) {
                return;
            }

            // 텍스트 입력 요소 안의 키 입력은 에디터 바인딩 대상이 아니다.
            if (isEditableEventTarget(e.target) && !(e.target instanceof HTMLElement && e.target.hasAttribute('data-shift-work-input'))) {
                return;
            }

            // react 이벤트 -> native로 변환해서 공통 로직 사용
            const native = e.nativeEvent as KeyboardEvent;

            if (native.isComposing || native.keyCode === 229 || native.key === 'Process') return;

            for (const handler of beforeHandlers ?? []) {
                if (handler(native)) {
                    e.preventDefault();
                    cancel();

                    return;
                }
            }

            const key = normalizeKey(native.key);
            const dir = toDirection(native.key);
            const mod = isMetaOrCtrl(native);
            const input = currentPending();

            if (input && !mod && !native.altKey) {
                if (native.repeat && !dir) {
                    e.preventDefault();

                    return;
                }

                if ((native.key === 'ArrowDown' || native.key === 'ArrowUp') && !native.shiftKey) {
                    e.preventDefault();

                    const nextIndex =
                        native.key === 'ArrowDown'
                            ? Math.min(input.activeIndex + 1, input.candidates.length - 1)
                            : input.activeIndex < 0
                              ? input.candidates.length - 1
                              : Math.max(0, input.activeIndex - 1);

                    updatePending({...input, activeIndex: nextIndex});

                    return;
                }

                if (native.key === 'Enter' || native.key === 'Tab') {
                    e.preventDefault();

                    const value = input.candidates[input.activeIndex];
                    const direction = native.key === 'Tab' && native.shiftKey ? 'left' : 'right';

                    if (value !== undefined) writeValue(value, direction);
                    else if (native.key === 'Tab') {
                        cancel();
                        commands.moveSelection(direction, false, false);
                    }

                    return;
                }

                if (native.key === 'Escape' || native.key === 'Delete') {
                    e.preventDefault();
                    cancel();

                    return;
                }

                if (native.key === 'Backspace') {
                    e.preventDefault();
                    onTextInput(Array.from(input.query).slice(0, -1).join(''));

                    return;
                }

                if (Array.from(key).length === 1) {
                    e.preventDefault();
                    onTextInput(input.query + key);

                    return;
                }
            }

            if (input) cancel();

            // Tab: 엑셀처럼 오른쪽 셀(Shift+Tab은 왼쪽)
            if (native.key === 'Tab') {
                e.preventDefault();
                commands.moveSelection(native.shiftKey ? 'left' : 'right', false, false);

                return;
            }

            // 방향키 이동 / Shift+방향키 범위 / Ctrl(Cmd)+방향키 끝까지
            if (dir) {
                e.preventDefault();
                commands.moveSelection(dir, native.shiftKey, mod);

                return;
            }

            // 전체 선택
            if (mod && key === 'a') {
                e.preventDefault();
                commands.selectAll();

                return;
            }

            // undo / redo
            if (mod && key === 'z') {
                e.preventDefault();

                if (native.shiftKey) commands.redo();
                else commands.undo();

                return;
            }

            if (mod && key === 'y') {
                e.preventDefault();
                commands.redo();

                return;
            }

            // delete -> 선택 지우기, backspace -> 지우고 이전 셀로 이동
            if (key === 'Backspace' || key === 'Delete') {
                e.preventDefault();

                const selBefore = useShiftEditorStore.getState().selection;

                commands.clearSelectionCells();

                if (key === 'Backspace' && selBefore?.type === 'single') {
                    commands.moveSelection('left', false, false);
                }

                return;
            }

            // clipboard: 복사/잘라내기만 키다운에서 처리. 붙여넣기는 onPaste(clipboardData)만 사용한다.
            // (readText는 권한/HTTP 컨텍스트에 따라 실패해 일부 칸만 반영되는 증상이 난다.)
            const allowPlain = allowUnmodifiedClipboardShortcuts && !native.altKey && !native.shiftKey && !mod;
            const usePlainCopyCut = allowPlain && (key === 'c' || key === 'x');
            const useModCopyCut = mod && (key === 'c' || key === 'x');

            if (useModCopyCut || usePlainCopyCut) {
                if (key === 'c') {
                    e.preventDefault();

                    const payload = commands.copy();

                    if (!payload) return;

                    const text = payloadToTSV(payload);

                    try {
                        await navigator.clipboard.writeText(text);
                    } catch {
                        // 권한/HTTPS 이슈 시 무시 (onCopy 이벤트 기반으로 개선 가능)
                    }

                    return;
                }

                if (key === 'x') {
                    e.preventDefault();

                    const payload = commands.copy();

                    if (!payload) return;

                    const text = payloadToTSV(payload);

                    try {
                        await navigator.clipboard.writeText(text);
                    } catch {
                        // ignore
                    }

                    commands.clearSelectionCells();

                    return;
                }
            }

            if (allowPlain && key === 'v') {
                // 수정 없이 v만 허용할 때는 붙여넣기를 onPaste에 맡김
                return;
            }

            // 사용자 근무 키 입력 (modifier 없이)
            if (!mod && !native.altKey && Array.from(key).length === 1) {
                const value = workKeyMap[key];

                if (value !== undefined) {
                    e.preventDefault();

                    if (Array.isArray(value)) onTextInput(key);
                    else writeValue(value as string | null);
                }
            }
        },
        [
            allowUnmodifiedClipboardShortcuts,
            beforeHandlers,
            commands,
            disabled,
            workKeyMap,
            currentPending,
            onTextInput,
            writeValue,
            cancel,
            updatePending,
        ],
    );
    const onPaste = useCallback(
        (e: React.ClipboardEvent) => {
            if (e.defaultPrevented) return;

            if (isEditableEventTarget(e.target) && !(e.target instanceof HTMLElement && e.target.hasAttribute('data-shift-work-input'))) {
                return;
            }

            if (disabled) {
                e.preventDefault();

                return;
            }

            const text = e.clipboardData.getData('text');

            if (!text) return;

            e.preventDefault();
            cancel();
            const payload = tsvToPayload(text);

            commands.paste({
                ...payload,
                cells: payload.cells.map((row) =>
                    row.map((value) =>
                        value && !pasteCodes.exact.has(value)
                            ? (pasteCodes.normalized.get(getShiftShortNameValueKey(value)) ?? value)
                            : value,
                    ),
                ),
            });
        },
        [commands, disabled, cancel, pasteCodes],
    );
    /** 포커스가 에디터 자식(일자 셀 버튼 등)에 있어도 먼저 가로채기 위해 컨테이너에 연결한다. */
    const onPasteCapture = onPaste;

    const workInput: TWorkInputController = {pending, onTextInput, choose, cancel};

    return {onKeyDown, onPaste, onPasteCapture, workInput};
}
