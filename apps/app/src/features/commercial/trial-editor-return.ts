const storageKey = 'dutying:plus-trial:editor-return:v1';
const maxAgeMs = 24 * 60 * 60 * 1000;

export type TBeforeTrialRegistration = () => void | (() => void) | Promise<void | (() => void)>;

type TTrialEditorReturn = {
    accountId: number;
    scopeId: string;
    trialId: string;
    wardId: number;
    path: string;
    savedAt: number;
};

/** Only editor selection parameters may survive a payment redirect. Never store provider credentials. */
export function trialEditorPath(value: string): string | null {
    if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;

    try {
        const url = new URL(value, 'https://editor.invalid');

        if (url.origin !== 'https://editor.invalid' || url.pathname !== '/make') return null;

        const params = new URLSearchParams();

        for (const [key, min, max] of [
            ['year', 1900, 2200],
            ['month', 1, 12],
            ['shiftTeamId', 1, Number.MAX_SAFE_INTEGER],
            ['step', 1, 5],
        ] as const) {
            const raw = url.searchParams.get(key);

            if (raw === null) continue;

            const number = Number(raw);

            if (!/^\d+$/.test(raw) || !Number.isSafeInteger(number) || number < min || number > max) return null;

            params.set(key, String(number));
        }

        return `/make${params.size ? `?${params}` : ''}`;
    } catch {
        return null;
    }
}

export function saveTrialEditorReturn(input: Omit<TTrialEditorReturn, 'savedAt'>): void {
    const path = trialEditorPath(input.path);

    if (
        !path ||
        !Number.isSafeInteger(input.accountId) ||
        input.accountId <= 0 ||
        !Number.isSafeInteger(input.wardId) ||
        input.wardId <= 0 ||
        !input.scopeId ||
        input.scopeId.length > 200 ||
        !input.trialId ||
        input.trialId.length > 200
    )
        throw new Error('Invalid editor return context');

    sessionStorage.setItem(
        storageKey,
        JSON.stringify({
            accountId: input.accountId,
            wardId: input.wardId,
            scopeId: input.scopeId,
            trialId: input.trialId,
            path,
            savedAt: Date.now(),
        }),
    );
}

export function readTrialEditorReturn(accountId: number | null, trialId: string, scopeId: string): TTrialEditorReturn | null {
    try {
        const raw: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');

        if (!raw || typeof raw !== 'object') return null;

        const value = raw as TTrialEditorReturn;
        const path = typeof value.path === 'string' ? trialEditorPath(value.path) : null;
        const age = Date.now() - value.savedAt;

        if (
            !path ||
            value.accountId !== accountId ||
            value.trialId !== trialId ||
            value.scopeId !== scopeId ||
            !Number.isSafeInteger(value.wardId) ||
            value.wardId <= 0 ||
            !Number.isFinite(age) ||
            age < 0 ||
            age > maxAgeMs
        )
            return null;

        return {accountId: value.accountId, scopeId, trialId, wardId: value.wardId, path, savedAt: value.savedAt};
    } catch {
        return null;
    }
}

export function clearTrialEditorReturn(): void {
    try {
        sessionStorage.removeItem(storageKey);
    } catch {
        // A failed cleanup must not prevent returning to an already preserved editor.
    }
}
