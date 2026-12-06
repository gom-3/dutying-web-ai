import {MemoryRouter, Route, Routes} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import ROUTE from '@/shared/constant/path';
import {SERVICE_REGION_STORAGE_KEY} from '@/shared/i18n/locale';
import {act, fireEvent, render, screen, userEvent} from '@/shared/util/test-utils';
import LoginPage from '../index';

const {
    mockConfirmEmailVerification,
    mockConfirmPasswordResetToken,
    mockHandleLogin,
    mockPasswordLogin,
    mockPasswordReset,
    mockPasswordResetRequest,
    mockPasswordSignup,
    mockSendAdminEmailVerification,
} = vi.hoisted(() => ({
    mockConfirmEmailVerification: vi.fn(),
    mockConfirmPasswordResetToken: vi.fn(),
    mockHandleLogin: vi.fn(),
    mockPasswordLogin: vi.fn(),
    mockPasswordReset: vi.fn(),
    mockPasswordResetRequest: vi.fn(),
    mockPasswordSignup: vi.fn(),
    mockSendAdminEmailVerification: vi.fn(),
}));

vi.mock('@/features/auth', () => ({
    default: () => ({
        actions: {
            handleLogin: mockHandleLogin,
        },
    }),
}));

vi.mock('@/shared/api', () => ({
    AuthAPI: {
        passwordLogin: mockPasswordLogin,
        passwordSignup: mockPasswordSignup,
        confirmAdminEmailVerification: mockConfirmEmailVerification,
        requestAdminPasswordReset: mockPasswordResetRequest,
        confirmAdminPasswordResetToken: mockConfirmPasswordResetToken,
        resetAdminPassword: mockPasswordReset,
        sendAdminEmailVerification: mockSendAdminEmailVerification,
    },
}));

const INVALID_LOGIN_CREDENTIALS_MESSAGE = '아이디 또는 비밀번호가 올바르지 않습니다.';
const openPasswordResetAfterInvalidLogin = async (user: ReturnType<typeof userEvent.setup>) => {
    mockPasswordLogin.mockRejectedValueOnce(new Error(INVALID_LOGIN_CREDENTIALS_MESSAGE));

    await user.type(screen.getByLabelText('이메일'), 'admin@example.com');
    await user.type(screen.getByLabelText('비밀번호'), 'wrong-password');
    await user.click(screen.getByRole('button', {name: '로그인'}));
    await screen.findByText(i18n.t('page.login.feedback.invalidCredentials'));
    await user.click(screen.getByRole('button', {name: '비밀번호 찾기'}));
};

describe('LoginPage', () => {
    afterEach(async () => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
        window.sessionStorage.removeItem('dutying.wardIntakeReturn');
        window.localStorage.removeItem(SERVICE_REGION_STORAGE_KEY);
        await i18n.changeLanguage('ko');
    });

    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubEnv('VITE_APP_PUBLIC_URL', 'https://app.dutying.ai');
        vi.stubEnv('VITE_SERVER_URL', 'https://api.dutying.ai');
    });

    it('signs into an empty QA account with a short id and the normal auth session', async () => {
        const user = userEvent.setup();

        mockPasswordLogin.mockResolvedValueOnce({accessToken: 'qa-token'});
        render(
            <MemoryRouter initialEntries={[`${ROUTE.SIGN_IN}?qa=1`]}>
                <Routes>
                    <Route path={ROUTE.SIGN_IN} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );
        expect(screen.getByRole('heading', {name: 'QA 로그인'})).toBeInTheDocument();
        expect(screen.getByLabelText('QA 아이디')).toHaveAttribute('type', 'text');
        await user.type(screen.getByLabelText('QA 아이디'), 'qa1');
        await user.type(screen.getByLabelText('비밀번호'), '1234');
        await user.click(screen.getByRole('button', {name: '로그인'}));
        expect(mockPasswordLogin).toHaveBeenCalledWith({email: 'qa1@empty-qa.dutying.test', password: '1234'});
        expect(mockHandleLogin).toHaveBeenCalledWith('qa-token', ROUTE.HOME);
    });

    it('renders sign-in as the default admin login page with a signup entry', () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_IN]}>
                <Routes>
                    <Route path={ROUTE.SIGN_IN} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByRole('heading', {name: '로그인'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '이전 이미지'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '다음 이미지'})).toBeInTheDocument();
        expect(screen.getByText('1/3')).toBeInTheDocument();

        const visualImages = document.querySelectorAll('.login-visual-slide');

        expect(visualImages).toHaveLength(3);
        expect(visualImages[0]).toHaveAttribute('loading', 'eager');
        expect(visualImages[1]).toHaveAttribute('loading', 'lazy');
        expect(visualImages[1]).not.toHaveAttribute('src');
        expect(visualImages[0]).toHaveAttribute('src', '/img/login-slide-1.webp');
        expect(visualImages[0]).not.toHaveClass('login-visual-slide-active');
        fireEvent.load(visualImages[0]);
        expect(visualImages[0]).toHaveClass('login-visual-slide-active');
        expect(document.querySelector('source[type="image/webp"]')).toHaveAttribute('srcset', '/img/login-slide-1.webp');
        expect(screen.queryByLabelText('병원명 또는 기관명')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '비밀번호 찾기'})).not.toBeInTheDocument();
        expect(screen.getByText('아직 계정이 없나요?')).toBeInTheDocument();
        expect(screen.getByRole('link', {name: '회원가입'})).toHaveAttribute('href', ROUTE.SIGN_UP);
        expect(document.querySelector(`a[href="${ROUTE.LEGACY_ROSTER}"]`)).not.toBeInTheDocument();
        expect(screen.getByRole('link', {name: '카카오로 계속하기'})).toHaveAttribute(
            'href',
            'https://api.dutying.ai/oauth2/authorization/admin/kakao?nextPageUrl=https%3A%2F%2Fapp.dutying.ai%2Fhome',
        );
        expect(screen.getByRole('link', {name: 'Apple로 계속하기'})).toHaveAttribute(
            'href',
            'https://api.dutying.ai/oauth2/authorization/admin/apple?nextPageUrl=https%3A%2F%2Fapp.dutying.ai%2Fhome',
        );
        expect(screen.getByRole('link', {name: 'Google로 계속하기'})).toHaveAttribute(
            'href',
            'https://api.dutying.ai/oauth2/authorization/admin/google?nextPageUrl=https%3A%2F%2Fapp.dutying.ai%2Fhome',
        );
    });

    it.each([
        ['ko', '/img/login-slide-1.webp', '/img/login-slide-2.webp', '/img/login-slide-3.webp'],
        ['ja', '/img/login-ja.webp', '/img/login-slide-2-ja.webp', '/img/login-slide-3-ja.webp'],
        ['en', '/img/login-default.webp', '/img/login-slide-2-default.webp', '/img/login-slide-3-default.webp'],
    ])('uses the localized login visual for %s', async (language, expectedFirstSrc, expectedSecondSrc, expectedThirdSrc) => {
        await i18n.changeLanguage(language);

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_IN]}>
                <Routes>
                    <Route path={ROUTE.SIGN_IN} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        const firstVisualImage = document.querySelector('.login-visual-slide[src]') as HTMLImageElement;

        expect(firstVisualImage).toHaveAttribute('src', expectedFirstSrc);
        expect(firstVisualImage).not.toHaveClass('login-visual-slide-active');
        fireEvent.load(firstVisualImage);
        expect(firstVisualImage).toHaveClass('login-visual-slide-active');
        expect(document.querySelector('source[srcset]')).toHaveAttribute('srcset', expectedFirstSrc);

        fireEvent.click(document.querySelector('.login-visual-arrow-next') as HTMLButtonElement);

        expect(document.querySelector('source[srcset]')).toHaveAttribute('srcset', expectedSecondSrc);

        fireEvent.click(document.querySelector('.login-visual-arrow-next') as HTMLButtonElement);

        expect(document.querySelector('source[srcset]')).toHaveAttribute('srcset', expectedThirdSrc);
    });

    it('renders LINE instead of Kakao for Japanese login context', async () => {
        await i18n.changeLanguage('ja');

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_IN]}>
                <Routes>
                    <Route path={ROUTE.SIGN_IN} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByRole('link', {name: 'LINEで続ける'})).toHaveAttribute(
            'href',
            'https://api.dutying.ai/oauth/line/authorize?nextPageUrl=https%3A%2F%2Fapp.dutying.ai%2Fhome',
        );
        expect(screen.queryByRole('link', {name: 'Kakaoで続ける'})).not.toBeInTheDocument();
        expect(screen.getByRole('link', {name: 'Googleで続ける'})).toHaveAttribute(
            'href',
            'https://api.dutying.ai/oauth2/authorization/admin/google?nextPageUrl=https%3A%2F%2Fapp.dutying.ai%2Fhome',
        );
        expect(screen.getByRole('link', {name: 'Appleで続ける'})).toHaveAttribute(
            'href',
            'https://api.dutying.ai/oauth2/authorization/admin/apple?nextPageUrl=https%3A%2F%2Fapp.dutying.ai%2Fhome',
        );
    });

    it('resumes visual auto rotation 3 seconds after manual navigation', () => {
        vi.useFakeTimers();

        try {
            render(
                <MemoryRouter initialEntries={[ROUTE.SIGN_IN]}>
                    <Routes>
                        <Route path={ROUTE.SIGN_IN} element={<LoginPage />} />
                    </Routes>
                </MemoryRouter>,
            );

            expect(screen.getByText('1/3')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', {name: '다음 이미지'}));
            expect(screen.getByText('2/3')).toBeInTheDocument();

            act(() => {
                vi.advanceTimersByTime(2999);
            });
            expect(screen.getByText('2/3')).toBeInTheDocument();

            act(() => {
                vi.advanceTimersByTime(1);
            });
            expect(screen.getByText('3/3')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('shows password reset under the invalid login message only after credential failure', async () => {
        const user = userEvent.setup();

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_IN]}>
                <Routes>
                    <Route path={ROUTE.SIGN_IN} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        mockPasswordLogin.mockRejectedValueOnce(new Error(INVALID_LOGIN_CREDENTIALS_MESSAGE));

        await user.type(screen.getByLabelText('이메일'), 'admin@example.com');
        await user.type(screen.getByLabelText('비밀번호'), 'wrong-password');
        await user.click(screen.getByRole('button', {name: '로그인'}));

        const loginError = await screen.findByRole('alert');
        const passwordResetButton = screen.getByRole('button', {name: '비밀번호 찾기'});

        expect(loginError).toHaveTextContent(i18n.t('page.login.feedback.invalidCredentials'));
        expect(loginError.nextElementSibling).toContainElement(passwordResetButton);
    });

    it.each(['ko', 'en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])(
        'translates a legacy Korean credential error and keeps password recovery available in %s',
        async (language) => {
            await i18n.changeLanguage(language);
            mockPasswordLogin.mockRejectedValueOnce(new Error(INVALID_LOGIN_CREDENTIALS_MESSAGE));
            render(
                <MemoryRouter initialEntries={[ROUTE.SIGN_IN]}>
                    <LoginPage />
                </MemoryRouter>,
            );

            const email = screen.getByLabelText(i18n.t('page.login.email'));

            fireEvent.change(email, {target: {value: 'admin@example.com'}});
            fireEvent.change(screen.getByLabelText(i18n.t('page.login.password')), {target: {value: 'wrong-password'}});
            fireEvent.submit(email.closest('form')!);

            expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('page.login.feedback.invalidCredentials'));
            expect(screen.getByRole('button', {name: i18n.t('page.login.forgotPassword')})).toBeInTheDocument();
        },
    );

    it('renders sign-up as a separate account page with social buttons', () => {
        render(
            <MemoryRouter initialEntries={[`${ROUTE.SIGN_UP}?reason=demo-expired&next=%2Fregister`]}>
                <Routes>
                    <Route path={ROUTE.SIGN_UP} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByText('체험 계정을 정식 계정으로 전환해요')).toBeInTheDocument();
        expect(screen.getByRole('heading', {name: '회원가입'})).toBeInTheDocument();
        expect(screen.getByLabelText('이름')).toBeInTheDocument();
        expect(screen.getByLabelText('이메일')).toBeInTheDocument();
        expect(screen.queryByLabelText('병원명 또는 기관명')).not.toBeInTheDocument();
        expect(screen.getByRole('link', {name: '로그인'})).toHaveAttribute('href', ROUTE.SIGN_IN);
        expect(screen.getByRole('link', {name: '이용약관'})).toHaveAttribute('href', ROUTE.TERMS);
        expect(screen.getByRole('link', {name: '개인정보 처리방침'})).toHaveAttribute('href', ROUTE.PRIVACY);
        expect(screen.getByRole('link', {name: '카카오로 시작하기'})).toHaveAttribute(
            'href',
            'https://api.dutying.ai/oauth2/authorization/admin/kakao?nextPageUrl=https%3A%2F%2Fapp.dutying.ai%2Fregister%3FsocialSignup%3D1',
        );
        expect(screen.getByRole('link', {name: 'Google로 시작하기'})).toHaveAttribute(
            'href',
            'https://api.dutying.ai/oauth2/authorization/admin/google?nextPageUrl=https%3A%2F%2Fapp.dutying.ai%2Fregister%3FsocialSignup%3D1',
        );
    });

    it.each([null, '/onboarding/ward-intake/8f2fc277-2564-4247-8fcf-436d632b6bd8'])(
        'verifies the signup email and resumes the requested flow (%s)',
        async (intakePath) => {
            if (intakePath) vi.stubEnv('VITE_SERVER_URL', 'https://dev.api.dutying.ai');
            const user = userEvent.setup();

            mockSendAdminEmailVerification.mockResolvedValueOnce({email: 'admin@example.com'});
            mockConfirmEmailVerification.mockResolvedValueOnce(undefined);
            mockPasswordSignup.mockResolvedValueOnce({accessToken: 'admin-token'});

            render(
                <MemoryRouter initialEntries={[ROUTE.SIGN_UP + (intakePath ? `?next=${encodeURIComponent(intakePath)}` : '')]}>
                    <Routes>
                        <Route path={ROUTE.SIGN_UP} element={<LoginPage />} />
                    </Routes>
                </MemoryRouter>,
            );

            await user.type(screen.getByLabelText('이름'), '김관리');
            await user.type(screen.getByLabelText('이메일'), 'admin@example.com');
            await user.click(screen.getByRole('button', {name: '인증'}));
            expect(await screen.findByText('인증 메일을 보냈어요. 메일함에서 인증번호를 확인해 입력해 주세요.')).toBeInTheDocument();
            await user.type(screen.getByLabelText('이메일 인증번호'), 'abc1234567');
            await user.click(screen.getByRole('button', {name: '확인'}));
            expect(await screen.findByText('이메일 인증이 완료됐어요.')).toBeInTheDocument();
            await user.type(screen.getByLabelText('비밀번호'), 'password1234');
            await user.type(screen.getByLabelText('비밀번호 확인'), 'password1234');
            await user.click(screen.getAllByRole('checkbox')[0]);
            await user.click(screen.getByRole('button', {name: '계정 만들기'}));

            expect(mockSendAdminEmailVerification).toHaveBeenCalledWith({email: 'admin@example.com'});
            expect(mockConfirmEmailVerification).toHaveBeenCalledWith({email: 'admin@example.com', emailVerificationToken: '123456'});
            expect(mockPasswordSignup).toHaveBeenCalledWith({
                name: '김관리',
                email: 'admin@example.com',
                emailVerificationToken: '123456',
                password: 'password1234',
                legalAgreements: [
                    expect.objectContaining({
                        documentType: 'TERMS_OF_SERVICE',
                        documentVersion: '2026-06-20',
                        documentUrl: 'https://www.dutying.ai/terms',
                        agreed: true,
                        agreedAt: expect.any(String),
                        preferredLanguage: 'ko',
                        locale: 'ko-KR',
                        serviceRegion: 'KR',
                    }),
                ],
            });
            expect(mockHandleLogin).toHaveBeenCalledWith('admin-token', intakePath ?? ROUTE.REGISTER);
        },
    );

    it('includes the optional marketing agreement only when selected', async () => {
        const user = userEvent.setup();

        mockSendAdminEmailVerification.mockResolvedValueOnce({email: 'admin@example.com'});
        mockConfirmEmailVerification.mockResolvedValueOnce(undefined);
        mockPasswordSignup.mockResolvedValueOnce({accessToken: 'admin-token'});

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_UP]}>
                <Routes>
                    <Route path={ROUTE.SIGN_UP} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        await user.type(screen.getByLabelText('이름'), '김관리');
        await user.type(screen.getByLabelText('이메일'), 'admin@example.com');
        await user.click(screen.getByRole('button', {name: '인증'}));
        await screen.findByText('인증 메일을 보냈어요. 메일함에서 인증번호를 확인해 입력해 주세요.');
        await user.type(screen.getByLabelText('이메일 인증번호'), '123456');
        await user.click(screen.getByRole('button', {name: '확인'}));
        await screen.findByText('이메일 인증이 완료됐어요.');
        await user.type(screen.getByLabelText('비밀번호'), 'password1234');
        await user.type(screen.getByLabelText('비밀번호 확인'), 'password1234');

        const [termsCheckbox, marketingCheckbox] = screen.getAllByRole('checkbox');

        await user.click(termsCheckbox);
        await user.click(marketingCheckbox);
        await user.click(screen.getByRole('button', {name: '계정 만들기'}));

        expect(mockPasswordSignup).toHaveBeenCalledWith(
            expect.objectContaining({
                legalAgreements: [
                    expect.objectContaining({documentType: 'TERMS_OF_SERVICE'}),
                    expect.objectContaining({
                        documentType: 'MARKETING_COMMUNICATIONS',
                        documentVersion: '2026-06-20',
                        agreed: true,
                        agreedAt: expect.any(String),
                    }),
                ],
            }),
        );
    });

    it('shows required signup field errors when creating an account with empty fields', async () => {
        const user = userEvent.setup();

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_UP]}>
                <Routes>
                    <Route path={ROUTE.SIGN_UP} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        await user.click(screen.getByRole('button', {name: '계정 만들기'}));

        expect(screen.getByLabelText('이름')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByLabelText('이메일')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByLabelText('비밀번호')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByLabelText('비밀번호 확인')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByText('이름을 입력해 주세요.')).toBeInTheDocument();
        expect(screen.getByText('올바른 이메일 주소를 입력해 주세요.')).toBeInTheDocument();
        expect(screen.getByText('비밀번호는 8자 이상 입력해 주세요.')).toBeInTheDocument();
        expect(screen.getByText('비밀번호를 다시 입력해 주세요.')).toBeInTheDocument();
        expect(screen.getByText('이용약관에 동의해 주세요.')).toBeInTheDocument();
        expect(mockPasswordSignup).not.toHaveBeenCalled();
    });

    it('clears signup field errors as soon as the current input becomes valid', async () => {
        const user = userEvent.setup();

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_UP]}>
                <Routes>
                    <Route path={ROUTE.SIGN_UP} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        const emailInput = screen.getByLabelText('이메일');
        const passwordInput = screen.getByLabelText('비밀번호');
        const passwordConfirmInput = screen.getByLabelText('비밀번호 확인');

        await user.click(screen.getByRole('button', {name: '계정 만들기'}));

        expect(emailInput).toHaveAttribute('aria-invalid', 'true');
        expect(passwordInput).toHaveAttribute('aria-invalid', 'true');
        expect(passwordConfirmInput).toHaveAttribute('aria-invalid', 'true');

        await user.type(emailInput, 'admin@example.com');
        await user.type(passwordInput, 'password1234');
        await user.type(passwordConfirmInput, 'password1234');

        expect(emailInput).toHaveAttribute('aria-invalid', 'false');
        expect(passwordInput).toHaveAttribute('aria-invalid', 'false');
        expect(passwordConfirmInput).toHaveAttribute('aria-invalid', 'false');
        expect(screen.queryByText('올바른 이메일 주소를 입력해 주세요.')).not.toBeInTheDocument();
        expect(screen.queryByText('비밀번호는 8자 이상 입력해 주세요.')).not.toBeInTheDocument();
        expect(screen.queryByText('비밀번호를 다시 입력해 주세요.')).not.toBeInTheDocument();
    });

    it('clears the signup password confirmation error when either password field makes the values match', async () => {
        const user = userEvent.setup();

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_UP]}>
                <Routes>
                    <Route path={ROUTE.SIGN_UP} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        const passwordInput = screen.getByLabelText('비밀번호');
        const passwordConfirmInput = screen.getByLabelText('비밀번호 확인');

        await user.type(screen.getByLabelText('이름'), '김관리');
        await user.type(screen.getByLabelText('이메일'), 'admin@example.com');
        await user.type(passwordInput, 'password1234');
        await user.type(passwordConfirmInput, 'different1234');
        await user.click(screen.getByRole('button', {name: '계정 만들기'}));

        expect(screen.getByText('비밀번호가 서로 달라요.')).toBeInTheDocument();
        expect(passwordConfirmInput).toHaveAttribute('aria-invalid', 'true');

        await user.clear(passwordInput);
        await user.type(passwordInput, 'different1234');

        expect(passwordConfirmInput).toHaveAttribute('aria-invalid', 'false');
        expect(screen.queryByText('비밀번호가 서로 달라요.')).not.toBeInTheDocument();
    });

    it('shows the missing email verification state when creating an account before confirmation', async () => {
        const user = userEvent.setup();

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_UP]}>
                <Routes>
                    <Route path={ROUTE.SIGN_UP} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        await user.type(screen.getByLabelText('이름'), '김관리');
        await user.type(screen.getByLabelText('이메일'), 'admin@example.com');
        await user.type(screen.getByLabelText('비밀번호'), 'password1234');
        await user.type(screen.getByLabelText('비밀번호 확인'), 'password1234');
        await user.click(screen.getByRole('button', {name: '계정 만들기'}));

        expect(screen.getByText('이메일 인증을 완료해 주세요.')).toBeInTheDocument();
        expect(mockPasswordSignup).not.toHaveBeenCalled();
    });

    it('highlights the required name field when creating an account without a name', async () => {
        const user = userEvent.setup();

        mockSendAdminEmailVerification.mockResolvedValueOnce({email: 'admin@example.com'});
        mockConfirmEmailVerification.mockResolvedValueOnce(undefined);

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_UP]}>
                <Routes>
                    <Route path={ROUTE.SIGN_UP} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        const nameInput = screen.getByLabelText('이름');

        await user.type(screen.getByLabelText('이메일'), 'admin@example.com');
        await user.click(screen.getByRole('button', {name: '인증'}));
        expect(await screen.findByText('인증 메일을 보냈어요. 메일함에서 인증번호를 확인해 입력해 주세요.')).toBeInTheDocument();
        await user.type(screen.getByLabelText('이메일 인증번호'), '123456');
        await user.click(screen.getByRole('button', {name: '확인'}));
        expect(await screen.findByText('이메일 인증이 완료됐어요.')).toBeInTheDocument();
        await user.type(screen.getByLabelText('비밀번호'), 'password1234');
        await user.type(screen.getByLabelText('비밀번호 확인'), 'password1234');
        await user.click(screen.getByRole('button', {name: '계정 만들기'}));

        expect(nameInput).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByText('이름을 입력해 주세요.')).toBeInTheDocument();
        expect(mockPasswordSignup).not.toHaveBeenCalled();

        await user.type(nameInput, '김관리');

        expect(nameInput).toHaveAttribute('aria-invalid', 'false');
        expect(screen.queryByText('이름을 입력해 주세요.')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: '계정 만들기'})).toBeEnabled();
    });

    it('shows required password reset field errors only after submitting the reset form', async () => {
        const user = userEvent.setup();

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_IN]}>
                <Routes>
                    <Route path={ROUTE.SIGN_IN} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        await openPasswordResetAfterInvalidLogin(user);
        await user.clear(screen.getByLabelText('이메일'));

        expect(screen.queryByText('올바른 이메일 주소를 입력해 주세요.')).not.toBeInTheDocument();
        expect(screen.queryByText('비밀번호는 8자 이상 입력해 주세요.')).not.toBeInTheDocument();
        expect(screen.queryByText('비밀번호를 다시 입력해 주세요.')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: '비밀번호 재설정'})).toBeEnabled();

        await user.click(screen.getByRole('button', {name: '비밀번호 재설정'}));

        expect(screen.getByLabelText('이메일')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByLabelText('새 비밀번호')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByLabelText('새 비밀번호 확인')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByText('올바른 이메일 주소를 입력해 주세요.')).toBeInTheDocument();
        expect(screen.getByText('비밀번호는 8자 이상 입력해 주세요.')).toBeInTheDocument();
        expect(screen.getByText('비밀번호를 다시 입력해 주세요.')).toBeInTheDocument();
        expect(mockPasswordReset).not.toHaveBeenCalled();
    });

    it('shows the missing password reset verification state before confirmation', async () => {
        const user = userEvent.setup();

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_IN]}>
                <Routes>
                    <Route path={ROUTE.SIGN_IN} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        await openPasswordResetAfterInvalidLogin(user);
        await user.type(screen.getByLabelText('새 비밀번호'), 'new-password123');
        await user.type(screen.getByLabelText('새 비밀번호 확인'), 'new-password123');
        await user.click(screen.getByRole('button', {name: '비밀번호 재설정'}));

        expect(screen.getByText('이메일 인증을 완료해 주세요.')).toBeInTheDocument();
        expect(mockPasswordReset).not.toHaveBeenCalled();
    });

    it('resets a forgotten password with an emailed six digit token', async () => {
        const user = userEvent.setup();

        mockPasswordResetRequest.mockResolvedValueOnce({email: 'admin@example.com'});
        mockConfirmPasswordResetToken.mockResolvedValueOnce(undefined);
        mockPasswordReset.mockResolvedValueOnce(undefined);

        render(
            <MemoryRouter initialEntries={[ROUTE.SIGN_IN]}>
                <Routes>
                    <Route path={ROUTE.SIGN_IN} element={<LoginPage />} />
                </Routes>
            </MemoryRouter>,
        );

        await openPasswordResetAfterInvalidLogin(user);
        expect(screen.getByRole('heading', {name: '비밀번호 찾기'})).toBeInTheDocument();
        await user.click(screen.getByRole('button', {name: '인증'}));
        expect(await screen.findByText('인증 메일을 보냈어요. 메일함에서 인증번호를 확인해 입력해 주세요.')).toBeInTheDocument();
        await user.type(screen.getByLabelText('비밀번호 재설정 인증번호'), 'abc6543210');
        await user.click(screen.getByRole('button', {name: '확인'}));
        expect(await screen.findByText('인증번호를 확인했어요. 새 비밀번호를 입력해 주세요.')).toBeInTheDocument();
        await user.type(screen.getByLabelText('새 비밀번호'), 'new-password123');
        await user.type(screen.getByLabelText('새 비밀번호 확인'), 'new-password123');
        await user.click(screen.getByRole('button', {name: '비밀번호 재설정'}));

        expect(mockPasswordResetRequest).toHaveBeenCalledWith({email: 'admin@example.com'});
        expect(mockConfirmPasswordResetToken).toHaveBeenCalledWith({email: 'admin@example.com', resetToken: '654321'});
        expect(mockPasswordReset).toHaveBeenCalledWith({
            email: 'admin@example.com',
            resetToken: '654321',
            newPassword: 'new-password123',
        });
        expect(await screen.findByText('비밀번호가 변경됐어요. 새 비밀번호로 로그인해 주세요.')).toBeInTheDocument();
        expect(screen.getByRole('heading', {name: '로그인'})).toBeInTheDocument();
    });
});
