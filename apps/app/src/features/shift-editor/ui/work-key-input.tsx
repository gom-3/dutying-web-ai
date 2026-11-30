import {
    type ClipboardEventHandler,
    type KeyboardEventHandler,
    type RefObject,
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import {createPortal} from 'react-dom';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';
import {useShiftEditorStore} from '../model/store';
import type {TWorkInputController} from '../model/use-shift-editor-key-bindings';

type TShiftTypeOption = {
    shortName: string;
    name: string;
    startTime?: string | null;
    endTime?: string | null;
    color?: string;
};

type TWorkKeyInputProps = {
    editorRef: RefObject<HTMLDivElement | null>;
    shiftTypes?: readonly TShiftTypeOption[];
    controller: TWorkInputController;
    onKeyDown: KeyboardEventHandler<HTMLInputElement>;
    onPasteCapture: ClipboardEventHandler<HTMLInputElement>;
    disabled?: boolean;
    contextKey?: string;
};

type TInputPosition = {left: number; top: number; width: number; maxHeight: number; cellHeight: number};

export function WorkKeyInput({
    editorRef,
    shiftTypes = [],
    controller,
    onKeyDown,
    onPasteCapture,
    disabled = false,
    contextKey,
}: TWorkKeyInputProps) {
    const {t} = useTypedTranslation();
    const selection = useShiftEditorStore((state) => state.selection);
    const doc = useShiftEditorStore((state) => state.doc);
    const inputRef = useRef<HTMLInputElement>(null);
    const popupRef = useRef<HTMLDivElement>(null);
    const composingRef = useRef(false);
    const ignoreCompositionRef = useRef(false);
    const compositionInputRef = useRef<string | null>(null);
    const compositionOriginRef = useRef<{doc: typeof doc; selection: typeof selection; contextKey?: string} | null>(null);
    const controllerRef = useRef(controller);
    const [composing, setComposing] = useState(false);
    const [compositionText, setCompositionText] = useState('');
    const [position, setPosition] = useState<TInputPosition>({left: 0, top: 0, width: 1, maxHeight: 320, cellHeight: 1});
    const inputId = useId();
    const listId = `${inputId}-candidates`;
    const hintId = `${inputId}-hint`;
    const pending = controller.pending;
    const expanded = Boolean(pending) || composing;

    controllerRef.current = controller;

    useLayoutEffect(() => {
        const reposition = () => {
            const root = editorRef.current;

            if (!root) return;

            const cell = selection?.type === 'single' ? selection.anchor : selection?.type === 'range' ? selection.from : null;
            const row = cell ? root.querySelector<HTMLElement>(`[data-row-index="${cell.row}"]`) : null;
            const target = cell
                ? (row?.querySelector<HTMLElement>(
                      cell.col < 0
                          ? `[data-duty-cell="true"][data-shift-col-index="${cell.col}"]`
                          : `[data-duty-cell="true"][data-day-index="${cell.col}"]`,
                  ) ?? document.getElementById(`schedule-cell-${doc.rows[cell.row]?.workerId}-${doc.columns[cell.col]}`))
                : null;
            const rect = (target ?? root).getBoundingClientRect();

            if (!expanded) {
                setPosition({
                    left: rect.left,
                    top: rect.top,
                    width: Math.max(1, rect.width),
                    maxHeight: 320,
                    cellHeight: Math.max(1, rect.height),
                });

                return;
            }

            const margin = 8;
            const width = Math.min(320, window.innerWidth - margin * 2);
            const desiredHeight = composing ? 44 : 44 + Math.min(5, pending?.candidates.length ?? 0) * 44 + 32;
            const below = window.innerHeight - rect.bottom - margin;
            const above = rect.top - margin;
            const placeAbove = below < desiredHeight && above > below;
            const maxHeight = Math.max(44, Math.min(320, placeAbove ? above : below));
            const height = Math.min(desiredHeight, maxHeight);

            setPosition({
                left: Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin)),
                top: placeAbove ? Math.max(margin, rect.top - height - 4) : Math.max(margin, rect.bottom + 4),
                width,
                maxHeight,
                cellHeight: Math.max(1, rect.height),
            });
        };

        reposition();
        window.addEventListener('resize', reposition);
        window.addEventListener('scroll', reposition, true);

        return () => {
            window.removeEventListener('resize', reposition);
            window.removeEventListener('scroll', reposition, true);
        };
    }, [composing, doc.columns, doc.rows, editorRef, expanded, pending?.candidates.length, selection]);

    useEffect(() => {
        if (disabled) return;

        const focusInput = (event: FocusEvent) => {
            if (event.target === editorRef.current) inputRef.current?.focus({preventScroll: true});
        };
        const cancelOutside = (event: PointerEvent) => {
            if (!(event.target instanceof Node) || popupRef.current?.contains(event.target)) return;

            ignoreCompositionRef.current = true;
            composingRef.current = false;
            setComposing(false);
            controllerRef.current.cancel();
        };

        document.addEventListener('focusin', focusInput);
        document.addEventListener('pointerdown', cancelOutside);

        if (document.activeElement === editorRef.current) inputRef.current?.focus({preventScroll: true});

        return () => {
            document.removeEventListener('focusin', focusInput);
            document.removeEventListener('pointerdown', cancelOutside);
        };
    }, [disabled, editorRef]);

    useEffect(() => {
        if (!disabled) return;

        ignoreCompositionRef.current = true;
        composingRef.current = false;
        setComposing(false);
        controllerRef.current.cancel();
    }, [disabled]);

    useEffect(() => {
        ignoreCompositionRef.current = true;
        composingRef.current = false;
        setComposing(false);
    }, [contextKey]);

    useEffect(() => {
        if (!pending || pending.activeIndex < 0) return;

        document.getElementById(`${listId}-${pending.activeIndex}`)?.scrollIntoView?.({block: 'nearest'});
    }, [listId, pending?.activeIndex, pending?.query]);

    if (disabled || typeof document === 'undefined') return null;

    const showCandidates = Boolean(pending) && !composing;
    const activeId = showCandidates && pending && pending.activeIndex >= 0 ? `${listId}-${pending.activeIndex}` : undefined;

    return createPortal(
        <div
            ref={popupRef}
            data-shift-work-picker
            className={
                expanded ? 'fixed z-[2147483647] overflow-hidden rounded-xl bg-white text-sub-1' : 'pointer-events-none fixed opacity-0'
            }
            style={{
                left: position.left,
                top: position.top,
                width: position.width,
                maxHeight: expanded ? position.maxHeight : position.cellHeight,
            }}
        >
            <label htmlFor={inputId} className="sr-only">
                {t('feature.shiftEditor.workInput.label')}
            </label>
            <input
                ref={inputRef}
                id={inputId}
                data-shift-work-input
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={showCandidates}
                aria-controls={showCandidates ? listId : undefined}
                aria-activedescendant={activeId}
                aria-describedby={pending ? hintId : undefined}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                tabIndex={-1}
                value={composing ? compositionText : (pending?.query ?? '')}
                placeholder={expanded ? t('feature.shiftEditor.workInput.placeholder') : undefined}
                className="h-11 w-full rounded-lg bg-main-light px-3 text-sm font-semibold text-sub-1 caret-main-1 outline-none focus:bg-main-light focus:text-main-1"
                onKeyDown={(event) => {
                    if (!composingRef.current) onKeyDown(event);

                    event.stopPropagation();
                }}
                onChange={(event) => {
                    const text = event.currentTarget.value;

                    if (composingRef.current || (event.nativeEvent as InputEvent).isComposing) {
                        setCompositionText(text);

                        return;
                    }

                    if (compositionInputRef.current === text) {
                        compositionInputRef.current = null;

                        return;
                    }

                    compositionInputRef.current = null;
                    controller.onTextInput(text);
                }}
                onCompositionStart={(event) => {
                    ignoreCompositionRef.current = false;
                    compositionInputRef.current = null;
                    composingRef.current = true;
                    compositionOriginRef.current = {doc, selection, contextKey};
                    setCompositionText(event.currentTarget.value);
                    setComposing(true);
                }}
                onCompositionEnd={(event) => {
                    const text = event.currentTarget.value || event.data;

                    composingRef.current = false;
                    setComposing(false);
                    compositionInputRef.current = text;

                    const current = useShiftEditorStore.getState();
                    const origin = compositionOriginRef.current;

                    if (
                        !ignoreCompositionRef.current &&
                        origin?.doc === current.doc &&
                        origin.selection === current.selection &&
                        origin.contextKey === contextKey
                    ) {
                        controller.onTextInput(text);
                    }
                }}
                onPasteCapture={(event) => {
                    controller.cancel();
                    onPasteCapture(event);
                    event.stopPropagation();
                }}
                onBlur={() => {
                    ignoreCompositionRef.current = true;
                    composingRef.current = false;
                    setComposing(false);
                    controller.cancel();
                }}
            />
            {pending && !composing && (
                <>
                    <div
                        id={listId}
                        role="listbox"
                        aria-label={t('feature.shiftEditor.workInput.candidates')}
                        className="overflow-y-auto overscroll-contain py-1"
                        style={{maxHeight: Math.max(44, position.maxHeight - 76)}}
                    >
                        {pending.candidates.length === 0 && (
                            <p role="status" className="px-3 py-3 text-sm text-sub-3">
                                {t('feature.shiftEditor.workInput.noMatches')}
                            </p>
                        )}
                        {pending.candidates.map((code, index) => {
                            const type = shiftTypes.find((option) => option.shortName === code);
                            const selected = index === pending.activeIndex;
                            const time = type?.startTime && type.endTime ? `${type.startTime.slice(0, 5)}–${type.endTime.slice(0, 5)}` : '';

                            return (
                                <button
                                    key={code}
                                    id={`${listId}-${index}`}
                                    type="button"
                                    role="option"
                                    aria-selected={selected}
                                    tabIndex={-1}
                                    className={`flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-main-light ${selected ? 'bg-main-light font-semibold text-main-1' : 'text-sub-1'}`}
                                    onPointerDown={(event) => event.preventDefault()}
                                    onClick={() => controller.choose(code)}
                                >
                                    <span className="min-w-8 shrink-0 rounded-md bg-gray-7 px-1.5 py-1 text-center font-semibold">
                                        {code}
                                    </span>
                                    <span className="min-w-0 flex-1 truncate">{type?.name ?? code}</span>
                                    {time && <span className="shrink-0 text-xs text-sub-3">{time}</span>}
                                </button>
                            );
                        })}
                    </div>
                    <p id={hintId} className="px-3 pt-1 pb-2 text-xs text-sub-3">
                        {t('feature.shiftEditor.workInput.hint')}
                    </p>
                </>
            )}
        </div>,
        document.body,
    );
}
