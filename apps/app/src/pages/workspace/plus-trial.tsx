import {useQuery} from '@tanstack/react-query';
import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Link, useLocation} from 'react-router';
import useAuthStore from '@/features/auth/model/store';
import {commercialGet, commercialPost, commercialQueryKey, type Scope} from '@/features/commercial/api';
import {clearBillingReturnPayload} from '@/features/commercial/billing-return-payload';
import {quoteTimestamp} from '@/features/commercial/quote-terms';
import {loadToss, openTossBilling} from '@/features/commercial/toss-sdk';
import type {TPublicOffer} from '@/pages/subscription-info';
import {sellerReady} from '@/shared/business/profile';
import {ActionsFeedback, ErrorView, Field, Notice, Section, useAction, useCopy} from './workspace-ui';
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

const money = (n: number) => new Intl.NumberFormat('ko-KR', {style: 'currency', currency: 'KRW'}).format(n);
const date = (value: string | null) =>
    value && Number.isFinite(quoteTimestamp(value))
        ? new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric'}).format(
              quoteTimestamp(value),
          )
        : '—';
const validTrial = (trial: TPlusTrial) =>
    !!trial?.id &&
    !!trial.scopeId &&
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
const validStatus = (p: TPlusTrialStatus) =>
    p?.months === 3 &&
    !!p.termsVersion &&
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

export function PlusTrialPanel({scope, offer, fallback}: {scope: Scope; offer?: TPublicOffer; fallback: ReactNode}) {
    const t = useCopy();
    const accountId = useAuthStore((s) => s.accountId);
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
        setConsent(false);
    }, [p?.priceVersion, p?.termsVersion, scope.scopeId, accountId]);
    useEffect(() => {
        setConversionConsent(false);
    }, [trial?.consentHash, scope.scopeId, accountId]);

    const capacityText = staff ?? String(p?.minimumCapacity ?? '');
    const capacity = Number(capacityText);
    const valid =
        !!p &&
        validStatus(p) &&
        /^\d+$/.test(capacityText) &&
        Number.isSafeInteger(capacity) &&
        capacity >= p.minimumCapacity &&
        capacity >= p.includedStaff &&
        capacity <= 10000;
    const monthly = valid && p ? p.baseGross + Math.max(0, capacity - p.includedStaff) * p.extraStaffGross : NaN;
    const ready = valid && Number.isSafeInteger(monthly) && !!offer?.ready && monthly <= offer.maxChargeGross && sellerReady;

    if (status.isPending)
        return (
            <Section title={t('Plus 무료 체험', 'Plus free trial')}>
                <p role="status">{t('체험 조건을 확인하고 있어요.', 'Checking trial availability.')}</p>
            </Section>
        );

    if (status.isError || !p || !validStatus(p) || (trial && trial.scopeId !== scope.scopeId))
        return (
            <Section title={t('Plus 무료 체험', 'Plus free trial')}>
                <ErrorView error={status.error ?? new Error(t('체험 정보를 확인하지 못했어요.', 'Unable to verify trial details.'))} />
                <button onClick={() => void status.refetch()}>{t('다시 확인', 'Retry')}</button>
            </Section>
        );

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
            className="plus-trial"
        >
            <p className="plus-trial__price">
                {current ? t('무료 이용 중', 'Free trial active') : t('오늘 결제금액 0원', 'Due today: ₩0')}
            </p>
            <dl className="plus-trial__facts">
                <div>
                    <dt>{t('무료 이용 종료일', 'Free trial ends')}</dt>
                    <dd>
                        {date(current?.endsAt ?? p.estimatedFirstChargeAt)}
                        {!current ? t(' · 예상', ' · estimated') : ''}
                    </dd>
                </div>
                <div>
                    <dt>{t('무료 종료 후 월 요금 · VAT 포함', 'Monthly price after trial · VAT included')}</dt>
                    <dd>{current ? money(current.monthlyGross) : valid ? money(monthly) : '—'}</dd>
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
            <Notice>
                {t(
                    '카드 등록 완료일부터 달력 기준 3개월 무료예요. 종료 전 30일 이내에 유료 전환에 별도로 동의해야 결제가 시작돼요.',
                    'Your trial lasts 3 calendar months from card registration. A separate paid-conversion consent is required within the final 30 days.',
                )}
            </Notice>
            {!current ? (
                <>
                    <Field label={t('편성할 총 인원', 'Total staff capacity')}>
                        <input
                            type="number"
                            min={p.minimumCapacity}
                            max={10000}
                            value={capacityText}
                            onChange={(e) => {
                                setStaff(e.target.value);
                                setConsent(false);
                            }}
                            aria-invalid={!valid}
                        />
                    </Field>
                    <p>
                        {t('기본', 'Includes')} {p.includedStaff}
                        {t('명 · 초과 1명당 월', ' staff · each extra staff per month')} {money(p.extraStaffGross)}
                    </p>
                    <label className="plus-trial__consent">
                        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                        <span>
                            {t(
                                '무료 기간, 종료 후 월 요금과 해지 조건을 확인했으며, 카드 등록 및 무료 체험 시작에 동의합니다.',
                                'I have reviewed the trial, future monthly price and cancellation conditions, and agree to register my card and start the trial.',
                            )}
                        </span>
                    </label>
                    <Link to="/subscription-terms">{t('이용 조건·해지 안내', 'Terms and cancellation')}</Link>
                    <button
                        className="primary"
                        disabled={!ready || !consent || action.busy}
                        onClick={() =>
                            void action.run(async () => {
                                await loadToss();

                                const body = {capacity, priceVersion: p.priceVersion, termsVersion: p.termsVersion, consent: true};
                                const registration = await commercialPost<{
                                    id: string;
                                    trialId: string;
                                    clientKey: string;
                                    customerKey: string;
                                    returnUrl: string;
                                }>(`/v2/billing-scopes/${scope.scopeId}/trial`, body, action.keyFor(`plus-trial:${attempt}`, body));

                                try {
                                    await openTossBilling(registration);
                                } finally {
                                    setAttempt((value) => value + 1);
                                }
                            })
                        }
                    >
                        {t('카드 등록하고 3개월 무료 시작', 'Register card & start 3 free months')}
                    </button>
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
                    ) : current.consentAvailable ? (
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
    const action = useAction();
    const location = useLocation();
    const accountId = useAuthStore((s) => s.accountId);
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
    const trial = completed?.accountId === accountId ? completed.trial : query.data;
    const active = !!trial?.startsAt && ['TRIALING', 'CONSENTED', 'CANCELED'].includes(trial.status);
    const ended = !!trial && ['EXPIRED', 'CONVERTED'].includes(trial.status);
    const authorization = params.get('authKey');
    const customerKey = params.get('customerKey');
    const registrationId = params.get('registration');
    const callbackError = params.get('code');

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
            <Link to={backPath}>{t('요금제·결제로 돌아가기', 'Back to plans & billing')}</Link>
        </Section>
    );
}
