import {useEffect, useState, type FormEvent} from 'react';
import {useParams} from 'react-router';
import {clearWardIntakePath} from '@/features/auth/model/ward-intake-return';
import {useWorkspaceNavigation} from '@/features/commercial/hospital-entry';
import api from '@/shared/api/client';
import ROUTE from '@/shared/constant/path';
import Button from '@/shared/ui/form-controls/Button';
import PageState from '@/shared/ui/PageState';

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
    nurses: {name: string; allowed: string[]}[];
    minimums: Record<Work, number>;
    note: string | null;
    details: {shifts: PreparedShift[]; maxConsecutiveWork: number | null; restAfterNight: number | null} | null;
    comparison: {comparedCells: number; fixedMatches: number; fixedCells: number} | null;
    wardId: number | null;
};

const field = 'min-h-11 min-w-0 rounded-lg border border-gray-5 bg-white px-3 py-2 text-sub-1';
const panel = 'space-y-4 rounded-xl border border-gray-5 bg-white p-4 sm:p-6';

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

function ReviewForm({review, path}: {review: Review; path: string}) {
    const select = useWorkspaceNavigation();
    const [wardId, setWardId] = useState(review.wardId);
    const [name, setName] = useState(review.name);
    const [hospitalName, setHospitalName] = useState('');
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
            <section className={panel}>
                <h1 className="text-2xl font-bold">병동 설정을 저장했어요</h1>
                <p>병동을 열고 근무표를 만들 수 있어요. 설정은 병동에서도 계속 수정할 수 있습니다.</p>
                {error && <p role="alert">{error}</p>}
                <Button type="button" variant="default" size="md" onClick={() => void openWard(wardId)}>
                    우리 병동 근무표 열기
                </Button>
            </section>
        );
    }

    return (
        <form className="space-y-5" onSubmit={submit}>
            <header>
                <h1 className="text-2xl font-bold sm:text-3xl">우리 병동 설정 확인</h1>
                <p className="mt-2 text-sub-2">보내주신 표를 보고 먼저 채워뒀어요. 빠진 내용을 채우고 다른 부분을 고쳐주세요.</p>
            </header>
            <div className={panel}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1">
                        병원 이름
                        <input
                            className={field}
                            value={hospitalName}
                            maxLength={100}
                            required
                            onChange={(event) => setHospitalName(event.target.value)}
                        />
                    </label>
                    <label className="grid gap-1">
                        병동 이름
                        <input className={field} value={name} maxLength={50} required onChange={(event) => setName(event.target.value)} />
                    </label>
                </div>
            </div>
            <section className={panel} aria-labelledby="intake-shifts">
                <h2 id="intake-shifts" className="text-lg font-bold">
                    우리 병동의 근무 종류
                </h2>
                <p className="text-sub-2">근무 이름과 실제 시작·종료 시간을 확인해 주세요.</p>
                {shifts.map((shift) => (
                    <fieldset key={shift.code} className="grid grid-cols-2 gap-3 border-t border-gray-5 pt-3 sm:grid-cols-3">
                        <legend className="px-1 font-semibold">{labels[shift.code]}</legend>
                        <label className="col-span-2 grid gap-1 sm:col-span-1">
                            근무 이름
                            <input
                                className={field}
                                value={shift.name}
                                maxLength={12}
                                required
                                onChange={(event) => editShift(shift.code, 'name', event.target.value)}
                            />
                        </label>
                        {shift.code !== 'O' &&
                            (['start', 'end'] as const).map((property) => (
                                <label key={property} className="grid gap-1">
                                    {property === 'start' ? '시작 시간' : '종료 시간'}
                                    <input
                                        className={field}
                                        type="time"
                                        value={shift[property]}
                                        required
                                        onChange={(event) => editShift(shift.code, property, event.target.value)}
                                    />
                                </label>
                            ))}
                    </fieldset>
                ))}
            </section>
            <section className={panel} aria-labelledby="intake-nurses">
                <h2 id="intake-nurses" className="text-lg font-bold">
                    함께 근무할 선생님
                </h2>
                <p className="text-sub-2">명단을 확인하고 선생님마다 할 수 있는 근무에 표시해 주세요.</p>
                {nurses.map((nurse, index) => (
                    <fieldset key={nurse.key} className="space-y-2 border-t border-gray-5 pt-2">
                        <legend className="px-1 text-sm font-semibold">{nurse.name || `간호사 ${index + 1}`}</legend>
                        <div className="flex flex-wrap items-end gap-2">
                            <label className="grid min-w-0 flex-1 gap-1">
                                이름
                                <input
                                    className={field}
                                    value={nurse.name}
                                    required
                                    maxLength={30}
                                    onChange={(event) =>
                                        setNurses((current) =>
                                            current.map((row) => (row.key === nurse.key ? {...row, name: event.target.value} : row)),
                                        )
                                    }
                                />
                            </label>
                            <Button
                                type="button"
                                variant="outline"
                                size="md"
                                disabled={nurses.length < 2}
                                onClick={() => setNurses((current) => current.filter((row) => row.key !== nurse.key))}
                            >
                                명단에서 빼기
                            </Button>
                        </div>
                        <label className="flex min-h-11 items-center gap-2">
                            <input
                                type="checkbox"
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
                                    <label key={code} className="flex min-h-11 items-center gap-2 rounded-lg border border-gray-5 px-3">
                                        <input
                                            type="checkbox"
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
                                        {shifts.find((item) => item.code === code)?.name || labels[code]}
                                    </label>
                                ))}
                            </div>
                        )}
                    </fieldset>
                ))}
                <Button
                    type="button"
                    variant="outline"
                    size="md"
                    disabled={nurses.length >= 40}
                    onClick={() => {
                        setNurses((current) => [...current, {key: nextKey, name: '', allowed: [], worker: true}]);
                        setNextKey((current) => current + 1);
                    }}
                >
                    선생님 추가
                </Button>
            </section>
            <section className={panel} aria-labelledby="intake-rules">
                <h2 id="intake-rules" className="text-lg font-bold">
                    근무표 짤 때 꼭 챙길 점
                </h2>
                <p className="text-sub-2">각 근무에 꼭 필요한 최소 인원을 적어주세요.</p>
                <div className="grid grid-cols-3 gap-3">
                    {work.map((code) => (
                        <label key={code} className="grid min-w-0 gap-1">
                            {shifts.find((item) => item.code === code)?.name || labels[code]} (명)
                            <input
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
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1">
                        연속으로 근무할 수 있는 최대 일수
                        <input
                            className={field}
                            type="number"
                            min={1}
                            max={31}
                            value={maxConsecutiveWork}
                            onChange={(event) => setMaxConsecutiveWork(event.target.value)}
                        />
                    </label>
                    <label className="grid gap-1">
                        나이트 근무가 끝난 뒤 최소 휴무 일수
                        <input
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
                    <div className="rounded-lg bg-gray-7 p-3">
                        <h3 className="font-semibold">담당자가 남긴 참고 메모</h3>
                        <p className="break-words whitespace-pre-wrap">{review.note}</p>
                        <p className="mt-2 text-sm text-sub-2">추가 조건은 병동을 연 뒤 ‘근무표 규칙’에서 설정해 주세요.</p>
                    </div>
                )}
            </section>
            {review.comparison && (
                <section className={panel}>
                    <h2 className="text-lg font-bold">지난 근무표로 확인한 결과</h2>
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
            <Button type="submit" variant="default" size="md" disabled={busy} className="w-full sm:w-auto">
                {busy ? '저장하는 중' : '확인한 설정으로 병동 만들기'}
            </Button>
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
        <main className="h-full overflow-y-auto bg-main-bg px-4 py-8 text-sub-1">
            <div className="mx-auto max-w-3xl">
                {error ? (
                    <PageState tone="error" title="병동 설정을 열지 못했어요" description={error} />
                ) : review ? (
                    <ReviewForm key={path} review={review} path={path} />
                ) : (
                    <PageState tone="loading" title="병동 설정을 불러오는 중이에요" />
                )}
            </div>
        </main>
    );
}
