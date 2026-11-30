import {type TCreateShiftTypeDTO} from '@dutying/api/ward';
import {ChevronDown} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {CancelIcon} from '@/shared/assets/svg';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';
import {
    getShiftShortNameValueKey,
    hasInvalidShiftShortNameEntryKey,
    hasInvalidShiftShortNameLengthInput,
    normalizeShiftShortNameInput,
} from '@/shared/lib/shift-short-name';
import Button from '@/shared/ui/form-controls/Button';
import CompositionInput from '@/shared/ui/form-controls/CompositionInput';
import TimeInput from '@/shared/ui/form-controls/TimeInput';
import ValidationMessage from '@/shared/ui/ValidationMessage';

interface ICreateShiftModalProps {
    open: boolean;
    shiftType: TCreateShiftTypeDTO | null;
    close: () => void;
    onSubmit: (shiftType: TCreateShiftTypeDTO) => void;
    onDelete: () => void;
    existingShortNames?: string[];
}

const initialValue: TCreateShiftTypeDTO = {
    name: '',
    startTime: '00:00',
    endTime: '00:00',
    color: '#6c3434',
    isOff: false,
    isDefault: false,
    shortName: '',
    isCounted: true,
    classification: 'OTHER_WORK',
};
const SHIFT_CLASSIFICATION_OPTIONS = [
    {value: 'DAY', labelKey: 'feature.createShiftModal.classification.day'},
    {value: 'EVENING', labelKey: 'feature.createShiftModal.classification.evening'},
    {value: 'NIGHT', labelKey: 'feature.createShiftModal.classification.night'},
    {value: 'OFF', labelKey: 'feature.createShiftModal.classification.off'},
    {value: 'OTHER_WORK', labelKey: 'feature.createShiftModal.classification.otherWork'},
    {value: 'ANNUAL_LEAVE', labelKey: 'feature.createShiftModal.classification.annualLeave'},
    {value: 'OTHER_LEAVE', labelKey: 'feature.createShiftModal.classification.otherLeave'},
] as const;

function CreateShiftModal({open, shiftType, close, onSubmit, onDelete, existingShortNames = []}: ICreateShiftModalProps) {
    const {t} = useTypedTranslation();
    const [writeShift, setWriteShift] = useState(initialValue);
    const [validationMessage, setValidationMessage] = useState<string | null>(null);
    const modalRoot = document.querySelector('#modal-root');
    const handleSubmit = () => {
        const name = writeShift.name.trim();
        const shortName = normalizeShiftShortNameInput(writeShift.shortName, {
            preserveWidth: shiftType?.shortName === writeShift.shortName,
        });

        if (name === '') {
            setValidationMessage(t('feature.createShiftModal.validation.nameRequired'));

            return;
        }

        if (!writeShift.isOff && (writeShift.startTime === '' || writeShift.endTime === '')) {
            setValidationMessage(t('feature.createShiftModal.validation.timeRequired'));

            return;
        }

        if (shortName === '') {
            setValidationMessage(t('feature.createShiftModal.validation.shortNameRequired'));

            return;
        }

        if (hasInvalidShiftShortNameLengthInput(writeShift.shortName)) {
            setValidationMessage(t('page.wardSettings.shiftTypes.validation.shortNameLength'));

            return;
        }

        if (hasInvalidShiftShortNameEntryKey(shortName)) {
            setValidationMessage(t('feature.createShiftModal.validation.shortNameFirstKey'));

            return;
        }

        const shortNameValueKey = getShiftShortNameValueKey(shortName);
        const hasDuplicateShortName = existingShortNames.some((existingShortName) => {
            const normalizedExistingShortName = getShiftShortNameValueKey(existingShortName);

            if (shiftType && normalizedExistingShortName === getShiftShortNameValueKey(shiftType.shortName)) {
                return false;
            }

            return getShiftShortNameValueKey(normalizedExistingShortName) === shortNameValueKey;
        });

        if (hasDuplicateShortName) {
            setValidationMessage(t('page.wardSettings.shiftTypes.validation.shortNameDuplicate'));

            return;
        }

        setValidationMessage(null);
        onSubmit({...writeShift, name, shortName});
        close();
    };

    useEffect(() => {
        if (open === false) {
            setWriteShift(initialValue);
            setValidationMessage(null);
        }
    }, [open]);

    useEffect(() => {
        if (shiftType) {
            setWriteShift(shiftType);
        }

        setValidationMessage(null);
    }, [shiftType]);

    return open
        ? createPortal(
              <div className="fixed top-0 left-0 z-1002 h-screen w-screen bg-[#00000066]" onClick={() => close()}>
                  <div
                      className="absolute top-[50%] left-[50%] h-165.5 w-177.5 translate-x-[-50%] translate-y-[-50%] rounded-[1.25rem] bg-white px-10.5 py-8.75"
                      onClick={(e) => e.stopPropagation()}
                  >
                      <div className="flex items-center">
                          <h1 className="flex-1 font-apple text-[1.75rem] font-semibold text-[#150B3C]">
                              {shiftType ? t('feature.createShiftModal.editTitle') : t('feature.createShiftModal.createTitle')}
                          </h1>
                          <CancelIcon className="h-7.5 w-7.5 cursor-pointer" onClick={() => close()} />
                      </div>
                      <div className="mt-7.5 flex">
                          <div
                              className={`h-10 flex-1 cursor-pointer border-b-[.3125rem] text-center font-apple text-[1.25rem] font-medium ${
                                  !writeShift.isOff ? 'border-main-1 text-main-1' : 'border-sub-4.5 text-sub-3'
                              }`}
                              onClick={() => {
                                  if (writeShift.isDefault) return;

                                  setValidationMessage(null);
                                  setWriteShift({
                                      ...writeShift,
                                      isOff: false,
                                      isCounted: true,
                                      classification: 'OTHER_WORK',
                                      startTime: writeShift.startTime || '09:00',
                                      endTime: writeShift.endTime || '18:00',
                                  });
                              }}
                          >
                              {t('feature.createShiftModal.work')}
                          </div>
                          <div
                              className={`h-10 flex-1 cursor-pointer border-b-[.3125rem] text-center font-apple text-[1.25rem] font-medium ${
                                  writeShift.isOff ? 'border-main-1 text-main-1' : 'border-sub-4.5 text-sub-3'
                              }`}
                              onClick={() => {
                                  if (writeShift.isDefault) return;

                                  setValidationMessage(null);
                                  setWriteShift({
                                      ...writeShift,
                                      isOff: true,
                                      isCounted: false,
                                      classification: 'OTHER_LEAVE',
                                      startTime: '',
                                      endTime: '',
                                  });
                              }}
                          >
                              {t('feature.createShiftModal.leave')}
                          </div>
                      </div>
                      <div className="mt-6 w-[50%]">
                          <p className="mb-[.625rem] font-apple text-base text-sub-3">
                              {t('feature.createShiftModal.classification.label')}
                          </p>
                          <div className="relative">
                              <select
                                  value={writeShift.classification}
                                  aria-label={t('feature.createShiftModal.classification.label')}
                                  className="h-13.5 w-full cursor-pointer appearance-none rounded-[.625rem] border border-sub-4.5 bg-white px-4 pr-11 font-apple text-[1.1rem] font-medium text-sub-1 transition-colors outline-none focus:border-main-1"
                                  onChange={(event) => {
                                      const classification = event.target.value as TCreateShiftTypeDTO['classification'];
                                      const isOff =
                                          classification === 'OFF' || classification === 'ANNUAL_LEAVE' || classification === 'OTHER_LEAVE';

                                      setWriteShift({
                                          ...writeShift,
                                          classification,
                                          isOff,
                                          isCounted: !isOff,
                                          startTime: isOff ? '' : writeShift.startTime || '09:00',
                                          endTime: isOff ? '' : writeShift.endTime || '18:00',
                                      });
                                      setValidationMessage(null);
                                  }}
                              >
                                  {SHIFT_CLASSIFICATION_OPTIONS.map((option) => (
                                      <option key={option.value} value={option.value} className="font-apple font-medium">
                                          {t(option.labelKey)}
                                      </option>
                                  ))}
                              </select>
                              <ChevronDown
                                  className="pointer-events-none absolute top-1/2 right-4 h-5 w-5 -translate-y-1/2 text-sub-3"
                                  strokeWidth={2.25}
                                  aria-hidden="true"
                              />
                          </div>
                      </div>
                      <div className="flex gap-5">
                          <div className="w-[50%]">
                              <p className="mt-8.75 mb-[.625rem] font-apple text-base text-sub-3">{t('feature.createShiftModal.name')}</p>
                              <CompositionInput
                                  variant="foundation"
                                  fieldSize="md"
                                  className="h-13.5 px-6.25 font-apple text-[1.5rem] font-medium text-sub-1 outline-1 outline-sub-4 read-only:outline-sub-5 focus:outline-main-1"
                                  placeholder={
                                      writeShift.isOff
                                          ? t('feature.createShiftModal.leaveNamePlaceholder')
                                          : t('feature.createShiftModal.workNamePlaceholder')
                                  }
                                  value={writeShift.name}
                                  maxLength={12}
                                  onValueChange={(value) => {
                                      setWriteShift({...writeShift, name: value});
                                      setValidationMessage(null);
                                  }}
                              />
                          </div>
                          <div>
                              <div className="flex items-center gap-4">
                                  <p className="mt-8.75 mb-[.625rem] font-apple text-base text-sub-3">
                                      {t('feature.createShiftModal.shortName')}
                                  </p>
                                  <p className="mt-8.75 mb-[.625rem] font-apple text-[.75rem] text-main-2">
                                      {t('feature.createShiftModal.shortNameHint')}
                                  </p>
                              </div>
                              <CompositionInput
                                  variant="foundation"
                                  fieldSize="md"
                                  className="h-13.5 w-18 px-0 text-center font-apple text-[1.5rem] font-medium text-sub-1 outline-1 outline-sub-4 read-only:outline-sub-5 focus:outline-main-1"
                                  value={writeShift.shortName}
                                  readOnly={writeShift.isDefault}
                                  onValueChange={(value) => {
                                      if (hasInvalidShiftShortNameLengthInput(value)) {
                                          setWriteShift({...writeShift, shortName: value});
                                          setValidationMessage(t('page.wardSettings.shiftTypes.validation.shortNameLength'));

                                          return;
                                      }

                                      const shortName = normalizeShiftShortNameInput(value);

                                      setWriteShift({...writeShift, shortName});
                                      setValidationMessage(null);
                                  }}
                              />
                          </div>
                      </div>
                      {!writeShift.isOff && (
                          <div className="w-[40%]">
                              <p className="mt-7.5 mb-[.625rem] font-apple text-base text-sub-3">
                                  {t('feature.createShiftModal.workTime')}
                              </p>
                              <div className="flex items-center gap-[.9375rem]">
                                  <TimeInput
                                      className="h-13.5 w-35 text-center text-[1.5rem]"
                                      initTime={writeShift.startTime}
                                      onTimeChange={(time) => {
                                          setWriteShift({...writeShift, startTime: time});
                                          setValidationMessage(null);
                                      }}
                                  />
                                  <p className="font-poppins text-[1.5rem] text-sub-3">~</p>
                                  <TimeInput
                                      className="h-13.5 w-35 text-center text-[1.5rem]"
                                      initTime={writeShift.endTime}
                                      onTimeChange={(time) => {
                                          setWriteShift({...writeShift, endTime: time});
                                          setValidationMessage(null);
                                      }}
                                  />
                              </div>
                              <ValidationMessage message={validationMessage} className="mt-3" />
                          </div>
                      )}
                      {writeShift.isOff ? <ValidationMessage message={validationMessage} className="mt-4" /> : null}
                      <div className="flex flex-col items-start">
                          <p className="mt-7.5 mb-[.625rem] font-apple text-base text-sub-3">
                              {t('feature.createShiftModal.backgroundColor')}
                          </p>
                          <div className="flex flex-1 items-center gap-17.5">
                              <label
                                  htmlFor={`pick_background_color`}
                                  className={`h-13.75 w-13.75 rounded-full border-[.0625rem] border-sub-4.5`}
                                  style={{backgroundColor: writeShift.color}}
                              />
                              <input
                                  id={`pick_background_color`}
                                  className="absolute h-13.75 w-13.75 opacity-0"
                                  type="color"
                                  value={writeShift.color}
                                  onChange={(e) => setWriteShift({...writeShift, color: e.target.value})}
                              />
                          </div>
                      </div>
                      <div className="flex">
                          {!shiftType?.isDefault && (
                              <Button
                                  className="absolute right-31.75 bottom-7.5 h-10 w-18.75 border-sub-2.5 text-[1.25rem] font-semibold text-sub-2.5"
                                  variant="outline"
                                  onClick={() => {
                                      onDelete();
                                      close();
                                  }}
                              >
                                  {t('feature.createShiftModal.delete')}
                              </Button>
                          )}
                          <Button
                              className="absolute right-10.5 bottom-7.5 h-10 w-18.75 text-[1.25rem] font-semibold"
                              variant="outline"
                              onClick={handleSubmit}
                          >
                              {t('feature.createShiftModal.save')}
                          </Button>
                      </div>
                  </div>
              </div>,

              modalRoot!,
          )
        : null;
}

export default CreateShiftModal;
