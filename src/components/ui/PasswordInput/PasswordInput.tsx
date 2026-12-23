import { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';

interface PasswordInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  autoComplete?: string;
  showLockIcon?: boolean;
  variant?: 'dark' | 'adaptive';
  ariaLabel?: string;
  className?: string;
}

export function PasswordInput({
  id,
  value,
  onChange,
  placeholder = '••••••••',
  required = false,
  autoComplete,
  showLockIcon = false,
  variant = 'adaptive',
  ariaLabel,
  className = '',
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  const baseInputClasses =
    variant === 'dark'
      ? 'w-full rounded-xl border border-zinc-700 bg-zinc-950 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#F37321] focus:outline-none'
      : 'w-full rounded-xl border border-zinc-300 bg-white py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white dark:placeholder:text-zinc-500';

  const padStart = showLockIcon ? 'ps-10' : 'ps-3';

  return (
    <div className={`relative ${className}`}>
      {showLockIcon && (
        <Lock className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
      )}
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        autoComplete={autoComplete}
        aria-label={ariaLabel}
        className={`${baseInputClasses} ${padStart} pe-10`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Скрий паролата' : 'Покажи паролата'}
        aria-pressed={visible}
        title={visible ? 'Скрий паролата' : 'Покажи паролата'}
        className={`absolute end-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg transition focus-visible:outline-2 focus-visible:outline-[#F37321] ${
          variant === 'dark'
            ? 'text-zinc-400 hover:bg-zinc-800 hover:text-white'
            : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white'
        }`}
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
