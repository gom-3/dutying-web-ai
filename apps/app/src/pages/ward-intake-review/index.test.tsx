import {fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {MemoryRouter, Route, Routes} from 'react-router';
import {beforeEach, expect, it, vi} from 'vitest';
import WardIntakeReviewPage from './index';

const {get, post, select} = vi.hoisted(() => ({get: vi.fn(), post: vi.fn(), select: vi.fn()}));
vi.mock('@/shared/api/client', () => ({default: {get, post}}));
vi.mock('@/features/commercial/hospital-entry', () => ({useWorkspaceNavigation: () => select}));

const id = '8f2fc277-2564-4247-8fcf-436d632b6bd8';
const review = {
    name: '햇살병동',
    hospitalName: '햇살병원',
    nurses: [{name: '김민정', allowed: ['D', 'O']}],
    minimums: {D: 1, E: 0, N: 0},
    note: '인수인계 확인',
    details: null,
    comparison: null,
    wardId: null,
};

function openReview() {
    return render(
        <MemoryRouter initialEntries={[`/onboarding/ward-intake/${id}`]}>
            <Routes>
                <Route path="/onboarding/ward-intake/:id" element={<WardIntakeReviewPage />} />
            </Routes>
        </MemoryRouter>,
    );
}

beforeEach(() => {
    vi.resetAllMocks();
});

it('shows the prepared setup and saves edited settings before opening the new ward', async () => {
    get.mockResolvedValue({data: review});
    post.mockResolvedValue({data: {wardId: 41}});
    openReview();

    expect(await screen.findByRole('heading', {name: '우리 병동 설정 확인'})).toBeTruthy();
    expect(screen.getByText('인수인계 확인')).toBeTruthy();
    expect(screen.getByLabelText('병원 이름')).toHaveValue('햇살병원');
    fireEvent.change(screen.getByLabelText('병원 이름'), {target: {value: '새봄병원'}});
    const day = within(screen.getByRole('group', {name: '데이'}));
    fireEvent.change(day.getByLabelText('근무 이름'), {target: {value: '주간'}});
    for (const [name, start, end] of [
        ['데이', '07:00', '15:00'],
        ['이브닝', '15:00', '23:00'],
        ['나이트', '23:00', '07:00'],
    ]) {
        const shift = within(screen.getByRole('group', {name}));
        fireEvent.change(shift.getByLabelText('시작 시간'), {target: {value: start}});
        fireEvent.change(shift.getByLabelText('종료 시간'), {target: {value: end}});
    }
    fireEvent.click(within(screen.getByRole('group', {name: '김민정'})).getByLabelText('이브닝'));
    fireEvent.change(screen.getByLabelText('연속으로 근무할 수 있는 최대 일수'), {target: {value: '4'}});
    fireEvent.click(screen.getByRole('button', {name: '확인한 설정으로 병동 만들기'}));

    expect(await screen.findByRole('heading', {name: '병동 설정을 저장했어요'})).toBeTruthy();
    expect(post).toHaveBeenCalledWith(
        `/ward-intake/onboarding/${id}`,
        expect.objectContaining({
            hospitalName: '새봄병원',
            nurses: [{name: '김민정', allowed: ['D', 'E'], worker: true}],
            maxConsecutiveWork: 4,
        }),
    );
    fireEvent.click(screen.getByRole('button', {name: '우리 병동 근무표 열기'}));
    await waitFor(() => expect(select).toHaveBeenCalledWith({type: 'WARD', ref: '41'}, true, '/make'));
});

it('reopens a ward that already belongs to the inquiry', async () => {
    get.mockResolvedValue({data: {...review, wardId: 41}});
    openReview();
    expect(await screen.findByRole('button', {name: '우리 병동 근무표 열기'})).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
});
