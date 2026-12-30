import {createEvent, fireEvent, render, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {act, useRef} from 'react';
import toast from 'react-hot-toast';
import {MemoryRouter, Route, Routes} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {type TShift} from '@/entities';
import {useUIConfigStore} from '@/entities/ui/useUIConfig/store';
import {
    buildWorkKeyMap,
    type TDutyDoc,
    type TViolation,
    useShiftEditorKeyBindings,
    useShiftEditorStore,
} from '@/features/shift-editor/model';
import {WorkKeyInput} from '@/features/shift-editor/ui/work-key-input';
import i18n from '@/i18n';
import {MakeShiftCalendar} from '../make-shift-calendar';

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: vi.fn(),
        loading: vi.fn(),
        dismiss: vi.fn(),
    },
}));

const shift = {
    lastDays: [],
    days: [
        {day: 1, dayType: 'workday'},
        {day: 2, dayType: 'workday'},
    ],
    wardShiftTypes: [
        {
            wardShiftTypeId: 10,
            name: 'Day',
            shortName: 'D',
            startTime: '07:00',
            endTime: '15:00',
            color: '#4B7BEC',
            isDefault: true,
            isOff: false,
            isCounted: true,
            classification: 'DAY',
        },
    ],
    divisionShiftNurses: [
        [],
        [
            {
                shiftNurse: {
                    shiftNurseId: 2,
                    name: 'Kim',
                    carried: 0,
                    divisionNum: 1,
                    priority: 0,
                    isWorker: true,
                    nurseId: 100,
                },
                lastWardShiftList: [],
                lastWardReqShiftList: [],
                wardShiftList: [null, 10],
                wardReqShiftList: [null, null],
            },
        ],
    ],
} satisfies TShift;
const doc: TDutyDoc = {
    columns: ['2026-05-01', '2026-05-02'],
    rows: [{workerId: '2', lastCells: [null, null, null, null], cells: [null, 'D']}],
    workerMeta: {'2': {name: 'Kim', nurseId: 100}},
    fixedCells: {},
    requestCells: {},
};

function KeyboardCalendarFixture() {
    const editorRef = useRef<HTMLDivElement>(null);
    const editorDoc = useShiftEditorStore((state) => state.doc);
    const ambiguousShift: TShift = {
        ...shift,
        wardShiftTypes: [...shift.wardShiftTypes, {...shift.wardShiftTypes[0], wardShiftTypeId: 11, shortName: 'D1', name: 'Day one'}],
    };
    const {onKeyDown, onPasteCapture, workInput} = useShiftEditorKeyBindings({workKeyMap: buildWorkKeyMap(ambiguousShift)});

    return (
        <div ref={editorRef} tabIndex={0} onKeyDown={onKeyDown} onPasteCapture={onPasteCapture}>
            <WorkKeyInput
                editorRef={editorRef}
                shiftTypes={ambiguousShift.wardShiftTypes}
                controller={workInput}
                onKeyDown={onKeyDown}
                onPasteCapture={onPasteCapture}
            />
            <MakeShiftCalendar
                shift={ambiguousShift}
                doc={editorDoc}
                violationMap={new Map()}
                showFaults={false}
                onCellClick={() => editorRef.current?.focus()}
            />
        </div>
    );
}

describe('MakeShiftCalendar', () => {
    beforeEach(async () => {
        await i18n.changeLanguage('ko');
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.mocked(toast.success).mockClear();
        useShiftEditorStore.getState().reset();
        useUIConfigStore.getState().reset();
    });

    it('opens shift type settings from a summary header with the keyboard', async () => {
        const user = userEvent.setup();

        render(
            <MemoryRouter initialEntries={['/make']}>
                <Routes>
                    <Route
                        path="/make"
                        element={
                            <MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} linkShiftTypeSettings />
                        }
                    />
                    <Route path="/ward-settings" element={<h1>근무 유형 설정</h1>} />
                </Routes>
            </MemoryRouter>,
        );

        const link = screen.getByRole('link', {name: 'Day · 근무 유형'});

        expect(link).toHaveAttribute('href', '/ward-settings?tab=shiftTypes');
        expect(link).toHaveAttribute('data-navigation-path', '/ward-settings?tab=shiftTypes');
        link.focus();
        await user.keyboard('{Enter}');
        expect(screen.getByRole('heading', {name: '근무 유형 설정'})).toBeVisible();
    });

    it('keeps static preview shift type headers noninteractive', () => {
        render(
            <MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} linkShiftTypeSettings staticPreview />,
        );

        expect(screen.queryByRole('link')).not.toBeInTheDocument();
        expect(document.querySelector('.make-shift-calendar__type-summary-badge')).toHaveTextContent('D');
    });

    it('supports one tab stop and arrow-key navigation while protecting requested and blank shifts in fixed preview', async () => {
        const onCellClick = vi.fn();
        const user = userEvent.setup();
        const props = {
            shift,
            doc,
            violationMap: new Map(),
            showFaults: false,
            readonly: true,
            staticPreview: true,
            interactivePreview: true,
            fixedCellPreview: true,
            onCellClick,
        };
        const view = render(<MakeShiftCalendar {...props} />);
        const blank = screen.getByRole('button', {name: 'Kim · 2026-05-01 · 빈칸 · AI 변경 가능'});
        const assigned = screen.getByRole('button', {name: 'Kim · 2026-05-02 · D · AI 변경 가능'});

        await user.tab();
        expect(blank).toHaveFocus();
        await user.keyboard('{Enter}{ArrowRight}{Enter}');
        expect(assigned).toHaveFocus();
        expect(onCellClick).toHaveBeenCalledExactlyOnceWith(0, 1);
        expect(blank).toHaveAttribute('tabindex', '-1');
        expect(assigned).toHaveAttribute('tabindex', '0');
        view.rerender(<MakeShiftCalendar {...props} doc={{...doc, fixedCells: {'2|2026-05-02': true}}} />);
        expect(screen.getByRole('button', {name: 'Kim · 2026-05-02 · D · 고정됨'})).toHaveAttribute('aria-pressed', 'true');
        view.rerender(<MakeShiftCalendar {...props} doc={{...doc, requestCells: {'2|2026-05-02': true}}} />);
        expect(screen.getByRole('button', {name: 'Kim · 2026-05-02 · D · 신청 근무, 변경 불가'})).toHaveAttribute('aria-disabled', 'true');
        await user.keyboard(' {Home}{End}{Enter}');
        expect(onCellClick).toHaveBeenCalledTimes(1);
        expect(assigned).toHaveFocus();
        expect(document.querySelectorAll('[data-preview-row][tabindex="0"]')).toHaveLength(1);
    });

    it('aligns optional annual leave columns across the header, worker rows and footer independently of OFF', () => {
        const renderRow = vi.fn((nurseId: number) => (
            <>
                <span>{nurseId} month</span>
                <span>{nurseId} left</span>
            </>
        ));
        const rest = {2: {targetDays: 10, assignedDays: 8, carriedDays: 0, carryOverApplied: false, differenceDays: -2}};
        const props = {shift, doc, violationMap: new Map(), showFaults: false, restCheckByShiftNurseId: rest};
        const columns = {
            count: 2,
            header: (
                <>
                    <span>month</span>
                    <span>left</span>
                </>
            ),
            renderRow,
        };
        const view = render(<MakeShiftCalendar {...props} showRestCheck={false} annualLeaveColumns={columns} />);
        const header = document.querySelector<HTMLElement>('.make-shift-calendar__type-summary-header')!;
        const row = document.querySelector<HTMLElement>('.make-shift-calendar__row-summary')!;
        const spacer = document.querySelector<HTMLElement>('.make-shift-daily-summary__spacer')!;

        expect(renderRow).toHaveBeenCalledWith(100);
        expect(header.style.gridTemplateColumns).toBe(row.style.gridTemplateColumns);
        expect(header.style.gridTemplateColumns).toBe(spacer.style.gridTemplateColumns);
        expect(header.style.width).toBe(spacer.style.width);
        expect(screen.getByText('100 left')).toBeVisible();
        expect(document.querySelector('.make-shift-calendar__rest-check-header')).toBeNull();

        const widthWithLeave = header.style.width;

        view.rerender(<MakeShiftCalendar {...props} showRestCheck />);
        expect(screen.queryByText('100 left')).not.toBeInTheDocument();
        expect(document.querySelector('.make-shift-calendar__rest-check-header')).not.toBeNull();
        expect(header.style.width).not.toBe(widthWithLeave);
        expect(header.style.gridTemplateColumns).toBe(row.style.gridTemplateColumns);
        expect(header.style.gridTemplateColumns).toBe(spacer.style.gridTemplateColumns);
    });

    it('assigns the tutorial cell id to the first visible day cell', () => {
        render(
            <MakeShiftCalendar
                shift={shift}
                doc={doc}
                violationMap={new Map()}
                showFaults={false}
                tutorialCellId="make_fixed_shift_sample_cell"
            />,
        );

        const target = document.getElementById('make_fixed_shift_sample_cell');

        expect(target).toBeInTheDocument();
        expect(document.querySelectorAll('#make_fixed_shift_sample_cell')).toHaveLength(1);
        expect(target).toHaveAttribute('data-day-index', '0');
        expect(target?.closest('[data-shift-nurse-id]')).toHaveAttribute('data-shift-nurse-id', '2');
    });

    it('aligns date headers to the same day grid as calendar cells', () => {
        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} readonly />);

        const headerGrid = document.querySelector<HTMLElement>('.make-shift-calendar__day-header-pill');
        const cellGrid = document.querySelector<HTMLElement>('.make-shift-calendar__row-days');

        expect(headerGrid).toHaveClass('px-0');
        expect(headerGrid).not.toHaveClass('px-1.5');
        expect(headerGrid?.style.gridTemplateColumns).toBe(cellGrid?.style.gridTemplateColumns);
    });

    it('keeps the full calendar header at the top when sticky mode is enabled', () => {
        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} readonly stickyHeader />);

        const header = document.querySelector<HTMLElement>('.make-shift-calendar__header');

        expect(header).toHaveAttribute('data-sticky-header', 'true');
        expect(header).toHaveClass('sticky', 'top-0', 'z-[90]', 'bg-white');
        expect(header).toHaveTextContent('이름');
        expect(header).toHaveTextContent('전달 근무');
        expect(header).toHaveTextContent('1');
        expect(header).toHaveTextContent('D');
    });

    it('leaves the calendar header in normal flow by default', () => {
        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} readonly />);

        const header = document.querySelector<HTMLElement>('.make-shift-calendar__header');

        expect(header).not.toHaveAttribute('data-sticky-header');
        expect(header).not.toHaveClass('sticky');
    });

    it('shows division header with group name and member count when enabled', () => {
        const namedShift = {
            ...shift,
            divisionShiftNurses: [
                [],
                shift.divisionShiftNurses[1]!.map((row) => ({
                    ...row,
                    shiftNurse: {...row.shiftNurse, divisionName: '나이트킵'},
                })),
            ],
        } satisfies TShift;

        render(<MakeShiftCalendar shift={namedShift} doc={doc} violationMap={new Map()} showFaults={false} readonly showDivisionHeaders />);

        const header = document.querySelector<HTMLElement>('.make-shift-calendar__division-header');

        expect(header).toHaveTextContent('나이트킵');
        expect(header).toHaveTextContent('1');
        expect(header?.querySelector('svg')).toBeInTheDocument();
        expect(header?.querySelector('.bg-gray-6')).toBeInTheDocument();
    });

    it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])(
        'localizes a saved Korean default group in %s, including the member count label',
        async (language) => {
            await i18n.changeLanguage(language);

            const label = i18n.t('shared.division.defaultName', {number: 1});

            render(
                <MakeShiftCalendar
                    shift={shift}
                    doc={doc}
                    violationMap={new Map()}
                    showFaults={false}
                    readonly
                    showDivisionHeaders
                    divisionLabelByNum={new Map([[1, '그룹1']])}
                />,
            );

            const header = document.querySelector<HTMLElement>('.make-shift-calendar__division-header');

            expect(header).toHaveTextContent(label);
            expect(header).not.toHaveTextContent('그룹');
            expect(header?.querySelector('[aria-label]')?.getAttribute('aria-label')).toBe(
                i18n.t('shared.division.memberCountAria', {group: label, count: 1}),
            );
        },
    );

    it('expands each group independently and counts only its current worker assignments', async () => {
        const user = userEvent.setup();
        const baseRow = shift.divisionShiftNurses[1]![0]!;
        const groupedShift: TShift = {
            ...shift,
            divisionShiftNurses: [
                [],
                [{...baseRow, shiftNurse: {...baseRow.shiftNurse, divisionName: 'A팀'}}],
                [{...baseRow, shiftNurse: {...baseRow.shiftNurse, shiftNurseId: 3, divisionNum: 2, divisionName: 'B팀'}}],
                [],
            ],
        };
        const groupedDoc: TDutyDoc = {
            ...doc,
            // Document order intentionally differs from group order.
            rows: [
                {...doc.rows[0]!, workerId: '3', cells: ['D', 'D']},
                {...doc.rows[0]!, cells: [null, 'D']},
                {...doc.rows[0]!, workerId: '4', cells: ['D', 'D']},
            ],
        };
        const props = {shift: groupedShift, doc: groupedDoc, violationMap: new Map(), showFaults: false, showDivisionStatistics: true};
        const editorKeyDown = vi.fn();
        const renderCalendar = (calendarDoc: TDutyDoc) => (
            <div onKeyDown={editorKeyDown}>
                <MakeShiftCalendar {...props} doc={calendarDoc} />
            </div>
        );
        const {container, rerender} = render(renderCalendar(groupedDoc));
        const firstToggle = screen.getByRole('button', {name: 'A팀 근무 통계'});
        const secondToggle = screen.getByRole('button', {name: 'B팀 근무 통계'});
        const getCounts = (root: Element) =>
            Array.from(root.querySelectorAll('.make-shift-daily-summary__cell'), (cell) => cell.textContent);
        const getGroupCounts = (toggle: HTMLElement) => getCounts(document.getElementById(toggle.getAttribute('aria-controls')!)!);
        const overall = container.querySelector('.make-shift-calendar > .make-shift-daily-summary')!;

        expect(firstToggle).toHaveAttribute('aria-expanded', 'false');
        expect(secondToggle).toHaveAttribute('aria-expanded', 'false');
        expect(container.querySelectorAll('.make-shift-daily-summary')).toHaveLength(1);
        expect(getCounts(overall)).toEqual(['2', '3']);

        const divider = container.querySelector('.make-shift-calendar__overall-statistics-divider');

        expect(container.querySelectorAll('.make-shift-calendar__overall-statistics-divider')).toHaveLength(1);
        expect(divider).toHaveClass('h-0', 'opacity-0');
        expect(screen.queryByText('전체 근무 통계')).not.toBeInTheDocument();

        await user.click(firstToggle);
        expect(firstToggle).toHaveAttribute('aria-expanded', 'true');
        expect(secondToggle).toHaveAttribute('aria-expanded', 'false');
        expect(getGroupCounts(firstToggle)).toEqual(['0', '1']);
        expect(divider).toHaveClass('h-0', 'opacity-0');
        expect(getCounts(overall)).toEqual(['2', '3']);

        await user.click(secondToggle);
        expect(divider).toHaveClass('h-px', 'opacity-100');
        expect(getGroupCounts(secondToggle)).toEqual(['1', '1']);
        expect(container.querySelectorAll('.make-shift-calendar__row-summary')).toHaveLength(2);

        rerender(
            renderCalendar({
                ...groupedDoc,
                rows: groupedDoc.rows.map((row) => (row.workerId === '2' ? {...row, cells: ['D', null]} : row)),
            }),
        );
        expect(getGroupCounts(firstToggle)).toEqual(['1', '0']);
        expect(getGroupCounts(secondToggle)).toEqual(['1', '1']);
        expect(getCounts(overall)).toEqual(['3', '2']);

        firstToggle.focus();
        await user.keyboard('{Enter}');
        expect(firstToggle).toHaveAttribute('aria-expanded', 'false');
        expect(secondToggle).toHaveAttribute('aria-expanded', 'true');
        expect(getGroupCounts(firstToggle)).toEqual([]);
        expect(editorKeyDown).not.toHaveBeenCalled();
        expect(divider).toHaveClass('h-px', 'opacity-100');

        await user.click(secondToggle);
        expect(divider).toHaveClass('h-0', 'opacity-0');
        expect(overall).toBeVisible();
    });

    it('does not add group statistics to other calendars or simplified and static previews', () => {
        const props = {shift, doc, violationMap: new Map(), showFaults: false};
        const {container, rerender} = render(<MakeShiftCalendar {...props} />);

        expect(container.querySelector('.make-shift-calendar__division-statistics')).not.toBeInTheDocument();
        rerender(<MakeShiftCalendar {...props} showDivisionStatistics variant="simplified" />);
        expect(container.querySelector('.make-shift-calendar__division-statistics')).not.toBeInTheDocument();
        rerender(<MakeShiftCalendar {...props} showDivisionStatistics staticPreview />);
        expect(container.querySelector('.make-shift-calendar__division-statistics')).not.toBeInTheDocument();
    });

    it('shares one summary width across the header, rows, and daily footer', () => {
        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} readonly />);

        const summaryWidths = [
            document.querySelector<HTMLElement>('.make-shift-calendar__type-summary-header')?.style.width,
            document.querySelector<HTMLElement>('.make-shift-calendar__division-summary')?.style.width,
            document.querySelector<HTMLElement>('.make-shift-daily-summary__spacer')?.style.width,
        ];

        expect(summaryWidths[0]).toBeTruthy();
        expect(summaryWidths.every((width) => width === summaryWidths[0])).toBe(true);
    });

    it('renders a dedicated row reorder handle column when row reordering is enabled', () => {
        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} canReorderRows />);

        const headerDragColumn = document.querySelector<HTMLElement>('.make-shift-calendar__header-label--drag');
        const rowDragHandle = document.querySelector<HTMLElement>('.make-shift-calendar__row-drag-handle');
        const rowGrid = document.querySelector<HTMLElement>('.make-shift-calendar__row-left');

        expect(headerDragColumn).toBeInTheDocument();
        expect(rowDragHandle).toBeInTheDocument();
        expect(rowDragHandle?.tagName).toBe('BUTTON');
        expect(rowDragHandle).toHaveAttribute('aria-label', expect.stringContaining('Kim'));
        expect(rowDragHandle).toHaveClass('text-gray-4', 'hover:bg-gray-7', 'hover:text-sub-2');
        expect(rowDragHandle).toHaveClass('self-center', 'justify-self-center', 'p-0', 'leading-none');
        expect(rowGrid?.firstElementChild).toHaveClass('make-shift-calendar__row-drag-handle');
    });

    it('shows rest shortage and surplus when rest check summaries are provided', () => {
        render(
            <MakeShiftCalendar
                shift={shift}
                doc={doc}
                violationMap={new Map()}
                showFaults={false}
                readonly
                restCheckByShiftNurseId={{
                    2: {
                        targetDays: 10,
                        assignedDays: 1,
                        carriedDays: 2,
                        carryOverApplied: true,
                        differenceDays: -9,
                    },
                }}
            />,
        );

        expect(screen.getByText('이월')).toBeInTheDocument();
        expect(screen.getByTitle(/\+2/)).toBeInTheDocument();
        expect(screen.getByText('+2')).toBeInTheDocument();
        expect(screen.getByText('휴무')).toBeInTheDocument();
        expect(screen.getByTitle('휴무 확인')).toBeInTheDocument();
        expect(screen.getByText('-9')).toBeInTheDocument();
    });

    it('hides the carry column when rest checks are shown without carry-over', () => {
        render(
            <MakeShiftCalendar
                shift={shift}
                doc={doc}
                violationMap={new Map()}
                showFaults={false}
                readonly
                restCheckByShiftNurseId={{
                    2: {
                        targetDays: 10,
                        assignedDays: 7,
                        carriedDays: 0,
                        carryOverApplied: false,
                        differenceDays: -3,
                    },
                }}
            />,
        );

        expect(screen.queryByText('?댁썡')).not.toBeInTheDocument();
        expect(document.querySelector('.make-shift-calendar__row-carried-value')).not.toBeInTheDocument();
        expect(screen.getByTitle('휴무 확인')).toBeInTheDocument();
        expect(screen.getByText('-3')).toBeInTheDocument();
    });

    it('includes off shift types in row and daily summaries when they are assigned', () => {
        const offShiftType = {
            wardShiftTypeId: 20,
            name: 'Off',
            shortName: 'O',
            startTime: '',
            endTime: '',
            color: '#465B7A',
            isDefault: true,
            isOff: true,
            isCounted: false,
            classification: 'OFF',
        } satisfies TShift['wardShiftTypes'][number];
        const shiftWithOff: TShift = {
            ...shift,
            wardShiftTypes: [offShiftType, ...shift.wardShiftTypes],
            divisionShiftNurses: [
                [],
                [
                    {
                        ...shift.divisionShiftNurses[1]![0]!,
                        wardShiftList: [20, 10],
                    },
                ],
            ],
        };
        const docWithOff: TDutyDoc = {
            ...doc,
            rows: [{...doc.rows[0]!, cells: ['O', 'D']}],
        };

        render(<MakeShiftCalendar shift={shiftWithOff} doc={docWithOff} violationMap={new Map()} showFaults={false} readonly />);

        expect(Array.from(document.querySelectorAll('.make-shift-calendar__type-summary-badge')).map((node) => node.textContent)).toEqual([
            'D',
            'O',
        ]);
        expect(Array.from(document.querySelectorAll('.make-shift-calendar__row-summary-count')).map((node) => node.textContent)).toEqual([
            '1',
            '1',
        ]);

        const offDailySummary = document.querySelector<HTMLElement>('.make-shift-daily-summary__row[data-shift-type-id="20"]');

        expect(offDailySummary).not.toBeNull();
        expect(within(offDailySummary!).getByText('O')).toBeInTheDocument();
        expect(Array.from(offDailySummary!.querySelectorAll('.make-shift-daily-summary__cell')).map((node) => node.textContent)).toEqual([
            '1',
            '0',
        ]);
    });

    it('does not render an unaccepted request as a request-only cell', () => {
        const requestedShift: TShift = {
            ...shift,
            divisionShiftNurses: [
                [],
                [
                    {
                        ...shift.divisionShiftNurses[1]![0]!,
                        wardReqShiftList: [10, null],
                    },
                ],
            ],
        };

        render(<MakeShiftCalendar shift={requestedShift} doc={doc} violationMap={new Map()} showFaults={false} readonly />);

        const firstCell = document.querySelector<HTMLElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');

        expect(firstCell).not.toBeNull();
        expect(firstCell?.querySelector('.opacity-60')).not.toBeInTheDocument();
    });

    it('renders fixed and requested status pins on day shift badges when enabled', () => {
        const statusDoc: TDutyDoc = {
            ...doc,
            rows: [{...doc.rows[0]!, cells: ['D', 'D']}],
            fixedCells: {'2|2026-05-01': true},
            requestCells: {'2|2026-05-02': true},
        };

        render(<MakeShiftCalendar shift={shift} doc={statusDoc} violationMap={new Map()} showFaults={false} readonly showCellStatusPins />);

        const fixedCell = document.querySelector<HTMLElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');
        const requestedCell = document.querySelector<HTMLElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');
        const fixedPin = fixedCell?.querySelector<HTMLElement>('[data-cell-status-pin="fixed"]');
        const requestPin = requestedCell?.querySelector<HTMLElement>('[data-cell-status-pin="request"]');

        expect(fixedCell).toHaveAttribute('data-fixed-cell', 'true');
        expect(requestedCell).toHaveAttribute('data-request-cell', 'true');
        expect(fixedPin).toHaveAttribute('title', '고정 근무');
        expect(fixedPin).toHaveClass('text-[#374151]');
        expect(requestPin).toHaveAttribute('title', '신청 근무');
        expect(fixedCell?.querySelector('[data-cell-status-pin="request"]')).not.toBeInTheDocument();
        expect(requestedCell?.querySelector('[data-cell-status-pin="fixed"]')).not.toBeInTheDocument();
    });

    it('shows only the request status pin when a requested cell also exists in fixed cells', () => {
        const statusDoc: TDutyDoc = {
            ...doc,
            rows: [{...doc.rows[0]!, cells: ['D', 'D']}],
            fixedCells: {'2|2026-05-01': true},
            requestCells: {'2|2026-05-01': true},
        };

        render(<MakeShiftCalendar shift={shift} doc={statusDoc} violationMap={new Map()} showFaults={false} readonly showCellStatusPins />);

        const requestedCell = document.querySelector<HTMLElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');

        expect(requestedCell).not.toHaveAttribute('data-fixed-cell');
        expect(requestedCell).toHaveAttribute('data-request-cell', 'true');
        expect(requestedCell?.querySelector('[data-cell-status-pin="request"]')).toHaveAttribute('title', '신청 근무');
        expect(requestedCell?.querySelector('[data-cell-status-pin="fixed"]')).not.toBeInTheDocument();
    });

    it('shows a busy shimmer layer while auto fill is loading', () => {
        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} readonly isShimmering />);

        const calendar = document.querySelector<HTMLElement>('.make-shift-calendar');
        const shimmer = document.querySelector<HTMLElement>('.make-shift-calendar__shimmer');

        expect(calendar).toHaveAttribute('aria-busy', 'true');
        expect(calendar).toHaveAttribute('data-shimmer', 'true');
        expect(shimmer).toBeInTheDocument();
        expect(shimmer).toHaveAttribute('data-shimmer-scope', 'duty-cells');
        expect(shimmer?.style.left).not.toBe('');
        expect(document.querySelector('.make-shift-calendar__header .make-shift-calendar__shimmer')).not.toBeInTheDocument();
        expect(document.querySelector('.make-shift-daily-summary .make-shift-calendar__shimmer')).not.toBeInTheDocument();
        expect(document.querySelector('.make-shift-calendar__shimmer-sweep')).toBeInTheDocument();
    });

    it('hides the carry column by default', () => {
        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} readonly />);

        expect(screen.queryByText('이월')).not.toBeInTheDocument();
        expect(document.querySelector('.make-shift-calendar__row-carried-value')).not.toBeInTheDocument();
    });

    it('shows the nurse once in the header and keeps violation rows compact', async () => {
        const user = userEvent.setup();
        const offViolation: TViolation = {
            ruleId: 'llm.L2_MIN_OFF_AFTER_NIGHT:100',
            message: '야간 후 휴무가 부족해요: Kim님은 야간 후 휴무가 1일이에요. 2일 필요해요.',
            level: 'warning',
            cells: [{row: 0, col: 1}],
            scope: 'nurse',
        };
        const staffingViolation: TViolation = {
            ruleId: 'llm.L3_MIN_STAFF_SHORTAGE:D:2026-05-02',
            message: 'D 근무 인원이 부족해요.',
            level: 'error',
            cells: [{row: 0, col: 1}],
            scope: 'nurse',
            templateCode: 'MIN_STAFF_BY_SHIFT',
            affectedCells: [
                {
                    cellKey: '2:2026-05-02',
                    shiftNurseId: 2,
                    nurseId: 100,
                    nurseName: 'Kim',
                    date: '2026-05-02',
                    wardShiftTypeId: 10,
                    shiftCode: 'D',
                },
                {
                    cellKey: '3:2026-05-02',
                    shiftNurseId: 3,
                    nurseId: 101,
                    nurseName: 'Lee',
                    date: '2026-05-02',
                    wardShiftTypeId: null,
                    shiftCode: null,
                },
            ],
            fixable: true,
        };

        render(
            <MakeShiftCalendar
                shift={shift}
                doc={doc}
                violationMap={
                    new Map([
                        ['2,1-off', offViolation],
                        ['2,1-staffing', staffingViolation],
                    ])
                }
                showFaults
                readonly
            />,
        );

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');

        expect(trigger).not.toBeNull();
        await act(async () => {
            await user.click(trigger!);
        });

        const popover = screen.getByRole('dialog', {name: '근무 조건 위반 2개'});
        const popoverContent = within(popover);

        expect(popover).toBeInTheDocument();
        expect(popoverContent.getByText('Kim')).toBeInTheDocument();
        expect(popoverContent.getByText('2일 · 중요 1 · 일반 1')).toBeInTheDocument();
        expect(popoverContent.getByText('중요')).toBeInTheDocument();
        expect(popoverContent.getByText('일반')).toBeInTheDocument();
        expect(popoverContent.getByText('야간 후 휴무가 1일이라 2일보다 부족해요.')).toBeInTheDocument();
        expect(popoverContent.getByText('D 근무 인원이 부족해요.')).toBeInTheDocument();
        expect(popoverContent.queryByText('Kim · 2일')).not.toBeInTheDocument();
        expect(popoverContent.queryByText('5/2 · Kim 외 1명')).not.toBeInTheDocument();
        expect(popoverContent.queryByText('Kim 외 1명')).not.toBeInTheDocument();
        expect(popoverContent.queryByText('Kim · D')).not.toBeInTheDocument();
        expect(popoverContent.queryByText('Lee · 미배정')).not.toBeInTheDocument();
        expect(popoverContent.queryByText('수정 가능')).not.toBeInTheDocument();

        const staffingRow = popoverContent.getByText('D 근무 인원이 부족해요.').closest<HTMLElement>('[data-violation-row="true"]');

        expect(staffingRow).not.toBeNull();
        expect(document.querySelector('[data-active-violation="true"]')).not.toBeInTheDocument();

        act(() => {
            fireEvent.pointerEnter(staffingRow!);
        });

        const activeViolation = document.querySelector<HTMLElement>('.make-shift-calendar__violation[data-active-violation="true"]');
        const dimmedViolation = document.querySelector<HTMLElement>('.make-shift-calendar__violation[data-dimmed-violation="true"]');

        expect(staffingRow).toHaveAttribute('data-active-violation-row', 'true');
        expect(activeViolation).toBeInTheDocument();
        expect(activeViolation).toHaveAttribute('data-violation-level', 'error');
        expect(activeViolation?.style.zIndex).toBe('48');
        expect(trigger).toHaveAttribute('data-active-violation-cell', 'true');
        expect(trigger!.querySelector('[data-active-violation-shift-badge="true"]')).toBeInTheDocument();
        expect(dimmedViolation).toBeInTheDocument();
        expect(dimmedViolation).toHaveAttribute('data-violation-level', 'warning');
        expect(dimmedViolation?.style.opacity).toBe('0.18');
        expect(trigger!.querySelector('[data-active-violation-marker="true"]')).toBeInTheDocument();
        expect((trigger!.querySelector('[data-active-violation-marker="true"]') as HTMLElement | null)?.style.zIndex).toBe('58');
        expect(trigger!.querySelector('[data-dimmed-violation-marker="true"]')).not.toBeInTheDocument();

        act(() => {
            fireEvent.pointerLeave(staffingRow!);
        });

        expect(document.querySelector('[data-active-violation="true"]')).not.toBeInTheDocument();
        expect(document.querySelector('[data-dimmed-violation="true"]')).not.toBeInTheDocument();
        expect(document.querySelector('[data-active-violation-marker="true"]')).not.toBeInTheDocument();
        expect(document.querySelector('[data-active-violation-cell="true"]')).not.toBeInTheDocument();
    });

    it('localizes Korean server violation messages in the Japanese violation popover', async () => {
        await i18n.changeLanguage('ja');

        const user = userEvent.setup();
        const maxWorkViolation: TViolation = {
            ruleId: '9005',
            templateCode: 'CORE_MAX_CONTINUOUS_WORK',
            message: '新規看護師 1님은 근무가 5일 연속이에요. 최대 4일까지 가능해요.',
            level: 'error',
            cells: [{row: 0, col: 1}],
            scope: 'nurse',
        };
        const nightContinuationViolation: TViolation = {
            ruleId: '9006',
            templateCode: 'TWO_SHIFT_NIGHT_CONTINUATION_REQUIRED',
            message: '新規看護師 1님의 연속 夜勤 근무 후에는 夜勤終了日가 필요해요.',
            level: 'error',
            cells: [{row: 0, col: 1}],
            scope: 'nurse',
        };

        render(
            <MakeShiftCalendar
                shift={shift}
                doc={doc}
                violationMap={
                    new Map([
                        ['2,1-max-work', maxWorkViolation],
                        ['2,1-night-continuation', nightContinuationViolation],
                    ])
                }
                showFaults
                readonly
            />,
        );

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');

        expect(trigger).not.toBeNull();
        await act(async () => {
            await user.click(trigger!);
        });

        const popover = screen.getByRole('dialog', {name: '制約の問題 2件'});
        const content = popover.textContent ?? '';

        expect(content).toContain('重要');
        expect(content).toContain('連続勤務が5日で、4日の上限を超えています。');
        expect(content).toContain('新規看護師 1さんは連続した夜勤後に夜勤終了日が必要です。');
        expect(content).not.toContain('님은');
        expect(content).not.toContain('님의');
        expect(content).not.toContain('근무가');
        expect(content).not.toContain('필요해요');
    });

    it('opens the violation popover after hovering a violation cell briefly', () => {
        vi.useFakeTimers();

        const violation: TViolation = {
            ruleId: 'hover-rule',
            message: 'Kim cannot work D after N.',
            level: 'error',
            cells: [{row: 0, col: 1}],
            scope: 'nurse',
        };

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map([['2,1-hover-rule', violation]])} showFaults readonly />);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');

        expect(trigger).not.toBeNull();

        fireEvent.pointerEnter(trigger!);
        act(() => {
            vi.advanceTimersByTime(449);
        });

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        fireEvent.pointerLeave(trigger!);
        act(() => {
            vi.advanceTimersByTime(1);
        });

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        fireEvent.pointerEnter(trigger!);
        act(() => {
            vi.advanceTimersByTime(450);
        });

        const popover = screen.getByRole('dialog');

        expect(within(popover).getByText('Kim cannot work D after N.')).toBeInTheDocument();
    });

    it('focuses only the hovered violation instance when identical messages appear on different cells', async () => {
        const user = userEvent.setup();
        const message = 'Kim님은 N 다음날 D 근무를 할 수 없어요.';
        const firstViolation: TViolation = {
            ruleId: 'same-rule',
            message,
            level: 'error',
            cells: [{row: 0, col: 0}],
            scope: 'nurse',
            period: {startDate: '2026-05-01', endDate: '2026-05-01', dates: ['2026-05-01']},
        };
        const secondViolation: TViolation = {
            ruleId: 'same-rule',
            message,
            level: 'error',
            cells: [{row: 0, col: 1}],
            scope: 'nurse',
            period: {startDate: '2026-05-02', endDate: '2026-05-02', dates: ['2026-05-02']},
        };

        render(
            <MakeShiftCalendar
                shift={shift}
                doc={doc}
                violationMap={
                    new Map([
                        ['2,0-first-same-message', firstViolation],
                        ['2,1-second-same-message', secondViolation],
                    ])
                }
                showFaults
                readonly
            />,
        );

        const firstTrigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');
        const secondTrigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');

        expect(firstTrigger).not.toBeNull();
        expect(secondTrigger).not.toBeNull();

        await act(async () => {
            await user.click(firstTrigger!);
        });

        const popover = screen.getByRole('dialog', {name: '근무 조건 위반 1개'});
        const popoverContent = within(popover);
        const row = popoverContent.getByText('N 다음날 D 근무를 할 수 없어요.').closest<HTMLElement>('[data-violation-row="true"]');

        expect(row).not.toBeNull();

        act(() => {
            fireEvent.pointerEnter(row!);
        });

        const activeViolations = Array.from(
            document.querySelectorAll<HTMLElement>('.make-shift-calendar__violation[data-active-violation="true"]'),
        );
        const dimmedViolations = Array.from(
            document.querySelectorAll<HTMLElement>('.make-shift-calendar__violation[data-dimmed-violation="true"]'),
        );

        expect(activeViolations).toHaveLength(1);
        expect(activeViolations[0]?.style.gridColumn).toBe('1 / span 1');
        expect(dimmedViolations).toHaveLength(1);
        expect(dimmedViolations[0]?.style.gridColumn).toBe('2 / span 1');
        expect(firstTrigger).toHaveAttribute('data-active-violation-cell', 'true');
        expect(firstTrigger!.querySelector('[data-active-violation-shift-badge="true"]')).toBeInTheDocument();
        expect(secondTrigger).not.toHaveAttribute('data-active-violation-cell', 'true');
        expect(secondTrigger).toHaveAttribute('data-dimmed-violation-cell', 'true');
    });

    it('counts duplicate date violations once in the header popover', async () => {
        const user = userEvent.setup();
        const repeatedDayCells = Array.from({length: 10}, (_, row) => ({row, col: 1}));
        const dayStaffingViolation: TViolation = {
            ruleId: 'staffing-D',
            message: 'D 근무 인원이 0명이에요. 최소 1명이 필요해요.',
            level: 'error',
            cells: repeatedDayCells,
            scope: 'team',
        };
        const eveningStaffingViolation: TViolation = {
            ruleId: 'staffing-E',
            message: 'E 근무 인원이 0명이에요. 최소 1명이 필요해요.',
            level: 'error',
            cells: repeatedDayCells,
            scope: 'team',
        };

        render(
            <MakeShiftCalendar
                shift={shift}
                doc={doc}
                violationMap={new Map()}
                teamViolations={[dayStaffingViolation, eveningStaffingViolation]}
                showFaults
                readonly
            />,
        );

        const dayHeader = document.querySelector<HTMLButtonElement>('[data-day-header-index="1"]');

        expect(dayHeader).not.toBeNull();
        expect(dayHeader).toHaveAttribute('data-violation-trigger', 'true');
        expect(dayHeader!.querySelector('.make-shift-calendar__violation-marker')).toHaveTextContent('2');

        await act(async () => {
            await user.click(dayHeader!);
        });

        const popover = screen.getByRole('dialog', {name: '근무 조건 위반 2개'});
        const popoverContent = within(popover);

        expect(popoverContent.getByText('중요 2')).toBeInTheDocument();
        expect(popoverContent.getAllByText('D 근무 인원이 0명이에요. 최소 1명이 필요해요.')).toHaveLength(1);
        expect(popoverContent.getAllByText('E 근무 인원이 0명이에요. 최소 1명이 필요해요.')).toHaveLength(1);
        expect(screen.queryByRole('dialog', {name: '근무 조건 위반 20개'})).not.toBeInTheDocument();
    });

    it('shows N interval violations as one concise issue without repeated N labels', async () => {
        const user = userEvent.setup();
        const firstNightIntervalViolation: TViolation = {
            ruleId: 'night-interval-prev',
            violationId: 'night-interval-prev',
            templateCode: 'CORE_MIN_NIGHT_INTERVAL',
            message: 'Kim님은 N 근무 간격이 짧아요. 최소 3일을 띄워 주세요. 앞N',
            level: 'error',
            cells: [{row: 0, col: 1}],
            scope: 'nurse',
            period: {startDate: '2026-05-01', endDate: '2026-05-02', dates: ['2026-05-01', '2026-05-02']},
        };
        const secondNightIntervalViolation: TViolation = {
            ruleId: 'night-interval-current',
            violationId: 'night-interval-current',
            templateCode: 'CORE_MIN_NIGHT_INTERVAL',
            message: 'Kim님은 N 근무 간격이 짧아요. 최소 3일을 띄워 주세요. N',
            level: 'error',
            cells: [{row: 0, col: 1}],
            scope: 'nurse',
            period: {startDate: '2026-05-01', endDate: '2026-05-02', dates: ['2026-05-01', '2026-05-02']},
        };

        render(
            <MakeShiftCalendar
                shift={shift}
                doc={doc}
                violationMap={
                    new Map([
                        ['2,1-night-interval-prev', firstNightIntervalViolation],
                        ['2,1-night-interval-current', secondNightIntervalViolation],
                    ])
                }
                showFaults
                readonly
            />,
        );

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');

        expect(trigger).not.toBeNull();
        expect(trigger).toHaveAttribute('data-violation-count', '1');

        await act(async () => {
            await user.click(trigger!);
        });

        const popover = screen.getByRole('dialog', {name: '근무 조건 위반 1개'});
        const popoverContent = within(popover);

        expect(popoverContent.getByText('N 근무 사이를 3일 이상 띄워야 해요.')).toBeInTheDocument();
        expect(popoverContent.getByText('5/1 N ↔ 5/2 N')).toBeInTheDocument();
        expect(popoverContent.queryByText(/앞N/)).not.toBeInTheDocument();
        expect(popoverContent.queryByText(/N 근무 간격이 짧아요/)).not.toBeInTheDocument();
    });

    it('renders close N assignments with the standard violation highlight only', () => {
        const days = Array.from({length: 4}, (_, index) => ({day: index + 1, dayType: 'workday' as const}));
        const nightShiftType = {
            wardShiftTypeId: 11,
            name: 'Night',
            shortName: 'N',
            startTime: '22:00',
            endTime: '07:00',
            color: '#6B46C1',
            isDefault: true,
            isOff: false,
            isCounted: true,
            classification: 'NIGHT',
        } satisfies TShift['wardShiftTypes'][number];
        const intervalShift: TShift = {
            ...shift,
            days,
            wardShiftTypes: [...shift.wardShiftTypes, nightShiftType],
            divisionShiftNurses: [
                [],
                [
                    {
                        ...shift.divisionShiftNurses[1]![0]!,
                        wardShiftList: [11, null, 11, null],
                        wardReqShiftList: Array.from({length: 4}, () => null),
                    },
                ],
            ],
        };
        const intervalDoc: TDutyDoc = {
            ...doc,
            columns: days.map((day) => `2026-05-${String(day.day).padStart(2, '0')}`),
            rows: [{...doc.rows[0]!, cells: ['N', null, 'N', null]}],
        };
        const violation: TViolation = {
            ruleId: 'night-interval',
            templateCode: 'CORE_MIN_NIGHT_INTERVAL',
            message: 'Kim님은 N 근무 사이를 3일 이상 띄워야 해요.',
            level: 'error',
            cells: [
                {row: 0, col: 0},
                {row: 0, col: 2},
            ],
            scope: 'nurse',
            period: {startDate: '2026-05-01', endDate: '2026-05-03', dates: ['2026-05-01', '2026-05-03']},
        };

        render(
            <MakeShiftCalendar
                shift={intervalShift}
                doc={intervalDoc}
                violationMap={new Map([['2,0-night-interval', violation]])}
                showFaults
                readonly
            />,
        );

        const highlights = Array.from(document.querySelectorAll<HTMLElement>('.make-shift-calendar__violation'));

        expect(document.querySelector('[data-night-interval-bridge="true"]')).not.toBeInTheDocument();
        expect(highlights.map((highlight) => highlight.style.gridColumn)).toEqual(['1 / span 1', '3 / span 1']);
    });

    it('opens a shift type dropdown on editable cell double click and writes the selected type', async () => {
        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults />);
        await act(async () => undefined);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');

        expect(trigger).not.toBeNull();
        act(() => {
            fireEvent.doubleClick(trigger!);
        });

        const listbox = await screen.findByRole('listbox', {name: '근무유형 선택'});

        expect(listbox).toBeInTheDocument();
        expect(listbox).toHaveClass('make-shift-calendar__shift-type-dropdown', 'overflow-y-scroll');
        expect(within(listbox).getByText('Day')).toBeInTheDocument();
        expect(within(listbox).queryByText('고정하기')).not.toBeInTheDocument();
        expect(within(listbox).queryByText('비우기')).not.toBeInTheDocument();
        expect(trigger).not.toHaveClass('bg-main-4/70');
        expect(trigger!.closest('[data-shift-nurse-id]')?.querySelector('[data-selection-layer="true"]')).toHaveClass('bg-main-4/70');
        expect(trigger!.querySelector('.make-shift-calendar__shift-badge')).not.toHaveClass('outline-[1px]', 'outline-main-1');
        expect(trigger!.querySelector('.outline-2')).not.toBeInTheDocument();

        act(() => {
            fireEvent.click(screen.getByRole('option', {name: /^D Day$/}));
        });

        expect(useShiftEditorStore.getState().doc.rows[0]?.cells[0]).toBe('D');
        expect(screen.queryByRole('listbox', {name: '근무유형 선택'})).not.toBeInTheDocument();
    });

    it('hands an open mouse dropdown to the keyboard chooser before an ambiguous key is committed', () => {
        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        const {container} = render(<KeyboardCalendarFixture />);
        const trigger = container.querySelector('[data-row-index="0"] [data-day-index="0"]')!;

        fireEvent.doubleClick(trigger);
        expect(screen.getByRole('listbox', {name: '근무유형 선택'})).toBeInTheDocument();

        const input = screen.getByRole('combobox');

        expect(document.activeElement).toBe(input);
        fireEvent.keyDown(input, {key: 'D'});

        expect(screen.queryByRole('listbox', {name: '근무유형 선택'})).not.toBeInTheDocument();
        expect(screen.getAllByRole('listbox')).toHaveLength(1);
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual([null, 'D']);
        fireEvent.keyDown(input, {key: 'ArrowDown'});
        fireEvent.keyDown(input, {key: 'Enter'});
        expect(useShiftEditorStore.getState().doc.rows[0]?.cells).toEqual(['D1', 'D']);
        expect(useShiftEditorStore.getState().history.past).toHaveLength(1);
    });

    it('shows a fix action at the top of the shift type dropdown and fixes the current cell', async () => {
        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults />);
        await act(async () => undefined);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');

        expect(trigger).not.toBeNull();
        act(() => {
            fireEvent.doubleClick(trigger!);
        });

        const listbox = await screen.findByRole('listbox', {name: '근무유형 선택'});
        const options = within(listbox).getAllByRole('option');

        expect(options[0]).toHaveTextContent('고정하기');
        expect(options[0]).toBeEnabled();

        act(() => {
            fireEvent.click(options[0]!);
        });

        expect(useShiftEditorStore.getState().doc.fixedCells['2|2026-05-02']).toBe(true);
        expect(toast.success).toHaveBeenCalledWith('근무를 고정했어요.');
        expect(screen.queryByRole('listbox', {name: '근무유형 선택'})).not.toBeInTheDocument();
    });

    it('shows an unfix action for fixed cells and unfixes the current cell', async () => {
        const fixedDoc: TDutyDoc = {
            ...doc,
            fixedCells: {'2|2026-05-02': true},
        };

        act(() => {
            useShiftEditorStore.getState().setDoc(fixedDoc);
        });

        render(<MakeShiftCalendar shift={shift} doc={fixedDoc} violationMap={new Map()} showFaults />);
        await act(async () => undefined);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');

        expect(trigger).not.toBeNull();
        act(() => {
            fireEvent.doubleClick(trigger!);
        });

        const listbox = await screen.findByRole('listbox', {name: '근무유형 선택'});
        const options = within(listbox).getAllByRole('option');

        expect(options).toHaveLength(1);
        expect(options[0]).toHaveTextContent('고정해제하기');

        act(() => {
            fireEvent.click(options[0]!);
        });

        expect(useShiftEditorStore.getState().doc.fixedCells['2|2026-05-02']).toBeUndefined();
        expect(toast.success).toHaveBeenCalledWith('근무 고정을 해제했어요.');
        expect(screen.queryByRole('listbox', {name: '근무유형 선택'})).not.toBeInTheDocument();
    });

    it('toggles the underlying day cell fixed state on right click when context-menu fixing is enabled', () => {
        const maskedDoc: TDutyDoc = {
            ...doc,
            rows: [{...doc.rows[0]!, cells: [null, null]}],
        };

        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
            useShiftEditorStore.getState().setEditorMode('fixed');
        });

        render(<MakeShiftCalendar shift={shift} doc={maskedDoc} violationMap={new Map()} showFaults={false} fixCellOnContextMenu />);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');

        expect(trigger).not.toBeNull();

        const contextMenu = createEvent.contextMenu(trigger!, {button: 2});

        act(() => {
            fireEvent(trigger!, contextMenu);
        });

        expect(contextMenu.defaultPrevented).toBe(true);
        expect(useShiftEditorStore.getState().selection).toEqual({type: 'single', anchor: {row: 0, col: 1}});
        expect(useShiftEditorStore.getState().doc.fixedCells['2|2026-05-02']).toBe(true);
        expect(toast.success).toHaveBeenLastCalledWith('근무를 고정했어요.');

        const secondContextMenu = createEvent.contextMenu(trigger!, {button: 2});

        act(() => {
            fireEvent(trigger!, secondContextMenu);
        });

        expect(secondContextMenu.defaultPrevented).toBe(true);
        expect(useShiftEditorStore.getState().doc.fixedCells['2|2026-05-02']).toBeUndefined();
        expect(toast.success).toHaveBeenLastCalledWith('근무 고정을 해제했어요.');
    });

    it('opens the shift type dropdown on editable previous-shift cells', async () => {
        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults editableLastShifts />);
        await act(async () => undefined);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-last-shift-index="0"]');

        expect(trigger).not.toBeNull();
        act(() => {
            fireEvent.doubleClick(trigger!);
        });

        expect(await screen.findByRole('listbox', {name: '근무유형 선택'})).toBeInTheDocument();
        expect(trigger).not.toHaveClass('bg-main-4/70');
        expect(trigger!.querySelector('.make-shift-calendar__selection-bg')).toHaveClass('bg-main-4/70');
        expect(trigger!.querySelector('.make-shift-calendar__row-last-shift-badge')).toHaveClass('ring-2', 'ring-inset', 'ring-main-1');

        act(() => {
            fireEvent.click(screen.getByRole('option', {name: /^D Day$/}));
        });

        expect(useShiftEditorStore.getState().doc.rows[0]?.lastCells?.[0]).toBe('D');
        expect(screen.queryByRole('listbox', {name: '근무유형 선택'})).not.toBeInTheDocument();
    });

    it('opens the shift type dropdown on editable previous-shift cells in fixed mode', async () => {
        const user = userEvent.setup();

        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
            useShiftEditorStore.getState().setEditorMode('fixed');
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults editableLastShifts />);
        await act(async () => undefined);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-last-shift-index="0"]');

        expect(trigger).not.toBeNull();
        await act(async () => {
            await user.dblClick(trigger!);
        });

        expect(await screen.findByRole('listbox')).toBeInTheDocument();

        act(() => {
            fireEvent.click(screen.getByRole('option', {name: /^D Day$/}));
        });

        expect(useShiftEditorStore.getState().doc.rows[0]?.lastCells?.[0]).toBe('D');
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('highlights selected day cells with a background instead of a stroke', async () => {
        const user = userEvent.setup();

        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} />);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');

        expect(trigger).not.toBeNull();
        await act(async () => {
            await user.click(trigger!);
        });

        expect(trigger).not.toHaveClass('bg-main-4/70');
        expect(trigger!.closest('[data-shift-nurse-id]')?.querySelector('[data-selection-layer="true"]')).toHaveClass('bg-main-4/70');
        expect(document.querySelector('[data-day-header-index="0"]')).toHaveClass('bg-[#8D7CF6]', 'text-white');
        expect(document.querySelector('[data-day-header-index="0"]')?.className).not.toContain('shadow-[inset');
        expect(trigger!.closest('[data-shift-nurse-id]')?.querySelector('[data-selected-row-label="true"]')).toHaveClass('text-main-1');
        expect(trigger!.closest('[data-shift-nurse-id]')?.querySelector('[data-selected-row-label="true"]')).not.toHaveClass(
            'bg-main-4/70',
        );
        expect(trigger!.querySelector('.make-shift-calendar__shift-badge')).not.toHaveClass('outline-[1px]', 'outline-main-1');
        expect(trigger!.querySelector('span[aria-hidden]')).not.toBeInTheDocument();
    });

    it('highlights the selected row carry-over value with the row label color', async () => {
        const user = userEvent.setup();

        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(
            <MakeShiftCalendar
                shift={shift}
                doc={doc}
                violationMap={new Map()}
                showFaults={false}
                restCheckByShiftNurseId={{
                    2: {
                        targetDays: 10,
                        assignedDays: 1,
                        carriedDays: 2,
                        carryOverApplied: true,
                        differenceDays: -9,
                    },
                }}
            />,
        );

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');
        const carryOverValue = document.querySelector<HTMLElement>('[data-shift-nurse-id="2"] .make-shift-calendar__row-carried-value');

        expect(trigger).not.toBeNull();
        expect(carryOverValue).toHaveClass('text-red');

        await act(async () => {
            await user.click(trigger!);
        });

        expect(carryOverValue).toHaveAttribute('data-selected-row-label', 'true');
        expect(carryOverValue).toHaveClass('text-main-1');
        expect(carryOverValue).not.toHaveClass('text-red');
    });

    it('prevents editable day cells from taking native mouse focus', () => {
        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} />);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');

        expect(trigger).not.toBeNull();

        const mouseDown = createEvent.mouseDown(trigger!, {button: 0});

        fireEvent(trigger!, mouseDown);

        expect(mouseDown.defaultPrevented).toBe(true);
    });

    it.each([
        ['holiday', 'holiday'],
        ['HOLIDAY', 'holiday'],
        ['public_holiday', 'publicholiday'],
        ['substituteHoliday', 'substituteholiday'],
    ])('uses red selected date backgrounds for %s day types', async (dayType, normalizedDayType) => {
        const user = userEvent.setup();
        const holidayShift = {
            ...shift,
            days: [
                {day: 1, dayType: 'workday'},
                {day: 2, dayType: dayType as TShift['days'][number]['dayType']},
            ],
        } satisfies TShift;

        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={holidayShift} doc={doc} violationMap={new Map()} showFaults={false} />);

        const holidayCell = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');

        expect(holidayCell).not.toBeNull();
        expect(document.querySelector('[data-day-header-index="1"]')).toHaveClass('text-red');
        expect(document.querySelector('[data-day-header-index="1"]')).toHaveAttribute('data-day-type', normalizedDayType);
        expect(holidayCell).toHaveAttribute('data-day-type', normalizedDayType);
        expect(holidayCell).toHaveClass('bg-red/5');

        await act(async () => {
            await user.click(holidayCell!);
        });

        expect(document.querySelector('[data-day-header-index="1"]')).toHaveClass('bg-[#FF8491]', 'text-white');
    });

    it('uses blue for selected Saturdays', async () => {
        const user = userEvent.setup();
        const saturdayShift = {
            ...shift,
            days: [
                {day: 1, dayType: 'saturday'},
                {day: 2, dayType: 'workday'},
            ],
        } satisfies TShift;

        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={saturdayShift} doc={doc} violationMap={new Map()} showFaults={false} />);

        const saturdayCell = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');

        expect(saturdayCell).not.toBeNull();
        expect(document.querySelector('[data-day-header-index="0"]')).toHaveClass('text-blue');
        expect(document.querySelector('[data-day-header-index="0"]')).toHaveAttribute('data-day-type', 'saturday');
        expect(saturdayCell).toHaveClass('bg-blue/5');

        await act(async () => {
            await user.click(saturdayCell!);
        });

        expect(document.querySelector('[data-day-header-index="0"]')).toHaveClass('bg-[#6EA8FF]', 'text-white');
    });

    it('keeps the selected day background below violation highlights', async () => {
        const user = userEvent.setup();
        const violation: TViolation = {
            ruleId: 'llm.L3_MIN_STAFF_SHORTAGE:D:2026-05-01',
            message: 'D 근무 인원이 부족해요.',
            level: 'error',
            cells: [{row: 0, col: 0}],
            scope: 'nurse',
        };

        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map([['2,0-staffing', violation]])} showFaults />);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');

        expect(trigger).not.toBeNull();
        await act(async () => {
            await user.click(trigger!);
        });

        const rowDays = trigger!.closest('.make-shift-calendar__row-days');
        const marker = trigger!.querySelector('.make-shift-calendar__violation-marker');

        expect(rowDays?.querySelector('[data-selection-layer="true"]')).toHaveClass('z-[2]');
        expect(rowDays?.querySelector('.make-shift-calendar__violation')).toHaveClass('z-[6]');
        expect(marker).toHaveClass('top-[clamp(2px,0.18cqw,3px)]', 'right-[clamp(2px,0.18cqw,3px)]');
        expect(marker).not.toHaveClass('translate-x-1/2', '-translate-y-1/2');
        expect(marker?.className).not.toContain('shadow-[0_0_0_1px');
        expect(trigger).not.toHaveClass('bg-main-4/70');
    });

    it('draws separate violation highlights for non-contiguous affected cells', () => {
        const days = Array.from({length: 9}, (_, index) => ({day: index + 1, dayType: 'workday' as const}));
        const baseShiftNurse = shift.divisionShiftNurses[1]![0]!;
        const sparseShift: TShift = {
            ...shift,
            days,
            divisionShiftNurses: [
                [],
                [
                    {
                        ...baseShiftNurse,
                        wardShiftList: Array.from({length: 9}, () => 10),
                        wardReqShiftList: Array.from({length: 9}, () => null),
                    },
                ],
            ],
        };
        const sparseDoc: TDutyDoc = {
            ...doc,
            columns: days.map((day) => `2026-05-${String(day.day).padStart(2, '0')}`),
            rows: [{...doc.rows[0]!, cells: Array.from({length: 9}, () => 'D')}],
        };
        const violation: TViolation = {
            ruleId: '1591',
            templateCode: 'NURSE_FORBID_WEEKEND',
            message: 'Kim님은 주말이나 공휴일 근무를 할 수 없어요.',
            level: 'error',
            cells: [
                {row: 0, col: 4},
                {row: 0, col: 8},
            ],
            scope: 'nurse',
            period: {
                startDate: '2026-05-05',
                endDate: '2026-05-09',
                dates: ['2026-05-05', '2026-05-09'],
            },
        };

        render(
            <MakeShiftCalendar
                shift={sparseShift}
                doc={sparseDoc}
                violationMap={new Map([['2,4-weekend', violation]])}
                showFaults
                readonly
            />,
        );

        const highlights = Array.from(document.querySelectorAll<HTMLElement>('.make-shift-calendar__violation'));

        expect(highlights).toHaveLength(2);
        expect(highlights.map((highlight) => highlight.style.gridColumn)).toEqual(['5 / span 1', '9 / span 1']);
    });

    it('draws a weak context span behind the stronger overage span', () => {
        const days = Array.from({length: 10}, (_, index) => ({day: index + 1, dayType: 'workday' as const}));
        const baseShiftNurse = shift.divisionShiftNurses[1]![0]!;
        const longRunShift: TShift = {
            ...shift,
            days,
            divisionShiftNurses: [
                [],
                [
                    {
                        ...baseShiftNurse,
                        wardShiftList: Array.from({length: 10}, () => 10),
                        wardReqShiftList: Array.from({length: 10}, () => null),
                    },
                ],
            ],
        };
        const longRunDoc: TDutyDoc = {
            ...doc,
            columns: days.map((day) => `2026-05-${String(day.day).padStart(2, '0')}`),
            rows: [{...doc.rows[0]!, cells: Array.from({length: 10}, () => 'D')}],
        };
        const violation: TViolation = {
            ruleId: '1592',
            templateCode: 'CORE_MAX_CONTINUOUS_WORK',
            message: 'Kim님은 근무가 10일 연속이에요. 최대 5일까지 가능해요.',
            level: 'error',
            cells: Array.from({length: 5}, (_, index) => ({row: 0, col: index + 5})),
            scope: 'nurse',
            displayContext: {
                cells: Array.from({length: 10}, (_, col) => ({row: 0, col})),
            },
        };

        render(
            <MakeShiftCalendar
                shift={longRunShift}
                doc={longRunDoc}
                violationMap={new Map([['2,5-consecutive-work', violation]])}
                showFaults
                readonly
            />,
        );

        const contextHighlights = Array.from(document.querySelectorAll<HTMLElement>('.make-shift-calendar__violation-context'));
        const strongHighlights = Array.from(document.querySelectorAll<HTMLElement>('.make-shift-calendar__violation'));

        expect(contextHighlights).toHaveLength(1);
        expect(contextHighlights[0]).toHaveAttribute('data-violation-context', 'true');
        expect(contextHighlights[0]?.style.gridColumn).toBe('1 / span 10');
        expect(strongHighlights).toHaveLength(1);
        expect(strongHighlights[0]?.style.gridColumn).toBe('6 / span 5');
    });

    it('selects a range by dragging across day cells', () => {
        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} />);

        const firstCell = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');
        const secondCell = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="1"]');

        expect(firstCell).not.toBeNull();
        expect(secondCell).not.toBeNull();

        act(() => {
            fireEvent.pointerDown(firstCell!, {button: 0, pointerId: 7});
            fireEvent.pointerEnter(secondCell!, {pointerId: 7});
            fireEvent.pointerUp(document, {pointerId: 7});
        });

        expect(useShiftEditorStore.getState().selection).toEqual({
            type: 'range',
            from: {row: 0, col: 0},
            to: {row: 0, col: 1},
        });
        expect(firstCell).not.toHaveClass('bg-main-4/70');
        expect(secondCell).not.toHaveClass('bg-main-4/70');
        expect(firstCell!.closest('[data-shift-nurse-id]')?.querySelectorAll('[data-selection-layer="true"]')).toHaveLength(2);
        expect(firstCell!.closest('[data-shift-nurse-id]')?.querySelector('[data-selection-row-layer="true"]')).not.toBeInTheDocument();
        expect(document.querySelector('[data-selection-column-layer="true"]')).not.toBeInTheDocument();
        expect(document.querySelector('[data-day-header-index="0"]')).toHaveAttribute('data-selected-column', 'true');
        expect(document.querySelector('[data-day-header-index="1"]')).toHaveAttribute('data-selected-column', 'true');
        expect(firstCell!.closest('[data-shift-nurse-id]')?.querySelector('[data-selected-row-label="true"]')).toBeInTheDocument();
    });

    it('draws same-cell-size row and column highlights when a make calendar cell is clicked', async () => {
        const user = userEvent.setup();
        const secondRow = {
            ...shift.divisionShiftNurses[1]![0]!,
            shiftNurse: {
                ...shift.divisionShiftNurses[1]![0]!.shiftNurse,
                shiftNurseId: 3,
                nurseId: 101,
                name: 'Lee',
            },
            wardShiftList: [10, null],
            wardReqShiftList: [null, null],
        };
        const twoRowShift: TShift = {
            ...shift,
            divisionShiftNurses: [[], [shift.divisionShiftNurses[1]![0]!, secondRow]],
        };
        const twoRowDoc: TDutyDoc = {
            ...doc,
            rows: [
                doc.rows[0]!,
                {
                    workerId: '3',
                    lastCells: [null, null, null, null],
                    cells: ['D', null],
                },
            ],
            workerMeta: {
                ...doc.workerMeta,
                '3': {name: 'Lee', nurseId: 101},
            },
        };

        act(() => {
            useShiftEditorStore.getState().setDoc(twoRowDoc);
        });

        render(<MakeShiftCalendar shift={twoRowShift} doc={twoRowDoc} violationMap={new Map()} showFaults={false} />);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');

        expect(trigger).not.toBeNull();
        await act(async () => {
            await user.click(trigger!);
        });

        const selectedRow = trigger!.closest('[data-shift-nurse-id]');
        const columnLayers = Array.from(document.querySelectorAll<HTMLElement>('[data-selection-column-layer="true"]'));

        expect(selectedRow?.querySelector('[data-selection-row-layer="true"]')).toHaveStyle({gridColumn: '1 / span 2'});
        expect(columnLayers).toHaveLength(2);
        expect(columnLayers.map((layer) => layer.style.gridColumn)).toEqual(['1', '1']);
        expect(selectedRow?.querySelector('[data-selection-layer="true"]')).toHaveClass('bg-main-4/70');
        expect(document.querySelector('[data-day-header-index="0"]')).toHaveAttribute('data-selected-column', 'true');
    });

    it('draws row and column highlights for readonly make calendars without editing selection', async () => {
        const user = userEvent.setup();

        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} readonly />);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');

        expect(trigger).not.toBeNull();
        await act(async () => {
            await user.click(trigger!);
        });

        expect(useShiftEditorStore.getState().selection).toBeNull();
        expect(trigger!.closest('[data-shift-nurse-id]')?.querySelector('[data-selection-row-layer="true"]')).toBeInTheDocument();
        expect(trigger!.closest('[data-shift-nurse-id]')?.querySelector('[data-selection-column-layer="true"]')).toBeInTheDocument();
        expect(trigger!.closest('[data-shift-nurse-id]')?.querySelector('[data-selected-row-label="true"]')).toHaveClass('text-main-1');
    });

    it('clears the selected cell when clicking outside duty cells', async () => {
        const user = userEvent.setup();

        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
            useShiftEditorStore.getState().setSelection({type: 'single', anchor: {row: 0, col: 0}});
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} />);

        expect(useShiftEditorStore.getState().selection).toEqual({type: 'single', anchor: {row: 0, col: 0}});

        await act(async () => {
            await user.click(document.body);
        });

        expect(useShiftEditorStore.getState().selection).toBeNull();
    });

    it('keeps the selected cell when clicking a selection-preserving toolbar area', async () => {
        const toolbar = document.createElement('button');

        toolbar.type = 'button';
        toolbar.dataset.preserveDutySelection = 'true';
        document.body.append(toolbar);

        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
            useShiftEditorStore.getState().setSelection({type: 'single', anchor: {row: 0, col: 0}});
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} />);

        expect(useShiftEditorStore.getState().selection).toEqual({type: 'single', anchor: {row: 0, col: 0}});

        act(() => {
            fireEvent.pointerDown(toolbar);
        });

        expect(useShiftEditorStore.getState().selection).toEqual({type: 'single', anchor: {row: 0, col: 0}});
    });

    it('does not open the shift type dropdown when the calendar is readonly', async () => {
        act(() => {
            useShiftEditorStore.getState().setDoc(doc);
        });

        render(<MakeShiftCalendar shift={shift} doc={doc} violationMap={new Map()} showFaults={false} readonly />);

        const trigger = document.querySelector<HTMLButtonElement>('[data-shift-nurse-id="2"] [data-day-index="0"]');

        expect(trigger).not.toBeNull();
        act(() => {
            fireEvent.doubleClick(trigger!);
        });

        expect(screen.queryByRole('listbox', {name: '근무유형 선택'})).not.toBeInTheDocument();
    });
});
