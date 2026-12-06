import {useEffect} from 'react';
import {Helmet} from 'react-helmet';
import {matchPath, Outlet, useLocation, useNavigate} from 'react-router';
import useAuth from '@/features/auth';
import {isWardIntakePath} from '@/features/auth/model/ward-intake-return';
import {sanitizeInternalPath} from '@/shared/config/runtime';
import ROUTE from '@/shared/constant/path';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';

export const NotAuthLayout = () => {
    const {t} = useTypedTranslation();
    const navigate = useNavigate();
    const {pathname, search} = useLocation();
    const {
        state: {isAuth, _loaded},
    } = useAuth();
    const requestedPath = sanitizeInternalPath(new URLSearchParams(search).get('next'), ROUTE.HOME);
    const nextPath = matchPath(ROUTE.SIGN_UP, pathname) && !isWardIntakePath(requestedPath) ? ROUTE.REGISTER : requestedPath;

    useEffect(() => {
        if (_loaded && isAuth) navigate(nextPath, {replace: true});
    }, [_loaded, isAuth, navigate, nextPath]);

    return _loaded && !isAuth ? (
        <>
            <Helmet title={t('feature.auth.documentTitle')} />
            <Outlet />
        </>
    ) : null;
};
