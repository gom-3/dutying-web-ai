import {afterEach, describe, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import {render, screen, userEvent} from '@/shared/util/test-utils';
import {AiAutofillMessages, AiAutofillPreparation} from '../ai-autofill-preparation';
import {AiFailureMessage} from '../ai-failure-message';

afterEach(async () => {
    await i18n.changeLanguage('ko');
});

describe('interrupted request history', () => {
    it.each(['ko', 'en', 'ja'])('updates old %s browser notices to the current language without changing user messages', (language) => {
        const oldNotice = i18n.getFixedT(language)('aiAdjust.preparation.interruptedHistoryLegacy');

        render(
            <AiAutofillMessages
                messages={[
                    {role: 'assistant', text: oldNotice, createdAt: '2026-11-06T10:38:00+09:00'},
                    {role: 'user', text: oldNotice},
                ]}
            />,
        );
        expect(screen.getByText('이전 요청 결과를 확인하지 못했어요.')).toBeVisible();
        expect(screen.getByText('근무표에 반영됐는지 먼저 확인해 주세요.')).toBeVisible();
        expect(screen.getByText(oldNotice)).toBeVisible();
    });

    it('shows an unconfirmed adjustment as a neutral notice instead of a failed-request alert', () => {
        render(<AiFailureMessage message={i18n.t('aiAdjust.preparation.interruptedHistory')} />);
        expect(screen.getByText('이전 요청 결과를 확인하지 못했어요.')).toBeVisible();
        expect(screen.queryByText('요청 상태 확인')).not.toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
});

describe('autofill start choices', () => {
    it('asks only whether to start, without a request input or a pin question', () => {
        render(<AiAutofillPreparation step="start" onConfirm={vi.fn()} onCancel={vi.fn()} onEditConditions={vi.fn()} />);
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['AI 채우기']);
    });

    it.each([
        ['ko', '다시 AI 채우기', '근무 조건 확인하기'],
        ['en', 'Try autofill again', 'Review shift conditions'],
        ['ja', 'もう一度自動入力', '勤務条件を確認'],
    ])('offers explicit recovery actions in %s', async (language, retry, conditions) => {
        await i18n.changeLanguage(language);

        const onConfirm = vi.fn();
        const onEditConditions = vi.fn();
        const user = userEvent.setup();

        render(
            <AiAutofillPreparation step="start" recovery onConfirm={onConfirm} onCancel={vi.fn()} onEditConditions={onEditConditions} />,
        );
        await user.click(screen.getByRole('button', {name: conditions}));
        expect(onEditConditions).toHaveBeenCalledOnce();
        expect(onConfirm).not.toHaveBeenCalled();
        await user.click(screen.getByRole('button', {name: retry}));
        expect(onConfirm).toHaveBeenCalledOnce();
    });

    it('explains that nothing can be filled and waits until a shift is cleared or unfixed', async () => {
        await i18n.changeLanguage('ko');

        const onConfirm = vi.fn();
        const props = {step: 'start' as const, recovery: true, onConfirm, onCancel: vi.fn()};
        const view = render(<AiAutofillPreparation {...props} canAutofill={false} />);

        expect(screen.getByRole('status')).toHaveTextContent('새로 채울 칸이 없어요.');
        expect(screen.getByRole('button', {name: '다시 AI 채우기'})).toBeDisabled();
        view.rerender(<AiAutofillPreparation {...props} canAutofill />);
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', {name: '다시 AI 채우기'}));
        expect(onConfirm).toHaveBeenCalledOnce();
    });
});
