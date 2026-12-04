import {focusManager, QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router';
import useAuthStore from '../../src/features/auth/model/store';
import {AiUpgradeNotice} from '../../src/pages/workspace/ai-upgrade-notice';
import SubscriptionInfoPage from '../../src/pages/subscription-info';
import i18n from '../../src/i18n';
import {adminAxiosInstance} from '../../src/shared/api/client';
import '../../src/index.css';

// Local visual fixture only. Every API and provider operation below is intercepted in memory.
const params = new URLSearchParams(location.search);
const language = params.get('lang') ?? 'ko';
const pricing = params.get('view') === 'pricing';
const owner = params.get('role') !== 'editor';
const eligible = params.get('eligible') !== 'false';
void i18n.changeLanguage(language);
focusManager.setEventListener(() => () => {});
useAuthStore.persist.setOptions({storage: {getItem: () => null, setItem: () => {}, removeItem: () => {}}});
const payload = btoa(JSON.stringify({principalType: 'WARD_ADMIN', wardAdminAccountId: 7}));
useAuthStore.setState({accountId: 7, wardId: 11, accessToken: `preview.${payload}.unsigned`, isAuth: true, _loaded: true});
const scope = {type: 'WARD', ref: '11', scopeId: 'preview-trial-ward', name: '테스트 병동', role: owner ? 'OWNER' : 'EDITOR'};
const context = {enabled: true, enforcementEnabled: true, freeMonthlyAiEnabled: true, scopes: [scope]};
const policy = {plan: 'FREE', features: {AI_CHAT_ADJUST: false}, baseGross: 0, includedStaff: 30, generate: 1, adjust: 0, adminSeats: 10};
const entitlement = {
    scope: {id: scope.scopeId, scopeType: 'WARD', scopeRef: '11', cancelAtPeriodEnd: false, version: 0, customerId: 'preview'},
    billingScopeId: scope.scopeId, role: scope.role, plan: 'FREE', entitlementSource: 'FREE',
    capacity: {used: 20, purchased: 30, overLimit: false}, adminSeats: {active: 1, reserved: 0, limit: 10},
    usage: [{meter: 'AI_FILL', granted: 1, used: 1, reserved: 0, remaining: 0, enforced: true, lots: []}],
    allowedActions: [], promotion: null, policy, canManageBilling: owner, checkoutEnabled: true,
};
const offer = {plan: 'PLUS', currency: 'KRW', baseGross: 9900, includedStaff: 20, extraStaffGross: 550, generate: 30, adjust: 0, adminSeats: 10, maxChargeGross: 1000000, ready: true, priceVersion: 'preview-price', termsVersion: 'preview-paid', trial: {enabled: true, months: 3, termsVersion: 'preview-trial'}};
const status = {available: eligible, canManageTrial: owner, termsVersion: 'preview-trial', months: 3, priceVersion: 'preview-price', baseGross: 9900, includedStaff: 20, extraStaffGross: 550, generate: 30, minimumCapacity: 20, estimatedFirstChargeAt: '2027-03-04T03:00:00', trial: null};
adminAxiosInstance.defaults.adapter = async (config) => {
    const url = config.url ?? '';
    let data: unknown;
    if (url.endsWith('/access-context')) data = context;
    else if (url.endsWith('/entitlements')) data = entitlement;
    else if (url.endsWith('/trial') && config.method === 'get') data = status;
    else if (url.endsWith('/trial') && config.method === 'post') data = {id: 'preview-mandate', trialId: 'preview-trial', clientKey: 'test_preview_client', customerKey: 'preview-customer', returnUrl: `${location.origin}/workspace/billing-return?trialId=preview-trial`};
    else throw new Error(`Unexpected local preview API: ${url}`);
    return {data, status: 200, statusText: 'OK', headers: {}, config};
};
window.fetch = async (input) => {
    if (String(input).endsWith('/commercial/offer')) return new Response(JSON.stringify(offer), {headers: {'Content-Type': 'application/json'}});
    throw new Error('External API calls are disabled in this local preview');
};
Object.assign(window, {TossPayments: () => ({payment: () => ({requestBillingAuth: async () => { throw {code: 'PAY_PROCESS_CANCELED'}; }})})});
const client = new QueryClient({defaultOptions: {queries: {retry: false}}});
createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[pricing ? '/pricing' : '/make?year=2027&month=1&shiftTeamId=12&step=4']}>
            <main style={{maxWidth: 407, margin: '40px auto', padding: '0 25px', fontFamily: 'inherit'}}>
                <p style={{fontSize: 12, color: '#626f86', marginBottom: 24}}>로컬 UI 미리보기 · 실제 카드 등록과 결제는 진행되지 않습니다.</p>
                <span data-testid="preview-language" hidden>{language}</span>
                {pricing ? <SubscriptionInfoPage /> : <AiUpgradeNotice wardId={11} reason="chat-adjust" beforeRegister={() => () => {}} onEditManually={() => {}} />}
            </main>
        </MemoryRouter>
    </QueryClientProvider>,
);
