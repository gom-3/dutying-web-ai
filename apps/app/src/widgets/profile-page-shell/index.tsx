import type {ReactNode} from 'react';
import {Link} from 'react-router';
import useAuthStore from '@/features/auth/model/store';
import {getOnlyWardScope, useCommercialContext} from '@/features/commercial/api';
import {useKoreanBillingLanguage} from '@/features/commercial/locale-policy';
import {wardBillingPath} from '@/features/commercial/ward-billing-path';
import ROUTE from '@/shared/constant/path';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';
import './profile-page-shell.css';

type TProfilePageShellProps = {
    section: 'account' | 'usage' | 'billing';
    children: ReactNode;
    scopeRef?: string;
    contextLabel?: string;
    hideNavigation?: boolean;
};

/** One account area; existing billing URLs and provider callbacks remain valid. */
export function ProfilePageShell({section, children, scopeRef, contextLabel, hideNavigation = false}: TProfilePageShellProps) {
    const {t} = useTypedTranslation();
    const context = useCommercialContext();
    const wardId = useAuthStore((state) => state.wardId);
    const koreanBilling = useKoreanBillingLanguage() && context.data?.billingLanguageEnabled !== false;
    const wards =
        !context.isError && context.data?.enabled
            ? context.data.scopes.filter((scope) => scope.type === 'WARD' && (koreanBilling || scope.role === 'OWNER'))
            : [];
    const ward = wards.find((scope) => String(scope.ref) === String(wardId)) ?? getOnlyWardScope(wards);
    const ref = scopeRef ?? ward?.ref;
    const hasBilling = section !== 'account' || (wards.length > 0 && (!koreanBilling || context.data?.configurationReady !== false));
    const billingPath = ref ? wardBillingPath(ref) : ROUTE.BILLING;
    const usagePath = ref ? wardBillingPath(ref, 'usage') : ROUTE.BILLING;

    return (
        <div className="profile-page-shell">
            <header className="profile-page-shell__header">
                <h1>{t('page.profile.title')}</h1>
                {contextLabel ? <p>{contextLabel}</p> : null}
            </header>
            {hasBilling && !hideNavigation ? (
                <nav className="profile-page-shell__tabs" aria-label={t('page.profile.tabs.navigationLabel')}>
                    <Link to={ROUTE.PROFILE} aria-current={section === 'account' ? 'page' : undefined}>
                        {t('page.profile.tabs.account')}
                    </Link>
                    {koreanBilling ? (
                        <Link to={usagePath} aria-current={section === 'usage' ? 'page' : undefined}>
                            {t('page.profile.tabs.usage')}
                        </Link>
                    ) : null}
                    <Link to={billingPath} aria-current={section === 'billing' ? 'page' : undefined}>
                        {t(koreanBilling ? 'page.profile.tabs.billing' : 'page.plusBilling.copy.manageSubscription')}
                    </Link>
                </nav>
            ) : null}
            <div className="profile-page-shell__content">{children}</div>
        </div>
    );
}
