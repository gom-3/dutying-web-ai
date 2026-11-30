export type TTimeWindowBackupIssue = 'backupRequiresMinOne' | 'backupNeedsPrimary' | 'backupMustBeCandidate';

function getNurseId(value: unknown): number | null {
    const raw = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>).nurseId : value;

    if (typeof raw !== 'number' && typeof raw !== 'string') return null;
    if (typeof raw === 'string' && !/^[1-9]\d*$/.test(raw.trim())) return null;

    const id = Number(raw);

    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Read references without changing their original legacy or structured representation. */
export function getTimeWindowNurseIds(value: unknown): Set<number> {
    if (!Array.isArray(value)) return new Set();

    return new Set(value.map(getNurseId).filter((id): id is number => id !== null));
}

function isValidNurseList(value: unknown): value is unknown[] {
    return Array.isArray(value) && value.every((item) => getNurseId(item) !== null) && getTimeWindowNurseIds(value).size === value.length;
}

function isMinimumOne(params: Record<string, unknown>): boolean {
    const rawOperator = params.operator;
    const operator =
        rawOperator && typeof rawOperator === 'object' && !Array.isArray(rawOperator)
            ? (rawOperator as Record<string, unknown>).type
            : rawOperator;
    const rawCount = params.count;
    const count = typeof rawCount === 'number' || (typeof rawCount === 'string' && rawCount.trim() !== '') ? Number(rawCount) : NaN;

    return typeof operator === 'string' && operator.trim().toUpperCase() === 'MIN' && count === 1;
}

export function canConfigureTimeWindowBackups(params: Record<string, unknown>): boolean {
    return isMinimumOne(params) && isValidNurseList(params.nurseIds) && params.nurseIds.length >= 2;
}

/** Match the server's MIN/1, candidate-membership and remaining-primary requirements. */
export function getTimeWindowBackupIssue(params: Record<string, unknown>): TTimeWindowBackupIssue | null {
    const backups = params.backupNurseIds;

    // Optional selections are omitted during serialization. Empty selections do not enable backup semantics.
    if (backups == null || (Array.isArray(backups) && backups.length === 0)) return null;
    if (!isMinimumOne(params)) return 'backupRequiresMinOne';
    if (!isValidNurseList(params.nurseIds) || !isValidNurseList(backups)) return 'backupMustBeCandidate';

    const candidateIds = getTimeWindowNurseIds(params.nurseIds);
    const backupIds = getTimeWindowNurseIds(backups);

    if ([...backupIds].some((id) => !candidateIds.has(id))) return 'backupMustBeCandidate';
    if (backupIds.size === candidateIds.size) return 'backupNeedsPrimary';

    return null;
}
