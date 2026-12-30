import type {TAnnualLeaveDay} from '@dutying/api/ward';
import {cn} from '@dutying/utils/style';
import {type DraggableProvided, type DropResult, DragDropContext, Draggable, Droppable} from '@hello-pangea/dnd';
import {ChevronDown, Pin} from 'lucide-react';
import {
    type CSSProperties,
    type MouseEvent as ReactMouseEvent,
    type PointerEvent as ReactPointerEvent,
    type ReactNode,
    useCallback,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
} from 'react';
import {createPortal} from 'react-dom';
import toast from 'react-hot-toast';
import {Link} from 'react-router';
import {type TShift, type TWardShiftType} from '@/entities';
import ShiftBadge from '@/entities/shift/ui/shift-badge';
import type {TAnnualLeaveScheduleColumns} from '@/features/annual-leave/schedule-columns';
import {
    type TCellPos,
    type TCellValue,
    type TDutyDoc,
    type TViolation,
    useShiftEditorCommands,
    useShiftEditorStore,
} from '@/features/shift-editor/model';
import {getDutyCellLockKey, isDutyCellPositionInBounds, isConfirmedPreviousCell} from '@/features/shift-editor/model/duty-doc-cells';
import {formatKnownScheduleValidationMessage} from '@/features/shift-editor/model/schedule-violations/format-validation-message';
import {normalizeSelection} from '@/features/shift-editor/model/selection';
import i18n from '@/i18n';
import type {TRestCheckSummary} from '@/pages/make-shift/model/rest-target-days';
import {PersonIcon, SixDotsIcon} from '@/shared/assets/svg';
import ROUTE from '@/shared/constant/path';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';
import {getLocaleForLanguage} from '@/shared/i18n/locale';
import {getDivisionDisplayLabel} from '@/shared/lib/division-label';
import {getShiftCodeTextSize} from '@/shared/lib/shift-code-text-size';
import {CalendarNurseName} from './calendar-nurse-name';
import {formatNurseDisplayName} from './format-nurse-display-name';

type TViolationMap = Map<string, TViolation>;

type TMakeShiftCalendarProps = {
    annualLeaveColumns?: TAnnualLeaveScheduleColumns;
    showRestCheck?: boolean;
    linkShiftTypeSettings?: boolean;
    annualLeaveDays?: TAnnualLeaveDay[];
    shift: TShift;
    doc: TDutyDoc;
    violationMap: TViolationMap;
    teamViolations?: TViolation[];
    showFaults: boolean;
    /**
     * default: 이름·전달·일자·우측 행 합계·하단 일자별 통계.
     * simplified: 이름·일자만 (전달 근무·합계·통계 제외) — 신청 근무 단계 등.
     */
    variant?: 'default' | 'simplified';
    /**
     * 클릭 후 부가 동작(예: 부모의 editor 영역에 focus 주기) — 선택 저장은 캘린더 내부에서 처리하므로 별도 호출 불필요.
     */
    onCellClick?: (rowIndex: number, colIndex: number) => void;
    tutorialCellId?: string;
    /**
     * true면 클릭으로 셀 선택을 갱신하지 않는다 (편집 불가).
     */
    readonly?: boolean;
    /**
     * true면 캘린더를 이미지처럼 표시한다. 포인터·키보드로 선택하거나 편집할 수 없다.
     */
    staticPreview?: boolean;
    /** true면 정적 미리보기에서도 셀 클릭 콜백만 허용한다. 선택·편집은 여전히 막는다. */
    interactivePreview?: boolean;
    /**
     * true이면 기본 (0,0) 셀 선택을 한 번 지워 /duty 등에서 초기 포커스 링을 숨긴다.
     */
    disableInitialSelection?: boolean;
    /**
     * true면 "전달 근무" 4칸도 일반 캘린더 셀처럼 선택/입력할 수 있다.
     */
    editableLastShifts?: boolean;
    /**
     * true면 캘린더 위에 자동 채우기 진행 shimmer를 표시한다.
     */
    isShimmering?: boolean;
    /**
     * true면 날짜 셀의 근무유형 칩 왼쪽 상단에 고정/신청 상태 핀을 표시한다.
     */
    showCellStatusPins?: boolean;
    /** true인 셀은 신청 대기·거절 상태로, 실제 근무 색보다 옅게 표시한다. */
    dimmedRequestCells?: Record<string, true>;
    /**
     * true면 날짜 셀에서 우클릭으로 해당 셀을 고정 근무로 표시한다.
     */
    fixCellOnContextMenu?: boolean;
    cellAttention?: TCellAttention | null;
    focusedCell?: TCellPos | null;
    restCheckByShiftNurseId?: Record<number, TRestCheckSummary>;
    /** AI 자동채우기 확인 모달에서 고정된 셀만 선명하게 표시한다. */
    fixedCellPreview?: boolean;
    /** true면 미리보기 셀 배지의 기본 회색 테두리를 제거한다. */
    borderlessPreview?: boolean;
    restPolicyControl?: ReactNode;
    canReorderRows?: boolean;
    rowReorderDisabled?: boolean;
    onRowDragEnd?: (result: DropResult) => void;
    showDivisionHeaders?: boolean;
    /** 각 그룹 아래에 기본적으로 접힌 일자별 근무 통계를 표시한다. */
    showDivisionStatistics?: boolean;
    divisionLabelByNum?: ReadonlyMap<number, string | null | undefined>;
    rowNameClassName?: string;
    rowGapClassName?: string;
    /** 이름 열 너비. simplified 화면처럼 여유가 있는 경우 comfortable을 사용한다. */
    nameColumnDensity?: 'compact' | 'comfortable';
    /** 이름을 미리 줄일 글자 수. null이면 실제 열 너비에 맞춰 CSS로만 말줄임한다. */
    nurseNameMaxChars?: number | null;
    /** true면 이름·전달 근무·날짜·근무별 합계 헤더를 세로 스크롤 중 화면 상단에 고정한다. */
    stickyHeader?: boolean;
};
type TCellAttention = {target: 'fixed' | 'request'; nonce: number};

/**
 * 근무 만들기·/duty 공용 일자 캘린더. 스케일(transform)·내부 가로 스크롤 없음, 레이아웃은 `cqw`+`@container`.
 * 열: 이름 / 전달 / N일 / 우측 D·E·N·O·WO 합계.
 */
const VIOLATION_TONE: Record<TViolation['level'], {border: string; surface: string; rail: string; markerBg: string; markerText: string}> = {
    error: {
        border: 'rgba(217,45,32,0.74)',
        surface: 'rgba(217,45,32,0.07)',
        rail: 'rgba(217,45,32,0.88)',
        markerBg: '#D92D20',
        markerText: '#FFFFFF',
    },
    warning: {
        border: 'rgba(245,158,11,0.32)',
        surface: 'transparent',
        rail: 'rgba(245,158,11,0.62)',
        markerBg: 'rgba(245,158,11,0.76)',
        markerText: '#FFFFFF',
    },
};
const VIOLATION_CONTEXT_TONE: Record<TViolation['level'], {surface: string; activeSurface: string; rail: string}> = {
    error: {
        surface: 'rgba(217,45,32,0.035)',
        activeSurface: 'rgba(217,45,32,0.08)',
        rail: 'rgba(217,45,32,0.22)',
    },
    warning: {
        surface: 'rgba(245,158,11,0.045)',
        activeSurface: 'rgba(245,158,11,0.09)',
        rail: 'rgba(245,158,11,0.22)',
    },
};
const VIOLATION_LEVEL_PRIORITY: Record<TViolation['level'], number> = {error: 2, warning: 1};
const DRAG_HANDLE_COL = '24px';
const COMPACT_NAME_COL = 'clamp(84px,5.4cqw,96px)';
const COMFORTABLE_NAME_COL = 'clamp(112px,8cqw,132px)';
const CARRY_COL = 'clamp(22px,1.55cqw,28px)';
const REST_CHECK_COL = 'clamp(20px,1.35cqw,24px)';
const LAST_COL = 'clamp(58px,4.05cqw,76px)';
/**
 * 행의 좌측(카드 안에 들어가는) 그리드.
 * 사진처럼 division 카드는 이 좌측만 감싸고, 우측 합계(row-summary-counts)는
 * 카드 밖에 별도로 배치된다.
 */
const getLeftGridTemplateColumns = (nameColumnWidth: string, showCarryColumn: boolean, showDragHandleColumn: boolean) =>
    `${showDragHandleColumn ? `${DRAG_HANDLE_COL} ` : ''}${nameColumnWidth} ${showCarryColumn ? `${CARRY_COL} ` : ''}${LAST_COL} minmax(0,1fr)`;
/** 전달·통계 열 없이 이름 + 일자만 */
const getLeftGridTemplateColumnsSimplified = (nameColumnWidth: string, showDragHandleColumn: boolean) =>
    `${showDragHandleColumn ? `${DRAG_HANDLE_COL} ` : ''}${nameColumnWidth} minmax(0,1fr)`;
const ROW_GAP_X = 'clamp(1px,0.18cqw,4px)';
/**
 * division card ↔ division-summary 사이 간격.
 * 너무 좁으면 카드·합계가 붙어 보이므로 최소 여백을 둔다. (헤더·body 행·daily-summary에서 동일 값으로 정렬 유지.)
 */
const DIVISION_TO_SUMMARY_GAP = 'clamp(8px,0.65cqw,14px)';
/**
 * 우측 합계 영역(type-summary-header / row-summary / daily-summary__spacer)의 좌우 패딩.
 * 합계 열 내부는 좁게 두고, 카드와의 간격은 DIVISION_TO_SUMMARY_GAP으로 맞춘다.
 */
const SUMMARY_PADDING_X = 'clamp(0px,0.1cqw,2px)';
/**
 * type-summary-header(헤더 우측 D/E/N/O/WO 라벨) ·
 * row-summary(각 행의 합계 숫자) ·
 * daily-summary__spacer(footer spacer) 세 곳에 동시에 사용된다.
 * 사진처럼 컬럼들이 가깝게 붙도록 작은 값으로 둔다.
 */
const SUMMARY_GAP = 'clamp(2px,0.22cqw,6px)';
/**
 * 우측 합계 셀(D/E/N/O/WO 칸)의 크기.
 * - 기존: 정사각형 22px → 한~두 자리 숫자 표시에 비해 폭이 과도하게 큼.
 * - 변경: 높이는 유지(행 높이 정렬), 폭만 좁혀서 summary 컬럼 전체 폭을 줄인다.
 *   "19" 같은 2자리 숫자도 들어가야 하므로 너무 좁히면 안 됨 → clamp 하한 14px.
 *
 * type-summary-header / row-summary / daily-summary__spacer 셋 모두 동일 값을 사용해야 컬럼이 어긋나지 않는다.
 */
const SUMMARY_CELL_HEIGHT = 'h-[clamp(16px,1.4cqw,22px)]';
const SUMMARY_CELL_WIDTH = 'w-full';
const SUMMARY_CELL_SIZE = 'clamp(14px,1.05cqw,18px)';
const THREE_CHARACTER_SUMMARY_CELL_SIZE = 'clamp(28px,2.2cqw,36px)';
const getSummaryCellSize = (type: Pick<TWardShiftType, 'shortName'>) =>
    Array.from(type.shortName).length === 3 ? THREE_CHARACTER_SUMMARY_CELL_SIZE : SUMMARY_CELL_SIZE;
const ANNUAL_LEAVE_COL = 'clamp(20px,1.35cqw,24px)';
const getSummaryGridTemplateColumns = (types: TWardShiftType[], showRestCheckColumn: boolean, annualLeaveColumnCount = 0) =>
    [
        types.some((type) => Array.from(type.shortName).length === 3)
            ? types.map((type) => `minmax(${getSummaryCellSize(type)}, 1fr)`).join(' ')
            : types.length > 0
              ? `repeat(${types.length}, minmax(${SUMMARY_CELL_SIZE}, 1fr))`
              : null,
        showRestCheckColumn ? REST_CHECK_COL : null,
        ...Array.from({length: annualLeaveColumnCount}, () => ANNUAL_LEAVE_COL),
    ]
        .filter(Boolean)
        .join(' ');
/**
 * 합계 영역은 헤더·본문·하단에서 각각 flex item으로 렌더링되므로
 * 콘텐츠의 intrinsic width에 맡기면 좁은 화면에서 소수점 반올림 차이가 생길 수 있다.
 * 동일한 최소 track + gap + padding을 하나의 폭으로 공유해 좌측 날짜 그리드의 끝을 고정한다.
 */
const getSummaryGridWidth = (types: TWardShiftType[], showRestCheckColumn: boolean, annualLeaveColumnCount = 0) => {
    const columnCount = types.length + (showRestCheckColumn ? 1 : 0) + annualLeaveColumnCount;
    const terms = [
        ...types.map(getSummaryCellSize),
        ...(showRestCheckColumn ? [REST_CHECK_COL] : []),
        ...Array.from({length: annualLeaveColumnCount}, () => ANNUAL_LEAVE_COL),
        ...Array.from({length: Math.max(0, columnCount - 1)}, () => SUMMARY_GAP),
        SUMMARY_PADDING_X,
        SUMMARY_PADDING_X,
    ];

    return terms.length > 0 ? `calc(${terms.join(' + ')})` : '0px';
};
/** 우측 row-summary 행 · footer daily-summary 행 공통 높이 */
const ROW_SUMMARY_HEIGHT = 'h-[clamp(28px,2.4cqw,40px)]';
/** row-summary 우측 합계 숫자 · daily-summary 일자별 셀 — 동일 글자 크기·색 */
const SUMMARY_COUNT_TEXT_CLASS = 'font-poppins text-[clamp(12px,1.02cqw,18px)] leading-none text-center text-gray-4 tabular-nums';
/**
 * 일자 셀 내부 좌우 패딩.
 * - 최소값을 둬서 사이드바 등으로 컨테이너만 좁아졌을 때도 셀·배지 사이에 숨통이 남게 한다.
 * - 배지는 래퍼(SHIFT_BADGE_CELL_WRAP)로 가용 폭을 넘지 않게 하고, 내부는 ShiftBadge에 size-full.
 */
const DAY_CELL_PADDING_X = 'clamp(1px,0.18cqw,3px)';
const getDayGridTemplateColumns = (dayCount: number) => `repeat(${dayCount}, minmax(0, 1fr))`;
const getShimmerInsetLeft = (nameColumnWidth: string, isSimplified: boolean, showCarryColumn: boolean, showDragHandleColumn: boolean) =>
    isSimplified
        ? `calc(${DIVISION_PADDING_X}${showDragHandleColumn ? ` + ${DRAG_HANDLE_COL} + ${ROW_GAP_X}` : ''} + ${nameColumnWidth} + ${ROW_GAP_X})`
        : `calc(${DIVISION_PADDING_X}${showDragHandleColumn ? ` + ${DRAG_HANDLE_COL} + ${ROW_GAP_X}` : ''} + ${nameColumnWidth} + ${ROW_GAP_X}${showCarryColumn ? ` + ${CARRY_COL} + ${ROW_GAP_X}` : ''} + ${LAST_COL} + ${ROW_GAP_X})`;

function formatSignedDays(value: number | undefined) {
    if (value === undefined) return '-';

    return value > 0 ? `+${value}` : String(value);
}

const LAST_SHIFTS_GAP = 'clamp(1px,0.12cqw,2px)';
const DUTY_CELL_SELECTOR = '[data-duty-cell="true"]';
const SELECTED_CELL_BACKGROUND_CLASS = 'bg-main-4/70';
const ABSOLUTE_SELECTION_BACKGROUND_LAYER_CLASS = cn(
    'make-shift-calendar__selection-bg pointer-events-none absolute inset-0 z-0',
    SELECTED_CELL_BACKGROUND_CLASS,
);
const GRID_SELECTION_BACKGROUND_LAYER_CLASS = cn(
    'make-shift-calendar__selection-bg pointer-events-none z-[2]',
    SELECTED_CELL_BACKGROUND_CLASS,
);
const GRID_SELECTION_CROSSHAIR_LAYER_CLASS = 'make-shift-calendar__selection-crosshair pointer-events-none z-[1] bg-main-light';
const SELECTED_DAY_HEADER_BASE_CLASS = 'text-white font-semibold';
const SELECTED_DAY_HEADER_PURPLE_CLASS = cn(SELECTED_DAY_HEADER_BASE_CLASS, 'bg-[#8D7CF6]');
const SELECTED_DAY_HEADER_RED_CLASS = cn(SELECTED_DAY_HEADER_BASE_CLASS, 'bg-[#FF8491]');
const SELECTED_DAY_HEADER_BLUE_CLASS = cn(SELECTED_DAY_HEADER_BASE_CLASS, 'bg-[#6EA8FF]');
const SELECTED_ROW_LABEL_CLASS = 'text-main-1 font-semibold';
const SELECTED_LAST_SHIFT_BADGE_CLASS = 'ring-2 ring-inset ring-main-1';
/** 위반 박스 — 네 면 동일 여백 (좌우와 같은 규칙으로 상하도 맞춤) */
const VIOLATION_INSET = 'clamp(1px,0.1cqw,2px)';
/**
 * division-card 행 래퍼·헤더·푸터 좌측에 쓰는 미세 인셋.
 * 일자 열은 카드 우측까지 칠해지므로 수평은 좌측만 인셋(paddingRight 0).
 * Y: 카드·division-summary 첫·끝에만 넣어 상하 숨통 — 행 안에서는 items-stretch로 주말 배경이 행 높이를 꽉 채움.
 */
const DIVISION_PADDING_X = 'clamp(2px,0.2cqw,4px)';
const DIVISION_PADDING_Y = '0px';
/**
 * 셀 안의 색상 배지(D/E/N/O 등) 크기.
 *
 * ⚠️ 불변 규칙: 색상 shift-badge는 어떤 viewport에서도 **정사각형**이어야 한다.
 *   - `size-` 단축을 쓰는 경우(예: SHIFT_BADGE_SUMMARY_ROW, SHIFT_BADGE_SMALL_BASE)는 width=height가 한 클래스에 묶인다.
 *   - 일자 셀은 SHIFT_BADGE_CELL_WRAP(aspect-square) + 자식 !w/h-full 로 정사각형을 만든다.
 *     기본 22~26px을 유지하되 실제 셀 안쪽 폭과 위반 표시의 세로 여백으로만 제한한다.
 *   - 부모가 `flex`인 경우 기본 shrink 때문에 배지가 찌그러질 수 있으므로 SMALL/라벨 계열에는 `shrink-0`을 둔다.
 *   - summary 텍스트 셀(SUMMARY_CELL_*)과 혼동하지 않도록 주의 — 그쪽은 폭만 좁힌 직사각형.
 *
 * 사용처 / 크기 분리:
 *   - SHIFT_BADGE_CELL_WRAP / SHIFT_BADGE_CELL_BADGE: division-card 일자 셀.
 *     안쪽 surface만 크기 컨테이너로 사용해 글자가 실제 배지에 맞춰지고 상태 핀은 달력 기준을 유지한다.
 *   - SHIFT_BADGE_SMALL_BASE: division-card 전달 근무 4칸 — LAST_COL 안에 들어가도록 size 상한 유지, 글자는 leading-none·큰 text.
 *   - SHIFT_BADGE_SUMMARY_ROW: daily-summary__label-badge(D/E/N pill) 전용.
 */
/** footer daily-summary D/E/N pill — row-summary 숫자 셀(SUMMARY_CELL_*)과 동일 스케일, 행 안에서 중앙 정렬 */
const SHIFT_BADGE_SUMMARY_ROW =
    'shrink-0 size-[clamp(16px,1.4cqw,22px)] text-[clamp(10px,0.82cqw,14px)] leading-none rounded-[clamp(3px,0.35cqw,6px)]';
const SHIFT_BADGE_CELL_MAX_SIZE = 'clamp(22px,1.45vw,26px)';
const THREE_CHARACTER_CELL_MAX_SIZE = 'clamp(24px,2cqw,34px)';
/** 위반 테두리·안쪽 그림자와 활성 배지의 1.04배 확대까지 들어갈 여백. */
const SHIFT_BADGE_CELL_VIOLATION_MAX_SIZE = `min(${SHIFT_BADGE_CELL_MAX_SIZE}, calc(clamp(28px,2.4cqw,40px) - ${VIOLATION_INSET} - ${VIOLATION_INSET} - 6px))`;
const THREE_CHARACTER_CELL_VIOLATION_MAX_SIZE = `min(${THREE_CHARACTER_CELL_MAX_SIZE}, calc(clamp(28px,2.4cqw,40px) - ${VIOLATION_INSET} - ${VIOLATION_INSET} - 6px))`;
/** 일자 그리드 셀 래퍼: 한 변 = min(셀 안쪽 폭, 기존 화면 기준 크기, 필요한 세로 여백). */
/** violation 오버레이(z-[5]~[8])보다 위 — 배지 배경색이 위반 하이라이트에 가리지 않도록 */
const SHIFT_BADGE_CELL_WRAP =
    'make-shift-calendar__shift-badge-wrap relative z-[20] flex aspect-square w-full min-w-0 shrink-0 items-center justify-center';
const SHIFT_BADGE_CELL_BADGE =
    'make-shift-calendar__shift-badge relative z-[20] !h-full !w-full min-h-0 min-w-0 rounded-[.375rem] text-[min(clamp(12px,0.82vw,18px),70cqw)] leading-none';
const SHIFT_BADGE_STATUS_PIN_BASE =
    'make-shift-calendar__cell-status-pin pointer-events-none absolute z-[32] flex items-center justify-center';
const SHIFT_BADGE_STATUS_PIN_ICON = 'size-[clamp(8px,0.62cqw,11px)]';
const STATUS_PIN_FILTER = 'drop-shadow(0 0 1px rgba(255,255,255,0.95)) drop-shadow(0 1px 1px rgba(15,23,42,0.32))';
/**
 * 전달 근무 컬럼(LAST_COL)에 4개가 동시에 들어가는 좁은 영역용 배지.
 * 큰 화면에서도 LAST_COL을 넘지 않도록 max를 17px로 제한.
 * `shrink-0`로 정사각형 불변 유지(폭 부족 시 overflow-hidden 컨테이너에서 잘리는 편이 낫다).
 */
const SHIFT_BADGE_SMALL_BASE =
    'shrink-0 size-[clamp(13px,0.95cqw,17px)] text-[clamp(9px,0.72cqw,13px)] leading-none rounded-[clamp(3px,0.35cqw,6px)]';
/**
 * footer daily-summary 행 높이 — 배지·숫자 셀(SUMMARY_CELL_HEIGHT)에 맞춤.
 * row-summary 본문 행(28–40px)과 달리 footer는 콤팩트하게 두고,
 * D/E/N 행 사이 세로 간격만 SUMMARY_GAP(우측 합계 열 가로 gap)으로 맞춘다.
 */
const DAILY_SUMMARY_ROW_HEIGHT = SUMMARY_CELL_HEIGHT;
const LEGACY_TITLE_MIN_OFF_AFTER_NIGHT = '\uC57C\uAC04 \uD6C4 \uD734\uBB34 \uBD80\uC871';
const LEGACY_TITLE_MIN_STAFF_SHORTAGE = '\uD544\uC694 \uC778\uC6D0 \uBD80\uC871';
const LEGACY_HOLIDAY_DAY_TYPES = new Set(['\uACF5\uD734\uC77C', '\uB300\uCCB4\uACF5\uD734\uC77C', '\uD734\uC77C']);
const LEGACY_TITLE_KEY_BY_TITLE = new Map([
    [LEGACY_TITLE_MIN_OFF_AFTER_NIGHT, 'feature.shiftEditor.validation.title.minOffAfterNight'],
    [LEGACY_TITLE_MIN_STAFF_SHORTAGE, 'feature.shiftEditor.validation.title.minStaffShortage'],
]);
const KOREAN_NURSE_SUBJECT_PATTERN = /^.+?\uB2D8\uC740\s+/;
const LEGACY_OFF_AFTER_NIGHT_PATTERN =
    /^\uC57C\uAC04 \uD6C4 \uD734\uBB34\uAC00 (\d+)\uC77C\uC774\uC5D0\uC694\.?\s*(\d+)\uC77C \uD544\uC694\uD574\uC694\.?$/;
const KOREAN_DAY_CONTEXT_PATTERN = /(?:\d{1,2}\uC77C|\d{1,2}\/\d{1,2})/;
const MIN_NIGHT_INTERVAL_TEMPLATE_PATTERN = /MIN_(?:NIGHT|N)_INTERVAL/i;
const MIN_NIGHT_INTERVAL_RULE_PATTERN = /minNightInterval|MIN_(?:NIGHT|N)_INTERVAL/i;
const MIN_NIGHT_INTERVAL_MESSAGE_PATTERNS = [
    /N\s*\uADFC\uBB34\s*\uAC04\uACA9/,
    /N\s*\uADFC\uBB34\s*\uC0AC\uC774/,
    /\uB098\uC774\uD2B8\s*\uAC04\uACA9/,
    /between\s+N\s+shifts/i,
    /N\s*\u52E4\u52D9.*\u9593\u9694/,
    /\u591C\u52E4.*\u9593\u9694/,
];
const MIN_NIGHT_INTERVAL_EXPECTED_PATTERNS = [
    /(?:\uCD5C\uC18C\s*)?(\d+)\s*\uC77C(?:\s*\uC774\uC0C1)?/,
    /at\s+least\s+(\d+)/i,
    /(\d+)\s*day/i,
    /\u6700\u4F4E\s*(\d+)\s*\u65E5/,
    /(\d+)\s*\u65E5/,
];

function getDivisionHeaderLabel(
    rows: TShift['divisionShiftNurses'][number],
    divisionNum: number,
    t: ReturnType<typeof useTypedTranslation>['t'],
    divisionLabelByNum?: ReadonlyMap<number, string | null | undefined>,
) {
    const mappedName = divisionLabelByNum?.get(divisionNum)?.trim() ?? '';

    return getDivisionDisplayLabel(divisionNum, mappedName.length > 0 ? mappedName : rows[0]?.shiftNurse.divisionName, t);
}

const VIOLATION_POPOVER_WIDTH = 360;
const VIOLATION_POPOVER_VIEWPORT_PADDING = 8;
const VIOLATION_POPOVER_MAX_ESTIMATED_HEIGHT = 360;
const VIOLATION_POPOVER_HOVER_DELAY_MS = 450;

type TViolationPopover = {
    title: string;
    violations: TViolation[];
    left: number;
    top: number;
    width: number;
    arrowLeft: number;
    placement: 'top' | 'bottom';
};

type TShiftTypeDropdownPosition = {
    left: number;
    top?: number;
    bottom?: number;
    width: number;
    placement: 'top' | 'bottom';
};
type TSelectionRect = {top: number; left: number; bottom: number; right: number};

function isSingleCellSelectionRect(rect: TSelectionRect | null): rect is TSelectionRect {
    return rect !== null && rect.top === rect.bottom && rect.left === rect.right;
}

type TShiftTypeDropdownState = {
    target: HTMLElement;
    rowIndex: number;
    colIndex: number;
    currentValue: TCellValue;
    position: TShiftTypeDropdownPosition;
};
type TShiftTypeDropdownActionState = {
    canEditValue: boolean;
    isFixed: boolean;
    isRequested: boolean;
    showFixedAction: boolean;
    showClearAction: boolean;
};

type TViolationReasonPopoverProps = {
    popover: TViolationPopover | null;
    activeViolationKey: string | null;
    onActiveViolationChange: (violationKey: string | null) => void;
    onClose: () => void;
};

function getCellColSpans(cells: TCellPos[], rowIndex: number): {startCol: number; span: number}[] {
    if (cells.length === 0) return [];

    const cols = [...new Set(cells.filter((cell) => cell.row === rowIndex).map((cell) => cell.col))].sort((a, b) => a - b);

    if (cols.length === 0) return [];

    const spans: {startCol: number; span: number}[] = [];

    let startCol = cols[0]!;
    let endCol = cols[0]!;

    for (const col of cols.slice(1)) {
        if (col === endCol + 1) {
            endCol = col;

            continue;
        }

        spans.push({startCol, span: endCol - startCol + 1});
        startCol = col;
        endCol = col;
    }

    spans.push({startCol, span: endCol - startCol + 1});

    return spans;
}

function getViolationColSpans(violation: TViolation, rowIndex: number): {startCol: number; span: number}[] {
    return getCellColSpans(violation.cells, rowIndex);
}

function getViolationDisplayContextColSpans(violation: TViolation, rowIndex: number): {startCol: number; span: number}[] {
    return getCellColSpans(violation.displayContext?.cells ?? [], rowIndex);
}

function sortViolationsForDisplay(violations: TViolation[]): TViolation[] {
    return [...violations].sort((a, b) => {
        const priority = VIOLATION_LEVEL_PRIORITY[b.level] - VIOLATION_LEVEL_PRIORITY[a.level];

        if (priority !== 0) return priority;

        return a.message.localeCompare(b.message, getLocaleForLanguage(i18n.resolvedLanguage ?? i18n.language));
    });
}

function getPrimaryViolationLevel(violations: TViolation[]): TViolation['level'] | null {
    return sortViolationsForDisplay(getUniqueViolationsForDisplay(violations))[0]?.level ?? null;
}

function normalizeViolationTitle(title: string): string {
    const titleKey = LEGACY_TITLE_KEY_BY_TITLE.get(title);

    return titleKey ? i18n.t(titleKey) : title;
}

function isMinNightIntervalViolation(violation: TViolation, message: string): boolean {
    if (MIN_NIGHT_INTERVAL_RULE_PATTERN.test(violation.ruleId)) return true;

    if (violation.templateCode && MIN_NIGHT_INTERVAL_TEMPLATE_PATTERN.test(violation.templateCode)) return true;

    return MIN_NIGHT_INTERVAL_MESSAGE_PATTERNS.some((pattern) => pattern.test(message));
}

function getMinNightIntervalExpectedDays(message: string): string | null {
    for (const pattern of MIN_NIGHT_INTERVAL_EXPECTED_PATTERNS) {
        const match = message.match(pattern);

        if (match?.[1]) return match[1];
    }

    return null;
}

function formatMinNightIntervalSentence(violation: TViolation, message: string): string | null {
    if (!isMinNightIntervalViolation(violation, message)) return null;

    const expectedDays = getMinNightIntervalExpectedDays(message);
    const expectedDayCount = expectedDays ? Number(expectedDays) : null;

    return expectedDayCount !== null && Number.isFinite(expectedDayCount)
        ? i18n.t('feature.shiftEditor.validation.legacy.minNightInterval', {count: expectedDayCount})
        : i18n.t('feature.shiftEditor.validation.legacy.minNightIntervalFallback');
}

function getViolationProblemSentence(violation: TViolation): string {
    const [rawTitle, ...detailParts] = violation.message.split(': ');
    const fallback = normalizeViolationTitle(rawTitle.trim() || violation.message.trim());
    const detail = detailParts.join(': ').trim();
    const source = detail || fallback || violation.message.trim();
    const localizedKnownMessage = formatKnownScheduleValidationMessage(source);

    if (localizedKnownMessage) return localizedKnownMessage;

    const withoutName = source.replace(KOREAN_NURSE_SUBJECT_PATTERN, '');
    const offAfterNightMatch = withoutName.match(LEGACY_OFF_AFTER_NIGHT_PATTERN);

    if (offAfterNightMatch) {
        const [, actualOffDays, requiredOffDays] = offAfterNightMatch;

        return i18n.t('feature.shiftEditor.validation.l2MinOffAfterNight', {
            actual: actualOffDays,
            expected: requiredOffDays,
        });
    }

    const minNightIntervalSentence = formatMinNightIntervalSentence(violation, withoutName);

    if (minNightIntervalSentence) return minNightIntervalSentence;

    return withoutName;
}

function getViolationDisplayKey(violation: TViolation): string {
    const problemSentence = getViolationProblemSentence(violation).replace(/\s+/g, ' ').trim();

    return `${violation.level}:${problemSentence}`;
}

function getViolationInstanceKey(violation: TViolation): string {
    const cellKey = violation.cells
        .map((cell) => `${cell.row}:${cell.col}`)
        .sort()
        .join(',');
    const periodKey = [violation.period?.startDate ?? '', violation.period?.endDate ?? '', ...(violation.period?.dates ?? [])]
        .filter(Boolean)
        .sort()
        .join(',');
    const affectedCellKey = (violation.affectedCells ?? [])
        .map((cell) => cell.cellKey ?? `${cell.shiftNurseId ?? ''}:${cell.date}:${cell.shiftCode ?? ''}:${cell.wardShiftTypeId ?? ''}`)
        .sort()
        .join(',');
    const contextCellKey = (violation.displayContext?.cells ?? [])
        .map((cell) => `${cell.row}:${cell.col}`)
        .sort()
        .join(',');
    const contextPeriodKey = [
        violation.displayContext?.period?.startDate ?? '',
        violation.displayContext?.period?.endDate ?? '',
        ...(violation.displayContext?.period?.dates ?? []),
    ]
        .filter(Boolean)
        .sort()
        .join(',');
    const contextAffectedCellKey = (violation.displayContext?.affectedCells ?? [])
        .map((cell) => cell.cellKey ?? `${cell.shiftNurseId ?? ''}:${cell.date}:${cell.shiftCode ?? ''}:${cell.wardShiftTypeId ?? ''}`)
        .sort()
        .join(',');

    return [
        getViolationDisplayKey(violation),
        violation.scope ?? '',
        violation.templateCode ?? '',
        cellKey,
        periodKey,
        affectedCellKey,
        contextCellKey,
        contextPeriodKey,
        contextAffectedCellKey,
    ].join('|');
}

function getUniqueViolationsForDisplay(violations: TViolation[]): TViolation[] {
    const seen = new Set<string>();
    const uniqueViolations: TViolation[] = [];

    for (const violation of violations) {
        const key = getViolationInstanceKey(violation);

        if (seen.has(key)) continue;

        seen.add(key);
        uniqueViolations.push(violation);
    }

    return uniqueViolations;
}

function ViolationMarker({
    violations,
    placement = 'cell',
    activeViolationKey,
}: {
    violations: TViolation[];
    placement?: 'header' | 'cell';
    activeViolationKey?: string | null;
}) {
    const displayViolations = getUniqueViolationsForDisplay(violations);
    const level = getPrimaryViolationLevel(displayViolations);

    if (!level) return null;

    const tone = VIOLATION_TONE[level];
    const label = displayViolations.length > 1 ? (displayViolations.length > 9 ? '9+' : String(displayViolations.length)) : '';
    const hasActiveViolation =
        activeViolationKey !== null &&
        activeViolationKey !== undefined &&
        displayViolations.some((violation) => getViolationInstanceKey(violation) === activeViolationKey);
    const isDimmed = activeViolationKey !== null && activeViolationKey !== undefined && !hasActiveViolation;
    const positionClass =
        placement === 'header'
            ? label
                ? '-top-[clamp(1px,0.1cqw,2px)] -right-[clamp(1px,0.1cqw,2px)] h-[clamp(9px,0.74cqw,12px)] min-w-[clamp(9px,0.74cqw,12px)] px-[1.5px] text-[clamp(7px,0.48cqw,8px)] leading-none'
                : 'top-0 right-0 size-[clamp(4px,0.4cqw,6px)] translate-x-1/2 -translate-y-1/2'
            : label
              ? 'top-[clamp(1px,0.12cqw,2px)] right-[clamp(1px,0.12cqw,2px)] h-[clamp(9px,0.74cqw,12px)] min-w-[clamp(9px,0.74cqw,12px)] px-[1.5px] text-[clamp(7px,0.48cqw,8px)] leading-none'
              : 'top-[clamp(2px,0.18cqw,3px)] right-[clamp(2px,0.18cqw,3px)] size-[clamp(4px,0.4cqw,6px)]';

    return (
        <span
            aria-hidden
            data-active-violation-marker={hasActiveViolation ? 'true' : undefined}
            data-dimmed-violation-marker={isDimmed ? 'true' : undefined}
            className={cn(
                'make-shift-calendar__violation-marker pointer-events-none absolute z-[30] grid place-items-center rounded-full font-poppins font-bold transition-[filter,opacity,transform] duration-150 ease-out',
                positionClass,
                level === 'warning' && !label && 'opacity-75',
                hasActiveViolation && 'z-[58] scale-110 drop-shadow-[0_4px_6px_rgba(15,23,42,0.2)]',
            )}
            style={{
                zIndex: hasActiveViolation ? 58 : undefined,
                backgroundColor: tone.markerBg,
                color: tone.markerText,
                opacity: isDimmed ? 0.28 : undefined,
                filter: isDimmed ? 'saturate(0.35)' : undefined,
            }}
        >
            {label}
        </span>
    );
}

function CellStatusPins({
    fixed,
    requested,
    fixedLabel,
    requestedLabel,
}: {
    fixed: boolean;
    requested: boolean;
    fixedLabel: string;
    requestedLabel: string;
}) {
    if (!fixed && !requested) return null;

    const statuses = [
        fixed
            ? {
                  key: 'fixed',
                  label: fixedLabel,
                  className: '-top-[clamp(2px,0.2cqw,3px)] -left-[clamp(2px,0.2cqw,3px)] text-[#374151]',
              }
            : null,
        requested
            ? {
                  key: 'request',
                  label: requestedLabel,
                  className: cn(
                      '-top-[clamp(2px,0.2cqw,3px)] text-[#2563EB]',
                      fixed ? 'left-[clamp(6px,0.52cqw,8px)]' : '-left-[clamp(2px,0.2cqw,3px)]',
                  ),
              }
            : null,
    ].filter((status): status is {key: 'fixed' | 'request'; label: string; className: string} => status !== null);

    return (
        <>
            {statuses.map((status) => (
                <span
                    key={status.key}
                    aria-hidden
                    title={status.label}
                    data-cell-status-pin={status.key}
                    className={cn(SHIFT_BADGE_STATUS_PIN_BASE, status.className)}
                    style={{filter: STATUS_PIN_FILTER}}
                >
                    <Pin className={SHIFT_BADGE_STATUS_PIN_ICON} strokeWidth={3} fill="currentColor" />
                </span>
            ))}
        </>
    );
}

function normalizeDayType(dayType: TShift['days'][number]['dayType'] | string): string {
    return String(dayType)
        .trim()
        .toLowerCase()
        .replace(/[\s_-]/g, '');
}

function isSaturday(dayType: TShift['days'][number]['dayType'] | string): boolean {
    return normalizeDayType(dayType) === 'saturday';
}

function isRedCalendarDay(dayType: TShift['days'][number]['dayType'] | string): boolean {
    const normalizedDayType = normalizeDayType(dayType);

    return normalizedDayType === 'sunday' || normalizedDayType.includes('holiday') || LEGACY_HOLIDAY_DAY_TYPES.has(normalizedDayType);
}

function getCalendarDayBackgroundClass(dayType: TShift['days'][number]['dayType'] | string): string {
    if (isSaturday(dayType)) return 'bg-blue/5';

    if (isRedCalendarDay(dayType)) return 'bg-red/5';

    return '';
}

function getDayHeaderTextClass(dayType: TShift['days'][number]['dayType']): string {
    if (isSaturday(dayType)) return 'text-blue';

    if (isRedCalendarDay(dayType)) return 'text-red';

    return 'text-sub-2.5';
}

function getSelectedDayHeaderClass(dayType: TShift['days'][number]['dayType']): string {
    if (isSaturday(dayType)) return SELECTED_DAY_HEADER_BLUE_CLASS;

    if (isRedCalendarDay(dayType)) return SELECTED_DAY_HEADER_RED_CLASS;

    return SELECTED_DAY_HEADER_PURPLE_CLASS;
}

function getViolationLevelLabel(level: TViolation['level']): string {
    return i18n.t(level === 'error' ? 'page.makeShift.calendar.violationLevel.error' : 'page.makeShift.calendar.violationLevel.warning');
}

function getUniqueViolationDates(violation: TViolation): string[] {
    const dates = new Set<string>();

    for (const date of violation.period?.dates ?? []) {
        dates.add(date);
    }

    if (violation.period?.startDate) dates.add(violation.period.startDate);

    if (violation.period?.endDate) dates.add(violation.period.endDate);

    for (const cell of violation.affectedCells ?? []) {
        dates.add(cell.date);
    }

    for (const date of violation.displayContext?.period?.dates ?? []) {
        dates.add(date);
    }

    if (violation.displayContext?.period?.startDate) dates.add(violation.displayContext.period.startDate);

    if (violation.displayContext?.period?.endDate) dates.add(violation.displayContext.period.endDate);

    for (const cell of violation.displayContext?.affectedCells ?? []) {
        dates.add(cell.date);
    }

    return [...dates].sort();
}

function formatCompactDate(date: string): string {
    const [, month, day] = date.split('-');
    const monthNumber = Number(month);
    const dayNumber = Number(day);

    if (!Number.isFinite(monthNumber) || !Number.isFinite(dayNumber)) return date;

    return `${monthNumber}/${dayNumber}`;
}

function getViolationPeriodLabel(violation: TViolation): string | null {
    const dates = getUniqueViolationDates(violation);

    if (dates.length === 0) return null;

    if (isMinNightIntervalViolation(violation, violation.message) && dates.length >= 2) {
        return `${formatCompactDate(dates[0]!)} N ↔ ${formatCompactDate(dates[dates.length - 1]!)} N`;
    }

    if (dates.length === 1) return formatCompactDate(dates[0]!);

    const startDate = violation.period?.startDate ?? dates[0]!;
    const endDate = violation.period?.endDate ?? dates[dates.length - 1]!;

    if (startDate !== endDate) {
        return `${formatCompactDate(startDate)}–${formatCompactDate(endDate)}`;
    }

    if (dates.length <= 3) {
        return dates.map(formatCompactDate).join(', ');
    }

    return i18n.t('page.makeShift.calendar.dateOthers', {
        date: formatCompactDate(dates[0]!),
        count: dates.length - 1,
    });
}

function getViolationMetaLabel(violation: TViolation, options?: {hideSingleDate?: boolean}): string | null {
    const dates = getUniqueViolationDates(violation);

    if (dates.length === 0) return null;

    if (options?.hideSingleDate && dates.length === 1) return null;

    return getViolationPeriodLabel(violation);
}

function getViolationCountSummary(errorCount: number, warningCount: number): string {
    const parts = [
        errorCount > 0 ? i18n.t('page.makeShift.calendar.violationCount.error', {count: errorCount}) : null,
        warningCount > 0 ? i18n.t('page.makeShift.calendar.violationCount.warning', {count: warningCount}) : null,
    ].filter((part): part is string => part !== null);

    return parts.join(' · ');
}

function getViolationPopoverHeader(title: string): {title: string; context?: string} {
    const [primary, ...contextParts] = title.split(' · ');
    const normalizedTitle = primary?.trim();
    const context = contextParts.join(' · ').trim();

    return {
        title: normalizedTitle && normalizedTitle.length > 0 ? normalizedTitle : title,
        context: context.length > 0 ? context : undefined,
    };
}

function hasDateContext(value: string | undefined): boolean {
    if (!value) return false;

    return KOREAN_DAY_CONTEXT_PATTERN.test(value);
}

function ViolationReasonPopover({popover, activeViolationKey, onActiveViolationChange, onClose}: TViolationReasonPopoverProps) {
    useEffect(() => {
        if (!popover) return;

        const handlePointerDown = (event: PointerEvent) => {
            const target = event.target;

            if (!(target instanceof Element)) return;

            if (target.closest('[data-violation-popover]')) return;

            onClose();
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [onClose, popover]);

    if (!popover) return null;

    const sortedViolations = sortViolationsForDisplay(getUniqueViolationsForDisplay(popover.violations));
    const errorCount = sortedViolations.filter((violation) => violation.level === 'error').length;
    const warningCount = sortedViolations.length - errorCount;
    const countSummary = getViolationCountSummary(errorCount, warningCount);
    const header = getViolationPopoverHeader(popover.title);
    const headerSummary = [header.context, countSummary].filter((part): part is string => Boolean(part)).join(' · ');
    const headerHasDateContext = hasDateContext(header.title) || hasDateContext(header.context);

    return createPortal(
        <div
            data-violation-popover
            role="dialog"
            aria-label={i18n.t('page.makeShift.calendar.violationDialogAria', {count: sortedViolations.length})}
            className={cn(
                'fixed z-[99999] box-border max-w-[calc(100vw-1rem)] overflow-hidden rounded-[12px] border border-gray-6 bg-white text-left font-apple shadow-[0_16px_36px_rgba(15,23,42,0.18)]',
                popover.placement === 'top' ? '-translate-x-1/2 -translate-y-full' : '-translate-x-1/2',
            )}
            style={{left: popover.left, top: popover.top, width: popover.width}}
        >
            <span
                aria-hidden
                className={cn(
                    'pointer-events-none absolute size-3 -translate-x-1/2 rotate-45 border-gray-6 bg-white',
                    popover.placement === 'top' ? '-bottom-[7px] border-r border-b' : '-top-[7px] border-t border-l',
                )}
                style={{left: popover.arrowLeft}}
            />
            <div className="border-b border-gray-7 px-3.5 py-3">
                <p className="truncate text-[13px] leading-none font-bold text-sub-1">{header.title}</p>
                {headerSummary && <p className="mt-1.5 text-[12px] leading-none font-semibold text-sub-3">{headerSummary}</p>}
            </div>
            <div className="max-h-[min(340px,calc(100vh-150px))] overflow-y-auto overscroll-contain">
                {sortedViolations.map((violation, index) => {
                    const tone = VIOLATION_TONE[violation.level];
                    const levelLabel = getViolationLevelLabel(violation.level);
                    const metaLabel = getViolationMetaLabel(violation, {hideSingleDate: headerHasDateContext});
                    const violationKey = getViolationInstanceKey(violation);
                    const isActive = activeViolationKey === violationKey;

                    return (
                        <div
                            key={`${getViolationInstanceKey(violation)}-${index}`}
                            data-violation-row="true"
                            data-active-violation-row={isActive || undefined}
                            tabIndex={0}
                            onPointerEnter={() => onActiveViolationChange(violationKey)}
                            onPointerLeave={() => onActiveViolationChange(null)}
                            onFocus={() => onActiveViolationChange(violationKey)}
                            onBlur={() => onActiveViolationChange(null)}
                            onClick={() => onActiveViolationChange(violationKey)}
                            className={cn(
                                'relative flex min-w-0 cursor-pointer gap-2.5 px-3.5 py-3 transition-colors outline-none',
                                'hover:bg-gray-7 focus-visible:bg-gray-7 focus-visible:ring-2 focus-visible:ring-main-1/35 focus-visible:ring-inset',
                                index > 0 && 'border-t border-gray-7',
                                isActive && (violation.level === 'error' ? 'bg-red/5' : 'bg-[#FFF8E8]'),
                            )}
                        >
                            {isActive && (
                                <span
                                    aria-hidden
                                    className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full"
                                    style={{backgroundColor: tone.markerBg}}
                                />
                            )}
                            <span
                                aria-hidden
                                className="mt-[7px] size-1.5 shrink-0 rounded-full"
                                style={{backgroundColor: tone.markerBg}}
                            />
                            <div className="min-w-0 flex-1">
                                <div className="flex min-w-0 items-baseline gap-2">
                                    <span
                                        className={cn(
                                            'shrink-0 text-[11px] leading-none font-bold',
                                            violation.level === 'error' ? 'text-red' : 'text-[rgb(151,88,0)]',
                                        )}
                                    >
                                        {levelLabel}
                                    </span>
                                    <p className="min-w-0 flex-1 text-[13px] leading-[1.45] font-semibold whitespace-normal text-sub-1">
                                        {getViolationProblemSentence(violation)}
                                    </p>
                                </div>
                                {metaLabel && <p className="mt-1 text-[11px] leading-none font-medium text-sub-3">{metaLabel}</p>}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>,
        document.body,
    );
}

function getShiftTypeDropdownPosition(target: HTMLElement, optionCount: number): TShiftTypeDropdownPosition {
    const rect = target.getBoundingClientRect();
    const viewportPadding = 8;
    const width = Math.max(148, rect.width);
    const estimatedHeight = Math.min(280, Math.max(44, optionCount * 40 + 8));
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const placement = spaceBelow < estimatedHeight && spaceAbove > spaceBelow ? 'top' : 'bottom';
    const centeredLeft = rect.left + rect.width / 2 - width / 2;
    const left = Math.max(viewportPadding, Math.min(centeredLeft, window.innerWidth - width - viewportPadding));

    return placement === 'top'
        ? {left, bottom: window.innerHeight - rect.top + 6, width, placement}
        : {left, top: rect.bottom + 6, width, placement};
}

function isSameShiftTypeDropdownPosition(a: TShiftTypeDropdownPosition, b: TShiftTypeDropdownPosition): boolean {
    return a.left === b.left && a.top === b.top && a.bottom === b.bottom && a.width === b.width && a.placement === b.placement;
}

function getShiftTypeDropdownActionState(
    doc: TDutyDoc,
    rowIndex: number,
    colIndex: number,
    currentValue: TCellValue,
): TShiftTypeDropdownActionState {
    const currentCellKey = colIndex >= 0 ? getDutyCellLockKey(doc, rowIndex, colIndex) : null;
    const isFixed = currentCellKey !== null && doc.fixedCells[currentCellKey] === true;
    const isRequested = currentCellKey !== null && doc.requestCells[currentCellKey] === true;
    const canEditValue = isEditableDutyCell(rowIndex, colIndex, false);

    return {
        canEditValue,
        isFixed,
        isRequested,
        showFixedAction: currentCellKey !== null && !isRequested && (currentValue !== null || isFixed),
        showClearAction: currentValue !== null && canEditValue,
    };
}

function getShiftTypeDropdownOptionCount(shiftTypeCount: number, actionState: TShiftTypeDropdownActionState): number {
    const clearActionCount = actionState.showClearAction ? 1 : 0;
    const fixActionCount = actionState.showFixedAction ? 1 : 0;
    const valueOptionCount = actionState.canEditValue ? shiftTypeCount : 0;

    return valueOptionCount + clearActionCount + fixActionCount;
}

function canOpenShiftTypeDropdown(rowIndex: number, colIndex: number, readonly: boolean): boolean {
    if (readonly) return false;

    const {doc, editorMode} = useShiftEditorStore.getState();

    if (!isDutyCellPositionInBounds(doc, rowIndex, colIndex)) return false;

    if (colIndex < 0) return !isConfirmedPreviousCell(doc, rowIndex, colIndex);

    const key = getDutyCellLockKey(doc, rowIndex, colIndex);

    if (key === null) return false;

    if (doc.requestCells[key] === true) return false;

    if (doc.fixedCells[key] === true) return true;

    return editorMode === 'fixed' || isEditableDutyCell(rowIndex, colIndex, readonly);
}

function isEditableDutyCell(rowIndex: number, colIndex: number, readonly: boolean): boolean {
    if (readonly) return false;

    const {doc, editorMode} = useShiftEditorStore.getState();

    if (!isDutyCellPositionInBounds(doc, rowIndex, colIndex)) return false;

    if (colIndex < 0) return !isConfirmedPreviousCell(doc, rowIndex, colIndex);

    const key = getDutyCellLockKey(doc, rowIndex, colIndex);

    if (key === null) return false;

    if (doc.requestCells[key] === true) return false;

    if (editorMode !== 'fixed' && doc.fixedCells[key] === true) return false;

    return true;
}

function isSummaryShiftType(type: TWardShiftType | undefined): type is TWardShiftType {
    return type != null && (type.isCounted || type.isOff);
}

function isActiveShiftType(type: TWardShiftType) {
    return type.isActive !== false;
}

function orderSummaryShiftTypes(types: TWardShiftType[]) {
    const workTypes: TWardShiftType[] = [];
    const offTypes: TWardShiftType[] = [];

    for (const type of types) {
        if (type.isOff) {
            offTypes.push(type);
        } else {
            workTypes.push(type);
        }
    }

    return [...workTypes, ...offTypes];
}

function ShiftTypeDropdown({
    dropdown,
    shiftTypes,
    onClose,
    onFixedChange,
    onSelect,
    onReposition,
}: {
    dropdown: TShiftTypeDropdownState | null;
    shiftTypes: TWardShiftType[];
    onClose: () => void;
    onFixedChange: (rowIndex: number, colIndex: number, fixed: boolean) => void;
    onSelect: (rowIndex: number, colIndex: number, value: TCellValue) => void;
    onReposition: () => void;
}) {
    const {t} = useTypedTranslation();
    const doc = useShiftEditorStore.getState().doc;
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!dropdown) return;

        const handlePointerDown = (event: PointerEvent) => {
            const target = event.target;

            if (!(target instanceof Node)) return;

            if (dropdown.target.contains(target) || menuRef.current?.contains(target)) return;

            onClose();
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' || (event.target instanceof HTMLElement && event.target.hasAttribute('data-shift-work-input'))) {
                onClose();
            }
        };
        const closeForWorkInput = (event: Event) => {
            if (event.target instanceof HTMLElement && event.target.hasAttribute('data-shift-work-input')) onClose();
        };

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown, true);
        document.addEventListener('compositionstart', closeForWorkInput, true);
        document.addEventListener('focusin', closeForWorkInput);
        window.addEventListener('resize', onReposition);
        window.addEventListener('scroll', onReposition, true);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown, true);
            document.removeEventListener('compositionstart', closeForWorkInput, true);
            document.removeEventListener('focusin', closeForWorkInput);
            window.removeEventListener('resize', onReposition);
            window.removeEventListener('scroll', onReposition, true);
        };
    }, [dropdown, onClose, onReposition]);

    if (!dropdown) return null;

    const selectableShiftTypes = shiftTypes.filter(isActiveShiftType);
    const actionState = getShiftTypeDropdownActionState(doc, dropdown.rowIndex, dropdown.colIndex, dropdown.currentValue);
    const fixedActionLabel = actionState.isFixed ? t('page.makeShift.calendar.unfixCell') : t('page.makeShift.calendar.fixCell');
    const menuStyle: CSSProperties = {
        left: dropdown.position.left,
        width: dropdown.position.width,
        ...(dropdown.position.placement === 'top' ? {bottom: dropdown.position.bottom} : {top: dropdown.position.top}),
    };
    const clearSelected = dropdown.currentValue === null;

    return createPortal(
        <div
            ref={menuRef}
            role="listbox"
            aria-label={t('page.makeShift.calendar.shiftTypeDropdownAria')}
            style={menuStyle}
            className={cn(
                'make-shift-calendar__shift-type-dropdown dropdown-scrollbar-visible fixed z-[2147483647] max-h-[280px] overflow-y-scroll rounded-[10px] border border-gray-6 bg-white py-1 shadow-[0_16px_36px_rgba(15,23,42,0.18)]',
                'animate-in duration-150 fade-in-0 zoom-in-95',
                dropdown.position.placement === 'top' ? 'slide-in-from-bottom-1' : 'slide-in-from-top-1',
            )}
        >
            {actionState.showFixedAction && (
                <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    className={cn(
                        'flex min-h-10 w-full items-center gap-2 border-b border-gray-6/70 px-2.5 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-main-1',
                        'cursor-pointer text-sub-1 hover:bg-gray-7',
                    )}
                    onClick={() => {
                        onFixedChange(dropdown.rowIndex, dropdown.colIndex, !actionState.isFixed);
                    }}
                >
                    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] bg-main-light text-main-1">
                        <Pin className="size-3.5" aria-hidden />
                    </span>
                    <span className="min-w-0 truncate font-apple text-[13px] font-semibold">{fixedActionLabel}</span>
                </button>
            )}
            {actionState.showClearAction && (
                <button
                    type="button"
                    role="option"
                    aria-selected={clearSelected}
                    className={cn(
                        'flex min-h-10 w-full cursor-pointer items-center gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-gray-7 focus-visible:outline-2 focus-visible:outline-main-1',
                        clearSelected ? 'bg-main-light text-main-1' : 'text-sub-1',
                    )}
                    onClick={() => onSelect(dropdown.rowIndex, dropdown.colIndex, null)}
                >
                    <ShiftBadge shiftType={null} className="size-6 shrink-0 text-[12px]" />
                    <span className="min-w-0 truncate font-apple text-[13px] font-semibold">{t('page.makeShift.calendar.clearCell')}</span>
                </button>
            )}
            {actionState.canEditValue &&
                selectableShiftTypes.map((shiftType) => {
                    const isSelected = dropdown.currentValue === shiftType.shortName;

                    return (
                        <button
                            key={shiftType.wardShiftTypeId}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            className={cn(
                                'flex min-h-10 w-full cursor-pointer items-center gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-gray-7 focus-visible:outline-2 focus-visible:outline-main-1',
                                isSelected ? 'bg-main-light text-main-1' : 'text-sub-1',
                            )}
                            onClick={() => onSelect(dropdown.rowIndex, dropdown.colIndex, shiftType.shortName)}
                        >
                            <ShiftBadge shiftType={shiftType} className="size-6 shrink-0 text-[12px]" />
                            <span className="min-w-0 flex-1 truncate font-apple text-[13px] font-semibold" style={{color: shiftType.color}}>
                                {shiftType.name || shiftType.shortName}
                            </span>
                        </button>
                    );
                })}
        </div>,
        document.body,
    );
}

export function MakeShiftCalendar({
    annualLeaveColumns,
    showRestCheck = true,
    linkShiftTypeSettings = false,
    annualLeaveDays,
    shift,
    doc,
    violationMap,
    teamViolations = [],
    showFaults,
    variant = 'default',
    onCellClick,
    tutorialCellId,
    readonly = false,
    staticPreview = false,
    interactivePreview = false,
    disableInitialSelection = false,
    editableLastShifts = false,
    isShimmering = false,
    showCellStatusPins = false,
    dimmedRequestCells,
    fixCellOnContextMenu = false,
    cellAttention = null,
    focusedCell,
    restCheckByShiftNurseId,
    fixedCellPreview = false,
    borderlessPreview = false,
    restPolicyControl,
    canReorderRows = false,
    rowReorderDisabled = false,
    onRowDragEnd,
    showDivisionHeaders = false,
    showDivisionStatistics = false,
    divisionLabelByNum,
    rowNameClassName,
    rowGapClassName,
    nameColumnDensity = 'compact',
    nurseNameMaxChars = 4,
    stickyHeader = false,
}: TMakeShiftCalendarProps) {
    const {t} = useTypedTranslation();
    const commands = useShiftEditorCommands();
    const selection = useShiftEditorStore((s) => s.selection);
    const selectionRect = useMemo(() => (selection ? normalizeSelection(selection) : null), [selection]);
    const [readonlySelectionRect, setReadonlySelectionRect] = useState<TSelectionRect | null>(null);
    const [fixedPreviewFocus, setFixedPreviewFocus] = useState<string | null>(null);
    const fixedPreviewInstructionId = useId();
    const fixedPreviewTabStop =
        fixedPreviewFocus && doc.rows.some((row) => doc.columns.some((date) => `${row.workerId}|${date}` === fixedPreviewFocus))
            ? fixedPreviewFocus
            : `${doc.rows[0]?.workerId}|${doc.columns[0]}`;
    const controlledSelectionRect = useMemo<TSelectionRect | null>(
        () => (focusedCell ? {top: focusedCell.row, left: focusedCell.col, bottom: focusedCell.row, right: focusedCell.col} : null),
        [focusedCell],
    );
    const hasControlledSelection = focusedCell !== undefined;
    const displaySelectionRect = staticPreview
        ? null
        : hasControlledSelection
          ? controlledSelectionRect
          : readonly
            ? readonlySelectionRect
            : selectionRect;
    const crosshairSelectionRect = isSingleCellSelectionRect(displaySelectionRect) ? displaySelectionRect : null;
    const didClearInitialSelection = useRef(false);
    const dragSelectionRef = useRef<{from: TCellPos; pointerId: number} | null>(null);
    const violationHoverTimerRef = useRef<number | null>(null);
    const [violationPopover, setViolationPopover] = useState<TViolationPopover | null>(null);
    const [activeViolationKey, setActiveViolationKey] = useState<string | null>(null);
    const [shiftTypeDropdown, setShiftTypeDropdown] = useState<TShiftTypeDropdownState | null>(null);
    const selectableShiftTypes = useMemo(() => shift.wardShiftTypes.filter(isActiveShiftType), [shift.wardShiftTypes]);
    const cancelScheduledViolationPopover = useCallback(() => {
        if (violationHoverTimerRef.current === null) return;

        window.clearTimeout(violationHoverTimerRef.current);
        violationHoverTimerRef.current = null;
    }, []);
    const closeViolationPopover = useCallback(() => {
        setViolationPopover(null);
        setActiveViolationKey(null);
    }, []);
    const closeShiftTypeDropdown = useCallback(() => setShiftTypeDropdown(null), []);
    const showViolationPopover = useCallback((target: HTMLElement, violations: TViolation[], title: string) => {
        const displayViolations = getUniqueViolationsForDisplay(violations);

        if (displayViolations.length === 0) return;

        const rect = target.getBoundingClientRect();
        const viewportPadding = VIOLATION_POPOVER_VIEWPORT_PADDING;
        const width = Math.min(VIOLATION_POPOVER_WIDTH, window.innerWidth - viewportPadding * 2);
        const targetCenter = rect.left + rect.width / 2;
        const left = Math.min(Math.max(targetCenter, viewportPadding + width / 2), window.innerWidth - viewportPadding - width / 2);
        const actualLeft = left - width / 2;
        const arrowLeft = Math.min(Math.max(targetCenter - actualLeft, 18), width - 18);
        const estimatedHeight = Math.min(VIOLATION_POPOVER_MAX_ESTIMATED_HEIGHT, 64 + displayViolations.length * 64);
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        const placement = spaceBelow < estimatedHeight && spaceAbove > spaceBelow ? 'top' : 'bottom';
        const preferredBottomTop = rect.bottom + 10;

        setActiveViolationKey(null);
        setViolationPopover({
            title,
            violations: sortViolationsForDisplay(displayViolations),
            left,
            top: placement === 'top' ? rect.top - 10 : preferredBottomTop,
            width,
            arrowLeft,
            placement,
        });
    }, []);
    const scheduleViolationPopover = useCallback(
        (target: HTMLElement, violations: TViolation[], title: string) => {
            cancelScheduledViolationPopover();

            if (dragSelectionRef.current !== null) return;

            violationHoverTimerRef.current = window.setTimeout(() => {
                violationHoverTimerRef.current = null;

                if (!target.isConnected) return;

                showViolationPopover(target, violations, title);
            }, VIOLATION_POPOVER_HOVER_DELAY_MS);
        },
        [cancelScheduledViolationPopover, showViolationPopover],
    );
    const repositionShiftTypeDropdown = useCallback(() => {
        setShiftTypeDropdown((prev) => {
            if (!prev) return prev;

            const doc = useShiftEditorStore.getState().doc;
            const actionState = getShiftTypeDropdownActionState(doc, prev.rowIndex, prev.colIndex, prev.currentValue);
            const optionCount = getShiftTypeDropdownOptionCount(selectableShiftTypes.length, actionState);
            const nextPosition = getShiftTypeDropdownPosition(prev.target, optionCount);

            return isSameShiftTypeDropdownPosition(prev.position, nextPosition) ? prev : {...prev, position: nextPosition};
        });
    }, [selectableShiftTypes.length]);
    const openShiftTypeDropdown = useCallback(
        (target: HTMLElement, rowIndex: number, colIndex: number, currentValue: TCellValue) => {
            if (staticPreview || selectableShiftTypes.length === 0 || !canOpenShiftTypeDropdown(rowIndex, colIndex, readonly)) return;

            const doc = useShiftEditorStore.getState().doc;
            const actionState = getShiftTypeDropdownActionState(doc, rowIndex, colIndex, currentValue);

            closeViolationPopover();
            commands.select({row: rowIndex, col: colIndex});
            onCellClick?.(rowIndex, colIndex);
            setShiftTypeDropdown({
                target,
                rowIndex,
                colIndex,
                currentValue,
                position: getShiftTypeDropdownPosition(target, getShiftTypeDropdownOptionCount(selectableShiftTypes.length, actionState)),
            });
        },
        [closeViolationPopover, commands, onCellClick, readonly, selectableShiftTypes.length, staticPreview],
    );
    const handleShiftTypeDropdownFixedChange = useCallback(
        (rowIndex: number, colIndex: number, fixed: boolean) => {
            if (staticPreview || readonly || colIndex < 0) {
                closeShiftTypeDropdown();

                return;
            }

            commands.select({row: rowIndex, col: colIndex});

            const changedCount = commands.setCellsFixed([{row: rowIndex, col: colIndex}], fixed);

            if (changedCount > 0) {
                toast.success(t(fixed ? 'page.makeShift.calendar.fixCellSuccess' : 'page.makeShift.calendar.unfixCellSuccess'));
            }

            closeShiftTypeDropdown();
            onCellClick?.(rowIndex, colIndex);
        },
        [closeShiftTypeDropdown, commands, onCellClick, readonly, staticPreview, t],
    );
    const handleShiftTypeDropdownSelect = useCallback(
        (rowIndex: number, colIndex: number, value: TCellValue) => {
            if (staticPreview || !isEditableDutyCell(rowIndex, colIndex, readonly)) {
                closeShiftTypeDropdown();

                return;
            }

            commands.select({row: rowIndex, col: colIndex});
            commands.setCells([{row: rowIndex, col: colIndex}], value);
            closeShiftTypeDropdown();
            onCellClick?.(rowIndex, colIndex);
        },
        [closeShiftTypeDropdown, commands, onCellClick, readonly, staticPreview],
    );

    useEffect(() => {
        if (!disableInitialSelection || didClearInitialSelection.current) return;

        if (selection?.type === 'single' && selection.anchor.row === 0 && selection.anchor.col === 0) {
            commands.clearSelection();
            didClearInitialSelection.current = true;
        }
    }, [commands, disableInitialSelection, selection]);

    useEffect(() => {
        if (!showFaults) {
            cancelScheduledViolationPopover();
            closeViolationPopover();
        }
    }, [cancelScheduledViolationPopover, closeViolationPopover, showFaults]);

    useEffect(() => cancelScheduledViolationPopover, [cancelScheduledViolationPopover]);

    useEffect(() => {
        document.addEventListener('pointerdown', cancelScheduledViolationPopover);

        return () => {
            document.removeEventListener('pointerdown', cancelScheduledViolationPopover);
        };
    }, [cancelScheduledViolationPopover]);

    useEffect(() => {
        if (staticPreview || readonly) closeShiftTypeDropdown();
    }, [closeShiftTypeDropdown, readonly, staticPreview]);

    useEffect(() => {
        if (staticPreview || !readonly) setReadonlySelectionRect(null);
    }, [readonly, staticPreview]);

    useEffect(() => {
        const finishDragSelection = () => {
            dragSelectionRef.current = null;
        };

        document.addEventListener('pointerup', finishDragSelection);
        document.addEventListener('pointercancel', finishDragSelection);

        return () => {
            document.removeEventListener('pointerup', finishDragSelection);
            document.removeEventListener('pointercancel', finishDragSelection);
        };
    }, []);

    useEffect(() => {
        if (staticPreview || readonly) return;

        const handlePointerDown = (event: PointerEvent) => {
            const target = event.target;

            if (!(target instanceof Element)) return;

            if (target.closest(DUTY_CELL_SELECTOR)) return;

            if (target.closest('[data-preserve-duty-selection="true"]')) return;

            if (useShiftEditorStore.getState().selection === null) return;

            commands.clearSelection();
        };

        document.addEventListener('pointerdown', handlePointerDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
        };
    }, [commands, readonly, staticPreview]);

    /**
     * 셀 클릭 처리.
     * - readonly가 아니면 store selection을 갱신해서 키보드 입력이 해당 셀에 반영되도록 한다.
     * - 부모의 onCellClick은 부가 동작(주로 editor 영역 focus)으로만 사용된다.
     */
    const handleCellClick = (rowIndex: number, colIndex: number) => {
        if (staticPreview) {
            onCellClick?.(rowIndex, colIndex);

            return;
        }

        if (!readonly) {
            commands.select({row: rowIndex, col: colIndex});
        } else if (!hasControlledSelection) {
            setReadonlySelectionRect({top: rowIndex, left: colIndex, bottom: rowIndex, right: colIndex});
        }

        onCellClick?.(rowIndex, colIndex);
    };
    const handleCellPointerDown = (event: ReactPointerEvent<HTMLElement>, rowIndex: number, colIndex: number) => {
        cancelScheduledViolationPopover();

        if (staticPreview || readonly || event.button !== 0) return;

        const cell = {row: rowIndex, col: colIndex};

        dragSelectionRef.current = {from: cell, pointerId: event.pointerId};
        commands.select(cell);
        closeShiftTypeDropdown();
        onCellClick?.(rowIndex, colIndex);
    };
    const handleCellPointerEnter = (event: ReactPointerEvent<HTMLElement>, rowIndex: number, colIndex: number) => {
        if (staticPreview || readonly) return;

        const dragSelection = dragSelectionRef.current;

        if (!dragSelection || dragSelection.pointerId !== event.pointerId) return;

        commands.selectRange(dragSelection.from, {row: rowIndex, col: colIndex});
    };
    const handleCellContextMenu = useCallback(
        (event: ReactMouseEvent<HTMLElement>, rowIndex: number, colIndex: number) => {
            if (!fixCellOnContextMenu) return;

            event.preventDefault();

            if (staticPreview || readonly || colIndex < 0) return;

            cancelScheduledViolationPopover();
            closeViolationPopover();
            closeShiftTypeDropdown();
            commands.select({row: rowIndex, col: colIndex});

            const currentDoc = useShiftEditorStore.getState().doc;
            const cellKey = getDutyCellLockKey(currentDoc, rowIndex, colIndex);

            if (cellKey !== null) {
                const nextFixed = currentDoc.fixedCells[cellKey] !== true;
                const changedCount = commands.setCellsFixed([{row: rowIndex, col: colIndex}], nextFixed);

                if (changedCount > 0) {
                    toast.success(t(nextFixed ? 'page.makeShift.calendar.fixCellSuccess' : 'page.makeShift.calendar.unfixCellSuccess'));
                }
            }

            onCellClick?.(rowIndex, colIndex);
        },
        [
            cancelScheduledViolationPopover,
            closeShiftTypeDropdown,
            closeViolationPopover,
            commands,
            fixCellOnContextMenu,
            onCellClick,
            readonly,
            staticPreview,
            t,
        ],
    );
    const shortNameToType = useMemo(() => {
        const map = new Map<string, TWardShiftType>();

        for (const t of shift.wardShiftTypes) map.set(t.shortName, t);

        return map;
    }, [shift.wardShiftTypes]);
    const idToType = useMemo(() => {
        const map = new Map<number, TWardShiftType>();

        for (const t of shift.wardShiftTypes) map.set(t.wardShiftTypeId, t);

        return map;
    }, [shift.wardShiftTypes]);
    const workerRowMap = useMemo(() => {
        const map = new Map<string, {row: TDutyDoc['rows'][number]; index: number}>();

        doc.rows.forEach((row, index) => map.set(row.workerId, {row, index}));

        return map;
    }, [doc]);
    const teamViolationsByDayCol = useMemo(() => {
        const byCol = new Map<number, TViolation[]>();

        for (const violation of teamViolations) {
            for (const cell of violation.cells) {
                const list = byCol.get(cell.col) ?? [];

                list.push(violation);
                byCol.set(cell.col, list);
            }
        }

        return byCol;
    }, [teamViolations]);
    const visibleSummaryShiftTypeIds = useMemo(() => {
        const usedTypeIds = new Set<number>();

        for (const row of doc.rows) {
            for (const cell of row.cells) {
                if (!cell) continue;

                const type = shortNameToType.get(cell);

                if (isSummaryShiftType(type)) {
                    usedTypeIds.add(type.wardShiftTypeId);
                }
            }
        }

        return Array.from(usedTypeIds);
    }, [doc.rows, shortNameToType]);
    const [stickySummaryShiftTypeIds, setStickySummaryShiftTypeIds] = useState<number[]>([]);

    useEffect(() => {
        if (visibleSummaryShiftTypeIds.length === 0) return;

        setStickySummaryShiftTypeIds((prev) => {
            const merged = new Set(prev);

            for (const typeId of visibleSummaryShiftTypeIds) merged.add(typeId);

            if (merged.size === prev.length) return prev;

            return Array.from(merged);
        });
    }, [visibleSummaryShiftTypeIds]);

    const summaryShiftTypes = useMemo(() => {
        const summaryTypeIds = new Set<number>([...stickySummaryShiftTypeIds, ...visibleSummaryShiftTypeIds]);
        const visibleTypes = shift.wardShiftTypes.filter((type) => isSummaryShiftType(type) && summaryTypeIds.has(type.wardShiftTypeId));

        return orderSummaryShiftTypes(visibleTypes);
    }, [shift.wardShiftTypes, stickySummaryShiftTypeIds, visibleSummaryShiftTypeIds]);
    const hasSummaryShiftTypes = summaryShiftTypes.length > 0;
    const isSimplified = variant === 'simplified';
    const showRestCheckColumn = !isSimplified && showRestCheck && restCheckByShiftNurseId !== undefined;
    const annualLeaveColumnCount = !isSimplified ? (annualLeaveColumns?.count ?? 0) : 0;
    const showCarryColumn =
        showRestCheckColumn && Object.values(restCheckByShiftNurseId ?? {}).some((restCheck) => restCheck.carryOverApplied);
    const hasRightColumns = hasSummaryShiftTypes || showRestCheckColumn || annualLeaveColumnCount > 0;
    const showDragHandleColumn = canReorderRows;
    const nameColumnWidth = `var(--make-shift-name-column-width, ${nameColumnDensity === 'comfortable' ? COMFORTABLE_NAME_COL : COMPACT_NAME_COL})`;
    const leftGridTemplateColumns = isSimplified
        ? getLeftGridTemplateColumnsSimplified(nameColumnWidth, showDragHandleColumn)
        : getLeftGridTemplateColumns(nameColumnWidth, showCarryColumn, showDragHandleColumn);
    const shimmerInsetLeft = getShimmerInsetLeft(nameColumnWidth, isSimplified, showCarryColumn, showDragHandleColumn);
    const summaryGridWidth = getSummaryGridWidth(summaryShiftTypes, showRestCheckColumn, annualLeaveColumnCount);
    const lastVisibleDivisionLevel = shift.divisionShiftNurses.reduce(
        (lastLevel, division, level) => (division.some((row) => row.shiftNurse.isWorker) ? level : lastLevel),
        -1,
    );

    let didAssignTutorialCell = false;

    return (
        <div
            // 캘린더는 가용 폭을 항상 100% 사용한다.
            // - 화면 폭이 줄면: 캘린더도 같이 줄어 우측 여백이 자연스럽게 함께 줄어든다.
            // - 화면 폭이 page-min(1280px) 미만이면: page-view가 페이지 전체 가로 스크롤로 처리.
            // 캘린더 자체는 절대 가로 스크롤을 갖지 않는다 (no overflow-x-*).
            //
            // 행 단위 구조:
            //   <row>
            //     <row-left>  (이름·전달근무·일자) — division 카드 내부에 들어감
            //     <row-summary>(D/E/N/O/WO 합계) — 카드 밖, 우측에 분리 배치
            //   </row>
            aria-busy={isShimmering || undefined}
            role={fixedCellPreview && interactivePreview ? 'group' : undefined}
            aria-label={fixedCellPreview && interactivePreview ? t('aiAdjust.preparation.editSchedule') : undefined}
            aria-describedby={fixedCellPreview && interactivePreview ? fixedPreviewInstructionId : undefined}
            onKeyDown={
                fixedCellPreview && interactivePreview
                    ? (event) => {
                          const target =
                              event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-preview-row]') : null;

                          if (!target || event.altKey || event.metaKey) return;

                          let row = Number(target.dataset.previewRow);
                          let col = Number(target.dataset.dayIndex);

                          if (event.key === 'ArrowLeft') col -= 1;
                          else if (event.key === 'ArrowRight') col += 1;
                          else if (event.key === 'ArrowUp') row -= 1;
                          else if (event.key === 'ArrowDown') row += 1;
                          else if (event.key === 'Home') {
                              col = 0;

                              if (event.ctrlKey) row = 0;
                          } else if (event.key === 'End') {
                              col = doc.columns.length - 1;

                              if (event.ctrlKey) row = doc.rows.length - 1;
                          } else return;

                          event.preventDefault();
                          event.currentTarget.querySelector<HTMLElement>(`[data-preview-row="${row}"][data-day-index="${col}"]`)?.focus();
                      }
                    : undefined
            }
            data-shimmer={isShimmering ? 'true' : undefined}
            className={cn(
                'make-shift-calendar @container relative isolate flex w-full min-w-0 flex-col gap-2',
                isShimmering && 'make-shift-calendar--shimmering',
                staticPreview && !interactivePreview && 'pointer-events-none select-none',
            )}
        >
            {fixedCellPreview && interactivePreview && (
                <p id={fixedPreviewInstructionId} className="sr-only">
                    {t('aiAdjust.preparation.keyboardHelp')}
                </p>
            )}
            {/* HEADER */}
            <div
                className={cn(
                    'make-shift-calendar__header flex w-full min-w-0 items-center',
                    stickyHeader ? 'sticky top-0 z-[90] -mb-2 bg-white pt-1 pb-3' : 'py-1',
                )}
                data-sticky-header={stickyHeader ? 'true' : undefined}
                style={{gap: isSimplified || !hasRightColumns ? 0 : DIVISION_TO_SUMMARY_GAP}}
            >
                <div
                    className="make-shift-calendar__header-left grid min-w-0 flex-1 items-center"
                    // body와 동일: 좌측만 DIVISION_PADDING_X, 일자 영역은 우측까지.
                    style={{
                        gridTemplateColumns: leftGridTemplateColumns,
                        columnGap: ROW_GAP_X,
                        paddingLeft: DIVISION_PADDING_X,
                        paddingRight: 0,
                    }}
                >
                    {showDragHandleColumn ? <div className="make-shift-calendar__header-label--drag" aria-hidden="true" /> : null}
                    <HeaderLabel className="make-shift-calendar__header-label--name">{t('page.makeShift.calendar.name')}</HeaderLabel>
                    {!isSimplified && (
                        <>
                            {showCarryColumn ? (
                                <HeaderLabel
                                    className="make-shift-calendar__header-label--carried"
                                    title={t('page.makeShift.calendar.carried')}
                                >
                                    {t('page.makeShift.calendar.carried')}
                                </HeaderLabel>
                            ) : null}
                            <HeaderLabel className="make-shift-calendar__header-label--last">
                                {t('page.makeShift.calendar.previousShifts')}
                            </HeaderLabel>
                        </>
                    )}

                    <div
                        className="make-shift-calendar__day-header-pill grid min-w-0 rounded-[12px] bg-gray-7 px-0 py-1"
                        data-attention-active={cellAttention ? 'true' : undefined}
                        style={{gridTemplateColumns: getDayGridTemplateColumns(shift.days.length)}}
                    >
                        {shift.days.map((d, j) => {
                            const dayViolationList = showFaults ? teamViolationsByDayCol.get(j) : undefined;
                            const dayViolations = getUniqueViolationsForDisplay(dayViolationList ?? []);
                            const hasDayViolations = dayViolations.length > 0;
                            const dayViolationLevel = hasDayViolations ? getPrimaryViolationLevel(dayViolations) : null;
                            const dayViolationTone = dayViolationLevel ? VIOLATION_TONE[dayViolationLevel] : null;
                            const activeDayViolation =
                                activeViolationKey !== null
                                    ? dayViolations.find((violation) => getViolationInstanceKey(violation) === activeViolationKey)
                                    : undefined;
                            const activeDayViolationTone = activeDayViolation ? VIOLATION_TONE[activeDayViolation.level] : null;
                            const isDayViolationDimmed = activeViolationKey !== null && hasDayViolations && !activeDayViolation;
                            const isColumnSelected =
                                displaySelectionRect !== null && j >= displaySelectionRect.left && j <= displaySelectionRect.right;
                            const normalizedDayType = normalizeDayType(d.dayType);
                            const dayViolationPopoverTitle = t('page.makeShift.calendar.fullDayLabel', {day: d.day});

                            return (
                                <button
                                    key={j}
                                    type="button"
                                    tabIndex={staticPreview ? -1 : hasDayViolations ? 0 : -1}
                                    data-day-header-index={j}
                                    data-day-type={normalizedDayType}
                                    data-selected-column={isColumnSelected || undefined}
                                    data-violation-trigger={hasDayViolations ? 'true' : undefined}
                                    data-active-violation={activeDayViolation ? 'true' : undefined}
                                    data-dimmed-violation={isDayViolationDimmed ? 'true' : undefined}
                                    onPointerEnter={(event) => {
                                        if (!hasDayViolations) {
                                            cancelScheduledViolationPopover();

                                            return;
                                        }

                                        scheduleViolationPopover(event.currentTarget, dayViolations, dayViolationPopoverTitle);
                                    }}
                                    onPointerLeave={cancelScheduledViolationPopover}
                                    onPointerCancel={cancelScheduledViolationPopover}
                                    onPointerDown={cancelScheduledViolationPopover}
                                    onClick={(event) => {
                                        if (!hasDayViolations) return;

                                        showViolationPopover(event.currentTarget, dayViolations, dayViolationPopoverTitle);
                                    }}
                                    className={cn(
                                        'make-shift-calendar__day-header-cell',
                                        'relative min-w-0 rounded-full text-center font-poppins tabular-nums',
                                        'text-[12px] leading-5 font-semibold transition-[box-shadow,transform,background-color] duration-150 ease-out',
                                        hasDayViolations ? 'cursor-pointer' : 'cursor-default',
                                        getDayHeaderTextClass(d.dayType),
                                        isColumnSelected && getSelectedDayHeaderClass(d.dayType),
                                        activeDayViolation && 'z-[48] bg-white',
                                    )}
                                    style={{
                                        zIndex: activeDayViolation ? 48 : undefined,
                                        transform: activeDayViolation ? 'translateY(-1px)' : undefined,
                                        boxShadow: activeDayViolationTone
                                            ? `0 8px 18px rgba(15,23,42,0.18), 0 0 0 2px ${activeDayViolationTone.border}, inset 0 -2px 0 ${activeDayViolationTone.rail}`
                                            : isDayViolationDimmed
                                              ? 'inset 0 -1px 0 rgba(148,163,184,0.24)'
                                              : dayViolationTone
                                                ? `inset 0 -${dayViolationLevel === 'warning' ? '1px' : '2px'} 0 ${dayViolationTone.rail}`
                                                : undefined,
                                    }}
                                >
                                    {d.day}
                                    {hasDayViolations && (
                                        <ViolationMarker
                                            violations={dayViolations}
                                            placement="header"
                                            activeViolationKey={activeViolationKey}
                                        />
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {!isSimplified && hasRightColumns && (
                    /*
                     * 사진 기준: 헤더 우측 D/E/N/O/WO 라벨은 박스 없이
                     * 모두 동일한 회색의 "컬럼 헤더" 텍스트 라벨이다.
                     * (footer의 daily-summary 배지와는 정반대 — 그쪽은 배경 채움.)
                     */
                    <div
                        className="make-shift-calendar__type-summary-header grid shrink-0 items-center justify-center justify-items-center"
                        style={{
                            width: summaryGridWidth,
                            gridTemplateColumns: getSummaryGridTemplateColumns(
                                summaryShiftTypes,
                                showRestCheckColumn,
                                annualLeaveColumnCount,
                            ),
                            gap: SUMMARY_GAP,
                            paddingInline: SUMMARY_PADDING_X,
                        }}
                    >
                        {hasSummaryShiftTypes &&
                            summaryShiftTypes.map((type) => {
                                const label = (
                                    <div
                                        key={type.wardShiftTypeId}
                                        className={cn(
                                            'make-shift-calendar__type-summary-badge',
                                            '@container grid place-items-center font-poppins text-[clamp(10px,0.82cqw,14px)] leading-none font-medium',
                                            SUMMARY_CELL_HEIGHT,
                                            SUMMARY_CELL_WIDTH,
                                        )}
                                        style={{color: type.color}}
                                        title={type.shortName}
                                    >
                                        <span className="whitespace-nowrap" style={{fontSize: getShiftCodeTextSize(type.shortName)}}>
                                            {type.shortName}
                                        </span>
                                    </div>
                                );

                                return linkShiftTypeSettings && !staticPreview ? (
                                    <Link
                                        key={type.wardShiftTypeId}
                                        to={`${ROUTE.WARD_SETTINGS}?tab=shiftTypes`}
                                        data-navigation-path={`${ROUTE.WARD_SETTINGS}?tab=shiftTypes`}
                                        data-preserve-duty-selection="true"
                                        title={t('page.wardSettings.tabs.shiftTypes')}
                                        aria-label={`${type.name || type.shortName} · ${t('page.wardSettings.tabs.shiftTypes')}`}
                                        className="w-full rounded-md hover:bg-main-4 focus-visible:outline-2 focus-visible:outline-main-1"
                                    >
                                        {label}
                                    </Link>
                                ) : (
                                    label
                                );
                            })}
                        {showRestCheckColumn ? (
                            <div
                                className={cn(
                                    'make-shift-calendar__rest-check-header',
                                    'flex items-center justify-center gap-0.5 font-apple text-[clamp(10px,0.78cqw,13px)] leading-none font-medium text-sub-3',
                                    SUMMARY_CELL_HEIGHT,
                                )}
                                title={t('page.makeShift.calendar.restCheck')}
                            >
                                <span>{t('page.makeShift.calendar.restCheckCompact')}</span>
                                {restPolicyControl}
                            </div>
                        ) : null}
                        {annualLeaveColumns?.header}
                    </div>
                )}
            </div>

            {/* BODY: division-level별로 카드 + 우측 합계가 나란히 배치 */}
            <DragDropContext onDragEnd={(result) => canReorderRows && onRowDragEnd?.(result)}>
                <div className="make-shift-calendar__body flex w-full min-w-0 flex-col gap-2">
                    {shift.divisionShiftNurses.map((division, level) => {
                        const rows = division.filter((r) => r.shiftNurse.isWorker);

                        if (rows.length === 0) return null;

                        const divisionNum = rows[0]?.shiftNurse.divisionNum ?? level + 1;
                        const divisionLabel = getDivisionHeaderLabel(rows, divisionNum, t, divisionLabelByNum);

                        return (
                            <div key={level} className={cn('make-shift-calendar__division-section flex w-full min-w-0 flex-col')}>
                                {showDivisionHeaders ? (
                                    <div className="make-shift-calendar__division-header flex h-6 w-full min-w-0 items-center gap-2 px-1">
                                        <span
                                            className="max-w-[260px] truncate font-apple text-[12px] font-semibold text-gray-3"
                                            title={divisionLabel}
                                        >
                                            {divisionLabel}
                                        </span>
                                        <span
                                            className="inline-flex items-center gap-0.5 font-apple text-[11px] font-medium text-gray-4 tabular-nums"
                                            aria-label={t('shared.division.memberCountAria', {group: divisionLabel, count: rows.length})}
                                        >
                                            <PersonIcon className="h-3 w-3" aria-hidden="true" />
                                            {rows.length}
                                        </span>
                                        <span className="h-px flex-1 bg-gray-6" />
                                    </div>
                                ) : null}
                                <div
                                    data-division-level={level}
                                    className="make-shift-calendar__division flex w-full min-w-0 items-stretch"
                                    style={{gap: isSimplified || !hasRightColumns ? 0 : DIVISION_TO_SUMMARY_GAP}}
                                >
                                    {/*
                                     * 카드 상·하만 DIVISION_PADDING_Y(첫·끝 행 래퍼). 좌는 이름 열만 인셋, 일자는 우측까지.
                                     * 행 그리드는 items-stretch → 주말 셀이 행 높이 전체를 칠함(행 안에서 잘리지 않음).
                                     */}
                                    <Droppable droppableId={String(divisionNum)} isDropDisabled={!canReorderRows || rowReorderDisabled}>
                                        {(droppableProvided) => (
                                            <div
                                                ref={droppableProvided.innerRef}
                                                className={cn(
                                                    'make-shift-calendar__division-card relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-l-[16px] bg-white',
                                                    rowGapClassName,
                                                )}
                                                {...droppableProvided.droppableProps}
                                            >
                                                {isShimmering && (
                                                    <div
                                                        aria-hidden="true"
                                                        data-shimmer-scope="duty-cells"
                                                        className="make-shift-calendar__shimmer pointer-events-none absolute top-0 right-0 bottom-0 z-[80] overflow-hidden bg-main-light/25"
                                                        style={{left: shimmerInsetLeft}}
                                                    >
                                                        <span className="absolute inset-0 bg-white/10" />
                                                        <span className="make-shift-calendar__shimmer-sweep absolute top-0 bottom-0 w-[18%]" />
                                                    </div>
                                                )}
                                                {rowGapClassName &&
                                                    shift.days.some((day) => getCalendarDayBackgroundClass(day.dayType) !== '') && (
                                                        <div
                                                            aria-hidden="true"
                                                            data-division-day-background-layer="true"
                                                            className="make-shift-calendar__division-day-background pointer-events-none absolute top-0 right-0 bottom-0 z-0 grid"
                                                            style={{
                                                                left: shimmerInsetLeft,
                                                                gridTemplateColumns: getDayGridTemplateColumns(shift.days.length),
                                                            }}
                                                        >
                                                            {shift.days.map((day, j) => {
                                                                const backgroundClass = getCalendarDayBackgroundClass(day.dayType);

                                                                return backgroundClass ? (
                                                                    <span
                                                                        key={j}
                                                                        className={backgroundClass}
                                                                        style={{gridRow: 1, gridColumn: j + 1}}
                                                                    />
                                                                ) : null;
                                                            })}
                                                        </div>
                                                    )}
                                                {rowGapClassName &&
                                                    crosshairSelectionRect !== null &&
                                                    rows.some(
                                                        (row) =>
                                                            workerRowMap.get(String(row.shiftNurse.shiftNurseId))?.index ===
                                                            crosshairSelectionRect.top,
                                                    ) && (
                                                        <div
                                                            aria-hidden="true"
                                                            data-selection-column-layer="true"
                                                            data-selection-division-column-layer="true"
                                                            className="make-shift-calendar__selection-division-column pointer-events-none absolute top-0 right-0 bottom-0 z-[1] grid"
                                                            style={{
                                                                left: shimmerInsetLeft,
                                                                gridTemplateColumns: getDayGridTemplateColumns(shift.days.length),
                                                            }}
                                                        >
                                                            {shift.days.map((_, j) =>
                                                                j >= crosshairSelectionRect.left && j <= crosshairSelectionRect.right ? (
                                                                    <span
                                                                        key={j}
                                                                        className={GRID_SELECTION_CROSSHAIR_LAYER_CLASS}
                                                                        style={{gridRow: 1, gridColumn: j + 1}}
                                                                    />
                                                                ) : null,
                                                            )}
                                                        </div>
                                                    )}
                                                {rows.map((row, i) => {
                                                    const workerId = String(row.shiftNurse.shiftNurseId);
                                                    const docEntry = workerRowMap.get(workerId);

                                                    if (!docEntry) return null;

                                                    const rowTutorialCellId =
                                                        tutorialCellId && !didAssignTutorialCell ? tutorialCellId : undefined;

                                                    didAssignTutorialCell = didAssignTutorialCell || rowTutorialCellId !== undefined;

                                                    return (
                                                        <Draggable
                                                            key={row.shiftNurse.shiftNurseId}
                                                            draggableId={String(row.shiftNurse.shiftNurseId)}
                                                            index={i}
                                                            isDragDisabled={!canReorderRows || rowReorderDisabled}
                                                        >
                                                            {(draggableProvided, draggableSnapshot) => (
                                                                <div
                                                                    ref={draggableProvided.innerRef}
                                                                    {...draggableProvided.draggableProps}
                                                                    className={cn(
                                                                        draggableSnapshot.isDragging &&
                                                                            'relative z-[90] rounded-[10px] bg-white shadow-[0_14px_30px_rgba(15,23,42,0.16)]',
                                                                    )}
                                                                    style={{
                                                                        ...draggableProvided.draggableProps.style,
                                                                        paddingLeft: DIVISION_PADDING_X,
                                                                        paddingRight: 0,
                                                                        paddingTop: i === 0 ? DIVISION_PADDING_Y : 0,
                                                                        paddingBottom: i === rows.length - 1 ? DIVISION_PADDING_Y : 0,
                                                                    }}
                                                                >
                                                                    <CalendarRowLeft
                                                                        nurseName={row.shiftNurse.name}
                                                                        annualLeaveDays={annualLeaveDays?.filter(
                                                                            (day) =>
                                                                                day.nurseId === row.shiftNurse.nurseId &&
                                                                                day.source === 'DAY_USAGE',
                                                                        )}
                                                                        carriedDays={
                                                                            restCheckByShiftNurseId?.[row.shiftNurse.shiftNurseId]
                                                                                ?.carriedDays
                                                                        }
                                                                        lastShifts={row.lastWardShiftList.map((id) =>
                                                                            id != null ? (idToType.get(id) ?? null) : null,
                                                                        )}
                                                                        lastShiftCells={docEntry.row.lastCells}
                                                                        lastCellLocks={docEntry.row.lastCellLocks}
                                                                        days={shift.days}
                                                                        columns={doc.columns}
                                                                        cells={docEntry.row.cells}
                                                                        fixedCells={doc.fixedCells}
                                                                        requestCells={doc.requestCells}
                                                                        dimmedRequestCells={dimmedRequestCells}
                                                                        rowIndex={docEntry.index}
                                                                        shiftNurseId={row.shiftNurse.shiftNurseId}
                                                                        shortNameToType={shortNameToType}
                                                                        idToType={idToType}
                                                                        wardReqShiftList={row.wardReqShiftList}
                                                                        violations={violationMap}
                                                                        showFaults={showFaults}
                                                                        activeViolationKey={activeViolationKey}
                                                                        simplified={isSimplified}
                                                                        showCellStatusPins={showCellStatusPins}
                                                                        cellAttention={cellAttention}
                                                                        fixedCellPreview={fixedCellPreview}
                                                                        fixedPreviewTabStop={fixedPreviewTabStop}
                                                                        onFixedPreviewFocus={setFixedPreviewFocus}
                                                                        borderlessPreview={borderlessPreview}
                                                                        showCarryColumn={showCarryColumn}
                                                                        leftGridTemplateColumns={leftGridTemplateColumns}
                                                                        readonly={readonly}
                                                                        editableLastShifts={editableLastShifts}
                                                                        selectionRect={displaySelectionRect}
                                                                        crosshairSelectionRect={crosshairSelectionRect}
                                                                        useDivisionGapLayers={Boolean(rowGapClassName)}
                                                                        tutorialCellId={rowTutorialCellId}
                                                                        canReorderRows={canReorderRows}
                                                                        rowReorderDisabled={rowReorderDisabled}
                                                                        dragHandleProps={draggableProvided.dragHandleProps}
                                                                        rowNameClassName={rowNameClassName}
                                                                        nurseNameMaxChars={nurseNameMaxChars}
                                                                        nameFocusable={!staticPreview && !fixedCellPreview}
                                                                        onCellClick={handleCellClick}
                                                                        onCellPointerDown={handleCellPointerDown}
                                                                        onCellPointerEnter={handleCellPointerEnter}
                                                                        onCellContextMenu={handleCellContextMenu}
                                                                        onCellDoubleClick={openShiftTypeDropdown}
                                                                        onViolationClick={showViolationPopover}
                                                                        onViolationHoverStart={scheduleViolationPopover}
                                                                        onViolationHoverEnd={cancelScheduledViolationPopover}
                                                                    />
                                                                </div>
                                                            )}
                                                        </Draggable>
                                                    );
                                                })}
                                                {droppableProvided.placeholder}
                                            </div>
                                        )}
                                    </Droppable>

                                    {!isSimplified && hasRightColumns && (
                                        /* 우측 합계: 카드와 동일 DIVISION_PADDING_Y로 세로 정렬 */
                                        <div
                                            className="make-shift-calendar__division-summary flex shrink-0 flex-col"
                                            style={{width: summaryGridWidth, paddingBlock: DIVISION_PADDING_Y}}
                                        >
                                            {rows.map((row) => {
                                                const workerId = String(row.shiftNurse.shiftNurseId);
                                                const docEntry = workerRowMap.get(workerId);

                                                if (!docEntry) return null;

                                                return (
                                                    <CalendarRowSummary
                                                        key={row.shiftNurse.shiftNurseId}
                                                        annualLeaveCells={annualLeaveColumns?.renderRow(row.shiftNurse.nurseId)}
                                                        cells={docEntry.row.cells}
                                                        days={shift.days}
                                                        shortNameToType={shortNameToType}
                                                        summaryShiftTypes={summaryShiftTypes}
                                                        restCheck={restCheckByShiftNurseId?.[row.shiftNurse.shiftNurseId]}
                                                        showRestCheckColumn={showRestCheckColumn}
                                                        annualLeaveColumnCount={annualLeaveColumnCount}
                                                    />
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                                {showDivisionStatistics && !isSimplified && !staticPreview && hasSummaryShiftTypes && (
                                    <DivisionDailySummary
                                        key={divisionNum}
                                        divisionLabel={divisionLabel}
                                        separateOverallStatistics={level === lastVisibleDivisionLevel}
                                        doc={doc}
                                        rows={rows.flatMap((row) => {
                                            const entry = workerRowMap.get(String(row.shiftNurse.shiftNurseId));

                                            return entry ? [entry.row] : [];
                                        })}
                                        shortNameToType={shortNameToType}
                                        summaryShiftTypes={summaryShiftTypes}
                                        leftGridTemplateColumns={leftGridTemplateColumns}
                                        showCarryColumn={showCarryColumn}
                                        showDragHandleColumn={showDragHandleColumn}
                                        showRestCheckColumn={showRestCheckColumn}
                                        annualLeaveColumnCount={annualLeaveColumnCount}
                                        summaryGridWidth={summaryGridWidth}
                                    />
                                )}
                            </div>
                        );
                    })}
                </div>
            </DragDropContext>

            {/* FOOTER: 일자별 D / E / N 합계 — simplified 에서는 생략 */}
            {!isSimplified && hasSummaryShiftTypes && (
                <DailySummary
                    doc={doc}
                    shortNameToType={shortNameToType}
                    summaryShiftTypes={summaryShiftTypes}
                    leftGridTemplateColumns={leftGridTemplateColumns}
                    showCarryColumn={showCarryColumn}
                    showDragHandleColumn={showDragHandleColumn}
                    showRestCheckColumn={showRestCheckColumn}
                    annualLeaveColumnCount={annualLeaveColumnCount}
                    summaryGridWidth={summaryGridWidth}
                />
            )}
            <ShiftTypeDropdown
                dropdown={shiftTypeDropdown}
                shiftTypes={selectableShiftTypes}
                onClose={closeShiftTypeDropdown}
                onFixedChange={handleShiftTypeDropdownFixedChange}
                onSelect={handleShiftTypeDropdownSelect}
                onReposition={repositionShiftTypeDropdown}
            />
            <ViolationReasonPopover
                popover={violationPopover}
                activeViolationKey={activeViolationKey}
                onActiveViolationChange={setActiveViolationKey}
                onClose={closeViolationPopover}
            />
        </div>
    );
}

function HeaderLabel({children, className, title}: {children: React.ReactNode; className?: string; title?: string}) {
    return (
        <div
            className={cn(
                'make-shift-calendar__header-label',
                'min-w-0 truncate text-center font-apple text-[clamp(10px,0.78cqw,14px)] font-medium text-sub-3',
                className,
            )}
            title={title}
        >
            {children}
        </div>
    );
}

type TCalendarRowLeftProps = {
    annualLeaveDays?: TAnnualLeaveDay[];
    nurseName: string;
    carriedDays?: number;
    lastShifts: (TWardShiftType | null)[];
    lastShiftCells?: TCellValue[];
    lastCellLocks?: boolean[];
    days: TShift['days'];
    columns: TDutyDoc['columns'];
    cells: TDutyDoc['rows'][number]['cells'];
    fixedCells: TDutyDoc['fixedCells'];
    requestCells: TDutyDoc['requestCells'];
    dimmedRequestCells?: Record<string, true>;
    rowIndex: number;
    shiftNurseId: number;
    shortNameToType: Map<string, TWardShiftType>;
    idToType: Map<number, TWardShiftType>;
    wardReqShiftList: (number | null)[];
    violations: TViolationMap;
    showFaults: boolean;
    activeViolationKey: string | null;
    simplified: boolean;
    showCellStatusPins: boolean;
    cellAttention: TCellAttention | null;
    fixedCellPreview: boolean;
    fixedPreviewTabStop: string;
    onFixedPreviewFocus: (key: string) => void;
    borderlessPreview: boolean;
    showCarryColumn: boolean;
    leftGridTemplateColumns: string;
    readonly: boolean;
    editableLastShifts: boolean;
    selectionRect: TSelectionRect | null;
    crosshairSelectionRect: TSelectionRect | null;
    useDivisionGapLayers: boolean;
    tutorialCellId?: string;
    canReorderRows: boolean;
    rowReorderDisabled: boolean;
    dragHandleProps?: DraggableProvided['dragHandleProps'];
    rowNameClassName?: string;
    nurseNameMaxChars: number | null;
    nameFocusable: boolean;
    onCellClick?: (rowIndex: number, colIndex: number) => void;
    onCellPointerDown: (event: ReactPointerEvent<HTMLElement>, rowIndex: number, colIndex: number) => void;
    onCellPointerEnter: (event: ReactPointerEvent<HTMLElement>, rowIndex: number, colIndex: number) => void;
    onCellContextMenu: (event: ReactMouseEvent<HTMLElement>, rowIndex: number, colIndex: number) => void;
    onCellDoubleClick: (target: HTMLElement, rowIndex: number, colIndex: number, currentValue: TCellValue) => void;
    onViolationClick: (target: HTMLElement, violations: TViolation[], title: string) => void;
    onViolationHoverStart: (target: HTMLElement, violations: TViolation[], title: string) => void;
    onViolationHoverEnd: () => void;
};

/**
 * 행의 좌측 (이름·전달근무·일자) — division 카드 안에 들어간다.
 */
function CalendarRowLeft({
    annualLeaveDays,
    nurseName,
    carriedDays,
    lastShifts,
    lastShiftCells,
    lastCellLocks,
    days,
    columns,
    cells,
    fixedCells,
    requestCells,
    dimmedRequestCells,
    rowIndex,
    shiftNurseId,
    shortNameToType,
    idToType,
    wardReqShiftList,
    violations,
    showFaults,
    activeViolationKey,
    simplified,
    showCellStatusPins,
    cellAttention,
    fixedCellPreview,
    fixedPreviewTabStop,
    onFixedPreviewFocus,
    borderlessPreview,
    showCarryColumn,
    leftGridTemplateColumns,
    readonly,
    editableLastShifts,
    selectionRect,
    crosshairSelectionRect,
    useDivisionGapLayers,
    tutorialCellId,
    canReorderRows,
    rowReorderDisabled,
    dragHandleProps,
    rowNameClassName,
    nurseNameMaxChars,
    nameFocusable,
    onCellClick,
    onCellPointerDown,
    onCellPointerEnter,
    onCellContextMenu,
    onCellDoubleClick,
    onViolationClick,
    onViolationHoverStart,
    onViolationHoverEnd,
}: TCalendarRowLeftProps) {
    const {t} = useTypedTranslation();
    const rowViolationPrefix = `${shiftNurseId},`;
    const displayNurseName = formatNurseDisplayName(nurseName, nurseNameMaxChars);
    const violationsByDayCol = useMemo(() => {
        const byCol = new Map<number, TViolation[]>();

        for (const [key, v] of violations) {
            if (!key.startsWith(rowViolationPrefix)) continue;

            for (const c of v.cells) {
                if (c.row !== rowIndex) continue;

                const list = byCol.get(c.col) ?? [];

                list.push(v);
                byCol.set(c.col, list);
            }
        }

        return byCol;
    }, [violations, rowIndex, rowViolationPrefix]);
    const violationSpanList = useMemo(() => {
        const list: {startCol: number; span: number; violation: TViolation}[] = [];
        const seen = new Set<string>();

        for (const [key, v] of violations) {
            if (!key.startsWith(rowViolationPrefix)) continue;

            const spanInfos = getViolationColSpans(v, rowIndex);

            if (spanInfos.length === 0) continue;

            for (const spanInfo of spanInfos) {
                const spanKey = `${getViolationInstanceKey(v)}:${spanInfo.startCol}:${spanInfo.span}`;

                if (seen.has(spanKey)) continue;

                seen.add(spanKey);
                list.push({...spanInfo, violation: v});
            }
        }

        list.sort((a, b) => {
            const p = VIOLATION_LEVEL_PRIORITY[a.violation.level] - VIOLATION_LEVEL_PRIORITY[b.violation.level];

            if (p !== 0) return p;

            return a.startCol - b.startCol;
        });

        return list;
    }, [rowIndex, rowViolationPrefix, violations]);
    const violationContextSpanList = useMemo(() => {
        const list: {startCol: number; span: number; violation: TViolation}[] = [];
        const seen = new Set<string>();

        for (const [key, v] of violations) {
            if (!key.startsWith(rowViolationPrefix)) continue;

            const spanInfos = getViolationDisplayContextColSpans(v, rowIndex);

            if (spanInfos.length === 0) continue;

            for (const spanInfo of spanInfos) {
                const spanKey = `${getViolationInstanceKey(v)}:context:${spanInfo.startCol}:${spanInfo.span}`;

                if (seen.has(spanKey)) continue;

                seen.add(spanKey);
                list.push({...spanInfo, violation: v});
            }
        }

        list.sort((a, b) => a.startCol - b.startCol);

        return list;
    }, [rowIndex, rowViolationPrefix, violations]);
    const getCellShiftType = (j: number): TWardShiftType | null => {
        const cell = cells[j];

        if (!cell) return null;

        return shortNameToType.get(cell) ?? null;
    };
    const displayLastShiftCells = lastShiftCells?.length ? lastShiftCells : undefined;
    const displayLastShifts = displayLastShiftCells
        ? displayLastShiftCells.map((cell) => (cell ? (shortNameToType.get(cell) ?? null) : null))
        : lastShifts;
    const isRowSelected = selectionRect !== null && rowIndex >= selectionRect.top && rowIndex <= selectionRect.bottom;
    const isCrosshairRowSelected =
        crosshairSelectionRect !== null && rowIndex >= crosshairSelectionRect.top && rowIndex <= crosshairSelectionRect.bottom;
    const carriedLabel = formatSignedDays(carriedDays);
    const carriedTitle =
        carriedDays !== undefined
            ? t('page.makeShift.calendar.carriedDetail', {
                  count: carriedLabel,
              })
            : undefined;
    const fixedStatusPinLabel = t('page.makeShift.calendar.fixedStatusPin');
    const requestStatusPinLabel = t('page.makeShift.calendar.requestStatusPin');
    const reorderAriaLabel = t('page.request.calendar.reorderAria', {name: nurseName});
    const effectiveDragHandleProps = canReorderRows && !rowReorderDisabled ? dragHandleProps : undefined;

    return (
        <>
            <div
                data-shift-nurse-id={shiftNurseId}
                data-row-index={rowIndex}
                className="make-shift-calendar__row make-shift-calendar__row-left grid h-[clamp(28px,2.4cqw,40px)] w-full min-w-0 items-stretch"
                style={{
                    gridTemplateColumns: leftGridTemplateColumns,
                    columnGap: ROW_GAP_X,
                }}
            >
                {canReorderRows ? (
                    <button
                        type="button"
                        disabled={rowReorderDisabled}
                        className={cn(
                            'make-shift-calendar__row-drag-handle grid size-7 shrink-0 place-items-center self-center justify-self-center rounded-[8px] border-0 bg-transparent p-0 leading-none text-gray-4 transition-colors hover:bg-gray-7 hover:text-sub-2 focus-visible:ring-2 focus-visible:ring-main-1/25 focus-visible:outline-none disabled:cursor-not-allowed',
                            !rowReorderDisabled && 'cursor-grab active:cursor-grabbing',
                        )}
                        {...(effectiveDragHandleProps ?? {})}
                        title={reorderAriaLabel}
                        aria-label={reorderAriaLabel}
                        aria-disabled={rowReorderDisabled || undefined}
                    >
                        <SixDotsIcon className="block size-[clamp(13px,1.1cqw,16px)]" aria-hidden="true" />
                    </button>
                ) : null}
                <div
                    data-selected-row-label={isRowSelected || undefined}
                    className={cn(
                        'make-shift-calendar__row-name flex min-h-0 min-w-0 items-center justify-center truncate rounded-[clamp(5px,0.55cqw,8px)] text-center font-apple text-[clamp(12px,1.05cqw,16px)] leading-none whitespace-nowrap text-sub-1',
                        rowNameClassName,
                        isRowSelected && SELECTED_ROW_LABEL_CLASS,
                    )}
                    title={nurseName}
                >
                    <CalendarNurseName name={nurseName} displayName={displayNurseName} focusable={nameFocusable} />
                </div>
                {!simplified && (
                    <>
                        {showCarryColumn ? (
                            <div
                                data-selected-row-label={isRowSelected || undefined}
                                className={cn(
                                    'make-shift-calendar__row-carried-value flex min-h-0 min-w-0 items-center justify-center rounded-[clamp(5px,0.55cqw,8px)] font-poppins text-[clamp(11px,0.9cqw,14px)] font-semibold whitespace-nowrap tabular-nums',
                                    carriedDays === undefined || carriedDays === 0
                                        ? 'text-sub-2'
                                        : carriedDays > 0
                                          ? 'text-red'
                                          : 'text-main-1',
                                    isRowSelected && SELECTED_ROW_LABEL_CLASS,
                                )}
                                title={carriedTitle}
                            >
                                {carriedLabel}
                            </div>
                        ) : null}

                        <div
                            className="make-shift-calendar__row-last-shifts flex min-h-0 min-w-0 flex-nowrap items-center justify-center overflow-visible"
                            style={{gap: LAST_SHIFTS_GAP}}
                        >
                            {displayLastShifts.map((t, i) => {
                                const colIndex = i - displayLastShifts.length;
                                const cellValue = displayLastShiftCells?.[i] ?? null;
                                const isSelected =
                                    editableLastShifts &&
                                    !readonly &&
                                    selectionRect !== null &&
                                    rowIndex >= selectionRect.top &&
                                    rowIndex <= selectionRect.bottom &&
                                    colIndex >= selectionRect.left &&
                                    colIndex <= selectionRect.right;

                                if (!editableLastShifts || lastCellLocks?.[i]) {
                                    return (
                                        <ShiftBadge
                                            key={i}
                                            shiftType={t}
                                            className={cn('make-shift-calendar__row-last-shift-badge', SHIFT_BADGE_SMALL_BASE)}
                                        />
                                    );
                                }

                                return (
                                    <button
                                        key={i}
                                        type="button"
                                        tabIndex={-1}
                                        data-last-shift-index={i}
                                        data-shift-col-index={colIndex}
                                        data-duty-cell="true"
                                        data-selected={isSelected || undefined}
                                        aria-haspopup={!readonly ? 'listbox' : undefined}
                                        onPointerDown={(event) => {
                                            onCellPointerDown(event, rowIndex, colIndex);
                                        }}
                                        onMouseDown={(event) => {
                                            if (!readonly) event.preventDefault();
                                        }}
                                        onPointerEnter={(event) => {
                                            onCellPointerEnter(event, rowIndex, colIndex);
                                        }}
                                        onClick={() => {
                                            onCellClick?.(rowIndex, colIndex);
                                        }}
                                        onDoubleClick={(event) => {
                                            onCellDoubleClick(event.currentTarget, rowIndex, colIndex, cellValue);
                                        }}
                                        className={cn(
                                            'make-shift-calendar__row-last-shift-cell',
                                            'relative flex min-h-0 min-w-0 items-center justify-center',
                                            readonly ? 'cursor-default' : 'cursor-pointer',
                                        )}
                                    >
                                        {isSelected && <span aria-hidden className={ABSOLUTE_SELECTION_BACKGROUND_LAYER_CLASS} />}
                                        <ShiftBadge
                                            shiftType={t}
                                            className={cn(
                                                'make-shift-calendar__row-last-shift-badge relative z-[10]',
                                                SHIFT_BADGE_SMALL_BASE,
                                                isSelected && SELECTED_LAST_SHIFT_BADGE_CLASS,
                                            )}
                                        />
                                    </button>
                                );
                            })}
                        </div>
                    </>
                )}

                <div
                    className="make-shift-calendar__row-days grid h-full min-w-0 items-stretch px-0"
                    data-attention-active={cellAttention ? 'true' : undefined}
                    style={{gridTemplateColumns: getDayGridTemplateColumns(days.length)}}
                >
                    {crosshairSelectionRect !== null && isCrosshairRowSelected ? (
                        <span
                            aria-hidden
                            data-selection-row-layer="true"
                            style={{gridRow: 1, gridColumn: `1 / span ${days.length}`}}
                            className={GRID_SELECTION_CROSSHAIR_LAYER_CLASS}
                        />
                    ) : null}
                    {crosshairSelectionRect !== null &&
                        !useDivisionGapLayers &&
                        days.map((_, j) => {
                            if (j < crosshairSelectionRect.left || j > crosshairSelectionRect.right) return null;

                            return (
                                <span
                                    key={`selected-col-${j}`}
                                    aria-hidden
                                    data-selection-column-layer="true"
                                    style={{gridRow: 1, gridColumn: j + 1}}
                                    className={GRID_SELECTION_CROSSHAIR_LAYER_CLASS}
                                />
                            );
                        })}
                    {selectionRect !== null &&
                        isRowSelected &&
                        days.map((_, j) => {
                            if (j < selectionRect.left || j > selectionRect.right) return null;

                            return (
                                <span
                                    key={`selected-cell-${j}`}
                                    aria-hidden
                                    data-selection-layer="true"
                                    style={{gridRow: 1, gridColumn: j + 1}}
                                    className={GRID_SELECTION_BACKGROUND_LAYER_CLASS}
                                />
                            );
                        })}
                    {days.map((day, j) => {
                        const shiftType = getCellShiftType(j);
                        const date = columns[j];
                        const cellLockKey = date ? `${shiftNurseId}|${date}` : null;
                        const isFixedCell = cellLockKey !== null && fixedCells[cellLockKey] === true;
                        const isRequestedCell = cellLockKey !== null && requestCells[cellLockKey] === true;
                        const isProtectedPreviewCell = isFixedCell || isRequestedCell;
                        const isDimmedRequestCell = cellLockKey !== null && dimmedRequestCells?.[cellLockKey] === true;
                        const showFixedStatusPin = isFixedCell && !isRequestedCell;
                        const isModifiedCell = cellLockKey !== null && cells[j] != null && !isFixedCell && !isRequestedCell;
                        const attentionKind =
                            cellAttention?.target === 'request' && isRequestedCell
                                ? 'request'
                                : cellAttention?.target === 'fixed' && showFixedStatusPin
                                  ? 'fixed'
                                  : null;
                        const isAttentionMuted = cellAttention !== null && attentionKind === null;
                        const reqId = isRequestedCell ? (wardReqShiftList[j] ?? null) : null;
                        const reqType = reqId != null ? idToType.get(reqId) : null;
                        const cellViolationList = showFaults ? violationsByDayCol.get(j) : undefined;
                        const cellViolations = getUniqueViolationsForDisplay(cellViolationList ?? []);
                        const hasCellViolations = cellViolations.length > 0;
                        const activeCellViolation =
                            activeViolationKey !== null
                                ? cellViolations.find((violation) => getViolationInstanceKey(violation) === activeViolationKey)
                                : undefined;
                        const isCellViolationDimmed = activeViolationKey !== null && hasCellViolations && !activeCellViolation;
                        const normalizedDayType = normalizeDayType(day.dayType);
                        const weekendBg = useDivisionGapLayers ? '' : getCalendarDayBackgroundClass(day.dayType);
                        const isSelected =
                            !readonly &&
                            selectionRect !== null &&
                            rowIndex >= selectionRect.top &&
                            rowIndex <= selectionRect.bottom &&
                            j >= selectionRect.left &&
                            j <= selectionRect.right;
                        const cellViolationPopoverTitle = t('page.makeShift.calendar.nurseDayLabel', {
                            name: displayNurseName,
                            day: day.day,
                        });

                        return (
                            <button
                                key={j}
                                type="button"
                                tabIndex={fixedCellPreview && cellLockKey === fixedPreviewTabStop ? 0 : -1}
                                id={tutorialCellId && j === 0 ? tutorialCellId : undefined}
                                data-day-index={j}
                                data-preview-row={fixedCellPreview ? rowIndex : undefined}
                                data-day-type={normalizedDayType}
                                data-duty-cell="true"
                                data-selected={isSelected || undefined}
                                data-violation-trigger={hasCellViolations ? 'true' : undefined}
                                data-violation-count={hasCellViolations ? cellViolations.length : undefined}
                                data-active-violation-cell={activeCellViolation ? 'true' : undefined}
                                data-dimmed-violation-cell={isCellViolationDimmed ? 'true' : undefined}
                                data-fixed-cell={showCellStatusPins && showFixedStatusPin ? 'true' : undefined}
                                data-request-cell={showCellStatusPins && isRequestedCell ? 'true' : undefined}
                                data-dimmed-request-cell={isDimmedRequestCell ? 'true' : undefined}
                                data-modified-cell={isModifiedCell ? 'true' : undefined}
                                data-attention-kind={attentionKind ?? undefined}
                                data-attention-muted={isAttentionMuted ? 'true' : undefined}
                                data-attention-nonce={attentionKind ? cellAttention?.nonce : undefined}
                                aria-disabled={fixedCellPreview && (isRequestedCell || cells[j] == null) ? true : undefined}
                                aria-pressed={fixedCellPreview && !isRequestedCell && cells[j] != null ? isFixedCell : undefined}
                                aria-label={
                                    fixedCellPreview
                                        ? t('aiAdjust.preparation.fixedCellLabel', {
                                              name: nurseName,
                                              date,
                                              shift: cells[j] ?? t('aiAdjust.preparation.emptyState'),
                                              state: t(
                                                  isRequestedCell
                                                      ? 'aiAdjust.preparation.requestedState'
                                                      : isFixedCell && cells[j] != null
                                                        ? 'aiAdjust.preparation.fixedState'
                                                        : 'aiAdjust.preparation.editableState',
                                              ),
                                          })
                                        : undefined
                                }
                                onFocus={fixedCellPreview && cellLockKey ? () => onFixedPreviewFocus(cellLockKey) : undefined}
                                aria-haspopup={!readonly ? 'listbox' : undefined}
                                onPointerDown={(event) => {
                                    onCellPointerDown(event, rowIndex, j);
                                }}
                                onMouseDown={(event) => {
                                    if (!readonly) event.preventDefault();
                                }}
                                onPointerEnter={(event) => {
                                    onCellPointerEnter(event, rowIndex, j);

                                    if (!hasCellViolations) {
                                        onViolationHoverEnd();

                                        return;
                                    }

                                    onViolationHoverStart(event.currentTarget, cellViolations, cellViolationPopoverTitle);
                                }}
                                onPointerLeave={hasCellViolations ? onViolationHoverEnd : undefined}
                                onPointerCancel={hasCellViolations ? onViolationHoverEnd : undefined}
                                onClick={(event) => {
                                    if (fixedCellPreview && (isRequestedCell || cells[j] == null)) return;

                                    onCellClick?.(rowIndex, j);

                                    if (hasCellViolations) {
                                        onViolationClick(event.currentTarget, cellViolations, cellViolationPopoverTitle);
                                    }
                                }}
                                onContextMenu={(event) => {
                                    onCellContextMenu(event, rowIndex, j);
                                }}
                                onDoubleClick={(event) => {
                                    onCellDoubleClick(event.currentTarget, rowIndex, j, cells[j] ?? null);
                                }}
                                style={{
                                    gridRow: 1,
                                    gridColumn: j + 1,
                                    zIndex: activeCellViolation ? 50 : undefined,
                                    paddingInline: DAY_CELL_PADDING_X,
                                }}
                                className={cn(
                                    'make-shift-calendar__day-cell',
                                    'group relative z-[10] flex h-full min-w-0 items-center justify-center border-0 bg-transparent p-0',
                                    fixedCellPreview && !isProtectedPreviewCell && 'opacity-[0.28]',
                                    fixedCellPreview && isRequestedCell
                                        ? 'cursor-not-allowed'
                                        : readonly && !fixedCellPreview
                                          ? 'cursor-default'
                                          : 'cursor-pointer',
                                    fixedCellPreview &&
                                        'focus-visible:z-[60] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-main-1',
                                    activeCellViolation && 'z-[50]',
                                    weekendBg,
                                )}
                            >
                                {reqType && shiftType && reqType.wardShiftTypeId !== shiftType.wardShiftTypeId && (
                                    <span
                                        className="make-shift-calendar__request-outline pointer-events-none absolute inset-[clamp(1px,0.18cqw,3px)] rounded-[clamp(4px,0.5cqw,7px)] border-[1.5px] opacity-70"
                                        style={{borderColor: reqType.color}}
                                        aria-hidden
                                    />
                                )}
                                {hasCellViolations && (
                                    <ViolationMarker violations={cellViolations} activeViolationKey={activeViolationKey} />
                                )}
                                <span
                                    data-active-violation-shift-badge={activeCellViolation ? 'true' : undefined}
                                    style={{
                                        maxWidth:
                                            Array.from(shiftType?.shortName ?? reqType?.shortName ?? '').length === 3
                                                ? showFaults
                                                    ? THREE_CHARACTER_CELL_VIOLATION_MAX_SIZE
                                                    : THREE_CHARACTER_CELL_MAX_SIZE
                                                : showFaults
                                                  ? SHIFT_BADGE_CELL_VIOLATION_MAX_SIZE
                                                  : SHIFT_BADGE_CELL_MAX_SIZE,
                                    }}
                                    className={cn(
                                        SHIFT_BADGE_CELL_WRAP,
                                        'transition-[filter,transform] duration-150 ease-out',
                                        activeCellViolation &&
                                            'z-[56] -translate-y-[1px] scale-[1.04] drop-shadow-[0_6px_8px_rgba(15,23,42,0.18)]',
                                    )}
                                >
                                    <span className="make-shift-calendar__shift-badge-surface @container flex size-full min-h-0 min-w-0">
                                        <ShiftBadge
                                            shiftType={shiftType}
                                            isOnlyRequest={isDimmedRequestCell || (shiftType === null && reqType !== null)}
                                            borderless={borderlessPreview}
                                            className={SHIFT_BADGE_CELL_BADGE}
                                        />
                                    </span>
                                    {annualLeaveDays
                                        ?.filter((day) => day.date === columns[j])
                                        .map((day) => (
                                            <span
                                                key={day.date}
                                                data-annual-leave-days={day.days}
                                                title={t('annualLeave.leaveTag', {count: day.days})}
                                                className="absolute -right-1 -bottom-1 z-[60] rounded bg-main-1 px-0.5 text-[8px] leading-3 text-white"
                                            >
                                                {day.days}
                                            </span>
                                        ))}
                                    {showCellStatusPins && (
                                        <CellStatusPins
                                            fixed={showFixedStatusPin}
                                            requested={isRequestedCell}
                                            fixedLabel={fixedStatusPinLabel}
                                            requestedLabel={requestStatusPinLabel}
                                        />
                                    )}
                                </span>
                            </button>
                        );
                    })}
                    {showFaults &&
                        violationContextSpanList.map(({startCol, span, violation: v}) => {
                            const tone = VIOLATION_TONE[v.level];
                            const contextTone = VIOLATION_CONTEXT_TONE[v.level];
                            const isActive = activeViolationKey === getViolationInstanceKey(v);
                            const isDimmed = activeViolationKey !== null && !isActive;

                            return (
                                <span
                                    key={`vio-context-${getViolationInstanceKey(v)}-${startCol}`}
                                    aria-hidden
                                    data-violation-context="true"
                                    data-violation-level={v.level}
                                    data-active-violation-context={isActive ? 'true' : undefined}
                                    data-dimmed-violation-context={isDimmed ? 'true' : undefined}
                                    style={{
                                        gridRow: 1,
                                        gridColumn: `${startCol + 1} / span ${span}`,
                                        opacity: isDimmed ? 0.12 : undefined,
                                        filter: isDimmed ? 'saturate(0.35)' : undefined,
                                        borderColor: isActive ? tone.border : 'transparent',
                                        borderWidth: isActive ? '1px' : 0,
                                        backgroundColor: isActive ? contextTone.activeSurface : contextTone.surface,
                                        margin: VIOLATION_INSET,
                                        boxShadow: isActive ? `inset 0 0 0 1px ${tone.border}` : `inset 0 -1px 0 ${contextTone.rail}`,
                                    }}
                                    className="make-shift-calendar__violation-context pointer-events-none z-[4] rounded-[clamp(5px,0.55cqw,8px)] transition-[box-shadow,filter,opacity,background-color,border-color] duration-150 ease-out"
                                />
                            );
                        })}
                    {showFaults &&
                        violationSpanList.map(({startCol, span, violation: v}) => {
                            const tone = VIOLATION_TONE[v.level];
                            const isHard = v.level === 'error';
                            const isActive = activeViolationKey === getViolationInstanceKey(v);
                            const isDimmed = activeViolationKey !== null && !isActive;
                            const zByLevel = v.level === 'error' ? 'z-[6]' : 'z-[5]';

                            return (
                                <span
                                    key={`vio-${getViolationInstanceKey(v)}-${startCol}`}
                                    aria-label={v.message}
                                    data-violation-level={v.level}
                                    data-active-violation={isActive ? 'true' : undefined}
                                    data-dimmed-violation={isDimmed ? 'true' : undefined}
                                    style={{
                                        gridRow: 1,
                                        gridColumn: `${startCol + 1} / span ${span}`,
                                        zIndex: isActive ? 48 : undefined,
                                        transform: isActive ? 'translateY(-1px)' : undefined,
                                        opacity: isDimmed ? 0.18 : undefined,
                                        filter: isDimmed ? 'saturate(0.35)' : undefined,
                                        borderColor: isActive || isHard ? tone.border : 'transparent',
                                        borderWidth: isActive ? '1.5px' : isHard ? '1.5px' : 0,
                                        backgroundColor: isActive
                                            ? v.level === 'error'
                                                ? 'rgba(217,45,32,0.13)'
                                                : 'rgba(245,158,11,0.13)'
                                            : tone.surface,
                                        margin: VIOLATION_INSET,
                                        boxShadow: isActive
                                            ? `0 5px 12px rgba(15,23,42,0.14), inset 0 0 0 1px ${tone.border}`
                                            : isHard
                                              ? `inset 0 0 0 1px ${tone.border}`
                                              : `inset 0 -1px 0 ${tone.rail}`,
                                    }}
                                    className={cn(
                                        'make-shift-calendar__violation',
                                        `make-shift-calendar__violation--${v.level}`,
                                        'pointer-events-none rounded-[clamp(5px,0.55cqw,8px)] transition-[box-shadow,filter,opacity,transform,background-color,border-color] duration-150 ease-out',
                                        isActive ? 'z-[48]' : zByLevel,
                                    )}
                                />
                            );
                        })}
                </div>
            </div>
        </>
    );
}

type TCalendarRowSummaryProps = {
    annualLeaveCells?: ReactNode;
    annualLeaveColumnCount?: number;
    cells: TDutyDoc['rows'][number]['cells'];
    days: TShift['days'];
    shortNameToType: Map<string, TWardShiftType>;
    summaryShiftTypes: TWardShiftType[];
    restCheck?: TRestCheckSummary;
    showRestCheckColumn: boolean;
};

/**
 * 행의 우측 합계 (D/E/N/O/WO) — division 카드 밖에 분리되어 배치된다.
 * 좌측 행과 동일한 height로 vertically 정렬된다.
 */
function CalendarRowSummary({
    cells,
    days,
    shortNameToType,
    summaryShiftTypes,
    restCheck,
    showRestCheckColumn,
    annualLeaveCells,
    annualLeaveColumnCount = 0,
}: TCalendarRowSummaryProps) {
    const {t} = useTypedTranslation();
    const countByType = (typeId: number) =>
        cells.filter((cell, j) => {
            const t = cell ? shortNameToType.get(cell) : null;
            const day = days[j];

            if (t?.wardShiftTypeId !== typeId) return false;

            return day != null;
        }).length;
    const restCheckLabel = formatSignedDays(restCheck?.differenceDays);
    const restCheckTitle =
        restCheck !== undefined
            ? t('page.makeShift.calendar.restCheckDetail', {
                  target: restCheck.targetDays,
                  assigned: restCheck.assignedDays,
                  carried: restCheck.carriedDays,
              })
            : undefined;

    return (
        <div
            className={cn(
                'make-shift-calendar__row-summary grid shrink-0 items-center justify-center justify-items-center self-stretch',
                ROW_SUMMARY_HEIGHT,
            )}
            style={{
                width: '100%',
                gridTemplateColumns: getSummaryGridTemplateColumns(summaryShiftTypes, showRestCheckColumn, annualLeaveColumnCount),
                gap: SUMMARY_GAP,
                paddingInline: SUMMARY_PADDING_X,
            }}
        >
            {summaryShiftTypes.map((t) => (
                <div
                    key={t.wardShiftTypeId}
                    className={cn(
                        'make-shift-calendar__row-summary-count',
                        'grid place-items-center',
                        SUMMARY_COUNT_TEXT_CLASS,
                        SUMMARY_CELL_HEIGHT,
                        SUMMARY_CELL_WIDTH,
                    )}
                    style={{color: t.color}}
                >
                    <span className="inline-flex min-w-[2ch] items-center justify-center text-center">
                        {countByType(t.wardShiftTypeId)}
                    </span>
                </div>
            ))}
            {showRestCheckColumn ? (
                <div
                    className={cn(
                        'make-shift-calendar__row-rest-check grid min-h-0 place-items-center rounded-[clamp(5px,0.55cqw,8px)] font-poppins text-[clamp(11px,0.9cqw,14px)] font-semibold whitespace-nowrap tabular-nums',
                        SUMMARY_CELL_HEIGHT,
                        restCheck === undefined || restCheck.differenceDays === 0
                            ? 'text-sub-2'
                            : restCheck.differenceDays < 0
                              ? 'text-red'
                              : 'text-main-1',
                    )}
                    title={restCheckTitle}
                >
                    {restCheckLabel}
                </div>
            ) : null}
            {annualLeaveCells}
        </div>
    );
}

function DivisionDailySummary({
    divisionLabel,
    separateOverallStatistics,
    ...summaryProps
}: Parameters<typeof DailySummary>[0] & {divisionLabel: string; separateOverallStatistics: boolean}) {
    const {t} = useTypedTranslation();
    const [expanded, setExpanded] = useState(false);
    const contentId = useId();

    return (
        <div className="make-shift-calendar__division-statistics mt-1 flex min-w-0 flex-col pb-1">
            <button
                type="button"
                aria-expanded={expanded}
                aria-controls={contentId}
                onClick={() => setExpanded((previous) => !previous)}
                onKeyDown={(event) => event.stopPropagation()}
                className="inline-flex max-w-full items-center gap-1 self-end rounded-md px-1 py-1 font-apple text-[12px] font-medium text-gray-4 transition-colors hover:bg-gray-7 hover:text-main-1 focus-visible:bg-main-light focus-visible:text-main-1"
            >
                <ChevronDown aria-hidden="true" className={cn('size-3 shrink-0 transition-transform', expanded && 'rotate-180')} />
                <span className="truncate">{t('page.makeShift.calendar.groupStatistics', {group: divisionLabel})}</span>
            </button>
            <div id={contentId} hidden={!expanded}>
                {expanded && <DailySummary {...summaryProps} />}
            </div>
            {separateOverallStatistics && (
                <div
                    aria-hidden="true"
                    className={cn(
                        'make-shift-calendar__overall-statistics-divider shrink-0 bg-gray-6 transition-[height,margin,opacity] duration-300 ease-out motion-reduce:transition-none',
                        expanded ? 'mt-4 mb-2 h-px opacity-100' : 'my-0 h-0 opacity-0',
                    )}
                />
            )}
        </div>
    );
}

function DailySummary({
    doc,
    rows = doc.rows,
    shortNameToType,
    summaryShiftTypes,
    leftGridTemplateColumns,
    showCarryColumn,
    showDragHandleColumn,
    showRestCheckColumn,
    annualLeaveColumnCount = 0,
    summaryGridWidth,
}: {
    doc: TDutyDoc;
    rows?: TDutyDoc['rows'];
    shortNameToType: Map<string, TWardShiftType>;
    summaryShiftTypes: TWardShiftType[];
    leftGridTemplateColumns: string;
    showCarryColumn: boolean;
    showDragHandleColumn: boolean;
    showRestCheckColumn: boolean;
    annualLeaveColumnCount?: number;
    summaryGridWidth: string;
}) {
    const countByDay = (j: number, typeId: number) =>
        rows.filter((row) => {
            const cell = row.cells[j] ?? null;

            if (!cell) return false;

            return shortNameToType.get(cell)?.wardShiftTypeId === typeId;
        }).length;

    return (
        <div
            className="make-shift-daily-summary mt-[clamp(4px,0.35cqw,8px)] flex w-full min-w-0 items-stretch"
            style={{gap: DIVISION_TO_SUMMARY_GAP}}
        >
            <div
                className="make-shift-daily-summary__rows flex min-w-0 flex-1 flex-col"
                style={{paddingLeft: DIVISION_PADDING_X, paddingRight: 0, gap: SUMMARY_GAP}}
            >
                {summaryShiftTypes.map((type) => (
                    <div
                        key={type.wardShiftTypeId}
                        data-shift-type-id={type.wardShiftTypeId}
                        className={cn('make-shift-daily-summary__row grid w-full min-w-0 items-center', DAILY_SUMMARY_ROW_HEIGHT)}
                        style={{gridTemplateColumns: leftGridTemplateColumns, columnGap: ROW_GAP_X}}
                    >
                        {showDragHandleColumn ? <div /> : null}
                        <div />
                        {showCarryColumn ? <div /> : null}
                        <div className="make-shift-daily-summary__label flex items-center justify-end">
                            <div
                                className={cn(
                                    'make-shift-daily-summary__label-badge',
                                    '@container grid place-items-center font-poppins font-semibold',
                                    SHIFT_BADGE_SUMMARY_ROW,
                                )}
                                style={{
                                    color: type.color,
                                    width: Array.from(type.shortName).length === 3 ? THREE_CHARACTER_SUMMARY_CELL_SIZE : undefined,
                                }}
                                title={type.shortName}
                            >
                                <span className="whitespace-nowrap" style={{fontSize: getShiftCodeTextSize(type.shortName)}}>
                                    {type.shortName}
                                </span>
                            </div>
                        </div>
                        <div
                            className="make-shift-daily-summary__cells grid h-full min-w-0 items-center px-0"
                            style={{gridTemplateColumns: getDayGridTemplateColumns(doc.columns.length)}}
                        >
                            {doc.columns.map((_d, j) => (
                                <div
                                    key={j}
                                    data-day-index={j}
                                    className={cn(
                                        'make-shift-daily-summary__cell grid h-full min-w-0 place-items-center',
                                        SUMMARY_COUNT_TEXT_CLASS,
                                    )}
                                    style={{color: type.color}}
                                >
                                    <span className="inline-flex min-w-[2ch] items-center justify-center text-center">
                                        {countByDay(j, type.wardShiftTypeId)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>

            <DailySummarySpacer
                summaryShiftTypes={summaryShiftTypes}
                showRestCheckColumn={showRestCheckColumn}
                annualLeaveColumnCount={annualLeaveColumnCount}
                summaryGridWidth={summaryGridWidth}
            />
        </div>
    );
}

/**
 * DailySummary의 우측 폭을 body의 row-summary 폭과 정확히 맞추는 spacer.
 * 보이지는 않지만 row-summary와 동일한 size의 placeholder를 그려서
 * 좌측 영역(carrier-card)의 width가 body division-card와 1px도 어긋나지 않도록 한다.
 *
 * row-summary와 daily-summary가 같은 summaryShiftTypes를 표시하므로 spacer도 동일 폭을 갖는다.
 */
function DailySummarySpacer({
    summaryShiftTypes,
    showRestCheckColumn,
    annualLeaveColumnCount = 0,
    summaryGridWidth,
}: {
    summaryShiftTypes: TWardShiftType[];
    showRestCheckColumn: boolean;
    annualLeaveColumnCount?: number;
    summaryGridWidth: string;
}) {
    return (
        <div
            className="make-shift-daily-summary__spacer grid shrink-0 items-center justify-center justify-items-center"
            style={{
                width: summaryGridWidth,
                gridTemplateColumns: getSummaryGridTemplateColumns(summaryShiftTypes, showRestCheckColumn, annualLeaveColumnCount),
                gap: SUMMARY_GAP,
                paddingInline: SUMMARY_PADDING_X,
            }}
            aria-hidden
        >
            {summaryShiftTypes.map((_, i) => (
                <div key={i} className={cn(SUMMARY_CELL_HEIGHT, SUMMARY_CELL_WIDTH)} />
            ))}
            {showRestCheckColumn ? <div className={cn(SUMMARY_CELL_HEIGHT)} /> : null}
            {Array.from({length: annualLeaveColumnCount}, (_, index) => (
                <div key={`annual-${index}`} className={SUMMARY_CELL_HEIGHT} />
            ))}
        </div>
    );
}
