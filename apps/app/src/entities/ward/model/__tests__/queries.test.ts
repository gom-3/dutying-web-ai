import {QueryClient, QueryObserver} from '@tanstack/react-query';
import {AxiosError} from 'axios';
import {describe, expect, it, vi} from 'vitest';
import {WardAPI} from '@/shared/api';
import {WAITING_NURSES_REFETCH_INTERVAL_MS, wardQueryKeys, wardQueryOptions} from '../queries';

vi.mock('@/shared/api', () => ({
    WardAPI: {
        getWaitingNurses: vi.fn(),
    },
}));

describe('wardQueryOptions', () => {
    it('keeps waiting nurse requests fresh without polling in the background', () => {
        expect(wardQueryOptions.waitingNurses(1)).toMatchObject({
            queryKey: wardQueryKeys.waitingNurses(1),
            refetchInterval: expect.any(Function),
            refetchIntervalInBackground: false,
            refetchOnReconnect: true,
            refetchOnWindowFocus: true,
        });
        expect(WAITING_NURSES_REFETCH_INTERVAL_MS).toBe(30_000);
    });

    it('pauses polling on 403 and resumes after an authorized response', async () => {
        const client = new QueryClient({defaultOptions: {queries: {retry: false}}});
        const options = wardQueryOptions.waitingNurses(1);
        const observer = new QueryObserver(client, options);
        const interval = options.refetchInterval;
        if (typeof interval !== 'function') throw new Error('Expected a dynamic refetch interval');
        const denied = new AxiosError('Forbidden');
        denied.response = {status: 403} as AxiosError['response'];
        const unavailable = new AxiosError('Unavailable');
        unavailable.response = {status: 503} as AxiosError['response'];
        try {
            vi.mocked(WardAPI.getWaitingNurses).mockRejectedValueOnce(denied);
            await observer.refetch();
            expect(interval(observer.getCurrentQuery())).toBe(false);

            vi.mocked(WardAPI.getWaitingNurses).mockResolvedValueOnce([]);
            await observer.refetch();
            expect(interval(observer.getCurrentQuery())).toBe(WAITING_NURSES_REFETCH_INTERVAL_MS);

            vi.mocked(WardAPI.getWaitingNurses).mockRejectedValueOnce(unavailable);
            await observer.refetch();
            expect(interval(observer.getCurrentQuery())).toBe(WAITING_NURSES_REFETCH_INTERVAL_MS);
        } finally {
            client.clear();
        }
    });
});
