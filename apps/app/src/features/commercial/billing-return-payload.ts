export const isBillingReturnPath = (path: string) => path === '/workspace/billing-return' || path === '/billing/billing-return';

let captured: URLSearchParams | undefined;

/** Keep single-use authorization in memory, never in storage or a login return URL. */
export function captureBillingReturnPayload() {
    const billingPath = window.location.pathname;

    if (!isBillingReturnPath(billingPath) || !window.location.search) return;

    const params = new URLSearchParams(window.location.search);
    const hasCallback = ['authKey', 'customerKey', 'registration', 'code', 'message'].some((key) => params.has(key));

    if (!hasCallback) return;

    captured = params;

    const orderId = params.get('orderId');
    const trialId = params.get('trialId');
    const safeQuery = orderId ? `?orderId=${encodeURIComponent(orderId)}` : trialId ? `?trialId=${encodeURIComponent(trialId)}` : '';

    window.history.replaceState(window.history.state, '', billingPath + safeQuery);
}

export function readBillingReturnPayload(search: string) {
    const current = new URLSearchParams(search);
    const directCallback = ['authKey', 'customerKey', 'registration', 'code'].some((key) => current.has(key));
    const sameOrder = current.get('orderId') === captured?.get('orderId');
    const sameTrial = current.get('trialId') === captured?.get('trialId');

    return new URLSearchParams(!directCallback && sameOrder && sameTrial ? captured : current);
}

export function clearBillingReturnPayload() {
    captured = undefined;
}
