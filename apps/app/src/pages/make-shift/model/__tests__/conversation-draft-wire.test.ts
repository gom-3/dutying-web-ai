import {beforeEach, describe, expect, it, vi} from 'vitest';
import {conversationApi, type TConversationDetail, type TConversationOperation} from '../schedule-conversation-api';

const {get, put} = vi.hoisted(() => ({get: vi.fn(), put: vi.fn()}));

vi.mock('@/shared/api/client', () => ({default: {get, put}}));

const current = {
    conversation: {conversationId: 7, revision: 3},
    turns: [{sequence: 1}],
    operations: [{sequence: 2, executionStatus: 'SUCCEEDED'}],
} as TConversationDetail;
const request = {expectedRevision: 3, cells: [], rowOrder: []};
const saved = {conversation: {conversationId: 7, revision: 4}, contextHash: 'new', draft: {versionId: 'normalized'}};
const full = {...saved, operations: [], turns: [{sequence: 3}]};
const api = conversationApi(1, 2);
const path = '/wards/1/shift-teams/2/schedule/conversations/7/draft';

beforeEach(() => vi.resetAllMocks());

describe('draft history negotiation', () => {
    it('reuses only acknowledged history, keeping the new server version and context', async () => {
        put.mockResolvedValue({data: {...saved, unchangedHistoryThrough: 2}});

        const detail = await api.sync(7, request, current);

        expect(put).toHaveBeenCalledWith(path + '?historyThrough=2', request, {suppressErrorToast: true});
        expect(detail).toEqual({...saved, turns: current.turns, operations: current.operations});
        expect(get).not.toHaveBeenCalled();
    });
    it('keeps an old server or a concurrently extended history authoritative', async () => {
        put.mockResolvedValue({data: full});
        expect(await api.sync(7, request, current)).toEqual(full);
        expect(get).not.toHaveBeenCalled();
    });
    it.each(['RUNNING', 'FAILED', 'UNKNOWN', 'RESULT_READY'] as const)('requests full history for %s', async (executionStatus) => {
        put.mockResolvedValue({data: full});

        const op: TConversationOperation = {...current.operations[0]!, executionStatus};

        await api.sync(7, request, {...current, operations: [op]});
        expect(put.mock.calls[0]![0]).toBe(path);
    });
    it('never reuses a partial or foreign history', async () => {
        put.mockResolvedValue({data: full});
        await api.sync(7, request, {...current, turns: []});
        await api.sync(7, request, {...current, conversation: {...current.conversation, conversationId: 8}});
        await api.sync(7, {...request, expectedRevision: 4}, current);
        expect(put.mock.calls.every(([url]) => !url.includes('?'))).toBe(true);
    });
    it('reconciles a mismatched response by GET without issuing another write', async () => {
        put.mockResolvedValue({data: {...saved, unchangedHistoryThrough: 1}});
        get.mockResolvedValue({data: full});
        expect(await api.sync(7, request, current)).toEqual(full);
        expect(put).toHaveBeenCalledOnce();
        expect(get).toHaveBeenCalledOnce();
    });
});
