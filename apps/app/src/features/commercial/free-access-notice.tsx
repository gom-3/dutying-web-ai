import {useTranslation} from 'react-i18next';
import {Link} from 'react-router';
import ROUTE from '@/shared/constant/path';

/** Existing international scheduling remains available without a purchase funnel. */
export function FreeAccessNotice() {
    const {t} = useTranslation();

    return (
        <section className="workspace-section">
            <h2>Free</h2>
            <p>{t('page.plusBilling.market.freeAccess')}</p>
            <p>{t('page.plusBilling.market.legacyFree')}</p>
            <Link className="workspace-button secondary" to={ROUTE.MAKE}>
                {t('page.plusBilling.aiUpgrade.backToSchedule')}
            </Link>
        </section>
    );
}
