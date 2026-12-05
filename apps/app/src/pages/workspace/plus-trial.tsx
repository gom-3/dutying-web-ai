import {useQuery} from '@tanstack/react-query';
import {useEffect, useId, useRef, useState, type ReactNode} from 'react';
import {useTranslation} from 'react-i18next';
import {Link, useLocation} from 'react-router';
import useAuthStore from '@/features/auth/model/store';
import {commercialGet, commercialPost, commercialQueryKey, type Scope} from '@/features/commercial/api';
import {clearBillingReturnPayload} from '@/features/commercial/billing-return-payload';
import {FreeAccessNotice} from '@/features/commercial/free-access-notice';
import {isCurrentBillingLanguageEnabled, useKoreanBillingLanguage} from '@/features/commercial/locale-policy';
import {usePaymentFormat} from '@/features/commercial/payment-format';
import {quoteTimestamp} from '@/features/commercial/quote-terms';
import {loadToss, openTossBilling} from '@/features/commercial/toss-sdk';
import {clearTrialEditorReturn, readTrialEditorReturn, saveTrialEditorReturn} from '@/features/commercial/trial-editor-return';
import type {TBeforeTrialRegistration} from '@/features/commercial/trial-editor-return';
import {RefundConditions, SubscriptionConditions, type TPublicOffer} from '@/pages/subscription-info';
import {sellerReady} from '@/shared/business/profile';
import {PlusCheckoutInfoDialog} from './plus-checkout-dialog';
import {ActionsFeedback, ErrorView, Notice, Section, useAction, useCopy} from './workspace-ui';
import './plus-trial.css';

export type TPlusTrial = {
    id: string;
    scopeId: string;
    status: 'REGISTERING' | 'TRIALING' | 'CONSENTED' | 'CANCELED' | 'EXPIRED' | 'CONVERTED';
    capacity: number;
    monthlyGross: number;
    generate: number;
    startsAt: string | null;
    endsAt: string | null;
    consentAvailable: boolean;
    conversionConsented: boolean;
    consentHash: string | null;
    termsVersion: string;
    maskedCard: string | null;
};
export type TPlusTrialStatus = {
    available: boolean;
    eligibilityCode?: string;
    canManageTrial?: boolean;
    termsVersion: string;
    months: 3;
    priceVersion: string;
    baseGross: number;
    includedStaff: number;
    extraStaffGross: number;
    generate: number;
    minimumCapacity: number;
    estimatedFirstChargeAt: string;
    trial: TPlusTrial | null;
};

const validTrial = (trial: TPlusTrial) =>
    typeof trial?.id === 'string' &&
    !!trial.id &&
    typeof trial.scopeId === 'string' &&
    !!trial.scopeId &&
    typeof trial.consentAvailable === 'boolean' &&
    typeof trial.conversionConsented === 'boolean' &&
    Number.isSafeInteger(trial.capacity) &&
    trial.capacity > 0 &&
    Number.isSafeInteger(trial.monthlyGross) &&
    trial.monthlyGross > 0 &&
    Number.isSafeInteger(trial.generate) &&
    trial.generate >= 0 &&
    ['REGISTERING', 'TRIALING', 'CONSENTED', 'CANCELED', 'EXPIRED', 'CONVERTED'].includes(trial.status) &&
    ((trial.startsAt === null && trial.endsAt === null) ||
        (!!trial.startsAt &&
            !!trial.endsAt &&
            Number.isFinite(quoteTimestamp(trial.startsAt)) &&
            Number.isFinite(quoteTimestamp(trial.endsAt)) &&
            quoteTimestamp(trial.endsAt) > quoteTimestamp(trial.startsAt)));

export const isValidPlusTrialStatus = (p: TPlusTrialStatus) =>
    p?.months === 3 &&
    typeof p.available === 'boolean' &&
    typeof p.termsVersion === 'string' &&
    !!p.termsVersion &&
    typeof p.priceVersion === 'string' &&
    !!p.priceVersion &&
    ['baseGross', 'includedStaff', 'minimumCapacity'].every(
        (k) => Number.isSafeInteger(p[k as keyof TPlusTrialStatus]) && Number(p[k as keyof TPlusTrialStatus]) > 0,
    ) &&
    Number.isSafeInteger(p.extraStaffGross) &&
    p.extraStaffGross >= 0 &&
    p.minimumCapacity >= p.includedStaff &&
    Number.isSafeInteger(p.generate) &&
    p.generate >= 0 &&
    Number.isFinite(quoteTimestamp(p.estimatedFirstChargeAt)) &&
    (p.trial === null || validTrial(p.trial));

export function PlusTrialPanel({
    scope,
    offer,
    fallback,
    beforeRegister,
    returnTo,
    onBusyChange,
    onProviderOpen,
    onProviderSettled,
}: {
    scope: Scope;
    offer?: TPublicOffer;
    fallback: ReactNode;
    beforeRegister?: TBeforeTrialRegistration;
    returnTo?: string;
    onBusyChange?: (busy: boolean) => void;
    onProviderOpen?: () => void;
    onProviderSettled?: (error?: unknown) => void;
}) {
    const t = useCopy();
    const {t: translate} = useTranslation();
    const capacityInputId = useId();
    const capacityHintId = useId();
    const capacityPricingId = useId();
    const billingLanguage = useKoreanBillingLanguage();
    const {money, date: formatDate} = usePaymentFormat();
    const date = (value: string | null) => formatDate(value ?? undefined);
    const accountId = useAuthStore((s) => s.accountId);
    const actor = useRef(accountId);
    const mounted = useRef(true);

    actor.current = accountId;

    useEffect(() => {
        mounted.current = true;

        return () => {
            mounted.current = false;
        };
    }, []);

    const action = useAction();
    const [staff, setStaff] = useState<string>();
    const [consent, setConsent] = useState(false);
    const [conversionConsent, setConversionConsent] = useState(false);
    const [canceling, setCanceling] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const status = useQuery({
        queryKey: commercialQueryKey(accountId, scope.scopeId, 'plus-trial'),
        queryFn: () => commercialGet<TPlusTrialStatus>(`/v2/billing-scopes/${scope.scopeId}/trial`),
        retry: false,
        staleTime: 0,
        refetchOnWindowFocus: 'always',
        refetchInterval: 60000,
    });
    const p = status.data;
    const trial = p?.trial;
    const current = trial?.startsAt && ['TRIALING', 'CONSENTED', 'CANCELED'].includes(trial.status) ? trial : undefined;

    useEffect(() => {
        onBusyChange?.(action.busy);
    }, [action.busy, onBusyChange]);

    useEffect(() => {
        setConsent(false);
    }, [p?.priceVersion, p?.termsVersion, scope.scopeId, accountId, billingLanguage]);
    useEffect(() => {
        setConversionConsent(false);
    }, [trial?.consentHash, scope.scopeId, accountId, billingLanguage]);

    const capacityText = staff ?? String((trial?.status === 'REGISTERING' ? trial.capacity : undefined) ?? p?.minimumCapacity ?? '');
    const capacity = Number(capacityText);
    const valid =
        !!p &&
        isValidPlusTrialStatus(p) &&
        /^\d+$/.test(capacityText) &&
        Number.isSafeInteger(capacity) &&
        capacity >= p.minimumCapacity &&
        capacity >= p.includedStaff &&
        capacity <= 10000;
    const monthly = valid && p ? p.baseGross + Math.max(0, capacity - p.includedStaff) * p.extraStaffGross : NaN;
    const ready =
        billingLanguage &&
        valid &&
        Number.isSafeInteger(monthly) &&
        scope.role === 'OWNER' &&
        !!offer?.ready &&
        offer.trial?.enabled === true &&
        monthly <= offer.maxChargeGross &&
        sellerReady;

    if (status.isPending)
        return (
            <Section title={t('Plus 무료 체험', 'Plus free trial')}>
                <p role="status">{t('체험 조건을 확인하고 있어요.', 'Checking trial availability.')}</p>
            </Section>
        );

    if (status.isError || !p || !isValidPlusTrialStatus(p) || (trial && trial.scopeId !== scope.scopeId))
        return (
            <Section title={t('Plus 무료 체험', 'Plus free trial')}>
                <ErrorView error={status.error ?? new Error(t('체험 정보를 확인하지 못했어요.', 'Unable to verify trial details.'))} />
                <button onClick={() => void status.refetch()}>{t('다시 확인', 'Retry')}</button>
            </Section>
        );

    if (p.eligibilityCode === 'TRIAL_PAYER_CHANGED' || (p.trial && p.canManageTrial === false))
        return (
            <Section title={t('Plus 무료 체험', 'Plus free trial')}>
                <Notice>
                    {t(
                        '무료 체험의 결제 담당자가 변경됐어요. 등록 정보를 확인한 뒤 다시 진행해 주세요. 지금은 추가로 청구하지 않습니다.',
                        'The trial billing owner has changed. Review the registration details before continuing. No additional charge is made now.',
                    )}
                </Notice>
            </Section>
        );

    if (!current && !billingLanguage) return <FreeAccessNotice />;

    if (!current && !p.available)
        return (
            <>
                {trial?.status === 'EXPIRED' ? (
                    <Notice>
                        {t(
                            '무료 체험이 종료됐어요. 새 구독 조건을 확인해 주세요. 동의 없이 결제하지 않았습니다.',
                            'Your free trial has ended. Review a new subscription. No payment was made without consent.',
                        )}
                    </Notice>
                ) : null}
                {fallback}
            </>
        );

    return (
        <Section
            title={current ? t('Plus 무료 체험 이용 중', 'Your Plus free trial') : t('Plus 3개월 무료 체험', 'Try Plus free for 3 months')}
            className={current ? 'plus-trial' : 'plus-trial plus-trial--signup'}
        >
            {current ? (
                <p className="plus-trial__price">{t('무료 이용 중', 'Free trial active')}</p>
            ) : (
                <p className="plus-trial__today">
                    <span>{t('오늘 결제금액', 'Due today')}</span>
                    <strong>{money(0)}</strong>
                </p>
            )}
            <div className="plus-trial__summary">
                <dl className="plus-trial__facts">
                    <div>
                        <dt>{t('무료 이용 종료일', 'Free trial ends')}</dt>
                        <dd>
                            {date(current?.endsAt ?? p.estimatedFirstChargeAt)}
                            {!current ? t(' · 예상', ' · estimated') : ''}
                        </dd>
                    </div>
                    <div>
                        <dt>
                            {current
                                ? t('무료 종료 후 월 요금 · VAT 포함', 'Monthly price after trial · VAT included')
                                : t('유료 전환 시 월 요금', 'Monthly price if you switch to paid')}
                        </dt>
                        <dd>
                            {current ? money(current.monthlyGross) : valid ? money(monthly) : '—'}
                            {!current ? <small>{t('부가세 포함', 'VAT included')}</small> : null}
                        </dd>
                    </div>
                    <div>
                        <dt>{t('매월 AI 채우기', 'AI fills per month')}</dt>
                        <dd>
                            {current?.generate ?? p.generate}
                            {t('회', ' uses')}
                        </dd>
                    </div>
                    {current ? (
                        <div>
                            <dt>{t('계약 인원', 'Staff capacity')}</dt>
                            <dd>
                                {current.capacity}
                                {t('명', ' staff')}
                            </dd>
                        </div>
                    ) : null}
                    {current?.maskedCard ? (
                        <div>
                            <dt>{t('등록 카드', 'Registered card')}</dt>
                            <dd>{current.maskedCard}</dd>
                        </div>
                    ) : null}
                </dl>
                {!current ? (
                    <p className="plus-trial__future-consent">
                        {t(
                            '유료 전환은 무료 종료 전 별도 동의 후 진행돼요.',
                            'Paid conversion requires separate consent before your trial ends.',
                        )}
                    </p>
                ) : null}
            </div>
            {current ? (
                <Notice>
                    {t(
                        '카드 등록 완료일부터 달력 기준 3개월 무료예요. 종료 전 30일 이내에 유료 전환에 별도로 동의해야 결제가 시작돼요.',
                        'Your trial lasts 3 calendar months from card registration. A separate paid-conversion consent is required within the final 30 days.',
                    )}
                </Notice>
            ) : null}
            {!current ? (
                <>
                    <div className="plus-trial__capacity">
                        <div className="plus-trial__capacity-row">
                            <div className="plus-trial__capacity-copy">
                                <label htmlFor={capacityInputId}>{t('편성할 총 인원', 'Total staff capacity')}</label>
                                <p id={capacityPricingId} className="plus-trial__capacity-hint">
                                    {t('기본', 'Includes')} {p.includedStaff}
                                    {t('명 · 초과 1명당 월', ' staff · each extra staff per month')} {money(p.extraStaffGross)}
                                </p>
                            </div>
                            <div className="plus-trial__capacity-control" data-invalid={!valid}>
                                <input
                                    id={capacityInputId}
                                    type="number"
                                    min={p.minimumCapacity}
                                    max={10000}
                                    value={capacityText}
                                    onChange={(e) => {
                                        setStaff(e.target.value);
                                        setConsent(false);
                                    }}
                                    aria-invalid={!valid}
                                    aria-describedby={!valid ? capacityHintId : capacityPricingId}
                                />
                                <span aria-hidden="true">{t('명', ' staff')}</span>
                            </div>
                        </div>
                        {!valid ? (
                            <p id={capacityHintId} className="plus-trial__capacity-error" role="alert">
                                {translate('page.plusBilling.trial.capacityValidation', {
                                    minimum: Math.max(p.minimumCapacity, p.includedStaff),
                                })}
                            </p>
                        ) : null}
                    </div>
                    <div className="plus-trial__agreement">
                        <label className="plus-trial__consent">
                            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                            <span>
                                {t(
                                    '[필수] 무료 체험 및 카드 등록에 동의해요',
                                    '[Required] I agree to the free trial and card registration.',
                                )}
                            </span>
                        </label>
                        <PlusCheckoutInfoDialog
                            className="plus-trial__terms"
                            stacked
                            label={t('이용 조건 보기', 'View terms')}
                            description={t('이용 조건·해지 안내', 'Terms and cancellation')}
                        >
                            <SubscriptionConditions />
                            <RefundConditions />
                        </PlusCheckoutInfoDialog>
                    </div>
                    <div className="plus-trial__submit">
                        <button
                            className="primary"
                            disabled={!ready || !consent || action.busy}
                            onClick={() =>
                                void action.run(async () => {
                                    const requestingAccount = accountId;

                                    await loadToss();

                                    if (!mounted.current || requestingAccount !== actor.current || !isCurrentBillingLanguageEnabled())
                                        return;

                                    const restore = await beforeRegister?.();

                                    let providerStarted = false;
                                    let providerError: unknown;

                                    try {
                                        const body = {capacity, priceVersion: p.priceVersion, termsVersion: p.termsVersion, consent: true};
                                        const registration = await commercialPost<{
                                            id: string;
                                            trialId: string;
                                            clientKey: string;
                                            customerKey: string;
                                            returnUrl: string;
                                        }>(`/v2/billing-scopes/${scope.scopeId}/trial`, body, action.keyFor(`plus-trial:${attempt}`, body));

                                        if (!mounted.current || requestingAccount !== actor.current || !isCurrentBillingLanguageEnabled())
                                            return;

                                        if (returnTo && requestingAccount !== null)
                                            saveTrialEditorReturn({
                                                accountId: requestingAccount,
                                                wardId: Number(scope.ref),
                                                scopeId: scope.scopeId,
                                                trialId: registration.trialId,
                                                path: returnTo,
                                            });

                                        providerStarted = true;
                                        onProviderOpen?.();
                                        await openTossBilling(registration);
                                    } catch (error) {
                                        providerError = error;
                                        throw error;
                                    } finally {
                                        if (typeof restore === 'function') restore();

                                        setAttempt((value) => value + 1);

                                        if (providerStarted) onProviderSettled?.(providerError);
                                    }
                                })
                            }
                        >
                            {t('카드 등록하고 무료 시작', 'Register card & start free')}
                        </button>
                    </div>
                </>
            ) : current.status === 'CANCELED' ? (
                <p role="status">
                    {t(
                        '유료 전환을 취소했어요. 무료 종료일까지 이용할 수 있으며 이후 청구하지 않습니다.',
                        'Paid conversion is canceled. Access continues until your trial ends, with no charge afterward.',
                    )}
                </p>
            ) : (
                <>
                    {current.conversionConsented ? (
                        <p role="status">
                            {t('유료 전환에 동의했어요. 첫 결제 예정일:', 'Paid conversion is approved. First scheduled charge:')}{' '}
                            {date(current.endsAt)}
                        </p>
                    ) : current.consentAvailable && billingLanguage ? (
                        <>
                            <label className="plus-trial__consent">
                                <input
                                    type="checkbox"
                                    checked={conversionConsent}
                                    onChange={(e) => setConversionConsent(e.target.checked)}
                                />
                                <span>
                                    {date(current.endsAt)}
                                    {t('부터 등록 카드로 월', ' onward, I agree to a monthly charge of')} {money(current.monthlyGross)}
                                    {t(
                                        ' 자동결제에 동의합니다. 그 전에는 청구하지 않습니다.',
                                        ' to my registered card. There is no charge before that date.',
                                    )}
                                </span>
                            </label>
                            <button
                                className="primary"
                                disabled={!conversionConsent || action.busy}
                                onClick={() =>
                                    void action.run(async () => {
                                        await commercialPost(`/v2/trials/${current.id}/conversion-consent`, {
                                            contentHash: current.consentHash,
                                            consent: true,
                                        });
                                        setConversionConsent(false);
                                    })
                                }
                            >
                                {t('이 요금으로 유료 전환 동의', 'Approve paid conversion at this price')}
                            </button>
                        </>
                    ) : (
                        <p>
                            {t(
                                '무료 종료 전 유료 전환 동의를 안내해 드려요. 지금은 결제되지 않습니다.',
                                'We will request conversion consent before your trial ends. You are not being charged now.',
                            )}
                        </p>
                    )}
                    <button disabled={action.busy} onClick={() => setCanceling(!canceling)}>
                        {t('유료 전환 취소', 'Cancel paid conversion')}
                    </button>
                    {canceling ? (
                        <div role="group" aria-label={t('유료 전환 취소 확인', 'Confirm cancellation')}>
                            <p>
                                {t(
                                    '무료 종료일 이후 청구하지 않습니다. 종료일까지는 계속 이용할 수 있어요.',
                                    'There will be no charge after the trial. You retain access until it ends.',
                                )}
                            </p>
                            <button
                                disabled={action.busy}
                                onClick={() =>
                                    void action.run(async () => {
                                        await commercialPost(`/v2/trials/${current.id}/cancel`, {});
                                        setCanceling(false);
                                    })
                                }
                            >
                                {t('취소 확정', 'Confirm cancellation')}
                            </button>
                        </div>
                    ) : null}
                </>
            )}
            <ActionsFeedback action={action} />
        </Section>
    );
}

export function PlusTrialReturn({params, backPath}: {params: URLSearchParams; backPath: string}) {
    const t = useCopy();
    const {money, date: formatDate} = usePaymentFormat();
    const date = (value: string | null) => formatDate(value ?? undefined);
    const action = useAction();
    const location = useLocation();
    const accountId = useAuthStore((s) => s.accountId);
    const wardId = useAuthStore((s) => s.wardId);
    const account = useRef(accountId);

    account.current = accountId;

    const id = params.get('trialId');
    const [completed, setCompleted] = useState<{accountId: typeof accountId; trial: TPlusTrial}>();
    const query = useQuery({
        queryKey: commercialQueryKey(accountId, 'plus-trial-return', id),
        queryFn: async () => {
            const result = await commercialGet<TPlusTrial>(`/v2/trials/${id}`);

            if (!validTrial(result) || result.id !== id)
                throw new Error(t('체험 정보를 확인하지 못했어요.', 'Unable to verify trial details.'));

            return result;
        },
        enabled: !!id,
        retry: false,
    });
    const trial = completed?.accountId === accountId && completed.trial.id === id ? completed.trial : query.data;
    const active = !!trial?.startsAt && ['TRIALING', 'CONSENTED', 'CANCELED'].includes(trial.status);
    const ended = !!trial && ['EXPIRED', 'CONVERTED'].includes(trial.status);
    const authorization = params.get('authKey');
    const customerKey = params.get('customerKey');
    const registrationId = params.get('registration');
    const callbackError = params.get('code');
    const savedEditorReturn = trial && id ? readTrialEditorReturn(accountId, id, trial.scopeId) : null;
    const editorReturn = savedEditorReturn?.wardId === wardId ? savedEditorReturn : null;

    useEffect(() => {
        window.history.replaceState(window.history.state, '', `${location.pathname}${id ? `?trialId=${encodeURIComponent(id)}` : ''}`);

        return () => clearBillingReturnPayload();
    }, [location.pathname, id, accountId]);

    return (
        <Section
            title={
                ended
                    ? t('무료 체험이 종료됐어요', 'Your free trial has ended')
                    : active
                      ? t('Plus 무료 체험을 시작했어요', 'Your Plus free trial has started')
                      : t('Plus 무료 체험 카드 등록 확인', 'Confirm your free-trial card registration')
            }
            className="plus-trial"
        >
            {query.isPending ? <p role="status">{t('카드 등록 정보를 확인하고 있어요.', 'Checking card registration.')}</p> : null}
            <ErrorView error={query.error} />
            {active ? (
                <>
                    <p>{t('오늘 결제금액은 0원입니다.', 'There is no charge today.')}</p>
                    <p>
                        {t('무료 이용 종료일:', 'Free trial ends:')} {date(trial.endsAt)}
                    </p>
                    <p>
                        {t(
                            '유료 전환에 별도 동의하면 종료일부터 월',
                            'With separate conversion consent, your monthly price after the trial is',
                        )}{' '}
                        {money(trial.monthlyGross)}
                    </p>
                </>
            ) : ended ? (
                <Notice>
                    {t(
                        '현재 구독 상태와 결제내역은 요금제·결제 화면에서 확인해 주세요.',
                        'Check plans and billing for your current subscription and payment history.',
                    )}
                </Notice>
            ) : trial && !callbackError && authorization && customerKey && registrationId ? (
                <>
                    <Notice>
                        {t(
                            '카드만 등록하고 무료 체험을 시작합니다. 지금 결제하지 않습니다.',
                            'Register your card and start your free trial. No payment is made now.',
                        )}
                    </Notice>
                    <button
                        className="primary"
                        disabled={action.busy}
                        onClick={() =>
                            void action.run(async () => {
                                const actor = accountId;
                                const result = await commercialPost<TPlusTrial>(`/v2/trials/${id}/confirm`, {
                                    registrationId,
                                    customerKey,
                                    authKey: authorization,
                                });

                                if (!validTrial(result) || result.id !== id || !result.startsAt)
                                    throw new Error(
                                        t(
                                            '체험 시작 결과를 확인하지 못했어요. 다시 확인해 주세요.',
                                            'Unable to verify trial activation. Please check again.',
                                        ),
                                    );

                                if (account.current !== actor) return;

                                setCompleted({accountId: actor, trial: result});
                                clearBillingReturnPayload();
                            })
                        }
                    >
                        {t('결제 없이 무료 체험 시작', 'Start free trial without payment')}
                    </button>
                </>
            ) : !query.isPending && !query.isError ? (
                <Notice>
                    {t(
                        '카드 등록을 완료하지 못했어요. 요금제 화면에서 다시 등록해 주세요. 청구하지 않았습니다.',
                        'Card registration was not completed. Return to plans to register again. No charge was made.',
                    )}
                </Notice>
            ) : null}
            <ActionsFeedback action={action} />
            {editorReturn ? (
                <Link to={editorReturn.path} onClick={clearTrialEditorReturn} className="plus-trial__return">
                    {t('근무표로 돌아가기', 'Return to schedule')}
                </Link>
            ) : null}
            <Link to={backPath}>{t('요금제·결제로 돌아가기', 'Back to plans & billing')}</Link>
        </Section>
    );
}
