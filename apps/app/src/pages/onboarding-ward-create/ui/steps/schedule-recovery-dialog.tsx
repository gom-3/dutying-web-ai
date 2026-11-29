import * as Dialog from '@radix-ui/react-dialog';
import {useRef, useState} from 'react';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';
import {Button} from '@/shared/ui/primitives/button';

type TConflict = {name: string; day: number; existing: string; incoming: string};
type TRecovery =
    | {kind: 'reset'; team: string; month: string; onClear: () => Promise<boolean>}
    | {kind: 'code'; code: string; onReplace: (value: string) => void}
    | {kind: 'conflicts'; conflicts: readonly TConflict[]; formatDay: (day: number) => string; onResolve: (usePhoto: boolean) => void};

export const recoveryActionClass =
    'min-h-11 h-auto cursor-pointer rounded-lg px-3 py-2 font-apple text-sm font-semibold leading-5 whitespace-normal focus-visible:font-bold focus-visible:underline focus-visible:ring-0';

function ScheduleRecoveryDialog({recovery, onClose, busy = false}: {recovery: TRecovery; onClose: () => void; busy?: boolean}) {
    const {t} = useTypedTranslation();
    const [newCode, setNewCode] = useState('');
    const [clearFailed, setClearFailed] = useState(false);
    const cancelRef = useRef<HTMLButtonElement>(null);
    const originalFocus = useRef(document.activeElement);
    const cancel = t('shared.confirmActionDialog.cancel');
    const nextCode = newCode.trim();
    const shouldReplace = recovery.kind === 'code' && nextCode && nextCode !== recovery.code;

    return (
        <Dialog.Root open onOpenChange={(open) => !open && !busy && onClose()}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-[1100] bg-[#171324]/45" />
                <Dialog.Content
                    aria-busy={busy}
                    {...(recovery.kind !== 'reset' ? {'aria-describedby': undefined} : {})}
                    className="fixed top-1/2 left-1/2 z-[1101] max-h-[90dvh] w-[calc(100%-32px)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-5 font-apple [overflow-wrap:anywhere] sm:p-6"
                    onOpenAutoFocus={(event) => {
                        if (recovery.kind === 'code') return;

                        event.preventDefault();
                        cancelRef.current?.focus();
                    }}
                    onCloseAutoFocus={(event) => {
                        event.preventDefault();

                        if (originalFocus.current instanceof HTMLElement && originalFocus.current.isConnected) {
                            originalFocus.current.focus({preventScroll: true});
                        }
                    }}
                >
                    <Dialog.Title className="text-xl leading-7 font-bold text-sub-1">
                        {recovery.kind === 'reset'
                            ? t('page.onboardingWardCreate.scheduleEntry.resetImportTitle')
                            : recovery.kind === 'code'
                              ? t('page.onboardingWardCreate.scheduleEntry.codeTitle', {code: recovery.code})
                              : t('page.onboardingWardCreate.scheduleEntry.conflictsTitle')}
                    </Dialog.Title>
                    {recovery.kind === 'reset' && (
                        <>
                            <Dialog.Description className="mt-2 text-sm leading-6 text-sub-2">
                                {t('page.onboardingWardCreate.scheduleEntry.resetImportDescription', {
                                    month: recovery.month,
                                    team: recovery.team,
                                })}
                            </Dialog.Description>
                            {clearFailed && (
                                <p className="mt-2 text-sm text-[#9e2044]" role="alert">
                                    {t('page.onboardingWardCreate.toast.saveScheduleError')}
                                </p>
                            )}
                            <div className="mt-5 flex flex-wrap justify-end gap-2">
                                <Dialog.Close asChild>
                                    <Button ref={cancelRef} variant="soft" className={recoveryActionClass} disabled={busy}>
                                        {cancel}
                                    </Button>
                                </Dialog.Close>
                                <Button
                                    variant="ghost"
                                    className={`${recoveryActionClass} bg-[#fff0f3] text-[#9e2044] hover:bg-[#fce0e8] hover:text-[#831536] focus-visible:bg-[#fce0e8]`}
                                    disabled={busy}
                                    onClick={() => {
                                        setClearFailed(false);
                                        void recovery.onClear().then((cleared) => {
                                            if (!cleared) setClearFailed(true);
                                        });
                                    }}
                                >
                                    {t(
                                        busy
                                            ? 'page.onboardingWardCreate.action.saving'
                                            : 'page.onboardingWardCreate.scheduleEntry.resetImportConfirm',
                                    )}
                                </Button>
                            </div>
                        </>
                    )}
                    {recovery.kind === 'code' && (
                        <form
                            className="mt-4 space-y-4"
                            onSubmit={(event) => {
                                event.preventDefault();

                                if (shouldReplace) recovery.onReplace(nextCode);
                            }}
                        >
                            <label className="block">
                                <span className="sr-only">{t('page.onboardingWardCreate.scheduleEntry.codePlaceholder')}</span>
                                <input
                                    value={newCode}
                                    maxLength={5}
                                    onChange={(event) => setNewCode(event.target.value)}
                                    placeholder={t('page.onboardingWardCreate.scheduleEntry.codePlaceholder')}
                                    className="min-h-11 w-full rounded-lg bg-gray-6 px-3 py-2 text-sub-1 focus-visible:bg-main-light focus-visible:font-semibold focus-visible:outline-none"
                                />
                            </label>
                            <div className="flex flex-wrap gap-2">
                                <Dialog.Close asChild>
                                    <Button variant="soft" className={recoveryActionClass}>
                                        {cancel}
                                    </Button>
                                </Dialog.Close>
                                <Button type="button" variant="soft" className={recoveryActionClass} onClick={() => recovery.onReplace('')}>
                                    {t('page.onboardingWardCreate.scheduleEntry.clearCode')}
                                </Button>
                                <Button
                                    type="submit"
                                    variant="brand"
                                    className={`${recoveryActionClass} ml-auto focus-visible:bg-main-1-hover`}
                                    disabled={!shouldReplace}
                                >
                                    {t('page.onboardingWardCreate.scheduleEntry.confirmReplaceCode')}
                                </Button>
                            </div>
                        </form>
                    )}
                    {recovery.kind === 'conflicts' && (
                        <>
                            <ul className="mt-4 max-h-[36dvh] space-y-1.5 overflow-y-auto">
                                {recovery.conflicts.map(({name, day, existing, incoming}, index) => (
                                    <li
                                        key={index}
                                        className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg bg-gray-6 px-3 py-2 text-sm text-sub-1"
                                    >
                                        <span className="min-w-0 font-semibold">
                                            <bdi>{name}</bdi> · {recovery.formatDay(day)}
                                        </span>
                                        <span>
                                            <bdi>{existing}</bdi> <span aria-hidden="true">→</span> <bdi>{incoming}</bdi>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                            <div className="mt-5 flex flex-wrap gap-2">
                                <Dialog.Close asChild>
                                    <Button ref={cancelRef} variant="ghost" className={recoveryActionClass}>
                                        {cancel}
                                    </Button>
                                </Dialog.Close>
                                <Button variant="soft" className={recoveryActionClass} onClick={() => recovery.onResolve(true)}>
                                    {t('page.onboardingWardCreate.scheduleEntry.usePhoto')}
                                </Button>
                                <Button
                                    variant="brand"
                                    className={`${recoveryActionClass} ml-auto focus-visible:bg-main-1-hover`}
                                    onClick={() => recovery.onResolve(false)}
                                >
                                    {t('page.onboardingWardCreate.scheduleEntry.keepExisting')}
                                </Button>
                            </div>
                        </>
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

export default ScheduleRecoveryDialog;
