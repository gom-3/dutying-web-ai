import {describe, expect, it} from 'vitest';
import {canConfigureTimeWindowBackups, getTimeWindowBackupIssue, getTimeWindowNurseIds} from '../time-window-backups';

const nurse = (nurseId: number) => ({type: 'NURSE', nurseId});
const valid = () => ({operator: {type: 'MIN'}, count: 1, nurseIds: [nurse(1), nurse(2), nurse(3)], backupNurseIds: [nurse(2)]});

describe('time-window backup policy', () => {
    it('allows a proper backup subset in a minimum-one rule', () => {
        expect(canConfigureTimeWindowBackups(valid())).toBe(true);
        expect(getTimeWindowBackupIssue(valid())).toBeNull();
    });

    it.each([
        {operator: {type: 'MIN'}, count: 5},
        {operator: {type: 'MAX'}, count: 1},
        {operator: {type: 'EXACT'}, count: 1},
        {operator: 'MAX', count: 5},
        {operator: undefined, count: 1},
        {operator: 'MIN', count: true},
    ])('blocks unsupported operator/count combinations without weakening staffing: %j', (change) => {
        const params = {...valid(), ...change};
        const before = JSON.stringify(params);

        expect(canConfigureTimeWindowBackups(params)).toBe(false);
        expect(getTimeWindowBackupIssue(params)).toBe('backupRequiresMinOne');
        expect(JSON.stringify(params)).toBe(before);
    });

    it.each([undefined, null, []])('keeps ordinary staffing rules valid when backup selection is absent: %j', (backupNurseIds) => {
        expect(getTimeWindowBackupIssue({...valid(), count: 5, backupNurseIds})).toBeNull();
    });

    it('requires explicit candidates before configuring backups', () => {
        expect(canConfigureTimeWindowBackups({operator: 'MIN', count: 1})).toBe(false);
        expect(canConfigureTimeWindowBackups({...valid(), nurseIds: [nurse(1)]})).toBe(false);
        expect(getTimeWindowBackupIssue({...valid(), nurseIds: []})).toBe('backupMustBeCandidate');
    });

    it('prevents every candidate from becoming backup', () => {
        expect(getTimeWindowBackupIssue({...valid(), backupNurseIds: [nurse(3), nurse(1), nurse(2)]})).toBe('backupNeedsPrimary');
    });

    it('prevents backups outside the candidate pool', () => {
        expect(getTimeWindowBackupIssue({...valid(), backupNurseIds: [nurse(4)]})).toBe('backupMustBeCandidate');
    });

    it('blocks removing the final primary or a selected backup from the candidate pool', () => {
        expect(getTimeWindowBackupIssue({...valid(), nurseIds: [nurse(2)]})).toBe('backupNeedsPrimary');
        expect(getTimeWindowBackupIssue({...valid(), nurseIds: [nurse(1), nurse(3)]})).toBe('backupMustBeCandidate');
    });

    it('compares legacy numeric references with structured references', () => {
        const params = {operator: ' min ', count: '1', nurseIds: [1, '2', nurse(3)], backupNurseIds: [{nurseId: '2'}]};

        expect(canConfigureTimeWindowBackups(params)).toBe(true);
        expect(getTimeWindowBackupIssue(params)).toBeNull();
        expect([...getTimeWindowNurseIds(params.nurseIds)]).toEqual([1, 2, 3]);
    });

    it.each([
        {backupNurseIds: [nurse(2), nurse(2)]},
        {nurseIds: [nurse(1), nurse(1), nurse(2)]},
        {backupNurseIds: [nurse(2), {nurseId: 'invalid'}]},
        {backupNurseIds: {nurseId: 2}},
        {nurseIds: [nurse(1), nurse(2), null]},
    ])('rejects malformed or duplicate selections rather than silently removing them: %j', (change) => {
        expect(getTimeWindowBackupIssue({...valid(), ...change})).toBe('backupMustBeCandidate');
    });

    it('reads only safe positive integer IDs and returns an independent set', () => {
        const values = [1, '2', {nurseId: 3}, 0, -1, 1.5, true, null, {}, '1e3', 'x', Number.MAX_SAFE_INTEGER + 1, nurse(1)];
        const ids = getTimeWindowNurseIds(values);

        expect([...ids]).toEqual([1, 2, 3]);
        ids.add(99);
        expect(getTimeWindowNurseIds(values).has(99)).toBe(false);
        expect(getTimeWindowNurseIds(undefined).size).toBe(0);
    });

    it('accepts frozen rule data without mutating arrays or references', () => {
        const params = Object.freeze({
            operator: Object.freeze({type: 'MIN'}),
            count: 1,
            nurseIds: Object.freeze([Object.freeze(nurse(1)), Object.freeze(nurse(2))]),
            backupNurseIds: Object.freeze([Object.freeze(nurse(2))]),
        });

        expect(canConfigureTimeWindowBackups(params)).toBe(true);
        expect(getTimeWindowBackupIssue(params)).toBeNull();
    });
});
