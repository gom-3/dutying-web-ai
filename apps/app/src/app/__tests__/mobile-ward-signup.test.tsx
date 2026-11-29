import type {TWardResponse} from '@dutying/api/ward';
import {useLayoutEffect} from 'react';
import ReactGA from 'react-ga4';
import {MemoryRouter, useLocation, useNavigate} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {clearStoredOAuthRedirectPayload} from '@/features/auth/model/oauth-redirect-payload';
import {clearSocialSignupProfile} from '@/features/auth/model/social-signup';
import useAuthStore from '@/features/auth/model/store';
import type * as CommercialApi from '@/features/commercial/api';
import i18n from '@/i18n';
import {AdminAPI, AuthAPI, WardAPI} from '@/shared/api';
import type * as SharedApi from '@/shared/api';
import type {TAdminMeResponse} from '@/shared/api/admin';
import type * as AnalyticsConfig from '@/shared/config/analytics';
import ROUTE from '@/shared/constant/path';
import {cleanup, render, screen, userEvent, waitFor} from '@/shared/util/test-utils';
import {Router} from '../Router';

vi.mock('react-router-dom', () => import('react-router'));
vi.mock('@/shared/api', async (importOriginal) => {
    const api = await importOriginal<typeof SharedApi>();

    return {
        ...api,
        AdminAPI: {...api.AdminAPI, getMeV2: vi.fn(), updateMeV2: vi.fn()},
        AuthAPI: {...api.AuthAPI, confirmAdminEmailVerification: vi.fn(), passwordSignup: vi.fn(), sendAdminEmailVerification: vi.fn()},
        WardAPI: {...api.WardAPI, createOnboardingWardDraft: vi.fn(), getCurrentOnboardingWardDraft: vi.fn()},
    };
});

vi.mock('@/features/commercial/api', async (importOriginal) => ({
    ...(await importOriginal<typeof CommercialApi>()),
    useCommercialContext: () => ({data: {enabled: false, scopes: []}, isFetching: false}),
}));
vi.mock('@/pages/onboarding-ward-create/model/use-hospital-search', () => ({
    useHospitalSearch: () => ({results: [], isLoading: false, hasError: false}),
}));
vi.mock('@/shared/config/analytics', async (importOriginal) => ({
    ...(await importOriginal<typeof AnalyticsConfig>()),
    isGoogleAnalyticsEnabled: () => true,
}));
vi.mock('react-ga4', () => ({default: {event: vi.fn()}}));

const adminToken = `header.${btoa(JSON.stringify({principalType: 'WARD_ADMIN', wardAdminAccountId: 123}))}.signature`;
const originalLocation = window.location;
const device = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
const lazyPageWait = {timeout: 8000};
const signupAccount: TAdminMeResponse = {
    accountId: 123,
    status: 'WORKSPACE_SETUP_PENDING',
    name: '듀팅관리자',
    email: 'mobile-qa@example.com',
    phoneNum: null,
    memberships: [],
    wardId: null,
    nurseId: null,
    shiftTeamId: null,
    isManager: true,
    profileImgUrl: '',
    serviceRegion: 'KR',
    preferredLanguage: 'ko',
};
const draftWard: TWardResponse = {
    wardId: 321,
    name: '중환자실',
    hospitalName: '듀팅병원',
    code: 'TEST',
    nurseCnt: 0,
    setupStatus: 'SETUP_IN_PROGRESS',
    wardShiftTypes: [],
    shiftTeams: [],
};

function BrowserNavigation() {
    const navigate = useNavigate();
    const {pathname} = useLocation();

    useLayoutEffect(() => {
        Object.defineProperty(window, 'location', {
            configurable: true,
            value: {...originalLocation, replace: (next: string) => navigate(next, {replace: true})},
        });
    }, [navigate]);

    return <output aria-label="current route">{pathname}</output>;
}

async function completeEmailSignup(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText('이름', {}, lazyPageWait), '듀팅관리자');
    await user.type(screen.getByLabelText('이메일'), 'mobile-qa@example.com');
    await user.click(screen.getByRole('button', {name: '인증'}));
    await user.type(await screen.findByLabelText('이메일 인증번호'), '123456');
    await user.click(screen.getByRole('button', {name: '확인'}));
    await screen.findByText('이메일 인증이 완료됐어요.');
    await user.type(screen.getByLabelText('비밀번호'), 'password1234');
    await user.type(screen.getByLabelText('비밀번호 확인'), 'password1234');
    await user.click(screen.getAllByRole('checkbox')[0]);
    await user.click(screen.getByRole('button', {name: '계정 만들기'}));
}

describe('mobile signup and first ward save', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        await i18n.changeLanguage('ko');
        useAuthStore.getState().resetState();
        clearStoredOAuthRedirectPayload();
        clearSocialSignupProfile();
        vi.mocked(AdminAPI.getMeV2).mockResolvedValue(signupAccount);
        vi.mocked(AdminAPI.updateMeV2).mockImplementation(async () => {
            const updatedAccount = {...signupAccount, phoneNum: '01098765432'};

            vi.mocked(AdminAPI.getMeV2).mockResolvedValue(updatedAccount);

            return updatedAccount;
        });
        vi.mocked(AuthAPI.sendAdminEmailVerification).mockResolvedValue({email: 'mobile-qa@example.com'});
        vi.mocked(AuthAPI.confirmAdminEmailVerification).mockResolvedValue(undefined);
        vi.mocked(AuthAPI.passwordSignup).mockResolvedValue({accessToken: adminToken});
        vi.mocked(WardAPI.getCurrentOnboardingWardDraft).mockResolvedValue(null);
        vi.mocked(WardAPI.createOnboardingWardDraft).mockResolvedValue(draftWard);
    });

    afterEach(() => {
        cleanup();
        Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});

        if (device) Object.defineProperty(window.navigator, 'userAgent', device);

        useAuthStore.getState().resetState();
        window.history.replaceState(null, '', '/');
        clearStoredOAuthRedirectPayload();
        clearSocialSignupProfile();
    });

    it.each([
        ['password', 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/X; wv) AppleWebKit/537.36 Chrome/136.0 Mobile Safari/537.36'],
        ['social', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'],
    ] as const)(
        'saves a server draft after %s signup on a phone',
        async (method, userAgent) => {
            Object.defineProperty(window.navigator, 'userAgent', {configurable: true, value: userAgent});

            const entry =
                method === 'password'
                    ? ROUTE.SIGN_UP
                    : `${ROUTE.REDIRECT}?accessToken=${adminToken}&nextPageUrl=%2Fmake&socialSignupRequired=true`;

            window.history.replaceState(null, '', entry);

            const user = userEvent.setup();

            render(
                <MemoryRouter initialEntries={[entry]}>
                    <BrowserNavigation />
                    <Router />
                </MemoryRouter>,
            );

            if (method === 'password') await completeEmailSignup(user);

            const phone = await screen.findByPlaceholderText('연락처를 입력해주세요', {}, lazyPageWait);

            expect(screen.getByLabelText('current route')).toHaveTextContent(ROUTE.REGISTER);

            const name = screen.getByPlaceholderText('이름을 입력해주세요');

            await user.clear(name);
            await user.type(name, signupAccount.name);
            await user.type(phone, '01098765432');
            await user.click(screen.getByRole('button', {name: '다음'}));

            await waitFor(() => {
                expect(AdminAPI.getMeV2).toHaveBeenCalledTimes(2);
                expect(useAuthStore.getState()).toMatchObject({
                    accountMeStatus: 'success',
                    accountMe: {phoneNum: '01098765432'},
                });
            });
            await user.click(await screen.findByRole('button', {name: /병동 만들기/}));
            await user.type(
                await screen.findByLabelText(i18n.t('page.onboardingWardCreate.identity.hospitalName'), {}, lazyPageWait),
                draftWard.hospitalName,
            );
            expect(screen.getByLabelText('current route')).toHaveTextContent(ROUTE.ONBOARDING_WARD_CREATE);
            await user.type(screen.getByLabelText(i18n.t('page.onboardingWardCreate.identity.wardName')), draftWard.name);
            expect(WardAPI.createOnboardingWardDraft).not.toHaveBeenCalled();

            if (method === 'social') {
                vi.mocked(WardAPI.createOnboardingWardDraft).mockRejectedValueOnce(new Error('first save failed'));
                await user.click(screen.getByRole('button', {name: '초안 저장'}));
                expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('page.onboardingWardCreate.toast.saveDraftError'));
                expect(ReactGA.event).toHaveBeenCalledWith('ward_first_save_failed', {schema_version: 1, service: 'dutying_ai'});
                expect(screen.getByLabelText(i18n.t('page.onboardingWardCreate.identity.wardName'))).toHaveValue(draftWard.name);
            }

            await user.click(screen.getByRole('button', {name: '초안 저장'}));

            await waitFor(() => {
                expect(WardAPI.createOnboardingWardDraft).toHaveBeenCalledTimes(method === 'password' ? 1 : 2);
                expect(WardAPI.createOnboardingWardDraft).toHaveBeenLastCalledWith(
                    expect.objectContaining({hospitalName: draftWard.hospitalName, name: draftWard.name}),
                );
                expect(ReactGA.event).toHaveBeenCalledWith('ward_first_save_succeeded', {schema_version: 1, service: 'dutying_ai'});
            });
            expect(ReactGA.event).toHaveBeenCalledWith('sign_up', {schema_version: 1, service: 'dutying_ai', method});
            expect(screen.getByLabelText('current route')).toHaveTextContent(ROUTE.ONBOARDING_WARD_CREATE);
            expect(await screen.findByRole('heading', {name: '병동 초안이 저장됐어요'})).toBeVisible();
            expect(screen.queryByRole('button', {name: '다음'})).not.toBeInTheDocument();
            expect(screen.queryByRole('button', {name: '초안 저장'})).not.toBeInTheDocument();
        },
        25000,
    );
});
