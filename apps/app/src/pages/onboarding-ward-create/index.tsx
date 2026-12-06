import {cn} from '@dutying/utils/style';
import {ArrowLeft, Trash2} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import toast from 'react-hot-toast';
import {Trans, useTranslation} from 'react-i18next';
import {useNavigate, useSearchParams} from 'react-router';
import {getWardDisplayTitle} from '@/entities/ward';
import useAuth from '@/features/auth';
import {useCommercialContext} from '@/features/commercial/api';
import {isOnboardingWardCreatePreviewAllowed} from '@/shared/config/feature-flags';
import ROUTE from '@/shared/constant/path';
import {usePhoneDevice} from '@/shared/hook/use-phone-device';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';
import {getDefaultServiceRegionForLanguage, getStoredServiceRegion, normalizeServiceRegion} from '@/shared/i18n/locale';
import {isValidOnboardingNurseName} from '@/shared/lib/nurse-name';
import {getRequiredRotationClassificationCounts, isRequiredRotationClassificationSatisfied} from '@/shared/lib/shift-rotation-selection';
import {HOSPITAL_NAME_MAX_LENGTH} from '@/shared/lib/ward-name';
import PageState from '@/shared/ui/PageState';
import {
    getOnboardingInitialScheduleTargets,
    getScheduleInputDraft,
    isOnboardingShiftMappingResolved,
    isOnboardingShiftTypeActive,
    resolveOnboardingRotationSystem,
    useOnboardingWardWizard,
} from './model';
import {getOriginalImportDate, type TAssistedOnboarding} from './model/intake';
import type {TOnboardingWardWizardActions} from './model/use-onboarding-ward-wizard';
import {useHospitalOnboardingActions} from './model/use-hospital-onboarding-actions';
import HeaderLogo from './ui/header-logo';
import {IntakeOriginalFiles, IntakeRuleFields} from './ui/assisted-setup';
import OnboardingNurseOrderTutorial from './ui/onboarding-nurse-order-tutorial';
import OnboardingStepLayout from './ui/onboarding-step-layout';
import SectionHeader from './ui/section-header';
import {focusShiftTypeIssue, getShiftTypeIssueMessage} from './ui/shift-type-validation';
import NightRecoveryStep from './ui/steps/night-recovery-step';
import NurseStep from './ui/steps/nurse-step';
import RotationStep from './ui/steps/rotation-step';
import ScheduleInputStep from './ui/steps/schedule-input-step';
import ScheduleSkipDialog from './ui/steps/schedule-skip-dialog';
import ShiftTypeStep from './ui/steps/shift-type-step';
import WardIdentityStep from './ui/steps/ward-identity-step';
import WardCreationProgressOverlay from './ui/ward-creation-progress-overlay';
import WizardButton from './ui/wizard-button';

const WARD_CREATED_GUIDE_STORAGE_KEY = 'dutying:onboardingWardCreatedGuide';

type THospitalOnboardingContext = {organizationId: string; name: string};

export function OnboardingWardWizardPage({
    hospitalContext,
    assisted,
    assistedActions,
}: {
    hospitalContext?: THospitalOnboardingContext;
    assisted?: TAssistedOnboarding;
    assistedActions?: TOnboardingWardWizardActions;
}) {
    const {t} = useTypedTranslation();
    const {i18n} = useTranslation();
    const navigate = useNavigate();
    const phone = usePhoneDevice();
    const firstSaveOnly = phone && !assisted;
    const {
        state: {accountMe},
        actions: {handleGetAccountMe},
    } = useAuth();
    const hospitalActions = useHospitalOnboardingActions(hospitalContext?.organizationId);
    const hospitalOverviewPath = hospitalContext ? `/workspace/HOSPITAL/${hospitalContext.organizationId}/overview` : null;
    const serviceRegion =
        normalizeServiceRegion(accountMe?.serviceRegion) ??
        normalizeServiceRegion(accountMe?.resolvedRegion) ??
        getStoredServiceRegion() ??
        getDefaultServiceRegionForLanguage(accountMe?.preferredLanguage ?? i18n.resolvedLanguage ?? i18n.language);
    const {
        updateAssistedRules,
        draft,
        activeTeamId,
        setSelectedTeamId,
        sortMode,
        setSortMode,
        goNextStep,
        goPreviousStep,
        updateWardIdentity,
        updateRotationMode,
        updateTwoShiftNightRecoveryDisplay,
        skipOrComplete,
        addShiftType,
        updateShiftType,
        deleteShiftType,
        addTeam,
        addNurse,
        deleteActiveTeam,
        deleteNurse,
        updateNurse,
        updateTeamName,
        updateTeamDivisionName,
        addDivisionAfterNurse,
        deleteDivision,
        updateScheduleInput,
        addScheduleDivisionAfterRow,
        deleteScheduleDivision,
        handleNurseDragEnd,
        handleShiftTypeDragEnd,
        applyUploadedFiles,
        photoBatch,
        retryPhotoBatch,
        cancelPhotoAppend,
        clearUploadFeedback,
        resetScheduleMonth,
        replaceScheduleCode,
        pendingPhotoAppend,
        resolvePhotoAppend,
        uploadStatus,
        uploadError,
        draftCreationStatus,
        draftRestoreStatus,
        retryDraftRestore,
        createdWard,
        complete,
        isStepTransitioning,
        canGoNext,
        canComplete,
        submissionStatus,
        canAddTeam,
        hasScheduleInput,
        currentStepValidation,
        completionValidationIssues,
    } = useOnboardingWardWizard({
        actions: assistedActions ?? hospitalActions,
        initialHospitalName: hospitalContext?.name,
        requireDraftRestore: !!hospitalContext || firstSaveOnly || !!assisted,
        firstSaveOnly,
        assisted,
    });
    const [showDeleteTeamModal, setShowDeleteTeamModal] = useState(false);
    const [showIdentityNameError, setShowIdentityNameError] = useState(false);
    const [showTwoShiftNightRecoveryStep, setShowTwoShiftNightRecoveryStep] = useState(false);
    const [scheduleView, setScheduleView] = useState<'upload' | 'editor' | 'replace'>();
    const [scheduleImportCount, setScheduleImportCount] = useState(0);
    const chooseFileButtonRef = useRef<HTMLButtonElement>(null);
    const isSubmitting = submissionStatus === 'submitting';
    const isSuccess = submissionStatus === 'success';
    const isSavingDraft = draftCreationStatus === 'creating';
    const actionsDisabled = isSavingDraft || isStepTransitioning || isSubmitting || isSuccess || uploadStatus === 'uploading';
    const isNurseRegistrationStep = draft.currentStep === 5;
    const isScheduleInputStep = draft.currentStep === 3;
    const hasScheduleToReview = hasScheduleInput || Boolean(draft.uploadedFileName);
    const isReplacingSchedule = scheduleView === 'replace';
    const isScheduleUploadIntro = isScheduleInputStep && (scheduleView ?? (hasScheduleToReview ? 'editor' : 'upload')) !== 'editor';
    const canReturnToSchedule = isReplacingSchedule || Boolean(photoBatch?.applied);

    // Keep a restored grid open even after its last filled row is cleared.
    useEffect(() => {
        if (hasScheduleToReview) setScheduleView((view) => view ?? 'editor');
    }, [hasScheduleToReview]);

    useEffect(() => {
        if (!isScheduleInputStep && (photoBatch || uploadError)) clearUploadFeedback();
    }, [isScheduleInputStep, photoBatch, uploadError, clearUploadFeedback]);

    const isNightRecoveryStep = draft.currentStep === 2 && draft.rotationMode === 'TWO' && showTwoShiftNightRecoveryStep;
    const activeShiftTypes = draft.shiftTypes.filter(isOnboardingShiftTypeActive);
    const activeTeam = draft.teams.find((team) => team.id === activeTeamId);
    const activeTeamNurseCount = draft.nurses.filter((nurse) => nurse.teamId === activeTeamId).length;
    const activeTeamScheduleRowCount = Object.values(draft.scheduleInputs[activeTeamId] ?? {}).reduce(
        (count, schedule) =>
            count +
            (schedule?.rows.filter((row) => row.name.trim() || Object.values(row.shifts).some((shift) => shift.trim())).length ?? 0),
        0,
    );
    const getDeleteTeamModalDescription = () => {
        if (activeTeamNurseCount > 0 && activeTeamScheduleRowCount > 0) {
            return t('page.onboardingWardCreate.modal.deleteTeamDescriptionWithNursesAndSchedule', {
                nurseCount: activeTeamNurseCount,
            });
        }

        if (activeTeamNurseCount > 0) {
            return t('page.onboardingWardCreate.modal.deleteTeamDescriptionWithNurses', {nurseCount: activeTeamNurseCount});
        }

        if (activeTeamScheduleRowCount > 0) {
            return t('page.onboardingWardCreate.modal.deleteTeamDescriptionWithSchedule');
        }

        return t('page.onboardingWardCreate.modal.deleteTeamDescription');
    };
    const handleDeleteTeamClick = () => {
        if (!activeTeam) {
            return;
        }

        if (activeTeamNurseCount === 0 && activeTeamScheduleRowCount === 0) {
            deleteActiveTeam();

            return;
        }

        setShowDeleteTeamModal(true);
    };
    const deleteTeamButton = (
        <WizardButton
            variant="link"
            className="flex items-center gap-2 px-0 text-[18px] text-[#C55252] no-underline hover:bg-transparent hover:text-[#A53F3F]"
            disabled={actionsDisabled || !activeTeam}
            onClick={handleDeleteTeamClick}
        >
            <Trash2 className="h-4 w-4" />
            {t('page.onboardingWardCreate.deleteTeamAction')}
        </WizardButton>
    );
    const openImportedSchedule = () => {
        setScheduleImportCount((count) => count + 1);
        setScheduleView('editor');
    };
    const returnToScheduleEditor = () => {
        if (photoBatch?.applied) setScheduleImportCount((count) => count + 1);

        clearUploadFeedback();
        setScheduleView('editor');
    };
    const handlePreviousStep = () => {
        if (isScheduleInputStep) {
            clearUploadFeedback();
            setScheduleView(hasScheduleToReview ? 'replace' : 'upload');

            if (!isScheduleUploadIntro) return;
        }

        if (isNightRecoveryStep) {
            setShowTwoShiftNightRecoveryStep(false);

            return;
        }

        if (draft.currentStep === 3 && draft.rotationMode === 'TWO') {
            setShowTwoShiftNightRecoveryStep(true);
        }

        goPreviousStep();
    };
    const getRequiredShiftTypeStatuses = () => {
        const activeShiftTypes = draft.shiftTypes.filter(
            (shiftType) => isOnboardingShiftTypeActive(shiftType) && isOnboardingShiftMappingResolved(shiftType.mappingStatus),
        );

        return getRequiredRotationClassificationCounts(
            draft.rotationMode,
            activeShiftTypes.map((shiftType) => ({
                classification: shiftType.classification,
                rotationSystem: resolveOnboardingRotationSystem(shiftType),
            })),
            {includeNightContinuation: draft.twoShiftNightRecoveryDisplay === 'NIGHT_CONTINUATION', includeAnnualLeave: true},
        ).map((requiredShiftType) => ({
            ...requiredShiftType,
            label:
                requiredShiftType.rotationSystem === 'TWO'
                    ? requiredShiftType.classification === 'DAY'
                        ? t('page.onboardingWardCreate.shiftType.twoDayLabel')
                        : requiredShiftType.classification === 'NIGHT_CONTINUATION'
                          ? t('page.onboardingWardCreate.shiftType.classification.nightContinuation')
                          : t('page.onboardingWardCreate.shiftType.twoNightLabel')
                    : requiredShiftType.classification === 'DAY'
                      ? t('page.onboardingWardCreate.shiftType.classification.day')
                      : requiredShiftType.classification === 'EVENING'
                        ? t('page.onboardingWardCreate.shiftType.classification.evening')
                        : requiredShiftType.classification === 'NIGHT'
                          ? t('page.onboardingWardCreate.shiftType.classification.night')
                          : requiredShiftType.classification === 'ANNUAL_LEAVE'
                            ? t('page.onboardingWardCreate.shiftType.classification.annualLeave')
                            : t('page.onboardingWardCreate.shiftType.classification.off'),
        }));
    };
    const getMissingRequiredShiftTypeLabels = () =>
        getRequiredShiftTypeStatuses()
            .filter(({count}) => count === 0)
            .map(({label}) => label);
    const getDuplicateRequiredShiftTypeLabels = () =>
        getRequiredShiftTypeStatuses()
            .filter((requirement) => requirement.duplicateCount > 1 && !isRequiredRotationClassificationSatisfied(requirement))
            .map(({label}) => label);
    const getNextBlockedReasonMessage = () => {
        if (isSubmitting) {
            return t('page.onboardingWardCreate.blocked.submitting');
        }

        if (isSuccess) {
            return t('page.onboardingWardCreate.blocked.success');
        }

        const blockingIssues = draft.currentStep === 5 && !canComplete ? completionValidationIssues : currentStepValidation.issues;
        const codes = new Set(blockingIssues.map((issue) => issue.code));

        if (codes.has('missing-hospital-name')) {
            return t('page.onboardingWardCreate.blocked.missingHospitalName');
        }

        if (codes.has('missing-two-shift-night-recovery-display')) {
            return t('page.onboardingWardCreate.blocked.missingTwoShiftNightRecoveryDisplay');
        }

        if (codes.has('invalid-ward-name') || codes.has('invalid-hospital-name')) {
            return t('page.onboardingWardCreate.blocked.invalidWardIdentity');
        }

        if (codes.has('empty-team-nurses')) {
            return t('page.onboardingWardCreate.blocked.emptyTeamNurses');
        }

        if (codes.has('empty-team')) {
            return t('page.onboardingWardCreate.blocked.emptyTeam');
        }

        if (codes.has('schedule-row-missing-nurse-name')) {
            return t('page.onboardingWardCreate.blocked.scheduleMissingNurseName');
        }

        if (codes.has('missing-nurse-name') || codes.has('invalid-nurse-name')) {
            const invalidNurseIndex = draft.nurses.findIndex((nurse) => !isValidOnboardingNurseName(nurse.name));
            const invalidNurse = draft.nurses[invalidNurseIndex];
            const name = invalidNurse?.name.trim() || t('page.onboardingWardCreate.defaults.newNurseName', {index: invalidNurseIndex + 1});

            return t('page.onboardingWardCreate.blocked.invalidNurseNameDetail', {
                name,
                reason: t('page.onboardingWardCreate.blocked.invalidNurseName'),
            });
        }

        const shiftTypeIssueMessage = blockingIssues
            .map((issue) => getShiftTypeIssueMessage(issue, draft.shiftTypes, draft.rotationMode, t))
            .find(Boolean);

        if (shiftTypeIssueMessage) return shiftTypeIssueMessage;

        if (codes.has('duplicate-shift-short-name')) {
            return t('page.onboardingWardCreate.blocked.duplicateShiftType');
        }

        if (codes.has('unmapped-shift-type')) {
            const unmappedShiftType = draft.shiftTypes.find(
                (shiftType) => isOnboardingShiftTypeActive(shiftType) && !isOnboardingShiftMappingResolved(shiftType.mappingStatus),
            );

            return t('page.onboardingWardCreate.blocked.unmappedShiftType', {
                shiftCode: unmappedShiftType?.shortName.trim() ? unmappedShiftType.shortName : '-',
            });
        }

        if (codes.has('duplicate-required-shift-types')) {
            return t('page.onboardingWardCreate.blocked.duplicateRequiredShiftTypes', {
                shiftTypes: getDuplicateRequiredShiftTypeLabels().join(', '),
            });
        }

        if (codes.has('missing-required-shift-types')) {
            return t('page.onboardingWardCreate.blocked.missingRequiredShiftTypes', {
                shiftTypes: getMissingRequiredShiftTypeLabels().join(', '),
            });
        }

        if (codes.has('missing-shift-time') || codes.has('invalid-shift-time-format') || codes.has('invalid-shift-time-order')) {
            return t('page.onboardingWardCreate.blocked.invalidShiftTime');
        }

        if (
            codes.has('invalid-shift-rotation') ||
            codes.has('missing-shift-short-name') ||
            codes.has('invalid-shift-short-name') ||
            codes.has('empty-shift-types')
        ) {
            return t('page.onboardingWardCreate.blocked.invalidShiftType');
        }

        return t('page.onboardingWardCreate.blocked.default');
    };
    const getStepOneIssueCodes = () => new Set(currentStepValidation.issues.map((issue) => issue.code));
    const focusFirstInvalidIdentityField = () => {
        const codes = getStepOneIssueCodes();
        const nextFocusId =
            codes.has('missing-hospital-name') || codes.has('invalid-hospital-name') ? 'onboarding-hospital-name' : 'onboarding-ward-name';

        document.getElementById(nextFocusId)?.focus();
    };
    const handleIdentityNameEnter = () => {
        if (actionsDisabled) {
            return;
        }

        if (canGoNext) {
            setShowIdentityNameError(false);
            void goNextStep();

            return;
        }

        if (draft.currentStep === 1) {
            setShowIdentityNameError(true);
            focusFirstInvalidIdentityField();
        }

        if (!firstSaveOnly) toast.error(getNextBlockedReasonMessage());
    };

    useEffect(() => {
        if (hospitalContext || assisted) return;

        if (isOnboardingWardCreatePreviewAllowed()) return;

        if (isSubmitting || isSuccess) {
            return;
        }

        if (accountMe?.status === 'LINKED' || accountMe?.status === 'DEMO') {
            navigate(ROUTE.MAKE, {replace: true});

            return;
        }

        if (accountMe && !['INITIAL', 'NURSE_INFO_PENDING', 'WARD_SELECT_PENDING', 'WORKSPACE_SETUP_PENDING'].includes(accountMe.status)) {
            navigate(ROUTE.REGISTER);
        }
    }, [accountMe, hospitalContext, assisted, isSubmitting, isSuccess, navigate]);

    useEffect(() => {
        if (!isSuccess) {
            return;
        }

        if (hospitalOverviewPath && createdWard?.wardId) {
            navigate(`${hospitalOverviewPath}?createdWardId=${createdWard.wardId}`, {replace: true});
            // Account refresh replaces AuthLayout's outlet while loading. Navigate first so
            // the completed ward cannot lose its destination when the wizard unmounts.
            void handleGetAccountMe().catch(() => undefined);

            return;
        }

        const guidePayload = createdWard
            ? {
                  wardCode: createdWard.code,
                  wardTitle: getWardDisplayTitle(createdWard),
              }
            : true;

        window.sessionStorage.setItem(WARD_CREATED_GUIDE_STORAGE_KEY, JSON.stringify(guidePayload));

        const initialScheduleTargets = getOnboardingInitialScheduleTargets(draft, {
            preferredTeamId: activeTeamId,
            createdWard,
        });
        const initialScheduleTarget = initialScheduleTargets[0] ?? null;
        const navigationState =
            initialScheduleTargets.length > 0
                ? {
                      onboardingWardCreated: guidePayload,
                      onboardingInitialSchedule: initialScheduleTarget,
                      onboardingInitialSchedules: initialScheduleTargets,
                  }
                : {
                      onboardingWardCreated: guidePayload,
                      onboardingInitialSchedule: null,
                  };

        navigate(ROUTE.HOME, {
            replace: true,
            state: navigationState,
        });

        return undefined;
    }, [activeTeamId, createdWard, draft, handleGetAccountMe, hospitalOverviewPath, isSuccess, navigate]);

    const stepContent = (() => {
        switch (draft.currentStep) {
            case 1: {
                const stepOneIssueCodes = getStepOneIssueCodes();

                return (
                    <WardIdentityStep
                        serviceRegion={serviceRegion}
                        hospitalName={draft.hospitalName}
                        hospitalId={draft.hospitalId}
                        wardName={draft.wardName}
                        hasHospitalNameError={
                            showIdentityNameError &&
                            (stepOneIssueCodes.has('missing-hospital-name') || stepOneIssueCodes.has('invalid-hospital-name'))
                        }
                        hasWardNameError={showIdentityNameError && stepOneIssueCodes.has('invalid-ward-name')}
                        onHospitalChange={({hospitalId, hospitalName}) => {
                            if (showIdentityNameError) {
                                setShowIdentityNameError(false);
                            }

                            updateWardIdentity({
                                hospitalId,
                                hospitalName,
                            });
                        }}
                        onWardNameChange={(wardName) => {
                            if (showIdentityNameError) {
                                setShowIdentityNameError(false);
                            }

                            updateWardIdentity({
                                wardName,
                            });
                        }}
                        onIdentityNameEnter={handleIdentityNameEnter}
                    />
                );
            }
            case 2:
                return isNightRecoveryStep ? (
                    <NightRecoveryStep value={draft.twoShiftNightRecoveryDisplay} onChange={updateTwoShiftNightRecoveryDisplay} />
                ) : (
                    <RotationStep rotationMode={draft.rotationMode} onRotationModeChange={updateRotationMode} />
                );
            case 3:
                return (
                    <>
                        {assisted && assisted.review.originals.length > 0 && (
                            <IntakeOriginalFiles
                                files={assisted.review.originals}
                                disabled={actionsDisabled}
                                onImport={async (original, month) => {
                                    const file = await assisted.downloadOriginal(original);
                                    if (
                                        await applyUploadedFiles(
                                            [file],
                                            month ? getOriginalImportDate(month) : undefined,
                                            isReplacingSchedule,
                                        )
                                    ) {
                                        openImportedSchedule();
                                    }
                                }}
                            />
                        )}
                        <ScheduleInputStep
                            key={scheduleImportCount}
                            showUploadIntro={isScheduleUploadIntro}
                            isReloadingFile={isReplacingSchedule}
                            onClearUploadFeedback={clearUploadFeedback}
                            onResetImport={async (target) => {
                                const cleared = await resetScheduleMonth(activeTeamId, target);

                                if (cleared) returnToScheduleEditor();

                                return cleared;
                            }}
                            onReplaceCode={(target, code, replacement) => replaceScheduleCode(activeTeamId, target, code, replacement)}
                            photoConflicts={pendingPhotoAppend?.conflicts}
                            photoConflictMonth={pendingPhotoAppend?.input}
                            onResolvePhotoConflicts={(usePhoto) => {
                                if (resolvePhotoAppend(usePhoto)) setScheduleView('editor');
                            }}
                            onCancelPhotoConflicts={cancelPhotoAppend}
                            chooseFileButtonRef={chooseFileButtonRef}
                            isEntryDisabled={actionsDisabled}
                            onManualEntry={returnToScheduleEditor}
                            draft={getScheduleInputDraft(draft)}
                            selectedTeamId={activeTeamId}
                            onSelectTeam={setSelectedTeamId}
                            onAddTeam={addTeam}
                            canAddTeam={canAddTeam}
                            onTeamNameChange={updateTeamName}
                            onDivisionNameChange={updateTeamDivisionName}
                            onAddDivisionAfterRow={addScheduleDivisionAfterRow}
                            onDeleteDivision={deleteScheduleDivision}
                            onScheduleChange={updateScheduleInput}
                            onUploadFile={async (files, options) => {
                                if (!isReplacingSchedule) setScheduleView('upload');

                                if (await applyUploadedFiles(files, options, isReplacingSchedule)) {
                                    openImportedSchedule();
                                }
                            }}
                            photoBatch={photoBatch}
                            onRetryPhotoBatch={async () => {
                                if (await retryPhotoBatch()) openImportedSchedule();
                            }}
                            uploadStatus={uploadStatus}
                            uploadError={uploadError}
                            onDeleteTeam={handleDeleteTeamClick}
                            isDeleteTeamDisabled={actionsDisabled || !activeTeam}
                        />
                    </>
                );
            case 4:
                return (
                    <ShiftTypeStep
                        shiftTypes={activeShiftTypes}
                        rotationMode={draft.rotationMode}
                        allowNightContinuation={draft.rotationMode !== 'TWO' || draft.twoShiftNightRecoveryDisplay === 'NIGHT_CONTINUATION'}
                        requireNightContinuation={draft.twoShiftNightRecoveryDisplay === 'NIGHT_CONTINUATION'}
                        onChange={updateShiftType}
                        onDragEnd={handleShiftTypeDragEnd}
                        onAdd={addShiftType}
                        onDelete={deleteShiftType}
                    />
                );
            case 5:
                return (
                    <>
                        <NurseStep
                            draft={draft}
                            selectedTeamId={activeTeamId}
                            sortMode={sortMode}
                            onSortModeChange={setSortMode}
                            onSelectTeam={setSelectedTeamId}
                            onAddTeam={addTeam}
                            canAddTeam={canAddTeam}
                            onAddNurse={addNurse}
                            onDeleteNurse={deleteNurse}
                            onNurseChange={updateNurse}
                            onTeamNameChange={updateTeamName}
                            onDivisionNameChange={updateTeamDivisionName}
                            onAddDivisionAfterNurse={addDivisionAfterNurse}
                            onDeleteDivision={deleteDivision}
                            onDragEnd={handleNurseDragEnd}
                        />
                        {assisted && <IntakeRuleFields draft={draft} onChange={updateAssistedRules} note={assisted.review.note} />}
                    </>
                );
            default:
                return null;
        }
    })();
    const modalRoot = document.getElementById('modal-root') ?? document.body;

    if ((hospitalContext || firstSaveOnly || assisted) && draftRestoreStatus !== 'ready') {
        return (
            <div className="min-h-screen bg-main-bg">
                <HeaderLogo />
                <PageState
                    tone={draftRestoreStatus === 'loading' ? 'loading' : 'error'}
                    layout="screen"
                    title={
                        draftRestoreStatus === 'loading'
                            ? t('page.onboardingWardCreate.hospital.restoreLoading')
                            : t('page.onboardingWardCreate.hospital.restoreError')
                    }
                    description={
                        draftRestoreStatus === 'error' ? t('page.onboardingWardCreate.hospital.restoreErrorDescription') : undefined
                    }
                    action={
                        draftRestoreStatus === 'error'
                            ? {label: t('page.onboardingWardCreate.hospital.retryRestore'), onClick: retryDraftRestore}
                            : undefined
                    }
                />
            </div>
        );
    }

    if (firstSaveOnly) {
        return (
            <div className="min-h-screen bg-main-bg">
                <HeaderLogo />
                <main className="mx-auto w-full max-w-[480px] px-4 pt-6 pb-12">
                    {draftCreationStatus === 'created' ? (
                        <section role="status" className="rounded-[24px] bg-white p-6">
                            <h1 className="text-xl font-semibold text-sub-1">{t('page.onboardingWardCreate.mobile.saved')}</h1>
                            <p className="mt-2 text-base text-sub-2">{t('page.onboardingWardCreate.mobile.resume')}</p>
                        </section>
                    ) : (
                        <>
                            <h1 className="text-xl font-semibold text-sub-1">{t('page.onboardingWardCreate.mobile.title')}</h1>
                            <p className="mt-2 text-base text-sub-2">{t('page.onboardingWardCreate.mobile.description')}</p>
                            <form
                                className="mt-5"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    handleIdentityNameEnter();
                                }}
                            >
                                {stepContent}
                                {showIdentityNameError && !canGoNext ? (
                                    <p role="alert" className="mt-3 text-sm text-red">
                                        {getNextBlockedReasonMessage()}
                                    </p>
                                ) : null}
                                {draftCreationStatus === 'error' ? (
                                    <p role="alert" className="mt-3 text-sm text-red">
                                        {t('page.onboardingWardCreate.toast.saveDraftError')}
                                    </p>
                                ) : null}
                                <WizardButton type="submit" disabled={actionsDisabled} className="mt-4 min-h-11 w-full">
                                    {actionsDisabled
                                        ? t('page.onboardingWardCreate.action.saving')
                                        : t('page.onboardingWardCreate.mobile.save')}
                                </WizardButton>
                            </form>
                        </>
                    )}
                </main>
            </div>
        );
    }

    return (
        <div className="relative min-h-screen bg-main-bg">
            <HeaderLogo />
            {showDeleteTeamModal && activeTeam
                ? createPortal(
                      <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/45 px-4 backdrop-blur-[1px]">
                          <div role="dialog" aria-modal="true" className="w-full max-w-[440px] rounded-[16px] bg-white px-6 py-5">
                              <p className="font-apple text-[20px] font-semibold text-sub-1">
                                  {t('page.onboardingWardCreate.modal.deleteTeamTitle')}
                              </p>
                              <p className="mt-2 font-apple text-[15px] text-gray-3">
                                  <span className="font-semibold text-sub-1">{activeTeam.name}</span>
                                  {getDeleteTeamModalDescription()}
                              </p>
                              <div className="mt-5 flex justify-end gap-2">
                                  <button
                                      type="button"
                                      className="rounded-[8px] px-4 py-2 font-apple text-[14px] font-medium text-gray-3 transition-colors hover:bg-gray-7"
                                      onClick={() => setShowDeleteTeamModal(false)}
                                  >
                                      {t('page.member.common.close')}
                                  </button>
                                  <button
                                      type="button"
                                      className="rounded-[8px] bg-[#D14343] px-4 py-2 font-apple text-[14px] font-semibold text-white transition-colors hover:bg-[#BD3434]"
                                      onClick={() => {
                                          deleteActiveTeam();
                                          setShowDeleteTeamModal(false);
                                      }}
                                  >
                                      {t('page.member.common.deleteAction')}
                                  </button>
                              </div>
                          </div>
                      </div>,
                      modalRoot,
                  )
                : null}
            {isSubmitting || isSuccess
                ? createPortal(
                      <WardCreationProgressOverlay
                          isComplete={isSuccess}
                          completionMessage={hospitalContext ? t('page.onboardingWardCreate.hospital.openingManagement') : undefined}
                      />,
                      modalRoot,
                  )
                : null}
            <OnboardingNurseOrderTutorial
                canStart={isNurseRegistrationStep && draft.nurses.length > 0 && !showDeleteTeamModal && !isSubmitting && !isSuccess}
            />
            <div
                className={cn(
                    'mx-auto w-full px-4 pt-7 pb-20 sm:px-6 lg:px-0',
                    isNightRecoveryStep
                        ? 'max-w-[560px]'
                        : draft.currentStep === 1 || draft.currentStep === 2
                          ? 'max-w-[480px]'
                          : isScheduleUploadIntro
                            ? 'max-w-[544px]'
                            : isScheduleInputStep
                              ? 'max-w-[1200px]'
                              : 'max-w-[1120px]',
                )}
            >
                {draft.currentStep === 1 ? (
                    <button
                        type="button"
                        className="mb-6 flex h-10 w-fit cursor-pointer items-center gap-2 rounded-[12px] bg-white px-3 font-apple text-sm font-medium text-gray-3 transition-colors hover:bg-gray-7 disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={actionsDisabled}
                        onClick={() => navigate(hospitalOverviewPath ?? ROUTE.REGISTER)}
                    >
                        <ArrowLeft className="h-4 w-4" />
                        {hospitalContext
                            ? t('page.onboardingWardCreate.hospital.backToManagement')
                            : t('page.onboardingWardCreate.backToWardSelect')}
                    </button>
                ) : null}
                {hospitalContext && draft.currentStep === 1 ? (
                    <div className="mb-6 flex items-start gap-2 rounded-[12px] bg-main-light px-4 py-3 font-apple">
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="mt-1 size-4 shrink-0 text-main-1">
                            <path
                                fillRule="evenodd"
                                clipRule="evenodd"
                                d="M7 2a2 2 0 0 0-2 2v4H3a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2h-2V4a2 2 0 0 0-2-2H7Zm4 3v2H9v2h2v2h2V9h2V7h-2V5h-2ZM3 11v2h2v-2H3Zm16 0v2h2v-2h-2ZM3 15v2h2v-2H3Zm16 0v2h2v-2h-2ZM8 13v2h2v-2H8Zm6 0v2h2v-2h-2Zm-4 4v5h4v-5h-4Z"
                            />
                        </svg>
                        <div className="min-w-0 flex-1">
                            <p className="text-sm leading-6 [overflow-wrap:anywhere] break-keep text-sub-2">
                                <Trans
                                    i18nKey="page.onboardingWardCreate.hospital.affiliation"
                                    values={{hospitalName: hospitalContext.name}}
                                    components={{hospital: <strong className="font-semibold text-main-1" />}}
                                />
                            </p>
                            {hospitalContext.name.trim().length > HOSPITAL_NAME_MAX_LENGTH ? (
                                <p className="mt-2 text-[14px] leading-6 text-sub-2">
                                    {t('page.onboardingWardCreate.hospital.nameLengthHint', {count: HOSPITAL_NAME_MAX_LENGTH})}
                                </p>
                            ) : null}
                        </div>
                    </div>
                ) : null}
                {!isScheduleUploadIntro && (
                    <SectionHeader
                        step={draft.currentStep}
                        nightRecovery={isNightRecoveryStep}
                        titleOverride={
                            isScheduleInputStep
                                ? t(
                                      draft.uploadedFileName
                                          ? 'page.onboardingWardCreate.scheduleEntry.reviewTitle'
                                          : 'page.onboardingWardCreate.scheduleEntry.manualTitle',
                                  )
                                : undefined
                        }
                    />
                )}
                <OnboardingStepLayout
                    step={draft.currentStep}
                    nextAction={
                        isScheduleUploadIntro && !canReturnToSchedule ? (
                            <ScheduleSkipDialog
                                disabled={actionsDisabled}
                                onChooseFile={() => chooseFileButtonRef.current?.click()}
                                onSkip={skipOrComplete}
                            />
                        ) : undefined
                    }
                    onPrev={handlePreviousStep}
                    onNext={() => {
                        if (isScheduleUploadIntro && canReturnToSchedule) {
                            returnToScheduleEditor();

                            return;
                        }

                        if (draft.currentStep === 1) {
                            setShowIdentityNameError(false);
                        }

                        if (isScheduleInputStep && !hasScheduleInput) {
                            skipOrComplete();

                            return;
                        }

                        if (draft.currentStep === 2 && draft.rotationMode === 'TWO' && !isNightRecoveryStep) {
                            setShowTwoShiftNightRecoveryStep(true);

                            return;
                        }

                        if (draft.currentStep < 5) {
                            void goNextStep();

                            return;
                        }

                        void complete();
                    }}
                    onNextDisabledClick={() => {
                        if (draft.currentStep === 1) {
                            setShowIdentityNameError(true);
                            focusFirstInvalidIdentityField();
                        }

                        if (draft.currentStep === 4 && !currentStepValidation.isValid) {
                            focusShiftTypeIssue(
                                currentStepValidation.issues.find((issue) => issue.code === 'duplicate-required-shift-types') ??
                                    currentStepValidation.issues.find((issue) => issue.targetId) ??
                                    currentStepValidation.issues[0],
                            );
                        }

                        toast.error(getNextBlockedReasonMessage());
                    }}
                    leftAction={isNurseRegistrationStep ? deleteTeamButton : undefined}
                    nextDisabled={
                        draft.currentStep < 5
                            ? (!canGoNext &&
                                  !(isScheduleUploadIntro && canReturnToSchedule) &&
                                  !(draft.currentStep === 2 && !isNightRecoveryStep)) ||
                              isSavingDraft ||
                              isSubmitting ||
                              isSuccess
                            : !canComplete || isSavingDraft || isSubmitting || isSuccess
                    }
                    actionsDisabled={actionsDisabled}
                    nextLabel={
                        (draft.currentStep === 1 && isSavingDraft) || isStepTransitioning
                            ? t('page.onboardingWardCreate.action.saving')
                            : draft.currentStep < 5
                              ? t('page.onboardingWardCreate.action.next')
                              : isSubmitting
                                ? t('page.onboardingWardCreate.action.creating')
                                : isSuccess
                                  ? t('page.onboardingWardCreate.action.created')
                                  : t('page.onboardingWardCreate.action.complete')
                    }
                >
                    {stepContent}
                </OnboardingStepLayout>
            </div>
        </div>
    );
}

function OnboardingWardCreatePage() {
    const {t} = useTypedTranslation();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const commercial = useCommercialContext();
    const organizationId = searchParams.get('organizationId');

    if (!organizationId) return <OnboardingWardWizardPage />;

    if ((commercial.isPending && commercial.fetchStatus === 'fetching') || (commercial.isFetching && !commercial.data)) {
        return <PageState tone="loading" layout="screen" title={t('page.onboardingWardCreate.hospital.accessLoading')} />;
    }

    if (commercial.isError) {
        return (
            <PageState
                tone="error"
                layout="screen"
                title={t('page.onboardingWardCreate.hospital.loadError')}
                description={t('page.onboardingWardCreate.hospital.loadErrorDescription')}
                action={{label: t('page.state.retry'), onClick: () => void commercial.refetch()}}
            />
        );
    }

    const hospital = commercial.data?.enabled
        ? commercial.data.scopes.find((scope) => scope.type === 'HOSPITAL' && scope.ref === organizationId && scope.role === 'OWNER')
        : undefined;

    if (!hospital) {
        return (
            <PageState
                tone="error"
                layout="screen"
                title={t('page.onboardingWardCreate.hospital.ownerRequired')}
                description={t('page.onboardingWardCreate.hospital.authorizedAccount')}
                action={{
                    label: t('page.onboardingWardCreate.hospital.myWorkspace'),
                    onClick: () => navigate('/workspace', {replace: true}),
                }}
            />
        );
    }

    return <OnboardingWardWizardPage key={organizationId} hospitalContext={{organizationId, name: hospital.name}} />;
}

export default OnboardingWardCreatePage;
