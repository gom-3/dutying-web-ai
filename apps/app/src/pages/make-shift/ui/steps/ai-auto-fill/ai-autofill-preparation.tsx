import {useEffect, useRef} from 'react';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';
import type {TConversationOperation} from '../../../model/schedule-conversation-api';
import {AssistantMessage, UserMessage} from './ai-adjust-review-conversation';
import {AiInfoTip} from './ai-conversation-entry';
import {AiConversationTimestamp} from './ai-conversation-timestamp';
import {AiInterruptedRequestNotice, isInterruptedRequestNotice} from './ai-interrupted-request-notice';

export type TAutofillPreparationStep = 'carryOver' | 'previous' | 'start';
export type TAutofillMessage = {role: 'assistant' | 'user'; text: string; help?: string; createdAt?: string};
export type TAutofillExecution = {
    conversationId: number;
    afterSequence: number;
} & Pick<TConversationOperation, 'operationType' | 'baseRevision' | 'interpretationId'>;

export type TAutofillFlow = {
    id: number;
    kind?: 'generation' | 'adjustment';
    recovery?: boolean;
    messages: TAutofillMessage[];
    status: 'preparing' | 'running' | 'paused' | 'completed';
    execution?: TAutofillExecution;
    resumeStep?: TAutofillPreparationStep;
    previousWarningKey?: string | null;
};

/** Display-only history: past replies cannot trigger another generation. */
export function AiAutofillMessages({messages}: {messages: TAutofillMessage[]}) {
    const {t} = useTypedTranslation();

    if (messages.length === 0) return null;

    return (
        <div className="flex min-w-0 flex-col gap-4">
            {messages.map((message, index) => {
                const Message = message.role === 'user' ? UserMessage : AssistantMessage;

                return (
                    <div key={index}>
                        <AiConversationTimestamp createdAt={message.createdAt} align={message.role === 'user' ? 'right' : 'left'}>
                            <Message>
                                {message.role === 'assistant' && isInterruptedRequestNotice(message.text) ? (
                                    <AiInterruptedRequestNotice />
                                ) : (
                                    <span className="whitespace-pre-line">{message.text}</span>
                                )}
                                {message.help && <AiInfoTip label={t('aiAdjust.chat.help')}>{message.help}</AiInfoTip>}
                            </Message>
                        </AiConversationTimestamp>
                    </div>
                );
            })}
        </div>
    );
}

export function AiAutofillPreparation({
    step,
    recovery = false,
    previousHasBlanks = true,
    disabled = false,
    canAutofill = true,
    onConfirm,
    onCancel,
    onEditConditions,
    active = true,
}: {
    step: Exclude<TAutofillPreparationStep, 'carryOver'>;
    recovery?: boolean;
    previousHasBlanks?: boolean;
    disabled?: boolean;
    canAutofill?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
    onEditConditions?: () => void;
    active?: boolean;
}) {
    const {t} = useTypedTranslation();
    const sectionRef = useRef<HTMLElement>(null);

    useEffect(() => {
        if (active) sectionRef.current?.focus();
    }, [active, step]);

    const nothingToFill = step === 'start' && !canAutofill;
    const replyClass =
        'min-h-11 rounded-xl bg-main-light px-4 py-3 text-left text-[13.5px] font-medium text-[#5931B9] hover:bg-main-1 hover:text-white focus-visible:bg-main-1 focus-visible:text-white focus-visible:outline-none disabled:opacity-40';

    return (
        <section
            ref={sectionRef}
            tabIndex={-1}
            role="region"
            aria-label={t(step === 'previous' ? 'page.makeShift.aiRefill.lastShiftBlankDialog.title' : 'aiAdjust.autofill')}
            className="flex flex-col gap-5 outline-none"
        >
            <div className="ml-auto flex max-w-full flex-col gap-2">
                {nothingToFill && (
                    <p role="status" className="text-[13px] leading-5 text-[#667085]">
                        {t('aiAdjust.preparation.noEditableCells')}
                    </p>
                )}
                {step === 'start' && recovery && onEditConditions && (
                    <button type="button" className={replyClass} disabled={disabled} onClick={onEditConditions}>
                        {t('aiAdjust.preparation.editConditions')}
                    </button>
                )}
                {step === 'previous' && previousHasBlanks && (
                    <button type="button" className={replyClass} onClick={onCancel}>
                        {t('aiAdjust.preparation.editPrevious')}
                    </button>
                )}
                <button
                    type="button"
                    className="min-h-11 rounded-xl bg-main-1 px-4 py-3 text-left text-[13.5px] font-medium text-white hover:bg-[#5931B9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-main-1 disabled:opacity-40"
                    disabled={disabled || nothingToFill}
                    onClick={onConfirm}
                >
                    {t(
                        step === 'start'
                            ? recovery
                                ? 'aiAdjust.preparation.retryFill'
                                : 'aiAdjust.autofill'
                            : previousHasBlanks
                              ? 'aiAdjust.preparation.continue'
                              : 'aiAdjust.preparation.next',
                    )}
                </button>
            </div>
        </section>
    );
}
