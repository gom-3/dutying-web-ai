import {MemoryRouter, useLocation} from 'react-router-dom';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import i18n from '@/i18n';
import ROUTE from '@/shared/constant/path';
import {render, screen, waitFor} from '@/shared/util/test-utils';
import {Router} from '../Router';

vi.mock('@/features/auth', () => ({
    default: () => ({
        state: {
            accountMe: null,
            accountMeStatus: 'idle',
            accessToken: null,
            isAuth: false,
            wardId: null,
            _loaded: true,
        },
        actions: {
            handleGetAccountMe: () => undefined,
            handleLogout: () => undefined,
        },
    }),
}));

vi.mock('@/widgets/layouts/not-auth-layout', async () => {
    const {Outlet} = await import('react-router-dom');

    return {NotAuthLayout: () => <Outlet />};
});
vi.mock('@/pages/login', () => ({default: () => <div>commercial login route</div>}));
vi.mock('@/widgets/layouts/auth-layout', async () => {
    const {Outlet} = await import('react-router-dom');

    return {
        AuthLayout: () => (
            <div data-testid="auth-layout">
                <Outlet />
            </div>
        ),
    };
});
vi.mock('@/pages/onboarding-ward-create', () => ({default: () => <div>ward onboarding route</div>}));
vi.mock('@/pages/ward-intake-review', () => ({default: () => <div>prepared ward review route</div>}));
vi.mock('@/pages/error', () => ({NotFoundPage: () => <div>not found route</div>}));
vi.mock('@/widgets/layouts/main-layout', async () => {
    const {Outlet} = await import('react-router-dom');

    return {
        MainLayout: () => (
            <main data-testid="main-site-layout">
                <Outlet />
            </main>
        ),
        ProfileLayout: () => <Outlet />,
    };
});
vi.mock('@/pages/ward-billing', () => ({
    default: () => <p>ward billing route</p>,
    LegacyWorkspaceRoute: () => <p>legacy workspace route</p>,
}));

vi.mock('@/pages/landing', () => ({
    default: () => <div>renewed landing route</div>,
}));

const LocationProbe = () => {
    const location = useLocation();

    return <div data-testid="location">{location.pathname}</div>;
};
const setPhoneDevice = (isPhone: boolean) => {
    Object.defineProperty(window.navigator, 'userAgent', {
        configurable: true,
        writable: true,
        value: isPhone
            ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
            : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36',
    });
};
const originalLocation = window.location;
const mockLocationReplace = () => {
    const replace = vi.fn();

    Object.defineProperty(window, 'location', {
        configurable: true,
        value: {
            ...window.location,
            replace,
        },
    });

    return replace;
};

describe('Router', () => {
    beforeEach(() => {
        setPhoneDevice(false);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        Object.defineProperty(window, 'location', {
            configurable: true,
            value: originalLocation,
        });
    });

    it('renders the renewed landing directly at the www root', async () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.ROOT]}>
                <Router />
            </MemoryRouter>,
        );

        expect(await screen.findByText('renewed landing route')).toBeInTheDocument();
    });

    it.each([ROUTE.LANDING_EN, ROUTE.LANDING_JA, ROUTE.LANDING_ZH, ROUTE.LANDING_TH, ROUTE.LANDING_VI])(
        'renders the current production landing at %s',
        async (path) => {
            render(
                <MemoryRouter initialEntries={[path]}>
                    <Router />
                    <LocationProbe />
                </MemoryRouter>,
            );

            await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(path));
            expect(await screen.findByText('renewed landing route')).toBeInTheDocument();
        },
    );

    it.each([
        {path: '/nurse-app', phone: false},
        {path: '/en/nurse-app', phone: true},
    ])('keeps the public nurse app route $path on direct entry', async ({path, phone}) => {
        setPhoneDevice(phone);

        render(
            <MemoryRouter initialEntries={[path]}>
                <Router />
                <LocationProbe />
            </MemoryRouter>,
        );

        expect(await screen.findByText('renewed landing route')).toBeInTheDocument();
        expect(screen.getByTestId('location')).toHaveTextContent(path);
    });

    it('keeps authentication available for phone billing and invitation flows', async () => {
        setPhoneDevice(true);

        render(
            <MemoryRouter initialEntries={[ROUTE.LOGIN]}>
                <Router />
                <LocationProbe />
            </MemoryRouter>,
        );

        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(ROUTE.LOGIN));

        expect(await screen.findByText('commercial login route')).toBeInTheDocument();
    });

    it('keeps prepared ward review disabled when the web app uses the production API', async () => {
        const path = '/onboarding/ward-intake/8f2fc277-2564-4247-8fcf-436d632b6bd8';
        vi.stubEnv('VITE_SERVER_URL', 'https://api.dutying.ai');

        render(
            <MemoryRouter initialEntries={[path]}>
                <Router />
            </MemoryRouter>,
        );

        expect(await screen.findByText('not found route')).toBeInTheDocument();
        expect(screen.queryByText('prepared ward review route')).not.toBeInTheDocument();
    });

    it.each([
        [ROUTE.ONBOARDING_WARD_CREATE, 'ward onboarding route'],
        ['/onboarding/ward-intake/8f2fc277-2564-4247-8fcf-436d632b6bd8', 'prepared ward review route'],
    ])('keeps the phone ward onboarding route %s inside the auth layout', async (path, heading) => {
        setPhoneDevice(true);
        vi.stubEnv('VITE_SERVER_URL', 'https://dev.api.dutying.ai');

        render(
            <MemoryRouter initialEntries={[path]}>
                <Router />
                <LocationProbe />
            </MemoryRouter>,
        );

        expect(await screen.findByText(heading)).toBeInTheDocument();
        expect(screen.getByTestId('auth-layout')).toHaveTextContent(heading);
        expect(screen.getByTestId('location')).toHaveTextContent(path);
    });

    it.each(['/billing/11/subscription', '/billing/billing-return?orderId=existing-order'])(
        'keeps the in-site billing route %s inside the main site layout on phones',
        async (path) => {
            setPhoneDevice(true);
            render(
                <MemoryRouter initialEntries={[path]}>
                    <Router />
                    <LocationProbe />
                </MemoryRouter>,
            );
            expect(await screen.findByText('ward billing route')).toBeInTheDocument();
            expect(screen.getByTestId('main-site-layout')).toBeInTheDocument();
            expect(screen.getByTestId('location')).toHaveTextContent(path.split('?')[0]);
        },
    );

    it('keeps the privacy route and redirects desktop visitors to the matching published document', async () => {
        const replace = mockLocationReplace();

        await i18n.changeLanguage('zh');

        render(
            <MemoryRouter initialEntries={[ROUTE.PRIVACY]}>
                <Router />
                <LocationProbe />
            </MemoryRouter>,
        );

        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(ROUTE.PRIVACY));
        await waitFor(() =>
            expect(replace).toHaveBeenCalledWith('https://app.notion.com/p/CN-zh-CN-v2026-06-20-38598c0fae258136a48eeb77e58bccc8?pvs=21'),
        );
    });

    it('keeps the terms route and redirects phone visitors to the matching published document', async () => {
        const replace = mockLocationReplace();

        setPhoneDevice(true);
        await i18n.changeLanguage('ja');

        render(
            <MemoryRouter initialEntries={[ROUTE.TERMS]}>
                <Router />
                <LocationProbe />
            </MemoryRouter>,
        );

        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(ROUTE.TERMS));
        await waitFor(() =>
            expect(replace).toHaveBeenCalledWith('https://app.notion.com/p/JP-ja-JP-v2026-06-20-38598c0fae25810285b4fbe0439b60a5?pvs=21'),
        );
    });

    it('keeps service status routes available for phone visitors', async () => {
        setPhoneDevice(true);

        render(
            <MemoryRouter initialEntries={[ROUTE.RENEWAL]}>
                <Router />
                <LocationProbe />
            </MemoryRouter>,
        );

        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(ROUTE.RENEWAL));

        expect(await screen.findByRole('heading', {name: '곧 새로운 경험이 찾아와요'})).toBeInTheDocument();
    });

    it('renders oauth errors instead of falling through to not found', async () => {
        render(
            <MemoryRouter
                initialEntries={[
                    `${ROUTE.OAUTH_ERROR}?error=${encodeURIComponent('소셜 로그인 제공자를 사용할 수 없습니다.')}&errorCode=OAUTH_PROVIDER_UNAVAILABLE`,
                ]}
            >
                <Router />
            </MemoryRouter>,
        );

        expect(await screen.findByRole('heading', {name: '소셜 로그인에 실패했어요'})).toBeInTheDocument();
        expect(screen.getByText('소셜 로그인 제공자를 사용할 수 없습니다.')).toBeInTheDocument();
        expect(screen.getByText('OAUTH_PROVIDER_UNAVAILABLE')).toBeInTheDocument();
        expect(screen.queryByText('페이지를 찾을 수 없음')).not.toBeInTheDocument();
    });

    it('keeps friend invite fallback available for phone visitors', async () => {
        setPhoneDevice(true);

        render(
            <MemoryRouter initialEntries={[`${ROUTE.FRIEND_INVITE}?code=UVWB2T`]}>
                <Router />
                <LocationProbe />
            </MemoryRouter>,
        );

        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(ROUTE.FRIEND_INVITE));

        expect(await screen.findByRole('heading', {name: /친구와 근무 일정을\s+함께 확인해요/})).toBeInTheDocument();
        expect(screen.getByText('UVWB2T')).toBeInTheDocument();
        expect(screen.getByRole('link', {name: '듀팅 앱에서 친구 추가하기'})).toHaveAttribute(
            'href',
            'dutying://friends/invite?code=UVWB2T',
        );
        expect(screen.getByRole('link', {name: 'App Store'})).toHaveAttribute(
            'href',
            'https://apps.apple.com/kr/app/dutying-%E7%9C%8B%E8%AD%B7%E5%B8%AB%E3%82%B7%E3%83%95%E3%83%88%E7%AE%A1%E7%90%86/id6804144827',
        );
        expect(screen.getByRole('link', {name: 'Google Play'})).toHaveAttribute(
            'href',
            'https://play.google.com/store/apps/details?id=ai.dutying.app&hl=ko&gl=KR',
        );
    });

    it('keeps moim invite fallback available for phone visitors', async () => {
        setPhoneDevice(true);

        render(
            <MemoryRouter initialEntries={[`${ROUTE.MOIM_INVITE}?code=PXZ7XE`]}>
                <Router />
                <LocationProbe />
            </MemoryRouter>,
        );

        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(ROUTE.MOIM_INVITE));

        expect(await screen.findByRole('heading', {name: /모임 멤버와 일정을\s+함께 확인해요/})).toBeInTheDocument();
        expect(screen.getByText('모임 코드')).toBeInTheDocument();
        expect(screen.getByText('PXZ7XE')).toBeInTheDocument();
        expect(screen.getByRole('link', {name: '듀팅 앱에서 모임 초대 확인하기'})).toHaveAttribute(
            'href',
            'dutying://moim/invite?code=PXZ7XE',
        );
    });

    it.each([
        {
            name: '널톡 게시글',
            path: '/app/nultalk/posts/123',
            heading: '듀팅 앱에서 게시글을 확인해주세요',
        },
        {
            name: '병동 게시글',
            path: '/app/wards/7/board/posts/12',
            heading: '듀팅 앱에서 게시글을 확인해주세요',
        },
        {
            name: '듀팅 공지',
            path: '/app/notice/5',
            heading: '듀팅 앱에서 공지를 확인해주세요',
        },
    ])('keeps the $name fallback available for phone visitors', async ({path, heading}) => {
        setPhoneDevice(true);

        render(
            <MemoryRouter initialEntries={[path]}>
                <Router />
                <LocationProbe />
            </MemoryRouter>,
        );

        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(path));

        expect(await screen.findByRole('heading', {name: heading})).toBeInTheDocument();
        expect(screen.getByRole('link', {name: '듀팅 앱에서 열기'})).toHaveAttribute('href', `https://app.dutying.ai${path}`);
        await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow'));
    });
});
