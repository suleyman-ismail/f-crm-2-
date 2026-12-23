import { useEffect, useState } from 'react';

const KEYBOARD_HEIGHT_THRESHOLD_PX = 140;
const MOBILE_BREAKPOINT_PX = 1024;

function isTextInputElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return ![
      'button',
      'checkbox',
      'radio',
      'submit',
      'reset',
      'file',
      'range',
      'color',
    ].includes(type);
  }
  return (el as HTMLElement).isContentEditable === true;
}

/**
 * Detects when an on-screen mobile virtual keyboard is open so fixed bottom navigation
 * can hide cleanly instead of crowding the viewport.
 */
export function useMobileKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const evaluate = () => {
      if (window.innerWidth >= MOBILE_BREAKPOINT_PX) {
        setKeyboardOpen(false);
        return;
      }

      const activeEditable = isTextInputElement(document.activeElement);
      const vv = window.visualViewport;
      if (vv && typeof vv.height === 'number' && window.innerHeight > 0) {
        const shrunk = window.innerHeight - vv.height > KEYBOARD_HEIGHT_THRESHOLD_PX;
        setKeyboardOpen(shrunk && activeEditable);
        return;
      }

      setKeyboardOpen(activeEditable);
    };

    const vv = window.visualViewport;
    vv?.addEventListener('resize', evaluate);
    window.addEventListener('focusin', evaluate);
    window.addEventListener('focusout', evaluate);
    window.addEventListener('resize', evaluate);

    return () => {
      vv?.removeEventListener('resize', evaluate);
      window.removeEventListener('focusin', evaluate);
      window.removeEventListener('focusout', evaluate);
      window.removeEventListener('resize', evaluate);
    };
  }, []);

  return keyboardOpen;
}
