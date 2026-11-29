import {ArrowUpFromLine, ChevronRight, FileImage, FileSpreadsheet} from 'lucide-react';
import {type DragEvent, type Ref, useEffect, useRef, useState} from 'react';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';
import {ONBOARDING_UPLOAD_ACCEPT} from '../../model/adapter';
import type {TOnboardingPhotoBatchProgress} from '../../model/use-onboarding-ward-wizard';
import {HighlightedText} from '../section-header';
import ScheduleMonthPicker from './schedule-month-picker';
import {recoveryActionClass} from './schedule-recovery-dialog';
import styles from './schedule-upload-intro.module.css';

interface IScheduleUploadIntroProps {
    isReloadingFile?: boolean;
    chooseFileButtonRef?: Ref<HTMLButtonElement>;
    targetYear: number;
    targetMonth: number;
    uploadStatus: 'idle' | 'uploading' | 'success' | 'warning' | 'error';
    uploadError: string | null;
    disabled?: boolean;
    onManualEntry: (options: {targetYear: number; targetMonth: number}) => void;
    onClearUploadFeedback?: () => void;
    photoBatch?: TOnboardingPhotoBatchProgress | null;
    onRetryPhotoBatch?: () => Promise<void>;
    onUpload: (files: readonly File[], options: {targetYear: number; targetMonth: number}) => Promise<void>;
}

function ScheduleUploadIntro({
    isReloadingFile = false,
    chooseFileButtonRef,
    targetYear,
    targetMonth,
    uploadStatus,
    uploadError,
    disabled = false,
    onManualEntry,
    onClearUploadFeedback,
    photoBatch,
    onRetryPhotoBatch,
    onUpload,
}: IScheduleUploadIntroProps) {
    const {t} = useTypedTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const titleRef = useRef<HTMLHeadingElement>(null);
    const submittingRef = useRef(false);
    const dragDepthRef = useRef(0);
    const [isDragging, setIsDragging] = useState(false);
    const [lastFile, setLastFile] = useState<File>();
    const [selectedMonth, setSelectedMonth] = useState({targetYear, targetMonth});
    const isUploading = uploadStatus === 'uploading';
    const isDisabled = disabled || isUploading;
    const batchFinishedWithErrors = !isUploading && Boolean(photoBatch?.failures.length);
    const hasPartialResult = batchFinishedWithErrors && Boolean(photoBatch?.applied);
    const showError = !isUploading && (Boolean(uploadError) || batchFinishedWithErrors);
    const chooseFileLabel = t('page.onboardingWardCreate.scheduleEntry.chooseFile');

    useEffect(() => {
        titleRef.current?.focus();
    }, []);

    const uploadFiles = async (files: File[]) => {
        if (!files.length || isDisabled || submittingRef.current) return;

        submittingRef.current = true;
        setLastFile(files.length === 1 ? files[0] : undefined);
        setIsDragging(false);
        dragDepthRef.current = 0;

        try {
            await onUpload(files, selectedMonth);
        } finally {
            submittingRef.current = false;
        }
    };
    const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();

        if (isDisabled || !event.dataTransfer.types.includes('Files')) return;

        dragDepthRef.current += 1;
        setIsDragging(true);
    };

    return (
        <section className={styles.entry} aria-labelledby="schedule-entry-title">
            <header className={styles.header}>
                <h1 id="schedule-entry-title" className={styles.title} ref={titleRef} tabIndex={-1}>
                    <HighlightedText
                        text={t('page.onboardingWardCreate.scheduleEntry.title')}
                        highlights={[t('page.onboardingWardCreate.scheduleEntry.titleHighlight')]}
                    />
                </h1>
                {isReloadingFile && <p className={styles.description}>{t('page.onboardingWardCreate.scheduleEntry.reloadDescription')}</p>}
            </header>
            <ScheduleMonthPicker
                value={selectedMonth}
                onChange={(month) => {
                    if (showError) onClearUploadFeedback?.();

                    setSelectedMonth(month);
                }}
                disabled={isDisabled || hasPartialResult}
            />
            <div
                className={`${styles.uploadSurface} ${isDragging ? styles.dragging : ''}`}
                hidden={hasPartialResult}
                onDragEnter={handleDragEnter}
                onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = isDisabled ? 'none' : 'copy';
                }}
                onDragLeave={(event) => {
                    event.preventDefault();
                    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);

                    if (dragDepthRef.current === 0) setIsDragging(false);
                }}
                onDrop={(event) => {
                    event.preventDefault();
                    dragDepthRef.current = 0;
                    setIsDragging(false);
                    void uploadFiles(Array.from(event.dataTransfer.files));
                }}
            >
                <input
                    ref={inputRef}
                    data-testid="schedule-entry-upload-input"
                    type="file"
                    multiple
                    hidden
                    accept={ONBOARDING_UPLOAD_ACCEPT}
                    disabled={isDisabled}
                    onChange={(event) => {
                        const files = Array.from(event.target.files ?? []);

                        event.target.value = '';
                        void uploadFiles(files);
                    }}
                />
                <button
                    ref={chooseFileButtonRef}
                    type="button"
                    className={styles.dropButton}
                    aria-busy={isUploading}
                    disabled={isDisabled}
                    aria-label={chooseFileLabel}
                    aria-describedby="schedule-entry-file-types"
                    onClick={() => inputRef.current?.click()}
                >
                    <span className={styles.files} aria-hidden="true">
                        <span className={styles.photo}>
                            <FileImage />
                        </span>
                        <span className={styles.sheet}>
                            <FileSpreadsheet />
                        </span>
                    </span>
                    <span className={styles.chooseFile}>
                        <ArrowUpFromLine size={18} aria-hidden="true" />
                        {chooseFileLabel}
                    </span>
                    <span id="schedule-entry-file-types" className={styles.formats}>
                        {t('page.onboardingWardCreate.scheduleEntry.fileTypes')}
                    </span>
                </button>
                {isUploading && (
                    <div className={styles.processing} role="status">
                        <span className={styles.scanSheet} aria-hidden="true">
                            <span className={styles.scanRows}>
                                {[0, 1, 2].map((row) => (
                                    <span className={styles.scanRow} key={row}>
                                        <i />
                                        <i />
                                        <i />
                                        <i />
                                    </span>
                                ))}
                                <span className={styles.scanMarker} />
                            </span>
                        </span>
                        <strong>
                            {t('page.onboardingWardCreate.scheduleEntry.processingTitle')}
                            {photoBatch && ` · ${photoBatch.current}/${photoBatch.total}`}
                        </strong>
                        <span className={styles.fileName}>{photoBatch?.fileName ?? lastFile?.name}</span>
                    </div>
                )}
            </div>
            {showError && (
                <>
                    <div className={styles.error} role="alert">
                        {batchFinishedWithErrors && photoBatch ? (
                            <>
                                <strong>
                                    {t('page.onboardingWardCreate.scheduleEntry.photoBatchApplied', {
                                        applied: photoBatch.applied,
                                        total: photoBatch.total,
                                    })}
                                </strong>
                                <ul>
                                    {photoBatch.failures.map((failure, index) => (
                                        <li key={index}>
                                            <bdi>{failure.fileName}</bdi> · {failure.message}
                                        </li>
                                    ))}
                                </ul>
                            </>
                        ) : (
                            uploadError
                        )}
                    </div>
                    {((batchFinishedWithErrors && Boolean(onRetryPhotoBatch)) || Boolean(lastFile)) && (
                        <button
                            type="button"
                            className={`${recoveryActionClass} mt-2 bg-main-light text-main-1 hover:bg-[#e6defc] focus-visible:bg-[#e6defc] disabled:opacity-50`}
                            disabled={isDisabled}
                            onClick={() => {
                                if (batchFinishedWithErrors) void onRetryPhotoBatch?.();
                                else if (lastFile) void uploadFiles([lastFile]);
                            }}
                        >
                            {t(
                                batchFinishedWithErrors
                                    ? 'page.onboardingWardCreate.scheduleEntry.retryFailedPhotos'
                                    : 'page.onboardingWardCreate.scheduleEntry.retry',
                            )}
                        </button>
                    )}
                </>
            )}
            {!isReloadingFile && !hasPartialResult && (
                <button type="button" className={styles.manual} disabled={isDisabled} onClick={() => onManualEntry(selectedMonth)}>
                    <span>{t('page.onboardingWardCreate.scheduleEntry.manualAction')}</span>
                    <ChevronRight size={16} aria-hidden="true" />
                </button>
            )}
        </section>
    );
}

export default ScheduleUploadIntro;
