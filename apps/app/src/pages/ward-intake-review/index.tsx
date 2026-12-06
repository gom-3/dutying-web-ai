import type {TCreateOnboardingWardDraftDTO, TOnboardingWardDraftResponse, TWardResponse} from '@dutying/api/ward';
import {useCallback, useEffect, useState} from 'react';
import {useParams} from 'react-router';
import useAuth from '@/features/auth';
import {clearWardIntakePath} from '@/features/auth/model/ward-intake-return';
import {useWorkspaceNavigation} from '@/features/commercial/hospital-entry';
import useRegister from '@/features/register';
import {OnboardingWardWizardPage} from '@/pages/onboarding-ward-create';
import type {TAssistedOnboarding, TIntakeReview} from '@/pages/onboarding-ward-create/model/intake';
import HeaderLogo from '@/pages/onboarding-ward-create/ui/header-logo';
import WizardButton from '@/pages/onboarding-ward-create/ui/wizard-button';
import api from '@/shared/api/client';
import ROUTE from '@/shared/constant/path';
import PageState from '@/shared/ui/PageState';
import SectionHeader from '@/shared/ui/SectionHeader';

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

function IntakeWizard({review, path}: {review: TIntakeReview; path: string}) {
    const {actions} = useRegister();
    const {
        state: {accountMe},
        actions: {applyAccountMe},
    } = useAuth();
    const getOnboardingWardDraft = useCallback(async () => {
        const response = await api.get<TOnboardingWardDraftResponse>(path + '/draft');
        return response.status === 204 ? null : response.data;
    }, [path]);
    const createOnboardingWardDraft = useCallback(
        async (input: TCreateOnboardingWardDraftDTO) => (await api.post<TWardResponse>(path + '/draft', input)).data,
        [path],
    );

    const assisted: TAssistedOnboarding = {
        review,
        downloadOriginal: async (file) => {
            const result = await api.get<Blob>(path + '/originals/' + encodeURIComponent(file.id), {responseType: 'blob'});
            return new File([result.data], file.name);
        },
        complete: async (ward, rules) => {
            const {data} = await api.post<TWardResponse>(path + '/draft/complete', {ward, ...rules});
            if (accountMe) applyAccountMe({...accountMe, wardId: data.wardId, status: 'LINKED'});
            return data;
        },
    };

    return (
        <OnboardingWardWizardPage assisted={assisted} assistedActions={{...actions, getOnboardingWardDraft, createOnboardingWardDraft}} />
    );
}

function ExistingWard({wardId}: {wardId: number}) {
    const select = useWorkspaceNavigation();
    const [error, setError] = useState('');
    const [opening, setOpening] = useState(false);
    return (
        <div className="min-h-full bg-main-bg">
            <HeaderLogo />
            <main className="mx-auto max-w-[480px] space-y-6 px-4 pt-10">
                <SectionHeader title="병동 설정을 저장했어요" />
                <WizardButton
                    disabled={opening}
                    onClick={async () => {
                        setOpening(true);
                        setError('');
                        try {
                            await select({type: 'WARD', ref: String(wardId)}, true, ROUTE.MAKE);
                        } catch (error) {
                            setError(errorMessage(error));
                            setOpening(false);
                        }
                    }}
                >
                    우리 병동 근무표 열기
                </WizardButton>
                {error && (
                    <p role="alert" className="text-sm text-red">
                        {error}
                    </p>
                )}
            </main>
        </div>
    );
}

export default function WardIntakeReviewPage() {
    const {id} = useParams();
    const [review, setReview] = useState<TIntakeReview | null>(null);
    const [error, setError] = useState('');
    const path = `/ward-intake/onboarding/${encodeURIComponent(id ?? '')}`;
    useEffect(() => {
        clearWardIntakePath();
        const controller = new AbortController();
        setReview(null);
        setError('');
        void api
            .get<TIntakeReview>(path, {signal: controller.signal})
            .then((response) => setReview(response.data))
            .catch((error) => {
                if (!controller.signal.aborted) setError(errorMessage(error));
            });
        return () => controller.abort();
    }, [path]);

    if (error) return <PageState tone="error" title="병동 설정을 열지 못했어요" description={error} />;
    if (!review) return <PageState tone="loading" title="병동 설정을 불러오는 중이에요" />;
    if (review.wardId) return <ExistingWard wardId={review.wardId} />;
    return <IntakeWizard key={path} review={review} path={path} />;
}
