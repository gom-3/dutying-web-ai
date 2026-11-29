import {v4 as uuidv4} from 'uuid';
import {getShiftShortNameEntryKey} from '@/shared/lib/shift-short-name';
import {applyParsedWardData, type TOnboardingParsedWardData} from './adapter';
import {
    assignImportedShiftColors,
    buildScheduleInitialShifts,
    createEmptyNurse,
    createInitialDraft,
    ensureOnboardingAnnualLeave,
    getScheduleInputDraft,
    getScheduleMonthKey,
    isOnboardingShiftTypeActive,
    normalizeNurseNameForRequest,
    normalizeOnboardingShiftCode,
    orderOnboardingShiftTypes,
    resolveOnboardingRotationSystem,
    syncScheduleInputShiftTypes,
    updateRotationModeDraft,
    updateTwoShiftNightRecoveryDisplayDraft,
    withScheduleInputUpdate,
    type TOnboardingDraftLabels,
    type TOnboardingNurseDraft,
    type TOnboardingScheduleRowDraft,
    type TOnboardingTeamScheduleDraft,
    type TOnboardingUploadedTeamSchedule,
    type TOnboardingWardDraft,
    type TOnboardingWardShiftType,
} from './draft';

type TMonth = {year: number; month: number};
type TPhotoAppendInput = TMonth &
    Pick<TOnboardingParsedWardData, 'shiftTypes' | 'importedCodes'> & {
        fileName: string;
        teamSchedules: TOnboardingUploadedTeamSchedule[];
    };

export type TOnboardingPhotoConflict = {name: string; day: number; existing: string; incoming: string};

type TPhotoAppendResult =
    | {status: 'invalid' | 'ambiguous'}
    | {status: 'ready'; draft: TOnboardingWardDraft; usePhoto: TOnboardingWardDraft; conflicts: TOnboardingPhotoConflict[]};

const getMonth = (draft: TOnboardingWardDraft, teamId: string, {year, month}: TMonth) =>
    draft.scheduleInputs[teamId]?.[getScheduleMonthKey(year, month)];

function collectGridCodes(scheduleInputs: TOnboardingWardDraft['scheduleInputs']) {
    const codes = new Set<string>();

    for (const team of Object.values(scheduleInputs)) {
        for (const schedule of Object.values(team ?? {})) {
            for (const row of schedule?.rows ?? []) {
                for (const code of Object.values(row.shifts)) {
                    if (code.trim()) codes.add(code.trim());
                }
            }
        }
    }

    return codes;
}

function makeReferenceCheck(codes: Set<string>, rawCodes: Set<string>) {
    const known = new Set([...codes].filter((code) => !rawCodes.has(code)).map(normalizeOnboardingShiftCode));

    return (type: TOnboardingWardShiftType) =>
        [type.shortName, type.importedCode, ...(type.shortNameAliases ?? [])].some(
            (code) => code && (codes.has(code) || (!type.importedCode && known.has(normalizeOnboardingShiftCode(code)))),
        );
}

const configuredShiftValues = (type: TOnboardingWardShiftType) => [
    type.name,
    type.shortName,
    type.classification,
    type.rotationSystem,
    type.startTime,
    type.endTime,
    type.color,
    type.paidMinutes,
];

function restoreDefaultShiftTypes(draft: TOnboardingWardDraft, labels?: TOnboardingDraftLabels) {
    let defaults = updateRotationModeDraft({...createInitialDraft(labels), rotationMode: draft.rotationMode}, draft.rotationMode, labels);

    if (draft.twoShiftNightRecoveryDisplay) {
        defaults = updateTwoShiftNightRecoveryDisplayDraft(defaults, draft.twoShiftNightRecoveryDisplay, labels);
    }

    const shiftTypes = [...draft.shiftTypes];

    for (const type of defaults.shiftTypes) {
        if (type.classification === 'ANNUAL_LEAVE') continue;

        const hasEquivalent = shiftTypes.some(
            (existing) =>
                existing.id === type.id ||
                getShiftShortNameEntryKey(existing.shortName) === getShiftShortNameEntryKey(type.shortName) ||
                (isOnboardingShiftTypeActive(existing) &&
                    existing.classification === type.classification &&
                    resolveOnboardingRotationSystem(existing) === resolveOnboardingRotationSystem(type)),
        );

        if (!hasEquivalent) shiftTypes.push(type);
    }

    return ensureOnboardingAnnualLeave({...draft, shiftTypes}, labels);
}

function writeSchedule(
    draft: TOnboardingWardDraft,
    teamId: string,
    schedule: TOnboardingTeamScheduleDraft,
    {
        labels,
        addedTypes = [],
        addedNurses = [],
        reset = false,
        fileName,
    }: {
        labels?: TOnboardingDraftLabels;
        addedTypes?: TOnboardingWardShiftType[];
        addedNurses?: TOnboardingNurseDraft[];
        reset?: boolean;
        fileName?: string;
    },
): TOnboardingWardDraft {
    const source = getScheduleInputDraft(draft);
    const monthKey = getScheduleMonthKey(schedule.year, schedule.month);
    const previous = getMonth(source, teamId, schedule);
    const scheduleInputs = {...source.scheduleInputs, [teamId]: {...source.scheduleInputs[teamId], [monthKey]: schedule}};
    const rawCodes = new Set(
        [...source.shiftTypes, ...draft.shiftTypes, ...addedTypes].flatMap((type) => (type.importedCode ? [type.importedCode] : [])),
    );
    const datePrefix = `${monthKey}-`;
    const shiftsByNurse = new Map<string, TOnboardingNurseDraft['initialShifts']>();
    const changedDatesByNurse = new Map<string, Set<string>>();
    const previousRows = new Map(previous?.rows.map((row) => [row.id, row]));

    for (const row of schedule.rows) {
        if (!row.nurseId) continue;

        const previousRow = previousRows.get(row.id);
        const shifts = buildScheduleInitialShifts(schedule, row, rawCodes);
        const oldShifts = previousRow ? buildScheduleInitialShifts(schedule, previousRow, rawCodes) : [];
        const oldCodesByDate = new Map(oldShifts.map((shift) => [shift.date, shift.shiftShortName]));
        const nextCodesByDate = new Map(shifts.map((shift) => [shift.date, shift.shiftShortName]));
        const changedDates = changedDatesByNurse.get(row.nurseId) ?? new Set<string>();

        for (const date of [...oldCodesByDate.keys(), ...nextCodesByDate.keys()]) {
            if (oldCodesByDate.get(date) !== nextCodesByDate.get(date)) changedDates.add(date);
        }

        if (!changedDates.size) continue;

        changedDatesByNurse.set(row.nurseId, changedDates);
        shiftsByNurse.set(row.nurseId, [
            ...(shiftsByNurse.get(row.nurseId) ?? []),
            ...shifts.filter((shift) => changedDates.has(shift.date)),
        ]);
    }

    const nurses = [...source.nurses, ...addedNurses].map((nurse) => {
        const changedDates = changedDatesByNurse.get(nurse.id);

        if (nurse.teamId !== teamId || (!reset && !changedDates)) return nurse;

        return {
            ...nurse,
            initialShifts: [
                ...nurse.initialShifts.filter((shift) => (reset ? !shift.date.startsWith(datePrefix) : !changedDates?.has(shift.date))),
                ...(shiftsByNurse.get(nurse.id) ?? []),
            ].sort((left, right) => left.date.localeCompare(right.date)),
        };
    });
    const codes = collectGridCodes(scheduleInputs);
    const references = new Set([...codes, ...nurses.flatMap((nurse) => nurse.initialShifts.map((shift) => shift.shiftShortName))]);
    const needsDefaults = references.size === 0;
    const refersAfter = makeReferenceCheck(references, rawCodes);
    const refersBefore = makeReferenceCheck(
        new Set([
            ...(previous?.rows ?? []).flatMap((row) =>
                Object.values(row.shifts)
                    .map((code) => code.trim())
                    .filter(Boolean),
            ),
            ...source.nurses
                .filter((nurse) => nurse.teamId === teamId)
                .flatMap((nurse) =>
                    nurse.initialShifts
                        .filter((shift) => (reset ? shift.date.startsWith(datePrefix) : changedDatesByNurse.get(nurse.id)?.has(shift.date)))
                        .map((shift) => shift.shiftShortName),
                ),
        ]),
        rawCodes,
    );
    const refersToSchedule = makeReferenceCheck(new Set(schedule.rows.flatMap((row) => Object.values(row.shifts))), rawCodes);
    const refreshExistingTypes = (types: TOnboardingWardShiftType[], configured = false) =>
        types.flatMap((type) => {
            const usedBefore = refersBefore(type);
            const wasImported = Boolean(type.importedCode) || (type.source === 'schedule-input' && !type.autoSeeded);
            const orphanedImport = wasImported && (usedBefore || needsDefaults);

            if (!usedBefore && !refersToSchedule(type) && !orphanedImport) return [type];

            const used = refersAfter(type);

            if (!used && orphanedImport) {
                const original = source.shiftTypes.find((item) => item.id === type.id);
                const originalValues = original && configuredShiftValues(original);
                const edited =
                    configured &&
                    type.mappingStatus === 'CONFIRMED' &&
                    (type.source !== 'schedule-input' ||
                        (originalValues && configuredShiftValues(type).some((value, index) => value !== originalValues[index])));

                if (!edited) return [];

                const {importedCode: _importedCode, source: _source, protectedByPreviousSchedule: _protected, ...manualType} = type;

                return [manualType];
            }

            if (Boolean(type.protectedByPreviousSchedule) === used) return [type];

            return [{...type, protectedByPreviousSchedule: used || undefined}];
        });
    const existingSource = refreshExistingTypes(source.shiftTypes);
    const catalog = [...existingSource, ...addedTypes.filter(refersAfter)];
    const synced = syncScheduleInputShiftTypes(catalog, scheduleInputs, draft.rotationMode);
    const catalogIds = new Set(catalog.map((type) => type.id));
    const syncedById = new Map(synced.map((type) => [type.id, type]));
    const generated = synced.filter((type) => {
        if (catalogIds.has(type.id)) return false;

        return !catalog.some(makeReferenceCheck(new Set([type.shortName]), rawCodes));
    });
    const sourceTypes = orderOnboardingShiftTypes([
        ...catalog.map((type) => (type.autoSeeded ? (syncedById.get(type.id) ?? type) : type)),
        ...generated,
    ]);
    const nextSource = {
        ...source,
        scheduleInputs,
        nurses,
        shiftTypes: assignImportedShiftColors(sourceTypes),
        uploadedFileName: needsDefaults ? null : (draft.uploadedFileName ?? fileName ?? null),
        importWarnings: needsDefaults ? [] : source.importWarnings,
    };
    const sourceWithDefaults = needsDefaults
        ? restoreDefaultShiftTypes(nextSource, labels)
        : ensureOnboardingAnnualLeave(nextSource, labels);
    const configured = {...draft, shiftTypes: refreshExistingTypes(draft.shiftTypes, true)};
    const configuredTypes = needsDefaults ? restoreDefaultShiftTypes(configured, labels).shiftTypes : configured.shiftTypes;
    const sourceActiveIds = sourceWithDefaults.shiftTypes.filter(isOnboardingShiftTypeActive).map((type) => type.id);
    const addedNurseIds = new Set(addedNurses.map((nurse) => nurse.id));
    const availableIds = new Set([...sourceActiveIds, ...configuredTypes.filter(isOnboardingShiftTypeActive).map((type) => type.id)]);
    const nextDraft = withScheduleInputUpdate({...configured, shiftTypes: configuredTypes}, () => ({
        ...sourceWithDefaults,
        nurses: sourceWithDefaults.nurses.map((nurse) => {
            const applyDefaultEligibility =
                (reset || needsDefaults) && nurse.teamId === teamId && !nurse.initialShifts.length && !nurse.workShiftOverride;
            const ids =
                addedNurseIds.has(nurse.id) || applyDefaultEligibility
                    ? sourceActiveIds
                    : nurse.possibleShiftTypeIds.filter((id) => availableIds.has(id));

            return {...nurse, possibleShiftTypeIds: ids};
        }),
    }));

    if (!nextDraft.scheduleInputState?.initialized) return nextDraft;

    return {...nextDraft, scheduleInputState: {...nextDraft.scheduleInputState, replaceOnEntry: false}};
}

export function resetOnboardingScheduleMonth(draft: TOnboardingWardDraft, teamId: string, month: TMonth, labels?: TOnboardingDraftLabels) {
    const schedule = getMonth(draft, teamId, month);

    if (!schedule?.rows.some((row) => Object.values(row.shifts).some((code) => code.trim()))) return draft;

    const rows = schedule.rows.map((row) => ({...row, shifts: {}}));

    return writeSchedule(draft, teamId, {...schedule, rows}, {labels, reset: true});
}

export function replaceOnboardingScheduleCode(
    draft: TOnboardingWardDraft,
    teamId: string,
    month: TMonth,
    code: string,
    replacement: string,
    labels?: TOnboardingDraftLabels,
) {
    const schedule = getMonth(draft, teamId, month);
    const nextCode = replacement.trim();

    if (!schedule || !code.trim() || code === nextCode) return draft;

    let changed = false;

    const rows = schedule.rows.map((row) => {
        const shifts = Object.entries(row.shifts).flatMap(([day, value]) => {
            if (value !== code) return [[day, value]];

            changed = true;

            return nextCode ? [[day, nextCode]] : [];
        });

        return {...row, shifts: Object.fromEntries(shifts)};
    });

    return changed ? writeSchedule(draft, teamId, {...schedule, rows}, {labels}) : draft;
}

const nameKey = (name: string) => normalizeNurseNameForRequest(name.trim());

function getIncomingShiftTypes(
    draft: TOnboardingWardDraft,
    input: TPhotoAppendInput,
    schedule: TOnboardingTeamScheduleDraft,
    labels?: TOnboardingDraftLabels,
) {
    const knownCodes = new Set(schedule.rows.flatMap((row) => Object.values(row.shifts)));
    const candidateTypes = applyParsedWardData(
        {...draft, nurses: [], shiftTypes: []},
        {
            shiftTypes: input.shiftTypes?.filter((type) => type.shortName && knownCodes.has(type.shortName)),
            importedCodes: input.importedCodes?.filter((code) => knownCodes.has(code)),
        },
        labels,
    ).shiftTypes;
    const existing = [...draft.shiftTypes, ...(draft.scheduleInputState?.shiftTypes ?? [])];

    return candidateTypes.filter(
        (type) =>
            (Boolean(type.importedCode) || !type.autoSeeded) &&
            !existing.some((item) =>
                type.importedCode || item.importedCode
                    ? type.shortName === item.shortName || type.shortName === item.importedCode
                    : normalizeOnboardingShiftCode(type.shortName) === normalizeOnboardingShiftCode(item.shortName) ||
                      item.shortNameAliases?.some(
                          (alias) => normalizeOnboardingShiftCode(alias) === normalizeOnboardingShiftCode(type.shortName),
                      ),
            ),
    );
}

// Drafts imported with only known codes can still be waiting for server preview. Once a raw
// symbol is present that preview is skipped, so retain every earlier grid cell locally.
function fillMissingInitialShifts(draft: TOnboardingWardDraft) {
    const rawCodes = new Set(getScheduleInputDraft(draft).shiftTypes.flatMap((type) => (type.importedCode ? [type.importedCode] : [])));
    const nurses = new Map(draft.nurses.map((nurse) => [nurse.id, nurse]));
    const additions = new Map<string, Map<string, string>>();

    for (const [teamId, months] of Object.entries(draft.scheduleInputs)) {
        for (const schedule of Object.values(months ?? {})) {
            if (!schedule) continue;

            for (const row of schedule.rows) {
                const nurse = row.nurseId ? nurses.get(row.nurseId) : undefined;

                if (nurse?.teamId !== teamId) continue;

                const shifts = additions.get(nurse.id) ?? new Map<string, string>();

                for (const shift of buildScheduleInitialShifts(schedule, row, rawCodes)) shifts.set(shift.date, shift.shiftShortName);

                additions.set(nurse.id, shifts);
            }
        }
    }

    return {
        ...draft,
        nurses: draft.nurses.map((nurse) => {
            const shifts = additions.get(nurse.id);

            if (!shifts) return nurse;

            for (const existing of nurse.initialShifts) shifts.delete(existing.date);

            if (!shifts.size) return nurse;

            const missing = Array.from(shifts, ([date, shiftShortName]) => ({date, shiftShortName}));

            return {
                ...nurse,
                initialShifts: [...nurse.initialShifts, ...missing].sort((left, right) => left.date.localeCompare(right.date)),
            };
        }),
    };
}

export function prepareOnboardingPhotoAppend(
    draft: TOnboardingWardDraft,
    teamId: string,
    input: TPhotoAppendInput,
    labels?: TOnboardingDraftLabels,
): TPhotoAppendResult {
    const team = draft.teams.find((item) => item.id === teamId);

    if (!team || !Number.isInteger(input.year) || !Number.isInteger(input.month) || input.month < 1 || input.month > 12) {
        return {status: 'invalid'};
    }

    const {year, month} = input;
    const lastDay = new Date(year, month, 0).getDate();
    const teamsWithAssignments = input.teamSchedules
        .map((item) => ({
            name: item.teamName,
            rows: item.rows
                .map((row) => ({
                    name: row.name.trim(),
                    shifts: Object.fromEntries(
                        Object.entries(row.shifts).flatMap(([key, value]) => {
                            const day = Number(key);
                            const code = value.trim();

                            return Number.isInteger(day) && day >= 1 && day <= lastDay && code ? [[String(day), code]] : [];
                        }),
                    ),
                }))
                .filter((row) => Object.keys(row.shifts).length),
        }))
        .filter((item) => item.rows.length);
    const incomingTeam = teamsWithAssignments[0];
    const incoming = incomingTeam?.rows;

    if (!incoming?.length || incoming.some((row) => !nameKey(row.name))) return {status: 'invalid'};

    if (teamsWithAssignments.length > 1 || new Set(incoming.map((row) => nameKey(row.name))).size !== incoming.length) {
        return {status: 'ambiguous'};
    }

    const teamName = nameKey(incomingTeam.name).toLowerCase();

    if (teamName && draft.teams.some((item) => item.id !== teamId && nameKey(item.name).toLowerCase() === teamName)) {
        return {status: 'ambiguous'};
    }

    const originalRows = getMonth(draft, teamId, input)?.rows ?? [];
    const existingNurses = draft.nurses.filter((nurse) => nurse.teamId === teamId);
    const existingNursesById = new Map(existingNurses.map((nurse) => [nurse.id, nurse]));
    const datePrefix = `${getScheduleMonthKey(year, month)}-`;
    const addedNurses: TOnboardingNurseDraft[] = [];
    const conflicts: TOnboardingPhotoConflict[] = [];
    const replacements = new Map<string, TOnboardingScheduleRowDraft>();
    const rows = [...originalRows];

    for (const row of incoming) {
        const key = nameKey(row.name);
        const gridMatches = originalRows.filter((existing) => nameKey(existing.name) === key);
        const rosterMatches = existingNurses.filter((nurse) => nameKey(nurse.name) === key);
        const gridMatch = gridMatches[0];
        const rosterMatch = rosterMatches[0];

        if (
            gridMatches.length > 1 ||
            rosterMatches.length > 1 ||
            (gridMatch?.nurseId && rosterMatch && gridMatch.nurseId !== rosterMatch.id) ||
            (gridMatch?.nurseId &&
                (!existingNursesById.has(gridMatch.nurseId) ||
                    originalRows.some((existing) => existing.id !== gridMatch.id && existing.nurseId === gridMatch.nurseId))) ||
            (!gridMatch && rosterMatch && originalRows.some((existing) => existing.nurseId === rosterMatch.id))
        ) {
            return {status: 'ambiguous'};
        }

        let nurseId = gridMatch?.nurseId ?? rosterMatch?.id;

        const divisionNum = gridMatch?.divisionNum ?? rosterMatch?.divisionNum ?? team.divisions?.[0]?.divisionNum;

        if (!nurseId) {
            const nurse = {
                ...createEmptyNurse(teamId, draft.shiftTypes, draft.nurses.length + addedNurses.length + 1, labels),
                name: gridMatch?.name ?? row.name,
                divisionNum,
                employmentDate: new Date().toISOString().slice(0, 10),
            };

            addedNurses.push(nurse);
            nurseId = nurse.id;
        }

        const id = gridMatch?.id ?? `photo-row-${uuidv4()}`;
        const merged = {...gridMatch?.shifts};
        const savedShifts = new Map(
            existingNursesById
                .get(nurseId)
                ?.initialShifts.filter((shift) => shift.date.startsWith(datePrefix))
                .map((shift) => [Number(shift.date.slice(datePrefix.length)), shift.shiftShortName]),
        );

        for (const [day, code] of Object.entries(row.shifts)) {
            const current = merged[day] ?? savedShifts.get(Number(day));

            if (current?.trim() && current.trim() !== code) {
                conflicts.push({name: gridMatch?.name ?? row.name, day: Number(day), existing: current, incoming: code});
                merged[day] = current;
            } else {
                merged[day] = code;
            }
        }

        const nextRow = {id, nurseId, name: gridMatch?.name ?? rosterMatch?.name ?? row.name, divisionNum, shifts: merged};
        const index = rows.findIndex((existing) => existing.id === id);

        if (index < 0) rows.push(nextRow);
        else rows[index] = nextRow;

        replacements.set(id, {...nextRow, shifts: {...merged, ...row.shifts}});
    }

    const buildDraft = (nextRows: TOnboardingScheduleRowDraft[]) => {
        const schedule = {year, month, rows: nextRows};
        const next = writeSchedule(draft, teamId, schedule, {
            addedNurses,
            addedTypes: getIncomingShiftTypes(draft, input, schedule, labels),
            labels,
            fileName: input.fileName,
        });
        const introducedRawCode =
            !getScheduleInputDraft(draft).shiftTypes.some((type) => type.importedCode) &&
            getScheduleInputDraft(next).shiftTypes.some((type) => type.importedCode);

        return introducedRawCode ? fillMissingInitialShifts(next) : next;
    };
    const keepDraft = buildDraft(rows);

    return {
        status: 'ready',
        draft: keepDraft,
        usePhoto: conflicts.length ? buildDraft(rows.map((row) => replacements.get(row.id) ?? row)) : keepDraft,
        conflicts,
    };
}
