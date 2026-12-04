import {createContext} from 'react';
import type {TBeforeTrialRegistration} from './trial-editor-return';

/** Editor hosts preserve the current draft before any nested quota notice opens card registration. */
export const TrialRegistrationContext = createContext<TBeforeTrialRegistration | undefined>(undefined);
