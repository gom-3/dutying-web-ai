import {describe, expect, it} from 'vitest';
import {requiresSmallerArchivePhoto} from '../prepare-onboarding-photo';

describe('onboarding archive upload', () => {
    it.each([12 * 1024 * 1024, 50 * 1024 * 1024, 50 * 1024 * 1024 + 1, 71354476])('selects the upload for %i bytes', (size) => {
        const original = new File(['original'], 'roster.png');

        Object.defineProperty(original, 'size', {value: size});
        expect(requiresSmallerArchivePhoto(original)).toBe(size > 52428800);
    });
});
