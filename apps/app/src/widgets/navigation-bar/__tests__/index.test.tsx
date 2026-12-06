import {MemoryRouter, Route, Routes} from 'react-router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import useAuthStore from '@/features/auth/model/store';
import type * as CommercialApi from '@/features/commercial/api';
import type * as I18nModule from '@/i18n';
import i18n from '@/i18n';
import ROUTE from '@/shared/constant/path';
import {act, render, screen, userEvent, waitFor} from '@/shared/util/test-utils';
import NavigationBar from '..';
import {useNavigationBarFoldStore} from '../navigation-bar-fold-store';

const commercialMocks = vi.hoisted(() => ({
    data: undefined as CommercialApi.AccessContext | undefined,
    entitlement: undefined as CommercialApi.Entitlement | undefined,
}));

vi.mock('@/features/commercial/api', async (original) => ({
    ...(await original<typeof CommercialApi>()),
    useCommercialContext: () => ({data: commercialMocks.data}),
    useWardEntitlement: () => ({data: commercialMocks.entitlement}),
}));

const mockUseTotalPendingRequestCount = vi.fn(() => 0);

type TMockUseEditWardResult = {
    state: {
        ward?: {
            hospitalName?: string;
            name?: string;
            code?: string;
            shiftTeams?: unknown[];
        };
        watingNurses: unknown[];
    };
};

const mockUseEditWard = vi.fn(
    (): TMockUseEditWardResult => ({
        state: {
            watingNurses: [],
        },
    }),
);

vi.mock('@/shared/hook/use-typed-translation', async () => {
    const {default: i18n} = await vi.importActual<typeof I18nModule>('@/i18n');

    return {
        useTypedTranslation: () => ({
            t: (key: string, values?: Record<string, string | number>) => i18n.t(key, values),
        }),
    };
});

vi.mock('@/features/edit-ward', () => ({
    default: () => mockUseEditWard(),
}));

vi.mock('@/features/request-shift/model/use-total-pending-request-count', () => ({
    useTotalPendingRequestCount: () => mockUseTotalPendingRequestCount(),
}));

describe('NavigationBar', () => {
    afterEach(() => vi.unstubAllEnvs());
    beforeEach(() => {
        vi.stubEnv('VITE_ENABLE_WARD_HOSPITAL_LINKS', 'true');
        commercialMocks.data = undefined;
        commercialMocks.entitlement = undefined;
        mockUseTotalPendingRequestCount.mockReset();
        mockUseTotalPendingRequestCount.mockReturnValue(0);
        mockUseEditWard.mockClear();
        useNavigationBarFoldStore.getState().reset();
    });

    it.each(['/make?year=2027&month=1&step=4', '/make/', '/billing/557/subscription'])(
        'keeps plan and allowance badges out of the navigation: %s',
        (path) => {
            const previousWardId = useAuthStore.getState().wardId;

            useAuthStore.setState({wardId: 557});
            commercialMocks.entitlement = {
                scope: {
                    id: 'ward-557',
                    scopeType: 'WARD',
                    scopeRef: '557',
                    version: 0,
                    cancelAtPeriodEnd: false,
                    customerId: 'customer-557',
                },
                billingScopeId: 'ward-557',
                role: 'OWNER',
                plan: 'FREE',
                entitlementSource: 'FREE',
                canManageBilling: true,
                checkoutEnabled: true,
                capacity: {used: 14, purchased: 30, overLimit: false},
                adminSeats: {active: 1, reserved: 0, limit: 10},
                allowedActions: ['FULL_GENERATE'],
                promotion: null,
                policy: {
                    plan: 'FREE',
                    features: {AI_CHAT_ADJUST: false},
                    baseGross: 0,
                    includedStaff: 30,
                    extraStaffGross: 0,
                    generate: 1,
                    adjust: 0,
                    adminSeats: 10,
                    generatePackSize: 10,
                    generatePackGross: 2900,
                    adjustPackSize: 0,
                    adjustPackGross: 0,
                    validityDays: 365,
                    setupBase: 0,
                    setupExtra: 0,
                },
                usage: [{meter: 'AI_FILL', granted: 1, used: 0, reserved: 0, remaining: 1, enforced: true, lots: []}],
            };

            try {
                render(
                    <MemoryRouter initialEntries={[path]}>
                        <NavigationBar />
                    </MemoryRouter>,
                );

                expect(screen.queryByRole('link', {name: 'Free'})).not.toBeInTheDocument();
                expect(screen.queryByRole('link', {name: /Free AI 채우기/})).not.toBeInTheDocument();
                expect(screen.queryByRole('link', {name: 'Plus'})).not.toBeInTheDocument();
            } finally {
                act(() => useAuthStore.setState({wardId: previousWardId}));
            }
        },
    );

    it.each(['ko', 'en', 'ja', 'zh', 'zh-TW', 'th', 'vi'])(
        'keeps ward connection requests and billing out of the footer while preserving hospital access: %s',
        async (language) => {
            vi.stubEnv('VITE_ENABLE_WARD_HOSPITAL_LINKS', undefined);

            const previousWardId = useAuthStore.getState().wardId;
            const previousLanguage = i18n.language;

            useAuthStore.setState({wardId: 557});
            commercialMocks.data = {
                enabled: true,
                scopes: [
                    {type: 'WARD', ref: '557', scopeId: 'ward-557', name: '병동', role: 'OWNER', status: 'ACTIVE'},
                    {type: 'HOSPITAL', ref: 'h1', scopeId: 'hospital-h1', name: '병원', role: 'OWNER', status: 'ACTIVE'},
                ],
            };

            try {
                await act(async () => void (await i18n.changeLanguage(language)));
                render(
                    <MemoryRouter>
                        <NavigationBar />
                    </MemoryRouter>,
                );

                const footer = screen.getByTestId('navigation-footer');
                const links = Array.from(footer.querySelectorAll('a'));

                expect(links.some((link) => link.getAttribute('href') === '/workspace/WARD/557/links')).toBe(false);
                expect(links.some((link) => link.getAttribute('href')?.startsWith('/billing/'))).toBe(false);
                expect(screen.getByRole('button', {name: language === 'ko' ? '병원으로 들어가기' : 'Open hospital'})).toBeInTheDocument();
            } finally {
                act(() => useAuthStore.setState({wardId: previousWardId}));
                await act(async () => void (await i18n.changeLanguage(previousLanguage)));
            }
        },
    );

    it.each([false, true])('keeps hospital shortcuts in the footer without a billing shortcut (collapsed: %s)', (collapsed) => {
        const previousWardId = useAuthStore.getState().wardId;

        useAuthStore.setState({wardId: 557});
        commercialMocks.data = {
            enabled: true,
            scopes: [
                {type: 'WARD', ref: '557', scopeId: 'ward-557', name: '병동', role: 'OWNER', status: 'ACTIVE'},
                {type: 'HOSPITAL', ref: 'h1', scopeId: 'hospital-h1', name: '병원', role: 'OWNER', status: 'ACTIVE'},
            ],
        };
        useNavigationBarFoldStore.getState().setFold(collapsed, 'user');
        render(
            <MemoryRouter>
                <NavigationBar />
            </MemoryRouter>,
        );

        const footer = screen.getByTestId('navigation-footer');

        expect(footer).toContainElement(screen.getByRole('link', {name: '듀팅'}));
        expect(footer).toContainElement(screen.getByRole('button', {name: '병원으로 들어가기'}));

        const connections = screen.getByRole('link', {name: '병원 연결 요청'});

        expect(footer).toContainElement(connections);
        expect(connections).toHaveAttribute('href', '/workspace/WARD/557/links');
        expect(screen.queryByRole('link', {name: '요금제·결제'})).not.toBeInTheDocument();
        act(() => useAuthStore.setState({wardId: previousWardId}));
    });

    it('keeps the account entry without a separate billing shortcut for a single ward account', () => {
        commercialMocks.data = {
            enabled: true,
            scopes: [{type: 'WARD', ref: '557', scopeId: 'ward-557', name: '병동', role: 'EDITOR', status: 'ACTIVE'}],
        };
        render(
            <MemoryRouter>
                <NavigationBar />
            </MemoryRouter>,
        );

        expect(screen.queryByRole('link', {name: '요금제·결제'})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: '마이페이지'})).toBeInTheDocument();
    });

    it.each(['/profile', '/billing/557/usage', '/billing/557/subscription', '/billing/payment-return'])(
        'keeps account selected for its billing routes: %s',
        (path) => {
            render(
                <MemoryRouter initialEntries={[path]}>
                    <NavigationBar />
                </MemoryRouter>,
            );

            expect(screen.getByRole('button', {name: '마이페이지'})).toHaveAttribute('aria-current', 'page');
            expect(screen.queryByRole('link', {name: '요금제·결제'})).not.toBeInTheDocument();
        },
    );

    it('근무 설정을 펼쳐 하위 메뉴로 이동하고 선택 상태를 표시한다', async () => {
        const user = userEvent.setup();

        render(
            <MemoryRouter initialEntries={[ROUTE.HOME]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        const parent = screen.getByRole('button', {name: '근무 설정'});

        expect(parent).toHaveAttribute('aria-expanded', 'false');
        await user.click(parent);
        expect(parent).toHaveAttribute('aria-expanded', 'true');

        const annual = screen.getByRole('link', {name: '연차 관리'});

        await user.click(annual);
        expect(annual).toHaveAttribute('aria-current', 'page');
        expect(screen.getByRole('link', {name: '근무 유형'})).not.toHaveAttribute('aria-current');
        await user.click(parent);
        expect(screen.queryByRole('link', {name: '연차 관리'})).not.toBeInTheDocument();
    });

    it('설정 직접 링크에서 하위 메뉴를 자동으로 펼친다', () => {
        render(
            <MemoryRouter initialEntries={['/ward-settings?tab=restLeavePolicy']}>
                <NavigationBar />
            </MemoryRouter>,
        );
        expect(screen.getByRole('button', {name: '근무 설정'})).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByRole('link', {name: '휴무일 계산'})).toHaveAttribute('aria-current', 'page');
    });

    it('홈을 병원/병동명 바로 아래에 두고 근무표 만들기 메뉴를 노출한다', () => {
        mockUseEditWard.mockReturnValueOnce({
            state: {
                ward: {
                    hospitalName: '듀팅병원',
                    name: '중환자실',
                    code: 'ABC123',
                    shiftTeams: [],
                },
                watingNurses: [],
            },
        });

        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        const wardName = screen.getByText('중환자실');
        const hospitalName = screen.getByText('듀팅병원');
        const homeButton = screen.getByRole('button', {name: '홈'});
        const wardSectionLabel = screen.getByText('병동');

        expect(wardName.compareDocumentPosition(homeButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(homeButton.compareDocumentPosition(wardSectionLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(hospitalName.closest('.px-2')).not.toContainElement(homeButton);
        expect(homeButton).toHaveClass('justify-start', 'gap-3');
        expect(homeButton).not.toHaveClass('border');
        expect(homeButton).not.toHaveClass('bg-white');
        expect(homeButton.querySelector('span[aria-hidden="true"]')).toHaveClass('size-[22px]');
        expect(homeButton.querySelector('img')).toHaveClass('size-[15px]', 'left-1/2', 'top-1/2');
        expect(homeButton.querySelectorAll('img')).toHaveLength(3);
        expect(homeButton.querySelectorAll('img')[0]).toHaveAttribute('src', '/img/navigation/home-default.png');
        expect(homeButton.querySelectorAll('img')[1]).toHaveAttribute('src', '/img/navigation/home-hover.png');
        expect(homeButton.querySelectorAll('img')[2]).toHaveAttribute('src', '/img/navigation/home-active.png');
        expect(screen.getByText('홈')).toHaveClass('flex-1', 'text-left');
        expect(screen.getAllByRole('button', {name: '근무표 만들기'})).toHaveLength(1);
        expect(screen.queryByRole('button', {name: '근무표'})).not.toBeInTheDocument();
    });

    it('병동 섹션 위에 병원/병동명과 병동코드를 노출한다', () => {
        mockUseEditWard.mockReturnValueOnce({
            state: {
                ward: {
                    hospitalName: '듀팅병원',
                    name: '중환자실',
                    code: 'ABC123',
                    shiftTeams: [],
                },
                watingNurses: [],
            },
        });

        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        expect(screen.getByText('듀팅병원')).toBeInTheDocument();
        expect(screen.getByText('중환자실')).toBeInTheDocument();
        expect(screen.getByText('ABC123')).toBeInTheDocument();
        expect(screen.queryByText('듀팅병원 / 중환자실')).not.toBeInTheDocument();
        expect(screen.queryByText('#ABC123')).not.toBeInTheDocument();
    });

    it('병동명이 없으면 병원명을 대표 이름으로 노출한다', () => {
        mockUseEditWard.mockReturnValueOnce({
            state: {
                ward: {
                    hospitalName: '듀팅병원',
                    code: 'ABC123',
                    shiftTeams: [],
                },
                watingNurses: [],
            },
        });

        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        expect(screen.getByText('듀팅병원')).toBeInTheDocument();
        expect(screen.getByText('ABC123')).toBeInTheDocument();
    });

    it('사이드바를 접으면 병동정보와 병동코드를 노출하지 않는다', async () => {
        mockUseEditWard.mockReturnValue({
            state: {
                ward: {
                    hospitalName: '듀팅병원',
                    name: '중환자실',
                    code: 'ABC123',
                    shiftTeams: [],
                },
                watingNurses: [],
            },
        });

        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        await userEvent.click(screen.getByRole('button', {name: '사이드바 접기'}));

        expect(screen.queryByText('듀팅병원')).not.toBeInTheDocument();
        expect(screen.queryByText('중환자실')).not.toBeInTheDocument();
        expect(screen.queryByText('ABC123')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '병동코드 ABC123 안내 보기'})).not.toBeInTheDocument();
    });

    it('병동코드를 누르면 간호사 공유 안내 모달을 연다', async () => {
        mockUseEditWard.mockReturnValueOnce({
            state: {
                ward: {
                    hospitalName: '듀팅병원',
                    name: '중환자실',
                    code: 'ABC123',
                    shiftTeams: [],
                },
                watingNurses: [],
            },
        });

        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        await userEvent.click(screen.getByRole('button', {name: '병동코드 ABC123 안내 보기'}));

        const dialog = screen.getByRole('dialog', {name: '소속 간호사에게 병동코드를 알려주세요'});

        expect(dialog).toBeInTheDocument();
        expect(screen.getByText('듀팅병원 중환자실 병동코드')).toBeInTheDocument();
        expect(screen.getByText('간호사가 앱에서 바로 신청해요')).toBeInTheDocument();
        expect(screen.getByText('확정 근무표를 바로 공유해요')).toBeInTheDocument();
        expect(screen.getByText('병동채팅으로 빠르게 맞춰요')).toBeInTheDocument();
        expect(screen.getByText('게시판 공지 확인까지 챙겨요')).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '병동코드 안내 닫기'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '듀팅 병동코드 입력 방법 보기'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '닫기'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '듀팅 병동코드 복사하기'})).not.toBeInTheDocument();
    });

    it('마이페이지 메뉴를 설정 섹션 아래에 두고 듀팅 문구를 내비게이션 하단 중앙에 둔다', () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        const accountButton = screen.getByRole('button', {name: '마이페이지'});
        const dutyingLink = screen.getByRole('link', {name: '듀팅'});

        expect(accountButton).toBeInTheDocument();
        expect(accountButton.parentElement?.parentElement).not.toHaveClass('mt-auto');
        expect(dutyingLink.parentElement).toHaveClass('mt-auto');
        expect(dutyingLink).toHaveClass('mx-auto', 'text-gray-4');
        expect(screen.queryByRole('button', {name: '듀팅'})).not.toBeInTheDocument();
        expect(screen.queryByRole('link', {name: '문의하기'})).not.toBeInTheDocument();

        const accountIcons = accountButton.querySelectorAll('img');

        expect(accountButton.querySelector('span[aria-hidden="true"]')).toHaveClass('size-[20px]');
        expect(accountIcons).toHaveLength(3);
        expect(accountIcons[0]).toHaveAttribute('src', '/img/navigation/account-default.png');
        expect(accountIcons[1]).toHaveAttribute('src', '/img/navigation/account-hover.png');
        expect(accountIcons[2]).toHaveAttribute('src', '/img/navigation/account-active.png');
    });

    it('뷰포트 높이 안에서 스크롤 없이 들어가도록 높이 반응형 밀도를 적용한다', () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        const navigationBar = screen.getByTestId('navigation-bar');
        const navigationContent = navigationBar.firstElementChild;
        const primaryNavigation = screen.getByRole('navigation', {name: '주요 메뉴'});
        const makeScheduleButton = screen.getByRole('button', {name: '근무표 만들기'});

        expect(navigationBar).toHaveClass('h-dvh', 'max-h-dvh', 'overflow-hidden');
        expect(navigationContent).toHaveClass('h-full', 'min-h-0');
        expect(primaryNavigation).toHaveClass('min-h-0', '[@media(max-height:760px)]:mt-4');
        expect(makeScheduleButton).toHaveClass('min-h-[clamp(38px,5.6vh,44px)]');
    });

    it('마이페이지 메뉴를 클릭하면 프로필 페이지로 이동한다', async () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <Routes>
                    <Route
                        path={ROUTE.MAKE}
                        element={
                            <div className="flex">
                                <NavigationBar />
                                <div>make page</div>
                            </div>
                        }
                    />
                    <Route
                        path={ROUTE.PROFILE}
                        element={
                            <div className="flex">
                                <NavigationBar />
                                <div>profile page</div>
                            </div>
                        }
                    />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByText('make page')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', {name: '마이페이지'}));

        expect(await screen.findByText('profile page')).toBeInTheDocument();
    });

    it('로고를 클릭하면 랜딩 메인 페이지로 이동한다', async () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <Routes>
                    <Route
                        path={ROUTE.MAKE}
                        element={
                            <div className="flex">
                                <NavigationBar />
                                <div>make page</div>
                            </div>
                        }
                    />
                    <Route path={ROUTE.HOME} element={<div>home page</div>} />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByText('make page')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('link', {name: '홈'}));

        expect(await screen.findByText('home page')).toBeInTheDocument();
    });

    it('듀팅 메뉴를 클릭하면 서비스 정보 페이지로 이동한다', async () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <Routes>
                    <Route
                        path={ROUTE.MAKE}
                        element={
                            <div className="flex">
                                <NavigationBar />
                                <div>make page</div>
                            </div>
                        }
                    />
                    <Route
                        path={ROUTE.DUTYING}
                        element={
                            <div className="flex">
                                <NavigationBar />
                                <div>dutying page</div>
                            </div>
                        }
                    />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByText('make page')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('link', {name: '듀팅'}));

        expect(await screen.findByText('dutying page')).toBeInTheDocument();
    });

    it('설정 메뉴를 클릭하면 병동 설정 페이지로 이동한다', async () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <Routes>
                    <Route
                        path={ROUTE.MAKE}
                        element={
                            <div className="flex">
                                <NavigationBar />
                                <div>make page</div>
                            </div>
                        }
                    />
                    <Route
                        path={ROUTE.WARD_INFO_SETTINGS}
                        element={
                            <div className="flex">
                                <NavigationBar />
                                <div>ward info settings page</div>
                            </div>
                        }
                    />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByText('make page')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', {name: '병동 설정'}));

        expect(await screen.findByText('ward info settings page')).toBeInTheDocument();
    });

    it('병동 관리자 메뉴를 별도로 노출하지 않는다', () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        expect(screen.queryByRole('button', {name: '병동 관리자'})).not.toBeInTheDocument();
    });

    it('사이드바를 접어도 주요 메뉴는 아이콘 버튼으로 남는다', async () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        await userEvent.click(screen.getByRole('button', {name: '사이드바 접기'}));

        expect(screen.getByRole('button', {name: '사이드바 펼치기'})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: '게시판'})).toBeInTheDocument();
        expect(screen.queryByText('병동')).not.toBeInTheDocument();
    });

    it('일반 화면에서 접힌 사이드바는 hover해도 펼치지 않는다', async () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        const navigationBar = screen.getByTestId('navigation-bar');

        await userEvent.click(screen.getByRole('button', {name: '사이드바 접기'}));

        expect(navigationBar).toHaveClass('w-[64px]');
        expect(screen.queryByText('병동')).not.toBeInTheDocument();

        await userEvent.hover(navigationBar);

        expect(navigationBar).toHaveClass('w-[64px]');
        expect(screen.queryByText('병동')).not.toBeInTheDocument();

        await userEvent.unhover(navigationBar);

        expect(navigationBar).toHaveClass('w-[64px]');
        expect(screen.queryByText('병동')).not.toBeInTheDocument();
    });

    it('compact mode에서는 접기/펼치기 버튼 없이 hover 동안만 임시로 펼친다', async () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar compactMode />
            </MemoryRouter>,
        );

        const navigationBar = screen.getByTestId('navigation-bar');

        expect(navigationBar).toHaveClass('w-[64px]');
        expect(screen.queryByRole('button', {name: '사이드바 펼치기'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '사이드바 접기'})).not.toBeInTheDocument();
        expect(screen.queryByText('병동')).not.toBeInTheDocument();

        await userEvent.hover(navigationBar);

        expect(navigationBar).toHaveClass('w-[216px]');
        expect(screen.getByRole('button', {name: '근무표 만들기'})).toHaveClass('pl-[13px]');
        expect(screen.queryByText('병동')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '사이드바 펼치기'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '사이드바 접기'})).not.toBeInTheDocument();

        await userEvent.unhover(navigationBar);

        expect(navigationBar).toHaveClass('w-[64px]');
        expect(screen.queryByText('병동')).not.toBeInTheDocument();
    });

    it('compact mode에서 열린 메뉴를 클릭하면 내비게이션을 다시 접는다', async () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <div className="flex">
                    <NavigationBar compactMode />
                    <Routes>
                        <Route path={ROUTE.MAKE} element={<div>make page</div>} />
                        <Route path={ROUTE.BOARD} element={<div>board page</div>} />
                    </Routes>
                </div>
            </MemoryRouter>,
        );

        const navigationBar = screen.getByTestId('navigation-bar');

        await userEvent.hover(navigationBar);

        expect(navigationBar).toHaveClass('w-[216px]');
        expect(screen.getByRole('button', {name: '근무표 만들기'})).toHaveClass('pl-[13px]');
        expect(screen.queryByText('병동')).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', {name: '게시판'}));

        expect(await screen.findByText('board page')).toBeInTheDocument();
        await waitFor(() => {
            expect(navigationBar).toHaveClass('w-[64px]');
            expect(screen.queryByText('병동')).not.toBeInTheDocument();
        });
    });

    it('게시판 메뉴를 클릭하면 게시판 페이지로 이동한다', async () => {
        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <Routes>
                    <Route
                        path={ROUTE.MAKE}
                        element={
                            <div className="flex">
                                <NavigationBar />
                                <div>make page</div>
                            </div>
                        }
                    />
                    <Route
                        path={ROUTE.BOARD}
                        element={
                            <div className="flex">
                                <NavigationBar />
                                <div>board page</div>
                            </div>
                        }
                    />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByText('make page')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', {name: '게시판'}));

        expect(await screen.findByText('board page')).toBeInTheDocument();
    });

    it('shows the total pending request badge on the request navigation item', () => {
        mockUseTotalPendingRequestCount.mockReturnValue(7);

        render(
            <MemoryRouter initialEntries={[ROUTE.MAKE]}>
                <NavigationBar />
            </MemoryRouter>,
        );

        expect(screen.getByRole('button', {name: '신청 근무'})).toHaveTextContent('7');
    });
});
