const WARD_INTAKE_PATH = /^\/onboarding\/ward-intake\/[0-9a-f-]{36}$/i;
const storageKey = 'dutying.wardIntakeReturn';

export const isWardIntakePath = (path: string) => WARD_INTAKE_PATH.test(path);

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
