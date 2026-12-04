import {useQuery} from '@tanstack/react-query';
import i18n from 'i18next';
import {useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Link, useLocation} from 'react-router';
import {FreeAccessNotice} from '@/features/commercial/free-access-notice';
import {isCurrentBillingLanguageEnabled, useKoreanBillingLanguage} from '@/features/commercial/locale-policy';
import logoWordmarkPurple from '@/shared/assets/images/logo-wordmark-purple.png';
import {SELLER, SellerDetails, sellerReady, SUBSCRIPTION_TERMS_VERSION} from '@/shared/business/profile';
import {RUNTIME_CONFIG} from '@/shared/config/runtime';
import ROUTE from '@/shared/constant/path';
import {buildApiLocaleHeaders, getStoredServiceRegion} from '@/shared/i18n/locale';
import {CHANNEL_TALK_URL} from '@/shared/lib/channel-talk';
import './subscription-info.css';

export type TPublicOffer = {
    plan: 'PLUS';
    currency: 'KRW';
    baseGross: number;
    includedStaff: number;
    extraStaffGross: number;
    generate: number;
    adjust: number;
    adminSeats: number;
    maxChargeGross: number;
    termsVersion: string;
    priceVersion: string;
    ready: boolean;
    billingLanguageEnabled?: boolean;
    trial?: {enabled: boolean; months: 3; termsVersion: string};
};
type TUnavailableOffer = {ready: false; code: 'COMMERCIAL_NOT_ENABLED' | 'POLICY_NOT_CONFIGURED'};

const invalidOfferMessage = '요금 정보를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.';

function isPublicOffer(value: Record<string, unknown>): value is TPublicOffer {
    const positive = ['baseGross', 'includedStaff', 'adminSeats', 'maxChargeGross'];
    const nonnegative = ['extraStaffGross', 'generate', 'adjust'];

    return (
        value.plan === 'PLUS' &&
        value.currency === 'KRW' &&
        typeof value.ready === 'boolean' &&
        positive.every((key) => Number.isSafeInteger(value[key]) && (value[key] as number) > 0) &&
        nonnegative.every((key) => Number.isSafeInteger(value[key]) && (value[key] as number) >= 0) &&
        typeof value.termsVersion === 'string' &&
        value.termsVersion.length > 0 &&
        typeof value.priceVersion === 'string' &&
        value.priceVersion.length > 0 &&
        (value.trial === undefined ||
            (!!value.trial &&
                typeof value.trial === 'object' &&
                typeof (value.trial as Record<string, unknown>).enabled === 'boolean' &&
                (value.trial as Record<string, unknown>).months === 3 &&
                typeof (value.trial as Record<string, unknown>).termsVersion === 'string' &&
                !!(value.trial as Record<string, unknown>).termsVersion))
    );
}

export const fetchPublicOffer = async (): Promise<TPublicOffer | TUnavailableOffer> => {
    if (!isCurrentBillingLanguageEnabled()) return {ready: false, code: 'COMMERCIAL_NOT_ENABLED'};

    const response = await fetch(`${RUNTIME_CONFIG.serverUrl().replace(/\/$/, '')}/commercial/offer`, {
        credentials: 'omit',
        headers: buildApiLocaleHeaders(i18n.resolvedLanguage ?? i18n.language, getStoredServiceRegion()),
    });

    if (!response.ok) throw new Error(invalidOfferMessage);

    const body: unknown = await response.json();

    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(invalidOfferMessage);

    const value = body as Record<string, unknown>;

    if (value.billingLanguageEnabled === false) return {ready: false, code: 'COMMERCIAL_NOT_ENABLED'};

    if ((value.code === 'COMMERCIAL_NOT_ENABLED' || value.code === 'POLICY_NOT_CONFIGURED') && value.ready === false) {
        return {ready: false, code: value.code};
    }

    if (!isPublicOffer(value)) throw new Error(invalidOfferMessage);

    return value;
};

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

export function SubscriptionConditions() {
    const {t} = useTranslation();

    return (
        <>
            <h2>{t('page.plusBilling.policy.durationTitle')}</h2>
            <p>{t('page.plusBilling.policy.monthlyService')}</p>
            <p>{t('page.plusBilling.policy.paymentSchedule')}</p>
            <p>{t('page.plusBilling.policy.includedUsage')}</p>
            <p>{t('page.plusBilling.policy.changedPriceConsent')}</p>
            <h2>{t('page.plusBilling.policy.cancellationTitle')}</h2>
            <p>{t('page.plusBilling.trial.policyTerms')}</p>
            <p>{t('page.plusBilling.policy.cancelRenewal')}</p>
            <p>{t('page.plusBilling.policy.paymentFailure')}</p>
            <p>{t('page.plusBilling.policy.trialConsentAndData')}</p>
        </>
    );
}
export function RefundConditions() {
    const {t} = useTranslation();

    return (
        <>
            <h2>{t('page.plusBilling.policy.refundTitle')}</h2>
            <ul>
                <li>{t('page.plusBilling.policy.unusedSevenDays')}</li>
                <li>{t('page.plusBilling.policy.proratedRefund')}</li>
                <li>{t('page.plusBilling.policy.refundCalculation')}</li>
            </ul>
            <h2>{t('page.plusBilling.policy.requestTitle')}</h2>
            <p>{t('page.plusBilling.policy.requestProcess')}</p>
            <p>{t('page.plusBilling.policy.support', {email: SELLER.email, phone: SELLER.phone})}</p>
            <h2>{t('page.plusBilling.policy.processingTitle')}</h2>
            <p>{t('page.plusBilling.policy.processingPeriod')}</p>
            <h2>{t('page.plusBilling.policy.statutoryTitle')}</h2>
            <p>{t('page.plusBilling.policy.separateProducts')}</p>
            <p>{t('page.plusBilling.policy.statutoryRights')}</p>
        </>
    );
}
export default function SubscriptionInfoPage() {
    const {t} = useTranslation();
    const billingLanguage = useKoreanBillingLanguage();
    const {pathname} = useLocation();
    const refund = pathname === '/refund';
    const terms = pathname === '/subscription-terms';
    const offer = useQuery({
        queryKey: ['public-plus-offer'],
        queryFn: fetchPublicOffer,
        retry: false,
        enabled: billingLanguage && !refund && !terms,
        staleTime: 0,
        refetchOnWindowFocus: 'always',
    });
    const [capacityInput, setCapacityInput] = useState<string>();
    const p = offer.data && 'plan' in offer.data ? offer.data : undefined;
    const preparing = !!offer.data && !p;
    const capacity = capacityInput === undefined ? (p?.includedStaff ?? NaN) : capacityInput.trim() ? Number(capacityInput) : NaN;
    const validCapacity = !!p && Number.isSafeInteger(capacity) && capacity >= p.includedStaff && capacity <= 10000;
    const total = p && validCapacity ? p.baseGross + Math.max(0, capacity - p.includedStaff) * p.extraStaffGross : NaN;
    const canStart =
        p?.ready &&
        sellerReady &&
        p.termsVersion === SUBSCRIPTION_TERMS_VERSION &&
        validCapacity &&
        Number.isSafeInteger(total) &&
        total <= p.maxChargeGross;

    if (!billingLanguage && !refund && !terms)
        return (
            <div className="subscription-info">
                <main>
                    <FreeAccessNotice />
                </main>
            </div>
        );

    return (
        <div className="subscription-info">
            <header>
                <Link to="/" aria-label={billingLanguage ? '듀팅 홈' : 'Dutying'}>
                    <img className="subscription-logo" src={logoWordmarkPurple} alt="dutying" />
                </Link>
                {billingLanguage ? (
                    <nav aria-label="상품 안내">
                        <Link to="/pricing">요금제</Link>
                        <Link to="/subscription-terms">정기결제 안내</Link>
                        <Link to="/refund">환불정책</Link>
                        <Link to={ROUTE.BILLING}>구독 관리</Link>
                    </nav>
                ) : null}
            </header>
            <main>
                {billingLanguage ? <p className="eyebrow">듀팅 · 국내 웹 서비스</p> : null}
                <h1>
                    {billingLanguage
                        ? refund
                            ? '해지·환불정책'
                            : terms
                              ? 'Plus 정기결제 이용 안내'
                              : '듀팅 Plus 월 구독'
                        : t(refund ? 'page.plusBilling.policy.refundTitle' : 'page.plusBilling.copy.subscriptionTerms')}
                </h1>
                {!refund && !terms && (
                    <>
                        <div className="product-intro">
                            <div>
                                <p className="lead">
                                    수간호사와 병동 관리자를 위한 AI 근무표 편성 서비스입니다. 간호사 명단·근무 조건을 관리하고 AI 채우기와
                                    수정 요청, 근무표 저장 기능을 이용합니다.
                                </p>
                                <p>1개 병동 · 결제당 1개월 이용 · 매월 카드 자동결제</p>
                                <p>PC 웹에서 이용하는 상품으로, 설치나 앱 다운로드가 필요하지 않습니다.</p>
                            </div>
                            <figure className="product-image">
                                <img
                                    src="/img/login-slide-1.webp"
                                    alt="듀팅의 AI 근무표 편성 서비스 소개 이미지"
                                    width={2206}
                                    height={2160}
                                />
                                <figcaption>서비스 소개 이미지 · 실제 판매 조건은 아래 요금 안내를 확인해 주세요.</figcaption>
                            </figure>
                        </div>
                        {offer.isPending ? (
                            <p role="status">요금 정보를 불러오고 있습니다.</p>
                        ) : preparing ? (
                            <p role="status">요금제 기능을 준비하고 있습니다.</p>
                        ) : offer.isError || !p ? (
                            <div role="alert">
                                <p>현재 요금 정보를 불러올 수 없습니다.</p>
                                <button onClick={() => void offer.refetch()}>다시 확인</button>
                            </div>
                        ) : (
                            <section className="offer">
                                <p className="eyebrow">1개 병동 · Plus</p>
                                <h2>월 {won(p.baseGross)}</h2>
                                <p>부가세 포함 · 1개월마다 자동결제</p>
                                {p.trial?.enabled ? <p>{t('page.plusBilling.trial.publicOfferLine')}</p> : null}
                                <ul>
                                    <li>기본 편성 인원 {p.includedStaff}명</li>
                                    <li>OWNER 포함 관리자 {p.adminSeats}명</li>
                                    <li>구독 주기마다 AI 채우기 {p.generate}회</li>
                                    <li>추가 편성 인원 1명당 월 {won(p.extraStaffGross)} (VAT 포함)</li>
                                </ul>
                                <p>편성 인원은 근무표에 등록하는 간호사 수입니다. 일반 간호사는 웹에 가입하지 않아도 됩니다.</p>
                                <label>
                                    편성할 총 인원{' '}
                                    <input
                                        type="number"
                                        min={p.includedStaff}
                                        max={10000}
                                        value={capacityInput ?? p.includedStaff}
                                        aria-describedby="capacity-quote"
                                        aria-invalid={!validCapacity}
                                        onChange={(e) => setCapacityInput(e.target.value)}
                                    />
                                </label>
                                <p className="price" id="capacity-quote" aria-live="polite">
                                    예상 월 이용료 {validCapacity && Number.isSafeInteger(total) ? won(total) : '인원을 확인해 주세요'}
                                </p>
                                <p>카드 1회 결제 상한은 {won(p.maxChargeGross)}입니다. 실제 결제 전 최종 견적을 다시 확인합니다.</p>
                                {canStart ? (
                                    <Link className="primary" to={ROUTE.BILLING}>
                                        로그인하고 Plus 신청
                                    </Link>
                                ) : (
                                    <p role="status">
                                        {!validCapacity
                                            ? `${p.includedStaff.toLocaleString('ko-KR')}명 이상 10,000명 이하의 정수로 입력해 주세요.`
                                            : total > p.maxChargeGross
                                              ? '카드 결제 상한을 초과합니다. 고객센터로 문의해 주세요.'
                                              : '온라인 구독 신청을 준비하고 있습니다.'}
                                    </p>
                                )}
                            </section>
                        )}
                        <section>
                            <h2>병원 전체 도입 · Hospital</h2>
                            <p>
                                여러 병동의 통합 운영은 개별 상담·계약 및 계좌이체로 진행합니다. Plus 카드 정기결제와 별도로 견적과 도입
                                범위를 확정합니다.
                            </p>
                            <a href={CHANNEL_TALK_URL} target="_blank" rel="noreferrer">
                                병원 도입 문의
                            </a>
                        </section>
                    </>
                )}
                {refund ? (
                    <RefundConditions />
                ) : (
                    <>
                        <SubscriptionConditions />
                        <p>
                            <Link to="/refund">
                                {billingLanguage ? '환불 기준과 신청 방법 확인 →' : t('page.landing.footer.refundPolicy')}
                            </Link>
                        </p>
                    </>
                )}
                <p className="version">
                    {billingLanguage
                        ? `적용 버전: ${SUBSCRIPTION_TERMS_VERSION} · 적용일: 이 버전으로 신규 구독에 동의한 날`
                        : SUBSCRIPTION_TERMS_VERSION}
                </p>
            </main>
            <footer>
                <SellerDetails
                    labels={{
                        brand: t('page.landing.footer.seller.brand'),
                        pending: t('page.landing.footer.seller.pending'),
                        representative: t('page.landing.footer.seller.representative'),
                        registrationNumber: t('page.landing.footer.seller.registrationNumber'),
                        address: t('page.landing.footer.seller.address'),
                        phone: t('page.landing.footer.seller.phone'),
                        email: t('page.landing.footer.seller.email'),
                        ecommerceNumber: t('page.landing.footer.seller.ecommerceNumber'),
                    }}
                />
                <nav>
                    <Link to="/terms">{t('page.login.termsOfService')}</Link>
                    <Link to="/privacy">{t('page.login.privacyPolicy')}</Link>
                    <Link to="/refund">{t('page.landing.footer.refundPolicy')}</Link>
                </nav>
            </footer>
        </div>
    );
}
