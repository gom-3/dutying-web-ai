import {describe, expect, it} from 'vitest';
import {aiChatUsage, aiFillUsage, isAiAllowanceExhausted} from './ai-fill-usage';
import type {Usage, UsageLot} from './api';

const usage = (meter: Usage['meter'], used: number, reserved: number, granted: number, lots: UsageLot[] = []): Usage => ({
    meter,
    used,
    reserved,
    granted,
    remaining: granted - used - reserved,
    lots,
    enforced: true,
});

describe('unified AI fill allowance', () => {
    it('uses the v2 allowance directly without adding legacy or duplicate balances', () => {
        const shared = usage('AI_FILL', 8, 2, 30);

        expect(aiFillUsage({usage: [shared, usage('PARTIAL_ADJUST', 0, 0, 10)]})).toBe(shared);
    });
    it('counts historical adjustment uses and reservations within 30 rather than granting 40', () => {
        expect(aiFillUsage({usage: [usage('FULL_GENERATE', 6, 1, 30), usage('PARTIAL_ADJUST', 2, 1, 10)]})).toMatchObject({
            meter: 'AI_FILL',
            granted: 30,
            used: 8,
            reserved: 2,
            remaining: 20,
        });
    });
    it('preserves paid legacy adjustment credits without letting base debt swallow them', () => {
        const paid: UsageLot = {
            id: 'paid',
            source: 'PURCHASE',
            meter: 'PARTIAL_ADJUST',
            granted: 5,
            consumed: 0,
            reserved: 0,
            available: 5,
            expiresAt: null,
        };

        expect(aiFillUsage({usage: [usage('FULL_GENERATE', 30, 0, 30), usage('PARTIAL_ADJUST', 10, 0, 15, [paid])]})).toMatchObject({
            granted: 35,
            remaining: 5,
            lots: [{id: 'paid', available: 5}],
        });
    });
    it('keeps missing allowance unknown and inherits the unified restriction', () => {
        expect(aiFillUsage({usage: []})).toBeUndefined();
        expect(aiFillUsage({usage: [usage('FULL_GENERATE', 0, 0, 30)], restrictionStates: {AI_FILL: false}})?.enforced).toBe(false);
    });
});

describe('independent Free allowances', () => {
    it.each([
        {generation: 1, chat: 0},
        {generation: 0, chat: 3},
    ])('does not share generation $generation with chat $chat', ({generation, chat}) => {
        const full = usage('FULL_GENERATE', 1 - generation, 0, 1);
        const partial = usage('PARTIAL_ADJUST', 3 - chat, 0, 3);
        const entitlement = {separateAiAllowances: true, usage: [usage('AI_FILL', 0, 0, 30), full, partial]};

        expect(aiFillUsage(entitlement)).toBe(full);
        expect(aiChatUsage(entitlement)).toBe(partial);
        expect(isAiAllowanceExhausted(aiFillUsage(entitlement))).toBe(generation === 0);
        expect(isAiAllowanceExhausted(aiChatUsage(entitlement))).toBe(chat === 0);
    });
    it('keeps missing split meters unknown instead of falling back to the shared balance', () => {
        const entitlement = {separateAiAllowances: true, usage: [usage('AI_FILL', 0, 0, 30)]};

        expect(aiFillUsage(entitlement)).toBeUndefined();
        expect(aiChatUsage(entitlement)).toBeUndefined();
        expect(isAiAllowanceExhausted(undefined)).toBe(false);
    });
    it('uses each meter restriction independently and does not infer splitting from plan policy', () => {
        const full = {...usage('FULL_GENERATE', 1, 0, 1), enforced: false};
        const partial = usage('PARTIAL_ADJUST', 3, 0, 3);
        const entitlement = {separateAiAllowances: true, usage: [full, partial], restrictionStates: {AI_FILL: true}};

        expect(isAiAllowanceExhausted(aiFillUsage(entitlement))).toBe(false);
        expect(isAiAllowanceExhausted(aiChatUsage(entitlement))).toBe(true);

        const shared = usage('AI_FILL', 1, 2, 30);

        expect(aiChatUsage({usage: [shared, partial]})).toBe(shared);
        expect(aiFillUsage({usage: [shared, full]})).toBe(shared);
    });
});
