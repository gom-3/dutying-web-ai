import {useState} from 'react';
import {Input} from '@/shared/ui/primitives/input';
import type {TOnboardingWardDraft} from '../model/draft';
import {getAssistedWorkTypes, readAssistedMinimum, type TAssistedRules, type TIntakeOriginal} from '../model/intake';
import WizardButton from './wizard-button';

export function IntakeOriginalFiles({
    files,
    disabled,
    onImport,
}: {
    files: TIntakeOriginal[];
    disabled: boolean;
    onImport: (file: TIntakeOriginal, month: string) => Promise<void>;
}) {
    const [months, setMonths] = useState<Record<string, string>>({});
    const [pending, setPending] = useState<string>();
    const [error, setError] = useState('');
    return (
        <section className="mb-5 rounded-2xl bg-white p-4 font-apple sm:p-5" aria-label="제출한 근무표">
            <h2 className="text-base font-semibold text-sub-1">제출한 근무표</h2>
            <ul className="mt-2 divide-y divide-gray-5">
                {files.map((file) => {
                    const month = months[file.id] ?? file.month ?? '';
                    const photo = /\.(png|jpe?g)$/i.test(file.name);
                    return (
                        <li key={file.id} className="flex flex-wrap items-center gap-2 py-2">
                            <p className="min-w-full flex-1 text-sm break-all text-sub-2 sm:min-w-40">{file.name}</p>
                            {file.month ? (
                                <span className="text-sm text-sub-2">{file.month}</span>
                            ) : photo ? (
                                <Input
                                    type="month"
                                    aria-label={`${file.name} 근무표 연월`}
                                    value={month}
                                    onChange={(event) => setMonths({...months, [file.id]: event.target.value})}
                                    className="w-auto"
                                />
                            ) : null}
                            <WizardButton
                                variant="secondary"
                                className="min-h-11 shrink-0"
                                disabled={disabled || !!pending || (photo && !month)}
                                onClick={async () => {
                                    setPending(file.id);
                                    setError('');
                                    try {
                                        await onImport(file, month);
                                    } catch {
                                        setError('파일을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
                                    } finally {
                                        setPending(undefined);
                                    }
                                }}
                            >
                                {pending === file.id ? '불러오는 중…' : '가져오기'}
                            </WizardButton>
                        </li>
                    );
                })}
            </ul>
            {error && (
                <p role="alert" className="mt-2 text-sm text-red">
                    {error}
                </p>
            )}
        </section>
    );
}

export function IntakeRuleFields({
    draft,
    onChange,
    note,
}: {
    draft: TOnboardingWardDraft;
    onChange: (update: (rules: TAssistedRules) => TAssistedRules) => void;
    note: string | null;
}) {
    if (!draft.assistedRules) return null;
    const {maxConsecutiveWork, restAfterNight} = draft.assistedRules;
    const number = (value: string, min: number, max: number) => (value === '' ? null : Math.max(min, Math.min(max, Number(value))));
    return (
        <section className="mt-6 rounded-2xl bg-white p-4 font-apple sm:p-5" aria-label="근무표 규칙">
            <h2 className="text-base font-semibold text-sub-1">근무표 규칙</h2>
            <p className="mt-1 text-sm text-gray-3">{draft.teams[0]?.name}에 적용할 기준을 확인해 주세요.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {getAssistedWorkTypes(draft).map((shift) => (
                    <label key={shift.id} className="grid gap-1 text-sm text-sub-2">
                        {shift.name} ({shift.shortName}) 최소 인원
                        <Input
                            variant="foundation"
                            fieldSize="lg"
                            type="number"
                            min={0}
                            max={40}
                            value={readAssistedMinimum(draft, shift)}
                            onChange={(event) => {
                                const count = number(event.target.value, 0, 40) ?? 0;
                                onChange((rules) => ({...rules, minimumsByShiftId: {...rules.minimumsByShiftId, [shift.id]: count}}));
                            }}
                        />
                    </label>
                ))}
                <label className="grid gap-1 text-sm text-sub-2">
                    최대 연속근무 일수
                    <Input
                        variant="foundation"
                        fieldSize="lg"
                        type="number"
                        min={1}
                        max={31}
                        value={maxConsecutiveWork ?? ''}
                        onChange={(event) => {
                            const count = number(event.target.value, 1, 31);
                            onChange((rules) => ({...rules, maxConsecutiveWork: count}));
                        }}
                    />
                </label>
                <label className="grid gap-1 text-sm text-sub-2">
                    나이트 후 최소 휴무 일수
                    <Input
                        variant="foundation"
                        fieldSize="lg"
                        type="number"
                        min={2}
                        max={31}
                        placeholder="기본 2일"
                        value={restAfterNight ?? ''}
                        onChange={(event) => {
                            const count = number(event.target.value, 2, 31);
                            onChange((rules) => ({...rules, restAfterNight: count}));
                        }}
                    />
                </label>
            </div>
            {note && <p className="mt-3 text-sm break-words whitespace-pre-wrap text-sub-2">{note}</p>}
        </section>
    );
}
