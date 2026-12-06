import {RUNTIME_CONFIG} from '@/shared/config/runtime';

const WARD_INTAKE_PATH = /^\/onboarding\/ward-intake\/[0-9a-f-]{36}$/i;
const storageKey = 'dutying.wardIntakeReturn';

export function isWardIntakeEnabled() {
    try {
        const apiHost = new URL(RUNTIME_CONFIG.serverUrl()).hostname;
        return apiHost === 'dev.api.dutying.ai' || apiHost === 'localhost' || apiHost === '127.0.0.1';
    } catch {
        return false;
    }
}

export const isWardIntakePath = (path: string) => isWardIntakeEnabled() && WARD_INTAKE_PATH.test(path);

export function rememberWardIntake(path: string) {
    if (isWardIntakePath(path)) sessionStorage.setItem(storageKey, path);
}

export function readWardIntakePath() {
    const path = sessionStorage.getItem(storageKey);
    return path && isWardIntakePath(path) ? path : null;
}

export function clearWardIntakePath() {
    sessionStorage.removeItem(storageKey);
}
