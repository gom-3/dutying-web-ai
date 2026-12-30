import type {TAutofillResponse} from '@dutying/api/ward';
import {afterEach, describe, expect, it} from 'vitest';
import i18n from '@/i18n';
import {cleanup, render, screen} from '@/shared/util/test-utils';
import {response} from '../../../../model/__tests__/fixtures/intent-first';
import {AiConversationResult} from '../ai-conversation-result';

function renderAppliedGeneration(result: TAutofillResponse) {
    render(
        <AiConversationResult
            operation={{
                operationId: 'staffing:1',
                sequence: 1,
                operationType: 'GENERATE',
                fillPolicy: null,
                sourceVersionId: 'source:1',
                resultVersionId: 'result:1',
                interpretationId: null,
                baseRevision: 0,
                executionStatus: 'SUCCEEDED',
                applyStatus: 'APPLIED',
                failureReason: null,
                result,
                createdAt: '',
            }}
            attempt={1}
            appliedLocally
            copy={(ko) => ko}
        />,
    );
}

function validGeneration() {
    return response({
        operationType: 'GENERATE',
        approvable: true,
        engineResult: {status: 'ACCEPTED'},
        validation: {
            draftRevision: 0,
            rulesHash: 'rules:1',
            summary: {valid: true, hardCount: 0, softCount: 0, totalCount: 0},
            violations: [],
        },
    });
}

afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('ko');
});

describe('applied generation outcome', () => {
    it.each(['ko', 'ja'])('does not announce completion while 25 required staffing checks fail in %s', async (locale) => {
        await i18n.changeLanguage(locale);

        const result = validGeneration();

        result.approvable = false;
        result.validation!.summary = {valid: false, hardCount: 25, softCount: 0, totalCount: 25};
        // The archived response omitted the top-level review flag. Public validation must still win.
        result.engineResult = {status: 'DRAFT_READY'};

        renderAppliedGeneration(result);

        expect(screen.queryByText(i18n.t('aiAutofillUi.conversationResult.completedTitle'))).not.toBeInTheDocument();
        expect(screen.queryByRole('img', {name: i18n.t('aiAutofillUi.conversationResult.autofillSucceeded')})).not.toBeInTheDocument();
        expect(screen.getByText(i18n.t('aiAutofillUi.conversationResult.conditionsStillUnmet'))).toBeVisible();
        expect(screen.getByRole('img', {name: i18n.t('aiAutofillUi.conversationResult.scheduleNeedsReview')})).toBeVisible();
    });

    it('preserves an engine review requirement when the top-level review flag is absent', () => {
        const result = validGeneration();

        result.engineResult = {status: 'DRAFT_READY', reviewRequired: true};

        renderAppliedGeneration(result);

        expect(screen.queryByText(i18n.t('aiAutofillUi.conversationResult.completedTitle'))).not.toBeInTheDocument();
        expect(screen.getByText(i18n.t('aiAutofillUi.conversationResult.conditionsToReview'))).toBeVisible();
    });

    it.each(['CONSENT_REQUIRED', 'PREVIEW_ONLY'] as const)('does not label an unapproved %s outcome successful', (draftState) => {
        const result = validGeneration();

        result.authoringOutcome!.draftState = draftState;

        renderAppliedGeneration(result);

        expect(screen.queryByText(i18n.t('aiAutofillUi.conversationResult.completedTitle'))).not.toBeInTheDocument();
        expect(screen.queryByRole('img', {name: i18n.t('aiAutofillUi.conversationResult.autofillSucceeded')})).not.toBeInTheDocument();
        expect(screen.getByRole('img', {name: i18n.t('aiAutofillUi.conversationResult.scheduleNeedsReview')})).toBeVisible();
    });

    it.each(['ko', 'ja'])('keeps a verified generation without required violations successful in %s', async (locale) => {
        await i18n.changeLanguage(locale);

        renderAppliedGeneration(validGeneration());

        expect(screen.getByText(i18n.t('aiAutofillUi.conversationResult.completedTitle'))).toBeVisible();
        expect(screen.getByRole('img', {name: i18n.t('aiAutofillUi.conversationResult.autofillSucceeded')})).toBeVisible();
        expect(screen.queryByText(i18n.t('aiAutofillUi.conversationResult.conditionsStillUnmet'))).not.toBeInTheDocument();
    });
});
