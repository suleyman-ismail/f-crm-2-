import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Възникна неочаквана грешка на екрана.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('F CRM ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
          <div className="max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <AlertTriangle className="mx-auto h-10 w-10 text-[#F37321]" />
            <h2 className="mt-3 text-lg font-bold text-zinc-900 dark:text-white">
              Възникна грешка на екрана
            </h2>
            <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="kcrm-orange-btn mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm"
            >
              <RotateCw className="h-4 w-4" />
              Презареди приложението
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
