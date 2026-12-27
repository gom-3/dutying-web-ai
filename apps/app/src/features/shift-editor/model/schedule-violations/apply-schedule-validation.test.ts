import {expect, it, vi} from 'vitest';
import {fetchAndApplyScheduleValidation} from './apply-schedule-validation';
import {refreshScheduleViolations, type TRefreshScheduleViolationsParams} from './refresh-schedule-violations';

vi.mock('../store', () => ({useShiftEditorStore: {getState: () => ({draftRevision: 2})}}));
vi.mock('./refresh-schedule-violations', () => ({refreshScheduleViolations: vi.fn()}));

it.each([true, false])('ignores cancelled validation with a late response (success=%s)', async (success) => {
    const controller = new AbortController();
    const params = {signal: controller.signal, draftRevision: 2} as TRefreshScheduleViolationsParams;
    const apply = vi.fn();
    const clear = vi.fn();

    vi.mocked(refreshScheduleViolations).mockResolvedValueOnce(
        success ? ({draftRevision: 2} as Awaited<ReturnType<typeof refreshScheduleViolations>>) : null,
    );

    const pending = fetchAndApplyScheduleValidation(params, apply, clear);

    controller.abort();
    expect(await pending).toBe(false);
    expect(apply).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
});

it('still clears unavailable validation for the current revision', async () => {
    const clear = vi.fn();

    vi.mocked(refreshScheduleViolations).mockResolvedValueOnce(null);
    await fetchAndApplyScheduleValidation({draftRevision: 2} as TRefreshScheduleViolationsParams, vi.fn(), clear);
    expect(clear).toHaveBeenCalledOnce();
});
