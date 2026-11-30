import {fireEvent} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {render, screen, userEvent} from '@/shared/util/test-utils';
import CreateShiftModal from '../index';

describe('CreateShiftModal', () => {
    beforeEach(() => {
        const modalRoot = document.createElement('div');

        modalRoot.id = 'modal-root';
        document.body.appendChild(modalRoot);
    });

    afterEach(() => {
        document.querySelector('#modal-root')?.remove();
    });

    it('saves a Japanese abbreviation and fullwidth time after composition', async () => {
        const user = userEvent.setup();
        const onSubmit = vi.fn();

        render(<CreateShiftModal open shiftType={null} close={vi.fn()} onSubmit={onSubmit} onDelete={vi.fn()} />);

        const [name, shortName] = screen.getAllByRole('textbox');
        const [start, end] = screen.getAllByDisplayValue('00:00');

        fireEvent.change(name!, {target: {value: '夜勤'}});
        fireEvent.compositionStart(shortName!);
        fireEvent.change(shortName!, {target: {value: 'やきん'}});
        expect(shortName).toHaveValue('やきん');
        fireEvent.change(shortName!, {target: {value: '夜'}});
        fireEvent.compositionEnd(shortName!);
        fireEvent.change(start!, {target: {value: '２２：００'}});
        fireEvent.change(end!, {target: {value: '０７：００'}});
        await user.click(screen.getByRole('button', {name: '저장'}));

        expect(onSubmit).toHaveBeenCalledWith(
            expect.objectContaining({name: '夜勤', shortName: '夜', startTime: '22:00', endTime: '07:00'}),
        );
    });

    it('shows inline validation instead of alert when required fields are missing', async () => {
        const user = userEvent.setup();
        const onSubmit = vi.fn();

        render(<CreateShiftModal open shiftType={null} close={vi.fn()} onSubmit={onSubmit} onDelete={vi.fn()} />);

        await user.click(screen.getByRole('button', {name: '저장'}));

        expect(onSubmit).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('근무명을 입력해 주세요.');
    });

    it('clears work-time validation when switching to leave mode', async () => {
        const user = userEvent.setup();

        render(<CreateShiftModal open shiftType={null} close={vi.fn()} onSubmit={vi.fn()} onDelete={vi.fn()} />);

        const [nameInput, shortNameInput] = screen.getAllByRole('textbox');
        const [startTimeInput, endTimeInput] = screen.getAllByDisplayValue('00:00');

        await user.type(nameInput!, 'Day');
        await user.type(shortNameInput!, 'D');
        await user.clear(startTimeInput);
        await user.clear(endTimeInput);
        await user.click(screen.getByRole('button', {name: '저장'}));

        expect(screen.getByRole('alert')).toHaveTextContent('근무 시간을 입력해 주세요.');

        await user.click(screen.getByText('휴가'));

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it.each([
        {existing: ['D', 'D1'], input: 'D2'},
        {existing: ['D', 'D1'], input: 'D10'},
        {existing: ['日勤'], input: '日短'},
        {existing: ['日勤'], input: '日勤A'},
        {existing: ['早出'], input: '早出1'},
        {existing: ['ⓓ'], input: 'D'},
    ])('allows distinct full abbreviations with an existing prefix: $input', async ({existing, input}) => {
        const user = userEvent.setup();
        const onSubmit = vi.fn();

        render(
            <CreateShiftModal open shiftType={null} existingShortNames={existing} close={vi.fn()} onSubmit={onSubmit} onDelete={vi.fn()} />,
        );

        const [nameInput, shortNameInput] = screen.getAllByRole('textbox');

        fireEvent.change(nameInput!, {target: {value: '勤務'}});
        fireEvent.change(shortNameInput!, {target: {value: input}});
        await user.click(screen.getByRole('button', {name: '저장'}));

        expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({shortName: input}));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it.each(['d1', 'Ｄ１'])('rejects normalized duplicates of the full abbreviation: %s', async (input) => {
        const user = userEvent.setup();
        const onSubmit = vi.fn();

        render(
            <CreateShiftModal open shiftType={null} existingShortNames={['D1']} close={vi.fn()} onSubmit={onSubmit} onDelete={vi.fn()} />,
        );

        const [nameInput, shortNameInput] = screen.getAllByRole('textbox');

        fireEvent.change(nameInput!, {target: {value: '勤務'}});
        fireEvent.change(shortNameInput!, {target: {value: input}});
        await user.click(screen.getByRole('button', {name: '저장'}));

        expect(onSubmit).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('같은 약자가 이미 있어요.');
    });

    it('rejects a four-character abbreviation instead of submitting a truncated code', async () => {
        const user = userEvent.setup();
        const onSubmit = vi.fn();

        render(<CreateShiftModal open shiftType={null} close={vi.fn()} onSubmit={onSubmit} onDelete={vi.fn()} />);

        const [nameInput, shortNameInput] = screen.getAllByRole('textbox');

        fireEvent.change(nameInput!, {target: {value: '勤務'}});
        fireEvent.change(shortNameInput!, {target: {value: 'D100'}});
        await user.click(screen.getByRole('button', {name: '저장'}));

        expect(shortNameInput).toHaveValue('D100');
        expect(onSubmit).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('공백 없이 3글자까지 입력해 주세요.');
    });

    it('rejects an abbreviation that is already used', async () => {
        const user = userEvent.setup();
        const onSubmit = vi.fn();

        render(
            <CreateShiftModal open shiftType={null} existingShortNames={['N']} close={vi.fn()} onSubmit={onSubmit} onDelete={vi.fn()} />,
        );

        const [nameInput, shortNameInput] = screen.getAllByRole('textbox');

        await user.type(nameInput!, '데이');
        await user.type(shortNameInput!, 'N');
        await user.click(screen.getByRole('button', {name: '저장'}));

        expect(onSubmit).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('같은 약자가 이미 있어요.');
    });
});
