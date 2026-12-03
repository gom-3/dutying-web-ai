import {describe, expect, it} from 'vitest';
import {isAiChatAdjustmentAllowed} from './ai-chat-adjustment';
import type {Entitlement} from './api';

const entitlement = (features: Record<string, boolean>) => ({policy: {features}}) as Pick<Entitlement, 'policy'>;

describe('AI chat adjustment entitlement', () => {
    it('preserves older server responses without a feature flag', () => {
        expect(isAiChatAdjustmentAllowed(undefined)).toBe(true);
        expect(isAiChatAdjustmentAllowed(entitlement({}))).toBe(true);
    });

    it('follows the explicit administrator setting independently of the plan name', () => {
        expect(isAiChatAdjustmentAllowed(entitlement({AI_CHAT_ADJUST: false}))).toBe(false);
        expect(isAiChatAdjustmentAllowed(entitlement({AI_CHAT_ADJUST: true}))).toBe(true);
    });
});
