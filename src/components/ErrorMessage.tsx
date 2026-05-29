import { AlertCircle, RefreshCw } from 'lucide-react';
import { useLocale } from '../i18n';

interface ErrorMessageProps {
  message: string;
  onRetry?: () => void;
}

export function ErrorMessage({ message, onRetry }: ErrorMessageProps) {
  const { t } = useLocale();
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center animate-fade-in">
      <div className="w-12 h-12 rounded-2xl bg-danger-50 flex items-center justify-center mb-3">
        <AlertCircle className="w-6 h-6 text-danger-500" />
      </div>
      <p className="text-sm text-gray-600 mb-3 max-w-sm">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="btn-secondary text-xs">
          <RefreshCw className="w-3.5 h-3.5" />
          {t.retry}
        </button>
      )}
    </div>
  );
}
