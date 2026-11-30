import type {AxiosAdapter} from 'axios';
import {afterEach, describe, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import {SERVICE_REGION_STORAGE_KEY} from '@/shared/i18n/locale';
import axiosInstance from '../../client';
import WardAPI from '..';

const originalAdapter = axiosInstance.defaults.adapter;
const originalRegion = localStorage.getItem(SERVICE_REGION_STORAGE_KEY);

afterEach(async () => {
    axiosInstance.defaults.adapter = originalAdapter;

    if (originalRegion === null) localStorage.removeItem(SERVICE_REGION_STORAGE_KEY);
    else localStorage.setItem(SERVICE_REGION_STORAGE_KEY, originalRegion);

    await i18n.changeLanguage('ko');
});

describe('localized team creation requests', () => {
    it.each([
        ['ko', 'ko-KR', '간호사 2팀'],
        ['en', 'en-US', 'Nurse Team 2'],
        ['ja', 'ja-JP', '看護師2チーム'],
        ['zh', 'zh-CN', '护士2团队'],
        ['zh-TW', 'zh-TW', '護理師2團隊'],
        ['th', 'th-TH', 'ทีมพยาบาล 2'],
        ['vi', 'vi-VN', 'Đội điều dưỡng 2'],
    ])('sends %s language to the V2 endpoint in one request even in the Korean service region', async (language, locale, name) => {
        localStorage.setItem(SERVICE_REGION_STORAGE_KEY, 'KR');
        await i18n.changeLanguage(language);

        const team = {shiftTeamId: 22, name, nurses: [], divisions: []};
        const request = vi.fn<AxiosAdapter>(async (config) => ({
            config,
            data: team,
            status: 200,
            statusText: 'OK',
            headers: {},
        }));

        axiosInstance.defaults.adapter = request;

        await expect(WardAPI.createShiftTeam(7)).resolves.toEqual(team);
        expect(request).toHaveBeenCalledOnce();
        expect(request.mock.calls[0]?.[0].url).toBe('/wards/7/shift-teams/v2');
        expect(request.mock.calls[0]?.[0].method).toBe('post');
        expect(request.mock.calls[0]?.[0].headers.get('Accept-Language')).toBe(locale);
        expect(request.mock.calls[0]?.[0].data).toBeUndefined();
    });
});
