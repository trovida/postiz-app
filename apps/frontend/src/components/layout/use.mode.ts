'use client';

import useCookie from 'react-use-cookie';
import { useVariables } from '@gitroom/react/helpers/variable.context';

export type Mode = 'light' | 'dark';

// Trovida: light is the default. Stock Postiz defaulted to dark in five
// separate places, so changing one left charts and icons dark on a first visit.
export const DEFAULT_MODE: Mode = 'light';

/**
 * The colour mode. In Trovida mode it is always light: the toggle is hidden,
 * and a `mode=dark` cookie left from before must not keep parts of the UI dark.
 */
export const useMode = () => {
  const { trovidaMode } = useVariables();
  const [cookieMode, setMode] = useCookie('mode', DEFAULT_MODE);
  const mode: Mode = trovidaMode ? 'light' : (cookieMode as Mode);
  return [mode, setMode] as const;
};
