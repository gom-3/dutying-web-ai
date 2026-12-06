import * as Dialog from '@radix-ui/react-dialog';
import {useQuery} from '@tanstack/react-query';
import {useContext, useRef, useState, type ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {Link, useInRouterContext, useLocation} from 'react-router';
import useAuthStore from '@/features/auth/model/store';
import {commercialGet, commercialQueryKey, useCommercialContext, useWardEntitlement} from '@/features/commercial/api';
import {useCommercialCopy} from '@/features/commercial/copy';
import {useKoreanBillingLanguage} from '@/features/commercial/locale-policy';
import type {TBeforeTrialRegistration} from '@/features/commercial/trial-editor-return';
import {TrialRegistrationContext} from '@/features/commercial/trial-registration-context';
import {wardBillingPath} from '@/features/commercial/ward-billing-path';
import {AssistantMessage} from '@/pages/make-shift/ui/steps/ai-auto-fill/ai-adjust-review-conversation';
import {fetchPublicOffer} from '@/pages/subscription-info';
import {isValidPlusTrialStatus, PlusTrialPanel, type TPlusTrialStatus} from './plus-trial';
import {ErrorView} from './workspace-ui';
import './ai-upgrade-notice.css';

type TUpgradeProps = {
    wardId: number;
    reason: 'quota' | 'chat-adjust' | 'generation-quota' | 'chat-quota';
    beforeRegister?: TBeforeTrialRegistration;
    onEditManually?: () => void;
    fallback?: ReactNode;
};

/** Standalone/legacy editor hosts retain their existing message without assuming a router or checkout host. */
export function AiUpgradeNotice(props: TUpgradeProps) {
    const routed = useInRouterContext();
    const billingLanguage = useKoreanBillingLanguage();

    if (!billingLanguage) return null;

    return routed ? <RoutedAiUpgradeNotice {...props} /> : (props.fallback ?? null);
}

/** An upgrade is offered only for a verified commercial denial, never for generic access or traffic failures. */
function RoutedAiUpgradeNotice({wardId, reason, beforeRegister, onEditManually, fallback = null}: TUpgradeProps) {
    const t = useCommercialCopy();
    const editorRegistration = useContext(TrialRegistrationContext);
    const location = useLocation();
    const accountId = useAuthStore((state) => state.accountId);
    const context = useCommercialContext();
    const entitlement = useWardEntitlement();
    const e = entitlement.data;
    const scope = context.data?.scopes.find((entry) => entry.type === 'WARD' && String(entry.ref) === String(wardId));
    const verified =
        context.data?.billingLanguageEnabled !== false &&
        !!scope &&
        !!e &&
        e.scope.id === scope.scopeId &&
        !e.scope.archived &&
        !e.billingHold;
    const owner = verified && scope.role === 'OWNER' && e.canManageBilling;
    const free = e?.plan === 'FREE';
    const offer = useQuery({
        queryKey: ['public-plus-offer'],
        queryFn: fetchPublicOffer,
        enabled: Boolean(owner && free),
        retry: false,
        staleTime: 0,
        refetchOnWindowFocus: 'always',
    });
    const published = offer.data && 'plan' in offer.data ? offer.data : undefined;
    const trialEnabled = published?.ready === true && published.trial?.enabled === true && published.trial.months === 3;
    const trial = useQuery({
        queryKey: commercialQueryKey(accountId, scope?.scopeId, 'plus-trial'),
        queryFn: () => commercialGet<TPlusTrialStatus>(`/v2/billing-scopes/${scope!.scopeId}/trial`),
        enabled: Boolean(owner && free && trialEnabled),
        retry: false,
        staleTime: 0,
        refetchOnWindowFocus: 'always',
    });
    const eligible =
        owner &&
        free &&
        trialEnabled &&
        !offer.isError &&
        !trial.isError &&
        !!trial.data &&
        isValidPlusTrialStatus(trial.data) &&
        trial.data.available &&
        trial.data.canManageTrial !== false &&
        (trial.data.trial === null || (trial.data.trial.scopeId === scope.scopeId && trial.data.trial.status === 'REGISTERING'));
    const checking = Boolean(owner && free && (offer.isLoading || (trialEnabled && trial.isLoading)));
    const failed = Boolean(owner && free && (offer.isError || (trialEnabled && trial.isError)));
    const [open, setOpen] = useState(false);
    const [registering, setRegistering] = useState(false);
    const [providerError, setProviderError] = useState<unknown>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const openingProvider = useRef(false);
    const billingPath = wardBillingPath(wardId);

    if (!verified || !e || !scope) return fallback;

    return (
        <AssistantMessage plain fullWidth>
            <aside className="ai-upgrade-notice" role="note" aria-label={t('AI 사용량 확인', 'View AI usage')}>
                <h3 className="ai-upgrade-notice__title">
                    {reason === 'generation-quota'
                        ? t('이번 달 자동 채우기 횟수를 모두 사용했어요.', 'You have used all automatic fills for this month.')
                        : reason === 'chat-quota'
                          ? t(
                                '이번 달 채팅 AI 조절 횟수를 모두 사용했어요. 직접 수정은 계속 이용할 수 있어요.',
                                'You have used all chat AI adjustments for this month. You can still edit the schedule directly.',
                            )
                          : eligible
                            ? t('이어서 근무표를 AI로 원하는 대로 조절해 보세요.', 'Keep adjusting your schedule with AI.')
                            : free && reason === 'chat-adjust'
                              ? t('Plus에서 AI 조절을 이어서 이용해 보세요.', 'Keep adjusting your schedule with Plus.')
                              : t('이번 이용기간의 AI 사용량을 모두 사용했어요.', 'You have used all AI fills for this period.')}
                </h3>
                {eligible ? (
                    <div className="ai-upgrade-notice__description">
                        <p>
                            <strong>{t('지금 Plus 3개월 무료 이벤트를 진행하고 있어요.', 'Try Plus free for 3 months.')}</strong>
                        </p>
                        <p>
                            {t(
                                '근무표 추가 생성부터 채팅 조절까지, Plus의 모든 기능을 무료로 이용해 보세요.',
                                'Use all Plus features for free, from creating more schedules to adjusting them in chat.',
                            )}
                        </p>
                    </div>
                ) : !owner ? (
                    <p>{t('최고 관리자에게 요청해 주세요.', 'Ask the ward owner to upgrade.')}</p>
                ) : checking ? (
                    <p role="status">{t('이용 가능한 Plus 혜택을 확인하고 있어요.', 'Checking available Plus benefits.')}</p>
                ) : failed ? (
                    <p role="status">{t('체험 가능 여부를 확인하지 못했어요.', 'Unable to check trial availability.')}</p>
                ) : null}
                <div className="ai-upgrade-notice__actions">
                    {eligible ? (
                        <button
                            ref={trigger}
                            className="ai-upgrade-notice__primary"
                            type="button"
                            onClick={() => {
                                setProviderError(null);
                                setOpen(true);
                            }}
                        >
                            {t('3개월 무료로 계속하기', 'Continue free for 3 months')}
                            <span aria-hidden="true">→</span>
                        </button>
                    ) : owner && !checking ? (
                        <Link className="ai-upgrade-notice__primary" to={billingPath}>
                            {t('요금제·결제 보기', 'View plans and billing')}
                        </Link>
                    ) : null}
                    {failed ? (
                        <button
                            type="button"
                            className="ai-upgrade-notice__secondary"
                            onClick={() => void (offer.isError ? offer.refetch() : trial.refetch())}
                        >
                            {t('다시 확인하기', 'Check again')}
                        </button>
                    ) : null}
                </div>
                <div className="ai-upgrade-notice__meta">
                    {eligible ? (
                        <p className="ai-upgrade-notice__hint">{t('카드 등록 필요 · 오늘 청구 0원', 'Card required · No charge today')}</p>
                    ) : null}
                    {onEditManually ? (
                        <button type="button" className="ai-upgrade-notice__secondary" onClick={onEditManually}>
                            {t('직접 수정하기', 'Edit manually')}
                        </button>
                    ) : null}
                </div>
                {eligible && (
                    <Dialog.Root open={open} onOpenChange={(value) => !registering && setOpen(value)}>
                        <Dialog.Portal container={document.getElementById('modal-root') ?? document.body}>
                            <Dialog.Overlay className="ai-upgrade-dialog__backdrop" />
                            <Dialog.Content
                                className="ai-upgrade-dialog"
                                onEscapeKeyDown={(event) => registering && event.preventDefault()}
                                onInteractOutside={(event) => registering && event.preventDefault()}
                                onCloseAutoFocus={(event) => {
                                    event.preventDefault();

                                    if (!openingProvider.current) trigger.current?.focus();
                                }}
                            >
                                <header className="ai-upgrade-dialog__header">
                                    <div>
                                        <Dialog.Title>{t('Plus 3개월 무료 체험', 'Try Plus free for 3 months')}</Dialog.Title>
                                        <Dialog.Description>
                                            {t(
                                                '카드를 등록하면 무료 이용이 시작돼요.',
                                                'Your free trial starts when you register your card.',
                                            )}
                                        </Dialog.Description>
                                    </div>
                                    <Dialog.Close asChild>
                                        <button
                                            type="button"
                                            disabled={registering}
                                            aria-label={t('체험 신청 팝업 닫기', 'Close trial signup')}
                                        >
                                            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                                <path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z" />
                                            </svg>
                                        </button>
                                    </Dialog.Close>
                                </header>
                                <div className="ai-upgrade-dialog__body">
                                    <ErrorView error={providerError} />
                                    <PlusTrialPanel
                                        key={`${accountId}:${scope.scopeId}`}
                                        scope={scope}
                                        offer={published}
                                        beforeRegister={beforeRegister ?? editorRegistration}
                                        returnTo={location.pathname === '/make' ? `${location.pathname}${location.search}` : undefined}
                                        onBusyChange={setRegistering}
                                        onProviderOpen={() => {
                                            openingProvider.current = true;
                                            // Release Radix's body pointer/focus locks before Toss mounts its own iframe.
                                            flushSync(() => setOpen(false));
                                        }}
                                        onProviderSettled={(error) => {
                                            openingProvider.current = false;
                                            setRegistering(false);

                                            if (error) {
                                                setProviderError(error);
                                                setOpen(true);
                                            }
                                        }}
                                        fallback={<Link to={billingPath}>{t('요금제·결제 보기', 'View plans and billing')}</Link>}
                                    />
                                </div>
                            </Dialog.Content>
                        </Dialog.Portal>
                    </Dialog.Root>
                )}
            </aside>
        </AssistantMessage>
    );
}
