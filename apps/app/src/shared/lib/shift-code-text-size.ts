/** Fit three-character codes inside their badge, including full-width Japanese glyphs. */
export function getShiftCodeTextSize(code: string): string | undefined {
    const characters = Array.from(code);

    if (characters.length !== 3) return undefined;

    const widthUnits = characters.reduce(
        (width, character) => width + (/^[!-~]$/.test(character) && !/[MW@#%&]/.test(character) ? 0.65 : 1),
        0,
    );

    return `min(1em, ${Math.floor(90 / widthUnits)}cqw)`;
}
