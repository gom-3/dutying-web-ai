import type {ReactNode} from 'react';
import {useTranslation} from 'react-i18next';
import {Link} from 'react-router';
import useAuth from '@/features/auth';
import useAuthStore from '@/features/auth/model/store';
import ROUTE from '@/shared/constant/path';
import {isAiChatAdjustmentAllowed} from './ai-chat-adjustment';
import {aiFillRemainingLabel, aiFillUsage} from './ai-fill-usage';
import {getOnlyWardScope, scopePath, useCommercialContext, useWardEntitlement} from './api';
import {HospitalEntry} from './hospital-entry';
import {useKoreanBillingLanguage} from './locale-policy';
import {wardBillingPath} from './ward-billing-path';
import {getOwnedWardLinkScope} from './ward-links';

export function CommercialEntry({compact = false}: {compact?: boolean}) {
    const billingLanguage = useKoreanBillingLanguage();
    const context = useCommercialContext();
    const {t, i18n} = useTranslation();
    const {
        state: {accountMe},
    } = useAuth();
    const wardId = useAuthStore((state) => state.wardId);
    const ownerScope = getOwnedWardLinkScope(context.data, accountMe, wardId);

    if (!context.data?.enabled) return null;

    if (!billingLanguage || context.data.billingLanguageEnabled === false) {
        const ownedWards = context.isError ? [] : context.data.scopes.filter((scope) => scope.type === 'WARD' && scope.role === 'OWNER');
        const managedWard = ownedWards.find((scope) => String(scope.ref) === String(wardId)) ?? getOnlyWardScope(ownedWards);

        return (
            <div className="flex flex-wrap items-center justify-center gap-x-1">
                <HospitalEntry compact={compact} footer />
                {ownedWards.length > 0 ? (
                    <Link
                        to={managedWard ? wardBillingPath(managedWard.ref) : ROUTE.BILLING}
                        className="flex min-h-8 items-center rounded px-1 text-center text-xs font-medium text-gray-3 transition-colors hover:bg-gray-7 hover:text-sub-1 focus-visible:bg-main-light focus-visible:text-main-1 focus-visible:outline-none"
                    >
                        {t('page.plusBilling.copy.manageSubscription')}
                    </Link>
                ) : null}
            </div>
        );
    }

    const ko = i18n.language.startsWith('ko');
    const billingWard = context.isError
        ? undefined
        : (context.data.scopes.find((scope) => scope.type === 'WARD' && String(scope.ref) === String(wardId)) ??
          getOnlyWardScope(context.data.scopes));
    const hasWard = context.data.scopes.some((scope) => scope.type === 'WARD');
    const workspaceLabel = hasWard ? (ko ? '요금제·결제' : 'Plans & billing') : ko ? '요금제·관리 공간' : 'Plans & workspaces';

    return (
        <div className="flex flex-wrap items-center justify-center gap-x-1">
            <HospitalEntry compact={compact} footer />
            {ownerScope ? (
                <Link
                    to={scopePath(ownerScope, 'links')}
                    className="flex min-h-8 items-center rounded px-1 text-center text-xs font-medium text-gray-3 transition-colors hover:bg-gray-7 hover:text-sub-1 focus-visible:bg-main-light focus-visible:text-main-1 focus-visible:outline-none"
                    aria-label={ko ? '병원 연결 요청' : 'Hospital connections'}
                    title={ko ? '병원 연결 요청 확인' : 'Review hospital connection requests'}
                >
                    {compact ? (ko ? '연결' : 'Links') : ko ? '병원 연결 요청' : 'Hospital connections'}
                </Link>
            ) : null}
            {context.data.configurationReady !== false ? (
                <Link
                    to={billingWard ? wardBillingPath(billingWard.ref) : hasWard ? ROUTE.BILLING : '/workspace'}
                    className="flex min-h-8 items-center rounded px-1 text-center text-xs font-medium text-gray-3 transition-colors hover:bg-gray-7 hover:text-sub-1 focus-visible:bg-main-light focus-visible:text-main-1 focus-visible:outline-none"
                    aria-label={workspaceLabel}
                    title={workspaceLabel}
                >
                    {compact ? (ko ? '관리' : 'Manage') : workspaceLabel}
                </Link>
            ) : null}
        </div>
    );
}
export function WardUsageSummary() {
    const billingLanguage = useKoreanBillingLanguage();
    const wardId = useAuthStore((s) => s.wardId);
    const query = useWardEntitlement();
    const {i18n} = useTranslation();

    if (!billingLanguage || !query.data || !wardId) return null;

    const e = query.data;
    const ko = i18n.language.startsWith('ko');

    return (
        <Link to={wardBillingPath(wardId, 'usage')} className="mx-3 my-2 block rounded-xl bg-main-light p-3 text-xs leading-6 text-sub-1">
            {e.plan}
            {e.entitlementSource === 'EVENT' ? (ko ? ' · 무료 이벤트' : ' · Trial') : ''}
            <br />
            {ko ? 'AI 채우기' : 'AI fill'} {aiFillRemainingLabel(aiFillUsage(e), ko)}
            {e.capacity.overLimit ? <span className="block">{ko ? '편성 인원 조정이 필요합니다' : 'Review staff capacity'}</span> : null}
        </Link>
    );
}

export function AiPlanNotice({
    hasResult = false,
    showUpgrade = true,
    renderUpgrade,
}: {
    hasResult?: boolean;
    showUpgrade?: boolean;
    renderUpgrade?: (reason: 'quota' | 'chat-adjust') => ReactNode;
}) {
    const billingLanguage = useKoreanBillingLanguage();
    const q = useWardEntitlement();
    const ward = useAuthStore((s) => s.wardId);
    const {i18n} = useTranslation();
    const ko = i18n.language.startsWith('ko');

    if (!billingLanguage || !q.data || !ward) return null;

    const e = q.data;
    const usage = aiFillUsage(e);
    const exhausted = usage?.enforced !== false && usage?.remaining === 0;
    const chatRestricted = !isAiChatAdjustmentAllowed(e);

    return (
        <>
            <aside
                className="flex flex-wrap items-center gap-3 rounded-xl bg-gray-7 px-4 py-3 text-sm"
                aria-label={ko ? 'AI 사용량' : 'AI allowance'}
            >
                <span>
                    {e.plan} · {ko ? 'AI 채우기' : 'AI fill'} {aiFillRemainingLabel(usage, ko)}
                </span>
                {e.capacity.overLimit ? (
                    <span>
                        {ko
                            ? '편성 인원을 조정하면 새 월과 AI를 이용할 수 있습니다.'
                            : 'Review staff capacity to start a new month or use AI.'}
                    </span>
                ) : null}
                <Link to={wardBillingPath(ward)}>
                    {e.canManageBilling
                        ? ko
                            ? '요금제·추가 횟수'
                            : 'Plan & additional uses'
                        : ko
                          ? 'OWNER에게 요청'
                          : 'Request from owner'}
                </Link>
            </aside>
            {showUpgrade &&
                (exhausted || (e.plan === 'FREE' && hasResult && chatRestricted)) &&
                renderUpgrade?.(exhausted ? 'quota' : 'chat-adjust')}
        </>
    );
}

export function PlanFeatureNotice({action}: {action: 'BOARD_CREATE' | 'REQUEST_SUBMIT'}) {
    const billingLanguage = useKoreanBillingLanguage();
    const query = useWardEntitlement();
    const ward = useAuthStore((s) => s.wardId);
    const {i18n} = useTranslation();
    const ko = i18n.language.startsWith('ko');

    if (!billingLanguage || !query.data || !ward || query.data.allowedActions.includes(action)) return null;

    return (
        <aside className="mb-3 rounded-xl bg-main-light p-4 text-sm leading-6">
            {action === 'BOARD_CREATE'
                ? ko
                    ? '새 글·댓글 작성은 Plus부터 사용할 수 있습니다. 기존 글 조회·수정·삭제는 유지됩니다.'
                    : 'New posts and comments require Plus. Existing posts remain available to read, edit or delete.'
                : ko
                  ? '새 신청과 신청 변경은 Plus부터 사용할 수 있습니다. 이미 접수한 신청의 승인·거절·반영은 계속할 수 있습니다.'
                  : 'New or edited requests require Plus. Previously submitted requests can still be approved, rejected or applied.'}{' '}
            <Link className="underline" to={wardBillingPath(ward)}>
                {query.data.canManageBilling ? (ko ? '요금제 보기' : 'View plans') : ko ? 'OWNER에게 요청' : 'Request from owner'}
            </Link>
        </aside>
    );
}
