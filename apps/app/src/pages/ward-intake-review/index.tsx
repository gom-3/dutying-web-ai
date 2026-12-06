import {Check, Plus, X} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import {useParams} from 'react-router';
import {clearWardIntakePath} from '@/features/auth/model/ward-intake-return';
import {useWorkspaceNavigation} from '@/features/commercial/hospital-entry';
import HeaderLogo from '@/pages/onboarding-ward-create/ui/header-logo';
import {HighlightedText} from '@/pages/onboarding-ward-create/ui/section-header';
import WizardButton from '@/pages/onboarding-ward-create/ui/wizard-button';
import api from '@/shared/api/client';
import ROUTE from '@/shared/constant/path';
import PageState from '@/shared/ui/PageState';
import {Input} from '@/shared/ui/primitives/input';
import SectionHeader from '@/shared/ui/SectionHeader';

const work = ['D', 'E', 'N'] as const;
type Work = (typeof work)[number];
type Code = Work | 'O';
const labels = {D: '데이', E: '이브닝', N: '나이트', O: '오프'};
const codes: Code[] = [...work, 'O'];
type Shift = {code: Code; name: string; start: string; end: string};
type PreparedShift = {code: Code; name: string; start: string | null; end: string | null};
type Nurse = {key: number; name: string; allowed: Work[]; worker: boolean};
type Review = {
    name: string;
    hospitalName?: string | null;
    nurses: {name: string; allowed: string[]}[];
    minimums: Record<Work, number>;
    note: string | null;
    details: {shifts: PreparedShift[]; maxConsecutiveWork: number | null; restAfterNight: number | null} | null;
    comparison: {comparedCells: number; fixedMatches: number; fixedCells: number} | null;
    wardId: number | null;
};

const field = 'min-w-0 font-apple text-[16px]';
const panel = 'rounded-[16px] bg-white px-4 py-5 sm:px-6 sm:py-6';
const label = 'grid min-w-0 gap-1.5 font-apple text-sm font-medium text-sub-2';
const sectionTitle = 'font-apple text-[20px] leading-snug font-semibold text-sub-1';
const description = 'mt-1 font-apple text-sm leading-6 break-keep text-gray-3';
const sections = [
    ['intake-shifts', '근무 유형'],
    ['intake-nurses', '간호사'],
    ['intake-rules', '근무표 규칙'],
] as const;

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

function ReviewForm({review, path}: {review: Review; path: string}) {
    const select = useWorkspaceNavigation();
    const [wardId, setWardId] = useState(review.wardId);
    const [name, setName] = useState(review.name);
    const [hospitalName, setHospitalName] = useState(review.hospitalName ?? '');
    const [shifts, setShifts] = useState<Shift[]>(() =>
        codes.map((code) => {
            const prepared = review.details?.shifts.find((item) => item.code === code);
            return {code, name: prepared?.name ?? labels[code], start: prepared?.start ?? '', end: prepared?.end ?? ''};
        }),
    );
    const [nurses, setNurses] = useState<Nurse[]>(
        review.nurses.map(({name, allowed}, key) => ({
            key,
            name,
            allowed: work.filter((code) => allowed.includes(code)),
            worker: work.some((code) => allowed.includes(code)),
        })),
    );
    const [nextKey, setNextKey] = useState(nurses.length);
    const [minimums, setMinimums] = useState<Partial<Record<Work, number>>>(review.minimums);
    const [maxConsecutiveWork, setMaxConsecutiveWork] = useState(String(review.details?.maxConsecutiveWork ?? ''));
    const [restAfterNight, setRestAfterNight] = useState(String(review.details?.restAfterNight ?? ''));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const openWard = async (id: number) => {
        try {
            setError('');
            await select({type: 'WARD', ref: String(id)}, true, ROUTE.MAKE);
        } catch (error) {
            setError(errorMessage(error));
        }
    };
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (busy) return;
        if (nurses.some((nurse) => nurse.worker && nurse.allowed.length === 0)) {
            setError('근무표에 배정하는 선생님마다 가능한 근무를 하나 이상 표시해 주세요.');
            return;
        }
        setError('');
        setBusy(true);
        try {
            const response = await api.post<{wardId: number}>(path, {
                hospitalName,
                name,
                shifts: shifts.map(({code, name, start, end}) => ({code, name, start: start || null, end: end || null})),
                nurses: nurses.map(({name, allowed, worker}) => ({name, allowed, worker})),
                minimums,
                maxConsecutiveWork: maxConsecutiveWork === '' ? null : Number(maxConsecutiveWork),
                restAfterNight: restAfterNight === '' ? null : Number(restAfterNight),
            });
            setWardId(response.data.wardId);
        } catch (error) {
            setError(errorMessage(error));
        } finally {
            setBusy(false);
        }
    };
    const editShift = (code: Code, property: 'name' | 'start' | 'end', value: string) =>
        setShifts((current) => current.map((item) => (item.code === code ? {...item, [property]: value} : item)));

    if (wardId) {
        return (
            <section className="mx-auto max-w-[480px] space-y-6">
                <SectionHeader
                    title="병동 설정을 저장했어요"
                    description="병동을 열면 근무표를 만들고 설정을 계속 수정할 수 있어요."
                    className="space-y-2"
                    descriptionClassName="text-base leading-6 whitespace-normal"
                />
                {error && (
                    <p role="alert" className="text-red">
                        {error}
                    </p>
                )}
                <WizardButton className="min-h-11 w-full sm:w-auto" onClick={() => void openWard(wardId)}>
                    우리 병동 근무표 열기
                </WizardButton>
            </section>
        );
    }

    return (
        <form className="space-y-5" onSubmit={submit}>
            <SectionHeader
                title={<HighlightedText text="우리 병동 설정 확인" highlights={['병동 설정']} />}
                description="듀팅이 먼저 채워뒀어요. 빈칸을 채우고 우리 병동과 다른 부분을 고쳐주세요."
                className="space-y-2.5"
                titleClassName="text-[clamp(26px,5.8vw,32px)] tracking-[-0.035em]"
                descriptionClassName="max-w-[600px] text-base leading-6 break-keep whitespace-normal"
            />
            <nav aria-label="설정 항목" className="flex flex-wrap gap-2">
                {sections.map(([id, title]) => (
                    <a
                        key={id}
                        href={`#${id}`}
                        className="flex min-h-11 items-center rounded-[12px] bg-white px-4 text-sm font-semibold text-main-1 transition-colors hover:bg-main-light focus-visible:outline-main-1"
                    >
                        {title}
                    </a>
                ))}
            </nav>
            <div className={panel}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className={label}>
                        병원 이름
                        <Input
                            variant="foundation"
                            fieldSize="lg"
                            className={field}
                            value={hospitalName}
                            maxLength={100}
                            required
                            onChange={(event) => setHospitalName(event.target.value)}
                        />
                    </label>
                    <label className={label}>
                        병동 이름
                        <Input
                            variant="foundation"
                            fieldSize="lg"
                            className={field}
                            value={name}
                            maxLength={50}
                            required
                            onChange={(event) => setName(event.target.value)}
                        />
                    </label>
                </div>
            </div>
            <section className={panel} aria-labelledby="intake-shifts">
                <h2 id="intake-shifts" className={sectionTitle}>
                    근무 유형
                </h2>
                <div
                    className="mt-4 hidden grid-cols-[minmax(120px,0.8fr)_minmax(0,1.2fr)] gap-4 pb-2 text-sm font-medium text-gray-3 sm:grid"
                    aria-hidden="true"
                >
                    <span>근무 이름</span>
                    <span>시작 시간 – 종료 시간</span>
                </div>
                <div className="mt-4 divide-y divide-gray-5 sm:mt-0">
                    {shifts.map((shift) => (
                        <fieldset
                            key={shift.code}
                            className="grid min-w-0 items-center gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(120px,0.8fr)_minmax(0,1.2fr)] sm:gap-4"
                        >
                            <legend className="sr-only">{labels[shift.code]}</legend>
                            <label className="min-w-0">
                                <span className="sr-only">근무 이름</span>
                                <Input
                                    variant="foundation"
                                    fieldSize="lg"
                                    className={field}
                                    value={shift.name}
                                    maxLength={12}
                                    required
                                    onChange={(event) => editShift(shift.code, 'name', event.target.value)}
                                />
                            </label>
                            {shift.code !== 'O' && (
                                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                                    {(['start', 'end'] as const).map((property) => (
                                        <div key={property} className="contents">
                                            {property === 'end' && (
                                                <span className="text-gray-3" aria-hidden="true">
                                                    –
                                                </span>
                                            )}
                                            <label className="min-w-0">
                                                <span className="sr-only">{property === 'start' ? '시작 시간' : '종료 시간'}</span>
                                                <Input
                                                    variant="foundation"
                                                    fieldSize="lg"
                                                    className={field}
                                                    type="time"
                                                    value={shift[property]}
                                                    required
                                                    onChange={(event) => editShift(shift.code, property, event.target.value)}
                                                />
                                            </label>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </fieldset>
                    ))}
                </div>
            </section>
            <section className={panel} aria-labelledby="intake-nurses">
                <h2 id="intake-nurses" className={sectionTitle}>
                    함께 근무할 선생님
                </h2>
                <p className={description}>명단을 확인하고 선생님마다 할 수 있는 근무에 표시해 주세요.</p>
                {nurses.map((nurse, index) => (
                    <fieldset key={nurse.key} className="mt-4 min-w-0 border-t border-gray-5 pt-3">
                        <legend className="sr-only">{nurse.name || `간호사 ${index + 1}`}</legend>
                        <div className="flex min-w-0 items-end gap-2">
                            <label className={`flex-1 ${label}`}>
                                <span className="sr-only">이름</span>
                                <Input
                                    variant="foundation"
                                    fieldSize="lg"
                                    className={field}
                                    value={nurse.name}
                                    placeholder="간호사 이름"
                                    required
                                    maxLength={30}
                                    onChange={(event) =>
                                        setNurses((current) =>
                                            current.map((row) => (row.key === nurse.key ? {...row, name: event.target.value} : row)),
                                        )
                                    }
                                />
                            </label>
                            <WizardButton
                                variant="secondary"
                                className="flex size-11 min-w-11 shrink-0 items-center justify-center px-0"
                                aria-label={`${nurse.name || '간호사'} 명단에서 빼기`}
                                disabled={nurses.length < 2}
                                onClick={() => setNurses((current) => current.filter((row) => row.key !== nurse.key))}
                            >
                                <X aria-hidden="true" size={18} />
                            </WizardButton>
                        </div>
                        <label className="flex min-h-11 w-fit items-center gap-2 text-sm font-medium text-sub-2">
                            <input
                                type="checkbox"
                                className="size-4 accent-main-1"
                                checked={nurse.worker}
                                onChange={(event) =>
                                    setNurses((current) =>
                                        current.map((row) => (row.key === nurse.key ? {...row, worker: event.target.checked} : row)),
                                    )
                                }
                            />
                            근무표에 배정
                        </label>
                        {nurse.worker && (
                            <div className="flex flex-wrap gap-2">
                                {work.map((code) => (
                                    <label
                                        key={code}
                                        className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[10px] border border-gray-5 px-3 text-sm font-medium text-gray-3 has-checked:border-main-1 has-checked:bg-main-light has-checked:text-main-1 has-focus-visible:outline-2 has-focus-visible:outline-main-1"
                                    >
                                        <input
                                            type="checkbox"
                                            className="sr-only"
                                            checked={nurse.allowed.includes(code)}
                                            onChange={(event) =>
                                                setNurses((current) =>
                                                    current.map((row) =>
                                                        row.key === nurse.key
                                                            ? {
                                                                  ...row,
                                                                  allowed: event.target.checked
                                                                      ? [...row.allowed, code]
                                                                      : row.allowed.filter((value) => value !== code),
                                                              }
                                                            : row,
                                                    ),
                                                )
                                            }
                                        />
                                        {nurse.allowed.includes(code) && <Check aria-hidden="true" size={14} />}
                                        {shifts.find((item) => item.code === code)?.name || labels[code]}
                                    </label>
                                ))}
                            </div>
                        )}
                    </fieldset>
                ))}
                <WizardButton
                    variant="secondary"
                    className="mt-4 min-h-11"
                    disabled={nurses.length >= 40}
                    onClick={() => {
                        setNurses((current) => [...current, {key: nextKey, name: '', allowed: [], worker: true}]);
                        setNextKey((current) => current + 1);
                    }}
                >
                    <Plus aria-hidden="true" size={16} />
                    선생님 추가
                </WizardButton>
            </section>
            <section className={panel} aria-labelledby="intake-rules">
                <h2 id="intake-rules" className={sectionTitle}>
                    근무표 짤 때 꼭 챙길 점
                </h2>
                <p className={description}>각 근무에 꼭 필요한 최소 인원을 적어주세요.</p>
                <div className="mt-4 grid grid-cols-3 gap-3">
                    {work.map((code) => (
                        <label key={code} className={label}>
                            {shifts.find((item) => item.code === code)?.name || labels[code]} (명)
                            <Input
                                variant="foundation"
                                fieldSize="lg"
                                className={field}
                                type="number"
                                min={0}
                                max={40}
                                required
                                value={minimums[code] ?? ''}
                                onChange={(event) =>
                                    setMinimums((current) => ({
                                        ...current,
                                        [code]: event.target.value === '' ? undefined : event.target.valueAsNumber,
                                    }))
                                }
                            />
                        </label>
                    ))}
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className={label}>
                        연속으로 근무할 수 있는 최대 일수
                        <Input
                            variant="foundation"
                            fieldSize="lg"
                            className={field}
                            type="number"
                            min={1}
                            max={31}
                            value={maxConsecutiveWork}
                            onChange={(event) => setMaxConsecutiveWork(event.target.value)}
                        />
                    </label>
                    <label className={label}>
                        나이트 근무가 끝난 뒤 최소 휴무 일수
                        <Input
                            variant="foundation"
                            fieldSize="lg"
                            className={field}
                            type="number"
                            min={2}
                            max={31}
                            placeholder="기본 2일"
                            value={restAfterNight}
                            onChange={(event) => setRestAfterNight(event.target.value)}
                        />
                    </label>
                </div>
                {review.note && (
                    <div className="mt-4 rounded-[12px] bg-main-light px-4 py-3 text-sm leading-6 text-sub-2">
                        <h3 className="font-semibold">담당자가 남긴 참고 메모</h3>
                        <p className="break-words whitespace-pre-wrap">{review.note}</p>
                        <p className="mt-2 text-sm text-sub-2">추가 조건은 병동을 연 뒤 ‘근무표 규칙’에서 설정해 주세요.</p>
                    </div>
                )}
            </section>
            {review.comparison && (
                <section className={panel}>
                    <h2 className={sectionTitle}>지난 근무표로 확인한 결과</h2>
                    <p>
                        {review.comparison.comparedCells}칸을 비교했고 확정 일정 {review.comparison.fixedMatches}/
                        {review.comparison.fixedCells}건을 지켰어요.
                    </p>
                    <p className="text-sm text-sub-2">듀팅이 처음 준비한 기준으로 만든 결과입니다. 지금 수정한 설정은 병동에 저장됩니다.</p>
                </section>
            )}
            {error && (
                <p role="alert" className="text-sub-1">
                    {error}
                </p>
            )}
            <div className="flex justify-end border-t border-gray-5 pt-5">
                <WizardButton type="submit" disabled={busy} className="min-h-11 w-full sm:w-auto">
                    {busy ? '저장하는 중' : '확인한 설정으로 병동 만들기'}
                </WizardButton>
            </div>
        </form>
    );
}

export default function WardIntakeReviewPage() {
    const {id} = useParams();
    const [review, setReview] = useState<Review | null>(null);
    const [error, setError] = useState('');
    const path = `/ward-intake/onboarding/${encodeURIComponent(id ?? '')}`;
    useEffect(() => {
        clearWardIntakePath();
        const controller = new AbortController();
        setReview(null);
        setError('');
        void api
            .get<Review>(path, {signal: controller.signal})
            .then((response) => setReview(response.data))
            .catch((error) => {
                if (!controller.signal.aborted) setError(errorMessage(error));
            });
        return () => controller.abort();
    }, [path]);

    return (
        <div className="h-full overflow-y-auto bg-main-bg font-apple text-sub-1">
            <HeaderLogo />
            <main className="mx-auto w-full max-w-[808px] px-4 pt-8 pb-20 sm:px-6 sm:pt-10">
                {error ? (
                    <PageState tone="error" title="병동 설정을 열지 못했어요" description={error} />
                ) : review ? (
                    <ReviewForm key={path} review={review} path={path} />
                ) : (
                    <PageState tone="loading" title="병동 설정을 불러오는 중이에요" />
                )}
            </main>
        </div>
    );
}
