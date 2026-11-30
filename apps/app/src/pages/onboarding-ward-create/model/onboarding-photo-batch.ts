import {applyParsedWardData, buildUploadedTeamSchedulesFromParsedWardData, type TOnboardingParseDraftInjection} from './adapter';
import {
    applyUploadedScheduleTemplateDraft,
    getScheduleInputDraft,
    getScheduleMonthKey,
    MAX_ONBOARDING_TEAMS,
    normalizeNurseNameForRequest,
    withScheduleInputUpdate,
    type TOnboardingDraftLabels,
    type TOnboardingUploadedTeamSchedule,
    type TOnboardingWardDraft,
} from './draft';
import {applyRosterAvailability} from './nurse-availability';
import {prepareOnboardingPhotoAppend} from './schedule-import-recovery';

export type TPhotoAppendInput = Parameters<typeof prepareOnboardingPhotoAppend>[2];
export type TPendingPhotoAppend = {
    teamId: string;
    input: TPhotoAppendInput;
    conflicts: Extract<ReturnType<typeof prepareOnboardingPhotoAppend>, {status: 'ready'}>['conflicts'];
};

type TPageResult =
    | {status: 'ready'; draft: TOnboardingWardDraft; nurseIds: string[]; activeTeamId?: string; hasUnidentifiedTeam?: boolean}
    | {status: 'invalid' | 'ambiguous' | 'cancelled' | 'teamLimit'};

const teamKey = (name: string) => normalizeNurseNameForRequest(name).toLowerCase();

function findTeam(draft: TOnboardingWardDraft, incoming: TOnboardingUploadedTeamSchedule) {
    const name = teamKey(incoming.teamName);

    if (name) {
        const matches = draft.teams.filter((team) => teamKey(team.name) === name);

        return matches.length === 1 ? matches[0]?.id : undefined;
    }

    if (draft.teams.length === 1) return draft.teams[0]?.id;

    const names = new Set(incoming.rows.map((row) => normalizeNurseNameForRequest(row.name)));
    const matches = new Set(
        draft.nurses.filter((nurse) => names.has(normalizeNurseNameForRequest(nurse.name))).map((nurse) => nurse.teamId),
    );

    return matches.size === 1 ? [...matches][0] : undefined;
}

/** A retried page keeps its original place, without replacing edits or moving unrelated rows. */
export function orderPhotoBatchDraft(draft: TOnboardingWardDraft, nurseIds: readonly string[], year: number, month: number) {
    const rankByNurseId = new Map([...new Set(nurseIds)].map((id, index) => [id, index]));
    const reorder = <T>(items: T[], getNurseId: (item: T) => string | null) => {
        const imported = items
            .flatMap((item) => {
                const rank = rankByNurseId.get(getNurseId(item) ?? '');

                return rank === undefined ? [] : [{item, rank}];
            })
            .sort((left, right) => left.rank - right.rank);
        let index = 0;

        return items.map((item) => (rankByNurseId.has(getNurseId(item) ?? '') ? imported[index++]!.item : item));
    };
    const monthKey = getScheduleMonthKey(year, month);

    return {
        ...draft,
        nurses: reorder(draft.nurses, (nurse) => nurse.id),
        scheduleInputs: Object.fromEntries(
            Object.entries(draft.scheduleInputs).map(([teamId, months]) => {
                const schedule = months?.[monthKey];

                return [
                    teamId,
                    schedule ? {...months, [monthKey]: {...schedule, rows: reorder(schedule.rows, (row) => row.nurseId)}} : months,
                ];
            }),
        ),
    };
}

/** Stage every team on this page together. A failed or cancelled page never partially changes the draft. */
export async function applyPhotoBatchPage(
    draft: TOnboardingWardDraft,
    {parsedWardData, warnings}: TOnboardingParseDraftInjection,
    {
        year,
        month,
        fileName,
        initialize,
        hasUnidentifiedTeam,
        appendTeamId,
    }: {year: number; month: number; fileName: string; initialize: boolean; hasUnidentifiedTeam?: boolean; appendTeamId?: string},
    labels: TOnboardingDraftLabels,
    resolveConflict: (pending: TPendingPhotoAppend) => Promise<boolean | null>,
): Promise<TPageResult> {
    const monthKey = getScheduleMonthKey(year, month);
    const teamSchedules = buildUploadedTeamSchedulesFromParsedWardData(parsedWardData, monthKey)
        .map((team) => ({...team, rows: team.rows.filter((row) => Object.keys(row.shifts).length)}))
        .filter((team) => team.rows.length);

    if (!teamSchedules.length) return {status: 'invalid'};

    if (teamSchedules.length > MAX_ONBOARDING_TEAMS) return {status: 'teamLimit'};

    if (new Set(teamSchedules.map((team) => teamKey(team.teamName))).size !== teamSchedules.length) return {status: 'ambiguous'};

    for (const team of teamSchedules) {
        const names = team.rows.map((row) => normalizeNurseNameForRequest(row.name));

        if (names.some((name) => !name)) return {status: 'invalid'};

        if (new Set(names).size !== names.length) return {status: 'ambiguous'};
    }

    const codes = new Set(teamSchedules.flatMap((team) => team.rows.flatMap((row) => Object.values(row.shifts))));
    const importedCodes = parsedWardData.importedCodes?.filter((code) => codes.has(code));
    const shiftTypes = parsedWardData.shiftTypes?.filter((type) => type.shortName && codes.has(type.shortName));

    if (initialize) {
        const next = withScheduleInputUpdate(
            draft,
            (source) => {
                const parsed = applyParsedWardData(
                    {...source, importWarnings: [...new Set(warnings)]},
                    {...parsedWardData, importedCodes, shiftTypes},
                    labels,
                );

                return applyUploadedScheduleTemplateDraft(parsed, {fileName, year, month, teamSchedules}, labels).draft;
            },
            {replace: true},
        );

        return {
            status: 'ready',
            draft: next,
            nurseIds: next.nurses.map((nurse) => nurse.id),
            activeTeamId: next.teams[0]?.id,
            hasUnidentifiedTeam: teamSchedules.some((team) => !team.teamName),
        };
    }

    if (appendTeamId && teamSchedules.length > 1) return {status: 'ambiguous'};

    let next = draft;

    const seen = new Set<string>();
    const addedTeams = new Set<string>();
    const nurseIds: string[] = [];

    for (const team of teamSchedules) {
        let teamId = appendTeamId ?? findTeam(next, team);

        if (!teamId && team.teamName && !appendTeamId) {
            const incomingNames = new Set(team.rows.map((row) => normalizeNurseNameForRequest(row.name)));
            const overlaps = next.nurses.some((nurse) => incomingNames.has(normalizeNurseNameForRequest(nurse.name)));
            const alreadyNamed = next.teams.some((existing) => teamKey(existing.name) === teamKey(team.teamName));

            if (overlaps || alreadyNamed || hasUnidentifiedTeam) return {status: 'ambiguous'};

            if (next.teams.length >= MAX_ONBOARDING_TEAMS) return {status: 'teamLimit'};

            const added = applyUploadedScheduleTemplateDraft(
                getScheduleInputDraft(next),
                {fileName, year, month, teamSchedules: [team]},
                labels,
            );
            const nurses = added.draft.nurses.map((nurse) => ({...nurse, initialShifts: []}));

            next = {...next, teams: [...next.teams, ...added.draft.teams], nurses: [...next.nurses, ...nurses]};
            teamId = added.activeTeamId ?? undefined;

            if (teamId) addedTeams.add(teamId);
        }

        if (!teamId || seen.has(teamId)) return {status: 'ambiguous'};

        seen.add(teamId);

        const input = {year, month, fileName, teamSchedules: [team], shiftTypes, importedCodes};
        const result = prepareOnboardingPhotoAppend(next, teamId, input, labels);

        if (result.status !== 'ready') return result;

        if (result.conflicts.length) {
            const usePhoto = await resolveConflict({teamId, input, conflicts: result.conflicts});

            if (usePhoto === null) return {status: 'cancelled'};

            next = usePhoto ? result.usePhoto : result.draft;
        } else {
            next = result.draft;
        }

        const nurseIdByName = new Map(
            next.nurses.filter((nurse) => nurse.teamId === teamId).map((nurse) => [normalizeNurseNameForRequest(nurse.name), nurse.id]),
        );

        for (const row of team.rows) {
            const nurseId = nurseIdByName.get(normalizeNurseNameForRequest(row.name));

            if (nurseId) nurseIds.push(nurseId);
        }
    }

    if (addedTeams.size) {
        const addedNurses = next.nurses.filter((nurse) => addedTeams.has(nurse.teamId));
        const updated = applyRosterAvailability({...getScheduleInputDraft(next), nurses: addedNurses});
        const byId = new Map(updated.nurses.map((nurse) => [nurse.id, nurse]));

        next = {...next, nurses: next.nurses.map((nurse) => byId.get(nurse.id) ?? nurse)};
    }

    if (!appendTeamId && draft.scheduleInputState?.replaceOnEntry && next.scheduleInputState) {
        next = {...next, scheduleInputState: {...next.scheduleInputState, replaceOnEntry: true}};
    }

    return {status: 'ready', draft: {...next, importWarnings: [...new Set([...(next.importWarnings ?? []), ...warnings])]}, nurseIds};
}
