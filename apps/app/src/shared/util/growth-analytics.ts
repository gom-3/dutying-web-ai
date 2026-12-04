import ReactGA from 'react-ga4';
import {isGoogleAnalyticsEnabled, isMetaPixelEnabled} from '@/shared/config/analytics';

/** Built-in User-ID, never a custom dimension. App and admin IDs are separate namespaces. */
export function setAnalyticsAccount(kind: 'app' | 'web', accountId: number | null) {
    try {
        if (!isGoogleAnalyticsEnabled()) return;

        const userId = accountId !== null && Number.isSafeInteger(accountId) && accountId > 0 ? `${kind}_${accountId}` : null;

        ReactGA.gtag('set', 'user_id', userId);
    } catch {
        // Collection must not prevent login or logout.
    }
}

/** Send synchronously before document navigation; only controlled values are allowed. */
export function trackGrowthAction(action: 'web_cta_click' | 'app_store_click', destination: 'web' | 'ios' | 'android') {
    if (!isGoogleAnalyticsEnabled()) return;

    ReactGA.event(action, {destination});
}

/** Outcome events contain controlled enums only; analytics must never break a successful action. */
export function trackProductOutcome(
    event:
        | 'login'
        | 'sign_up'
        | 'ward_first_save_succeeded'
        | 'ward_first_save_failed'
        | 'ward_created'
        | 'schedule_confirmed'
        | 'schedule_published',
    method?: 'password' | 'social',
) {
    try {
        if (isGoogleAnalyticsEnabled()) {
            ReactGA.event(event, {schema_version: 1, service: 'dutying_ai', ...(method ? {method} : {})});
        }
    } catch {
        // Telemetry failures must not change account or scheduling outcomes.
    }

    try {
        if (event === 'sign_up' && typeof window !== 'undefined' && isMetaPixelEnabled()) {
            // Initialization belongs to the browser entry; shared landing imports must also work in Node.
            const pixel = (window as Window & {fbq?: (...args: unknown[]) => void}).fbq;

            pixel?.('track', 'CompleteRegistration', {status: true, ...(method ? {registration_method: method} : {})});
        }
    } catch {
        // Each measurement destination fails independently of signup and the other SDK.
    }
}

/** Behavioral signals are not dissatisfaction labels. Never include request/result text or scope IDs. */
export function trackScheduleSignal(
    signal:
        | 'preparation_started'
        | 'preparation_paused'
        | 'comparison_open'
        | 'regeneration_selected'
        | 'outcome_recheck'
        | 'feedback_open'
        | 'feedback_sent',
) {
    try {
        if (!isGoogleAnalyticsEnabled()) return;

        ReactGA.event('schedule_behavior', {schema_version: 1, service: 'dutying_ai', signal});
    } catch {
        // Observation is optional; scheduling and feedback must keep working.
    }
}
