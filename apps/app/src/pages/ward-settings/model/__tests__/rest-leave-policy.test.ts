import Holidays from 'date-holidays';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import type {TWardShiftType} from '@/entities';
import i18n from '@/i18n';
import {
    DEFAULT_REST_LEAVE_POLICY,
    getDefaultCountedRestShiftTypeIds,
    getMonthlyRestTarget,
    getPublicHolidayDaysForPolicy,
    normalizeRestLeavePolicy,
    resolveCountedRestShiftTypeIds,
} from '../rest-leave-policy';

const shiftTypes: TWardShiftType[] = [
    {
        wardShiftTypeId: 1,
        name: '오프',
        shortName: 'O',
        startTime: '',
        endTime: '',
        color: '#465B7A',
        isDefault: true,
        isOff: true,
        isCounted: false,
        classification: 'OFF',
    },
    {
        wardShiftTypeId: 2,
        name: '휴가',
        shortName: 'A',
        startTime: '',
        endTime: '',
        color: '#7C8AF2',
        isDefault: false,
        isOff: true,
        isCounted: false,
        classification: 'OTHER_LEAVE',
    },
    {
        wardShiftTypeId: 3,
        name: '데이',
        shortName: 'D',
        startTime: '07:00',
        endTime: '15:00',
        color: '#63C8B8',
        isDefault: true,
        isOff: false,
        isCounted: true,
        classification: 'DAY',
    },
];

beforeEach(() => i18n.changeLanguage('ko'));

describe('rest leave policy', () => {
    it('reuses annual holiday calculations across months and retains previous-year holidays in January', () => {
        const getHolidays = vi.spyOn(Holidays.prototype, 'getHolidays');

        try {
            for (let month = 1; month <= 12; month += 1) {
                getPublicHolidayDaysForPolicy(2032, month, {holidayCountry: 'KR', holidayRegion: null});
            }

            expect(getHolidays.mock.calls.map(([year]) => year)).toEqual([2031, 2032]);
            expect(getPublicHolidayDaysForPolicy(2032, 1, {holidayCountry: 'KR', holidayRegion: null}).map(({day}) => day)).toContain(1);
            expect(getHolidays).toHaveBeenCalledTimes(2);
        } finally {
            getHolidays.mockRestore();
        }
    });

    it('skips holiday calculation when it cannot affect the rest target', () => {
        const getHolidays = vi.spyOn(Holidays.prototype, 'getHolidays');

        try {
            expect(getMonthlyRestTarget({...DEFAULT_REST_LEAVE_POLICY, enabled: false}, 2040, 1).targetDays).toBe(0);
            expect(getMonthlyRestTarget({...DEFAULT_REST_LEAVE_POLICY, includeHolidays: false}, 2040, 1).targetDays).toBe(9);
            expect(getHolidays).not.toHaveBeenCalled();
        } finally {
            getHolidays.mockRestore();
        }
    });

    it('서버가 보낸 목표를 계산하지 않고 그대로 쓴다', () => {
        const getHolidays = vi.spyOn(Holidays.prototype, 'getHolidays');

        try {
            const sent = {year: 2041, month: 2, targetDays: 17, holidayDays: 3};
            const policy = normalizeRestLeavePolicy({holidayCountry: 'KR', monthlyTargets: [sent]});

            expect(getMonthlyRestTarget(policy, 2041, 2)).toEqual(sent);
            expect(getMonthlyRestTarget({...policy, enabled: false}, 2041, 2).targetDays).toBe(0);
            expect(getHolidays).not.toHaveBeenCalled();
        } finally {
            getHolidays.mockRestore();
        }
    });

    it.each([
        ['주 2일', 2026, 6, {weeklyOffDays: 2, includeHolidays: false}, 8, 0],
        ['같은 5주 상당이어도 실제 주말 수', 2026, 8, {weeklyOffDays: 2, includeHolidays: false}, 10, 0],
        ['주 1일은 일요일', 2026, 8, {weeklyOffDays: 1, includeHolidays: false}, 5, 0],
        ['주 3일은 금~일요일', 2026, 8, {weeklyOffDays: 3, includeHolidays: false}, 14, 0],
        ['평일 공휴일만 더함', 2026, 8, {weeklyOffDays: 2, holidayCountry: 'KR'}, 11, 1],
        ['월 고정', 2026, 9, {targetMode: 'fixed', fixedMonthlyOffDays: 6, holidayCountry: 'KR'}, 8, 2],
    ] as const)('서버 값이 없으면 웹이 센다: %s', (_name, year, month, patch, targetDays, holidayDays) => {
        expect(getMonthlyRestTarget({...DEFAULT_REST_LEAVE_POLICY, ...patch}, year, month)).toEqual({targetDays, holidayDays});
    });

    it('기본값은 휴무 계열 근무유형을 모두 휴무일로 계산한다', () => {
        expect(getDefaultCountedRestShiftTypeIds(shiftTypes)).toEqual([1, 2]);
        expect(resolveCountedRestShiftTypeIds(DEFAULT_REST_LEAVE_POLICY, shiftTypes)).toEqual([1, 2]);
    });

    it('선택한 근무유형만 휴무일로 계산한다', () => {
        expect(resolveCountedRestShiftTypeIds({...DEFAULT_REST_LEAVE_POLICY, countedRestShiftTypeIds: [2, 3]}, shiftTypes)).toEqual([2]);
    });

    it('예전 OFF만 세는 저장값은 OFF 분류만 선택한다', () => {
        expect(resolveCountedRestShiftTypeIds({...DEFAULT_REST_LEAVE_POLICY, leaveCountMode: 'offOnly'}, shiftTypes)).toEqual([1]);
    });

    it('선택한 국가 공휴일을 여러 날인 연휴까지 날짜별로 계산한다', () => {
        expect(getPublicHolidayDaysForPolicy(2026, 9, {holidayCountry: 'KR', holidayRegion: null}).map(({day}) => day)).toEqual([
            24, 25, 26,
        ]);
        expect(getPublicHolidayDaysForPolicy(2026, 9, {holidayCountry: 'JP', holidayRegion: null}).map(({day}) => day)).toEqual([
            21, 22, 23,
        ]);
        expect(getPublicHolidayDaysForPolicy(2026, 9, {holidayCountry: 'US', holidayRegion: null}).map(({day}) => day)).toEqual([7]);
        expect(getPublicHolidayDaysForPolicy(2026, 9, {holidayCountry: 'CN', holidayRegion: null}).map(({day}) => day)).toEqual([25]);
        expect(getPublicHolidayDaysForPolicy(2026, 9, {holidayCountry: 'TH', holidayRegion: null})).toEqual([]);
        expect(getPublicHolidayDaysForPolicy(2026, 9, {holidayCountry: 'VN', holidayRegion: null}).map(({day}) => day)).toEqual([2]);
    });

    it('국가별 공휴일 중 실제 주말과 겹치지 않는 날만 목표 휴무일에 더한다', () => {
        const policy = {...DEFAULT_REST_LEAVE_POLICY, targetMode: 'weekly' as const, weeklyOffDays: 2};

        expect(getMonthlyRestTarget({...policy, holidayCountry: 'KR'}, 2026, 9).targetDays).toBe(10);
        expect(getMonthlyRestTarget({...policy, holidayCountry: 'JP'}, 2026, 9).targetDays).toBe(11);
        expect(getMonthlyRestTarget({...policy, holidayCountry: 'US'}, 2026, 9).targetDays).toBe(9);
        expect(getMonthlyRestTarget({...policy, holidayCountry: 'CN'}, 2026, 9).targetDays).toBe(9);
        expect(getMonthlyRestTarget({...policy, holidayCountry: 'TH'}, 2026, 9).targetDays).toBe(8);
        expect(getMonthlyRestTarget({...policy, holidayCountry: 'VN'}, 2026, 9).targetDays).toBe(9);
        expect(getMonthlyRestTarget({...policy, includeHolidays: false}, 2026, 9).targetDays).toBe(8);
    });

    it('알 수 없는 저장값은 단순 기본 정책으로 정규화한다', () => {
        expect(normalizeRestLeavePolicy({targetMode: 'manual', leaveCountMode: 'custom'})).toEqual({
            ...DEFAULT_REST_LEAVE_POLICY,
            holidayCountry: 'KR',
        });
    });

    it('휴무일 계산 사용 여부를 저장값에서 정규화한다', () => {
        expect(normalizeRestLeavePolicy({enabled: false})).toMatchObject({enabled: false});
        expect(normalizeRestLeavePolicy({enabled: 'yes'})).toMatchObject({enabled: true});
    });
});

describe('explicit holiday locations', () => {
    it('distinguishes UK regions and keeps their caches separate', () => {
        const england = {holidayCountry: 'GB' as const, holidayRegion: 'ENG'};
        const scotland = {...england, holidayRegion: 'SCT'};

        expect(getPublicHolidayDaysForPolicy(2026, 1, england).map((d) => d.day)).toEqual([1]);
        expect(getPublicHolidayDaysForPolicy(2026, 1, scotland).map((d) => d.day)).toEqual([1, 2]);
        expect(getPublicHolidayDaysForPolicy(2026, 1, england).map((d) => d.day)).toEqual([1]);
    });
    it('supports Ireland and European regional holidays', () => {
        expect(getPublicHolidayDaysForPolicy(2026, 3, {holidayCountry: 'IE', holidayRegion: null}).map((d) => d.day)).toContain(17);
        expect(getPublicHolidayDaysForPolicy(2026, 1, {holidayCountry: 'DE', holidayRegion: 'BW'}).map((d) => d.day)).toContain(6);
        expect(getPublicHolidayDaysForPolicy(2026, 1, {holidayCountry: 'DE', holidayRegion: 'BE'}).map((d) => d.day)).not.toContain(6);
    });
    it('fills a missing or unknown country from the display language', async () => {
        expect(normalizeRestLeavePolicy({holidayCountry: 'XX'}).holidayCountry).toBe('KR');
        await i18n.changeLanguage('ja');
        expect(normalizeRestLeavePolicy({holidayCountry: null}).holidayCountry).toBe('JP');
        expect(normalizeRestLeavePolicy({holidayCountry: 'GB', holidayRegion: 'SCT'})).toMatchObject({
            holidayCountry: 'GB',
            holidayRegion: 'SCT',
        });
    });
    it('does not count holidays without a usable location', () => {
        expect(getPublicHolidayDaysForPolicy(2026, 9, DEFAULT_REST_LEAVE_POLICY)).toEqual([]);
        expect(getPublicHolidayDaysForPolicy(2026, 1, {holidayCountry: 'GB', holidayRegion: null})).toEqual([]);
        expect(normalizeRestLeavePolicy({holidayCountry: 'KR', holidayRegion: 'SCT'}).holidayRegion).toBeNull();
    });
});
