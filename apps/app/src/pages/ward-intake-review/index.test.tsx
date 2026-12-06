import {render, screen, waitFor} from '@testing-library/react';
import {MemoryRouter, Route, Routes} from 'react-router';
import {beforeEach, expect, it, vi} from 'vitest';
import type {TAssistedOnboarding} from '@/pages/onboarding-ward-create/model/intake';
import type {TOnboardingWardWizardActions} from '@/pages/onboarding-ward-create/model/use-onboarding-ward-wizard';
import WardIntakeReviewPage from './index';

const {get, post, wizard, select} = vi.hoisted(() => ({get: vi.fn(), post: vi.fn(), wizard: vi.fn(), select: vi.fn()}));
vi.mock('@/shared/api/client', () => ({default: {get, post}}));
vi.mock('@/features/auth', () => ({default: () => ({state: {}, actions: {applyAccountMe: vi.fn()}})}));
vi.mock('@/features/register', () => ({default: () => ({actions: {}})}));
vi.mock('@/features/commercial/hospital-entry', () => ({useWorkspaceNavigation: () => select}));
vi.mock('@/pages/onboarding-ward-create', () => ({
    OnboardingWardWizardPage: (props: {assisted: TAssistedOnboarding; assistedActions: TOnboardingWardWizardActions}) => {
        wizard(props);
        return <p>기존 온보딩</p>;
    },
}));

const id = '8f2fc277-2564-4247-8fcf-436d632b6bd8';
const path = `/ward-intake/onboarding/${id}`;
const original = {id: 'file-id', name: '병동 근무표.xlsx', month: '2026-10'};
const review = {name: '3병동', hospitalName: '햇살병원', nurses: [], minimums: {}, details: null, originals: [original], wardId: null};

function openReview() {
    return render(
        <MemoryRouter initialEntries={[`/onboarding/ward-intake/${id}`]}>
            <Routes>
                <Route path="/onboarding/ward-intake/:id" element={<WardIntakeReviewPage />} />
            </Routes>
        </MemoryRouter>,
    );
}

beforeEach(() => vi.resetAllMocks());

it('opens the existing wizard with the inquiry identity, its own draft and the original file', async () => {
    get.mockResolvedValueOnce({data: review});
    openReview();
    expect(await screen.findByText('기존 온보딩')).toBeTruthy();
    const {assisted, assistedActions} = wizard.mock.lastCall![0];
    expect(assisted.review.hospitalName).toBe('햇살병원');

    get.mockResolvedValueOnce({status: 204});
    await expect(assistedActions.getOnboardingWardDraft()).resolves.toBe(null);
    expect(get).toHaveBeenLastCalledWith(path + '/draft');

    const bytes = new Blob(['original']);
    get.mockResolvedValueOnce({data: bytes});
    const file = await assisted.downloadOriginal(original);
    expect(file.name).toBe(original.name);
    expect(file.size).toBe(bytes.size);
    expect(get).toHaveBeenLastCalledWith(path + '/originals/file-id', {responseType: 'blob'});
});

it('reopens an already completed ward', async () => {
    get.mockResolvedValue({data: {...review, wardId: 41}});
    openReview();
    (await screen.findByRole('button', {name: '우리 병동 근무표 열기'})).click();
    await waitFor(() => expect(select).toHaveBeenCalledWith({type: 'WARD', ref: '41'}, true, '/make'));
    expect(wizard).not.toHaveBeenCalled();
});
