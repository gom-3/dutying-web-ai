import {act, renderHook} from '@testing-library/react';
import {beforeEach, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import {useCommercialContext, useWardEntitlement} from './api';

const {query} = vi.hoisted(() => ({query: vi.fn()}));

vi.mock('@tanstack/react-query', () => ({useQuery: query}));
vi.mock('@/features/auth/model/store', () => ({
    default: (selector: (state: object) => unknown) => selector({wardId: 12, accountId: 1, accessToken: 'test-token'}),
}));
vi.mock('@/features/auth/model/admin-token', () => ({isWardAdminAccessToken: () => true}));
vi.mock('@/shared/api/client', () => ({adminAxiosInstance: {get: vi.fn()}}));

beforeEach(() => {
    query.mockReset();
});

it('hides cached limits immediately when enforcement is turned off while billing stays enabled', () => {
    let enforcementEnabled = true;

    const cached = {plan: 'FREE', capacity: {overLimit: true}};

    query.mockImplementation((options: {queryKey: unknown[]}) =>
        options.queryKey.includes('context') ? {data: {enabled: true, enforcementEnabled, scopes: []}} : {data: cached},
    );

    const {result, rerender} = renderHook(() => useWardEntitlement());

    expect(result.current.data).toBe(cached);
    expect(query.mock.calls[1][0].enabled).toBe(true);
    enforcementEnabled = false;
    rerender();
    expect(result.current.data).toBeUndefined();
    expect(query.mock.calls[3][0].enabled).toBe(false);
});

it('uses a new entitlement cache entry when an individual restriction changes', () => {
    let restrictionStates = {BOARD_CREATE: true, STAFF_CAPACITY: true};

    const cached = {capacity: {used: 20, purchased: 10, overLimit: true}, usage: [], allowedActions: []};

    query.mockImplementation((options: {queryKey: unknown[]}) =>
        options.queryKey.includes('context')
            ? {data: {enabled: true, enforcementEnabled: true, restrictionStates, scopes: []}}
            : {data: cached},
    );

    const {result, rerender} = renderHook(() => useWardEntitlement());
    const previousKey = query.mock.calls[1][0].queryKey;

    restrictionStates = {BOARD_CREATE: false, STAFF_CAPACITY: false};
    rerender();
    expect(query.mock.calls[3][0].queryKey).not.toEqual(previousKey);
    expect(result.current.data?.capacity.overLimit).toBe(false);
    expect(result.current.data?.restrictionStates?.BOARD_CREATE).toBe(false);
});

it('loads explicitly enabled monthly Free/chat capabilities without enabling unrelated plan quotas', () => {
    let freeMonthlyAiEnabled = true;

    const cached = {plan: 'FREE', usage: []};

    query.mockImplementation((options: {queryKey: unknown[]}) =>
        options.queryKey.includes('context')
            ? {data: {enabled: true, enforcementEnabled: false, freeMonthlyAiEnabled, scopes: []}}
            : {data: cached},
    );

    const {result, rerender} = renderHook(() => useWardEntitlement());

    expect(query.mock.calls[1][0].enabled).toBe(true);
    expect(result.current.data).toBe(cached);

    const key = query.mock.calls[1][0].queryKey;

    freeMonthlyAiEnabled = false;
    rerender();
    expect(query.mock.calls[3][0].enabled).toBe(false);
    expect(query.mock.calls[3][0].queryKey).not.toEqual(key);
    expect(result.current.data).toBeUndefined();
});

it.each(['en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])('keeps ward access and removes cached Korean limits in %s', async (language) => {
    const scopes = [{type: 'WARD', ref: '12', scopeId: 'ward-12', role: 'OWNER', name: 'Ward'}];
    const cached = {plan: 'FREE', usage: [], capacity: {overLimit: true}};

    query.mockImplementation((options: {queryKey: unknown[]}) =>
        options.queryKey.includes('context')
            ? {data: {enabled: true, enforcementEnabled: true, freeMonthlyAiEnabled: true, restrictionStates: {AI_FULL: true}, scopes}}
            : {data: cached},
    );

    const {result} = renderHook(() => ({context: useCommercialContext(), entitlement: useWardEntitlement()}));

    expect(result.current.entitlement.data).toMatchObject(cached);
    await act(async () => void (await i18n.changeLanguage(language)));
    expect(result.current.entitlement.data).toBeUndefined();
    expect(result.current.context.data?.enabled).toBe(true);
    expect(result.current.context.data?.scopes).toBe(scopes);
    expect(result.current.context.data?.billingLanguageEnabled).toBe(false);
    expect(result.current.context.data?.freeMonthlyAiEnabled).toBe(false);
    expect(result.current.context.data?.restrictionStates?.AI_FULL).toBe(false);
    await act(async () => void (await i18n.changeLanguage('ko')));
    expect(result.current.entitlement.data).toMatchObject(cached);
});
