import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {clearTrialEditorReturn, readTrialEditorReturn, saveTrialEditorReturn, trialEditorPath} from './trial-editor-return';

const input = {accountId: 7, wardId: 11, scopeId: 'ward-scope', trialId: 'trial-1', path: '/make?year=2027&month=1&shiftTeamId=12&step=4'};

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('trial editor return', () => {
    it('preserves the original month, team and editor step, excluding provider credentials', () => {
        saveTrialEditorReturn({...input, path: `${input.path}&authKey=private-auth&customerKey=private-customer&registration=private-id`});
        expect(readTrialEditorReturn(7, 'trial-1', 'ward-scope')?.path).toBe(input.path);
        expect(JSON.stringify({...sessionStorage})).not.toMatch(/private-auth|private-customer|private-id/);
    });

    it('serializes only allowlisted return metadata', () => {
        saveTrialEditorReturn(Object.assign({}, input, {authKey: 'never-persist', customerKey: 'never-persist'}));
        expect(JSON.stringify({...sessionStorage})).not.toContain('never-persist');
    });

    it.each([
        'https://evil.example/make',
        '//evil.example/make',
        '/billing',
        '/make/../billing',
        '/make?month=13',
        '/make?step=0',
        '/make?shiftTeamId=1.5',
    ])('rejects an unsafe return path %s', (path) => {
        expect(trialEditorPath(path)).toBeNull();
        expect(() => saveTrialEditorReturn({...input, path})).toThrow();
    });

    it('does not reuse a return context for another account, scope or trial', () => {
        saveTrialEditorReturn(input);
        expect(readTrialEditorReturn(8, 'trial-1', 'ward-scope')).toBeNull();
        expect(readTrialEditorReturn(7, 'trial-2', 'ward-scope')).toBeNull();
        expect(readTrialEditorReturn(7, 'trial-1', 'other-scope')).toBeNull();
    });

    it('expires old context instead of returning to an unrelated old schedule', () => {
        const now = Date.now();

        vi.spyOn(Date, 'now').mockReturnValue(now);
        saveTrialEditorReturn(input);
        vi.spyOn(Date, 'now').mockReturnValue(now + 25 * 60 * 60 * 1000);
        expect(readTrialEditorReturn(7, 'trial-1', 'ward-scope')).toBeNull();
    });

    it('clears the context after returning', () => {
        saveTrialEditorReturn(input);
        clearTrialEditorReturn();
        expect(readTrialEditorReturn(7, 'trial-1', 'ward-scope')).toBeNull();
    });

    it('reports unavailable storage so registration can be stopped', () => {
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('Storage unavailable');
        });
        expect(() => saveTrialEditorReturn(input)).toThrow('Storage unavailable');
    });
});
