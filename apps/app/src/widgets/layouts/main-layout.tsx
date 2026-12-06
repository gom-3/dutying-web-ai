import {cn} from '@dutying/utils/style';
import {useQuery} from '@tanstack/react-query';
import {useEffect, useMemo, useRef, useState} from 'react';
import {Link, Outlet, useLocation, useNavigate} from 'react-router';
import {getWardDisplayCode, getWardDisplayTitle, wardQueryOptions} from '@/entities/ward';
import useAuth from '@/features/auth';
import {isWardAdminAccessToken} from '@/features/auth/model/admin-token';
import {WardLinkNotice} from '@/features/commercial/ward-link-notice';
import {MEMBER_PAGE_FRAME_PADDING_CLASS_NAME, MEMBER_PAGE_FRAME_WIDTH_CLASS_NAME} from '@/shared/constant/member-page-layout';
import ROUTE from '@/shared/constant/path';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';
import NavigationBar from '@/widgets/navigation-bar';
import {useNavigationBarFoldStore} from '@/widgets/navigation-bar/navigation-bar-fold-store';
import {NotificationBell} from '@/widgets/notifications/notification-bell';
import WardChatWidget from '@/widgets/ward-chat';
import WardCodeGuideModal from '@/widgets/ward-code-guide-modal';

const WARD_CREATED_GUIDE_STORAGE_KEY = 'dutying:onboardingWardCreatedGuide';
const WORKSPACE_NAV_AUTO_FOLD_WIDTH = 1536;
const DEFAULT_NAV_AUTO_FOLD_WIDTH = 1280;
const getNavigationViewportWidth = () => {
    if (window.innerWidth < DEFAULT_NAV_AUTO_FOLD_WIDTH) return 0;

    if (window.innerWidth < WORKSPACE_NAV_AUTO_FOLD_WIDTH) return DEFAULT_NAV_AUTO_FOLD_WIDTH;

    return WORKSPACE_NAV_AUTO_FOLD_WIDTH;
};
const NAV_AUTO_FOLD_ROUTES = new Set<string>([ROUTE.MAKE, ROUTE.MEMBER]);
const MEMBER_DETAIL_NOTIFICATION_OFFSET_CLASS_NAME =
    'pr-[calc(0.75rem+300px+0.5rem)] min-[1400px]:pr-[calc(1rem+340px+0.75rem)] min-[1600px]:pr-[calc(2.5rem+400px+1.25rem)]';
const DEFAULT_NOTIFICATION_FRAME = {
    topClassName: 'top-4',
    innerClassName: 'mx-auto flex w-full max-w-[1680px] justify-end px-4 lg:px-8',
};
const NOTIFICATION_FRAME_BY_ROUTE = [
    {
        route: ROUTE.MAKE,
        topClassName: 'top-4',
        innerClassName: 'mx-auto flex w-full max-w-[1680px] justify-end px-3 min-[1600px]:px-10 lg:px-4',
    },
    {
        route: ROUTE.REQUEST,
        topClassName: 'top-4',
        innerClassName: 'mx-auto flex w-full max-w-[1680px] justify-end px-3 min-[1600px]:px-10 lg:px-4',
    },
    {
        route: ROUTE.BOARD,
        topClassName: 'top-4 sm:top-5 lg:top-6 2xl:top-7',
        innerClassName: 'mx-auto flex w-full max-w-[1520px] min-w-[1120px] justify-end px-4 sm:px-5 lg:px-6 2xl:px-10',
    },
    {
        route: ROUTE.HOME,
        topClassName: 'top-6',
        innerClassName: 'mx-auto flex w-full max-w-[1480px] min-w-[1080px] justify-end px-8',
    },
    {
        route: ROUTE.MEMBER,
        topClassName: 'top-5 min-[1400px]:top-6 min-[1600px]:top-[52px]',
        innerClassName: `flex ${MEMBER_PAGE_FRAME_WIDTH_CLASS_NAME} ${MEMBER_PAGE_FRAME_PADDING_CLASS_NAME} justify-end`,
    },
    {
        route: ROUTE.WARD_SETTINGS,
        topClassName: 'top-8',
        innerClassName: 'mx-auto flex w-full max-w-[960px] justify-end pl-4 pr-8',
    },
    {
        route: ROUTE.BILLING,
        topClassName: 'top-8',
        innerClassName: 'mx-auto flex w-full max-w-[1040px] justify-end px-4 sm:px-8',
    },
    {
        route: ROUTE.PROFILE,
        topClassName: 'top-8',
        innerClassName: 'mx-auto flex w-full max-w-[1040px] justify-end px-4 sm:px-8',
    },
] as const;

type TWardCreatedGuidePayload = {
    wardCode?: string | null;
    wardTitle?: string | null;
};

type TMainLayoutLocationState = {
    onboardingWardCreated?: true | TWardCreatedGuidePayload;
} | null;

const normalizeWardCreatedGuidePayload = (value: unknown): TWardCreatedGuidePayload | null => {
    if (value === true) {
        return {};
    }

    if (!value || typeof value !== 'object') {
        return null;
    }

    return value as TWardCreatedGuidePayload;
};
const readStoredWardCreatedGuidePayload = () => {
    const rawPayload = window.sessionStorage.getItem(WARD_CREATED_GUIDE_STORAGE_KEY);

    if (!rawPayload) {
        return null;
    }

    try {
        return normalizeWardCreatedGuidePayload(JSON.parse(rawPayload));
    } catch {
        return null;
    }
};
const shouldAutoFoldNavigation = (pathname: string, viewportWidth: number) =>
    viewportWidth < DEFAULT_NAV_AUTO_FOLD_WIDTH || (NAV_AUTO_FOLD_ROUTES.has(pathname) && viewportWidth < WORKSPACE_NAV_AUTO_FOLD_WIDTH);
const isRouteMatch = (pathname: string, route: string) => pathname === route || pathname.startsWith(`${route}/`);
const getNotificationFrameConfig = (pathname: string) =>
    NOTIFICATION_FRAME_BY_ROUTE.find((config) => isRouteMatch(pathname, config.route)) ?? DEFAULT_NOTIFICATION_FRAME;

// Ward accounts keep the original profile navigation; hospital-only accounts can still edit their profile.
export const ProfileLayout = () => {
    const {
        state: {wardId},
    } = useAuth();
    const {t} = useTypedTranslation();

    if (wardId != null) return <MainLayout />;

    return (
        <main className="min-h-dvh w-full bg-main-bg">
            <Link
                to="/workspace"
                className="inline-flex min-h-11 items-center rounded px-4 text-sm text-gray-3 hover:bg-gray-7 focus-visible:bg-main-light focus-visible:text-main-1 focus-visible:outline-none"
            >
                {t('page.navigationBar.home')}
            </Link>
            <Outlet />
        </main>
    );
};

export const MainLayout = () => {
    const {t} = useTypedTranslation();
    const {
        state: {accessToken, wardId},
    } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const layoutRef = useRef<HTMLDivElement>(null);
    const previousResponsiveStateRef = useRef<{pathname: string; shouldAutoFold: boolean} | null>(null);
    const locationState = location.state as TMainLayoutLocationState;
    const [viewportWidth, setViewportWidth] = useState(getNavigationViewportWidth);
    const locationGuidePayload = useMemo(
        () => normalizeWardCreatedGuidePayload(locationState?.onboardingWardCreated),
        [locationState?.onboardingWardCreated],
    );
    const [createdWardGuidePayload, setCreatedWardGuidePayload] = useState<TWardCreatedGuidePayload | null>(null);
    const [isMemberDetailPanelOpen, setIsMemberDetailPanelOpen] = useState(false);
    const isNavigationFolded = useNavigationBarFoldStore((state) => state.isFold);
    const wardQuery = useQuery({
        ...wardQueryOptions.id(wardId ?? -1),
        enabled: wardId !== null,
        staleTime: 1000 * 60 * 5,
    });
    const wardCode = createdWardGuidePayload?.wardCode ?? getWardDisplayCode(wardQuery.data, t('entity.ward.codeChecking'));
    const wardTitle = createdWardGuidePayload?.wardTitle ?? getWardDisplayTitle(wardQuery.data);
    const shouldFoldNavigation = shouldAutoFoldNavigation(location.pathname, viewportWidth);
    const shouldUseCompactNavigation = shouldFoldNavigation || (viewportWidth < WORKSPACE_NAV_AUTO_FOLD_WIDTH && isNavigationFolded);
    const shouldKeepStableVerticalScroll = location.pathname === ROUTE.WARD_SETTINGS;
    const shouldShowNotificationBell = isWardAdminAccessToken(accessToken);
    const isHomeRoute = isRouteMatch(location.pathname, ROUTE.HOME);
    const isPageAnchoredNotificationRoute = location.pathname === ROUTE.WARD_SETTINGS || location.pathname === ROUTE.WARD_INFO_SETTINGS;
    const isMakeRoute = isRouteMatch(location.pathname, ROUTE.MAKE);
    const isMemberRoute = isRouteMatch(location.pathname, ROUTE.MEMBER);
    const notificationFrameConfig = getNotificationFrameConfig(location.pathname);
    const notificationFrameClassName = cn(
        notificationFrameConfig.innerClassName,
        isMakeRoute &&
            'pr-[calc(var(--make-ai-snapshot-sidebar-offset,0px)+0.75rem)] transition-[padding-right] duration-300 ease-out lg:pr-[calc(var(--make-ai-snapshot-sidebar-offset,0px)+1rem)] min-[1600px]:pr-[calc(var(--make-ai-snapshot-sidebar-offset,0px)+2.5rem)]',
        isMemberRoute && isMemberDetailPanelOpen && MEMBER_DETAIL_NOTIFICATION_OFFSET_CLASS_NAME,
    );

    useEffect(() => {
        const guidePayload = locationGuidePayload ?? readStoredWardCreatedGuidePayload();

        if (!guidePayload) {
            return;
        }

        window.sessionStorage.removeItem(WARD_CREATED_GUIDE_STORAGE_KEY);
        setCreatedWardGuidePayload(guidePayload);

        if (locationGuidePayload) {
            navigate(`${location.pathname}${location.search}`, {replace: true, state: null});
        }
    }, [location.pathname, location.search, locationGuidePayload, navigate]);

    useEffect(() => {
        // Navigation depends on two breakpoints, not every resized pixel.
        const handleResize = () => setViewportWidth(getNavigationViewportWidth());

        window.addEventListener('resize', handleResize);

        return () => window.removeEventListener('resize', handleResize);
    }, []);

    useEffect(() => {
        const previousResponsiveState = previousResponsiveStateRef.current;
        const routeChanged = previousResponsiveState?.pathname !== location.pathname;
        const becameAutoFolded = previousResponsiveState?.shouldAutoFold !== true && shouldFoldNavigation;
        const navigationState = useNavigationBarFoldStore.getState();

        previousResponsiveStateRef.current = {
            pathname: location.pathname,
            shouldAutoFold: shouldFoldNavigation,
        };

        if (shouldFoldNavigation) {
            if (routeChanged || becameAutoFolded || !navigationState.isFold) {
                navigationState.collapse('auto');
            }
        }
    }, [location.pathname, shouldFoldNavigation]);

    useEffect(() => {
        if (!shouldFoldNavigation) {
            return;
        }

        const handlePointerDown = (event: PointerEvent) => {
            const layoutElement = layoutRef.current;
            const navigationElement = layoutElement?.querySelector('[data-testid="navigation-bar"]');

            if (!navigationElement || !(event.target instanceof Node) || navigationElement.contains(event.target)) {
                return;
            }

            const navigationState = useNavigationBarFoldStore.getState();

            if (!navigationState.isFold) {
                navigationState.collapse('auto');
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);

        return () => document.removeEventListener('pointerdown', handlePointerDown);
    }, [shouldFoldNavigation]);

    useEffect(() => {
        if (!isMemberRoute) {
            setIsMemberDetailPanelOpen(false);

            return;
        }

        const layoutElement = layoutRef.current;

        if (!layoutElement || typeof MutationObserver === 'undefined') {
            return;
        }

        const syncMemberDetailPanelState = () => {
            const detailPanel = layoutElement.querySelector<HTMLElement>('#nurse_edit_drawer');
            const nextIsOpen = detailPanel?.getAttribute('aria-hidden') === 'false';

            setIsMemberDetailPanelOpen((prevIsOpen) => (prevIsOpen === nextIsOpen ? prevIsOpen : nextIsOpen));
        };

        syncMemberDetailPanelState();

        const observer = new MutationObserver(syncMemberDetailPanelState);

        observer.observe(layoutElement, {
            attributeFilter: ['aria-hidden'],
            attributes: true,
            childList: true,
            subtree: true,
        });

        return () => observer.disconnect();
    }, [isMemberRoute]);

    return (
        <div ref={layoutRef} className="flex h-full w-full bg-main-bg">
            <WardCodeGuideModal
                open={createdWardGuidePayload !== null}
                wardCode={wardCode}
                wardTitle={wardTitle}
                onClose={() => setCreatedWardGuidePayload(null)}
            />
            <NavigationBar compactMode={shouldUseCompactNavigation} />
            <main className={cn('relative min-w-0 flex-1 overflow-x-auto', shouldKeepStableVerticalScroll && 'overflow-y-scroll')}>
                <WardLinkNotice />
                <Outlet />
                {shouldShowNotificationBell && !isHomeRoute && !isPageAnchoredNotificationRoute ? (
                    <div
                        className={cn(
                            'pointer-events-none absolute inset-x-0 z-[1002]',
                            notificationFrameConfig.topClassName,
                            isMemberRoute && 'z-[996]',
                        )}
                    >
                        <div className={notificationFrameClassName}>
                            <NotificationBell />
                        </div>
                    </div>
                ) : null}
            </main>
            <WardChatWidget />
        </div>
    );
};
