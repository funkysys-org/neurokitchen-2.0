import { useLocale, Locale } from '../i18n';

const LABELS: Record<Locale, string> = { en: 'EN', it: 'IT' };

export function LanguageSwitcher() {
  const { locale, setLocale } = useLocale();

  return (
    <div className="flex items-center gap-0.5 bg-surface-100 rounded-lg p-0.5">
      {(['it', 'en'] as Locale[]).map(l => (
        <button
          key={l}
          onClick={() => setLocale(l)}
          className={`px-2.5 py-1 rounded-md text-xs font-semibold tracking-wide transition-all duration-150 ${
            locale === l
              ? 'bg-white text-gray-800 shadow-sm'
              : 'text-gray-400 hover:text-gray-600'
          }`}
        >
          {LABELS[l]}
        </button>
      ))}
    </div>
  );
}
