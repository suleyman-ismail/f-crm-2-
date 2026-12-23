import { createContext, useContext } from 'react';

export type PushPermissionState = 'unsupported' | 'default' | 'granted' | 'denied';

export interface PushControlsValue {
  pushState: PushPermissionState;
  isIos: boolean;
  onEnablePush: () => Promise<{ ok: boolean; message: string }>;
  onSendTestPush: () => Promise<{ ok: boolean; message: string }>;
}

const DEFAULT_PUSH_CONTROLS: PushControlsValue = {
  pushState: 'granted',
  isIos: false,
  onEnablePush: async () => ({ ok: false, message: 'Услугата за известия не е готова.' }),
  onSendTestPush: async () => ({ ok: false, message: 'Услугата за известия не е готова.' }),
};

export const PushControlsContext = createContext<PushControlsValue>(DEFAULT_PUSH_CONTROLS);

export function usePushControls(): PushControlsValue {
  return useContext(PushControlsContext);
}
