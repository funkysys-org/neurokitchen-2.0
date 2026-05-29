import { useState, FormEvent } from 'react';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { useLocale } from '../i18n';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

function NeuroKitchenLogo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} xmlns="http://www.w3.org/2000/svg">
      <path d="M 16.694338,55.361005 C 16.312452,54.979119 16,53.616667 16,52.333333 V 50 H 30.066422 44.132845 L 43.816422,52.75 43.5,55.5 30.444338,55.777672 c -7.180613,0.152719 -13.368113,-0.03478 -13.75,-0.416667 z M 16,43.125 C 16,40.737281 15.49683,40.149366 13.03125,39.65625 6.042012,38.258402 3.958496,31.887658 8.880773,26.965381 c 1.584425,-1.584425 3.176531,-4.4573 3.538013,-6.384167 C 14.248669,10.827103 27.977289,6.6157672 35.429741,13.522467 37.038956,15.013837 39.29643,16 41.101182,16 47.273952,16 54,21.735915 54,27 54,30.293768 50.882209,34.492432 46.911704,36.54566 44.43709,37.825332 44,38.647965 44,42.02568 V 46 H 30 16 Z" fill="white" />
      <path d="m 34.900642,37.207345 c -1.418635,-0.05917 -2.242271,-0.908608 -2.235632,-2.30568 0.0028,-0.598375 -0.434562,-1.628451 -0.972009,-2.289054 -1.349693,-1.658978 -0.570964,-2.402362 1.023576,-0.977118 0.634934,0.567542 1.643606,1.052278 2.241469,1.077215 1.39587,0.05822 2.206162,0.920396 2.199414,2.340252 -0.0029,0.61822 -0.259231,1.366404 -0.569544,1.662633 -0.310312,0.296226 -1.069586,0.517517 -1.687276,0.491753 z m 0.574883,-2.786665 c -0.372578,-0.390293 -0.746934,-0.405906 -1.12307,-0.04684 -0.376138,0.359066 -0.377917,0.733743 -0.0053,1.124035 0.372577,0.390292 0.746935,0.405907 1.123072,0.04684 0.376136,-0.359064 0.377914,-0.733742 0.0053,-1.124034 z m -5.642047,5.385962 c -0.617689,-0.02576 -1.374562,-0.310289 -1.681938,-0.632281 -0.307375,-0.321989 -0.556462,-1.091253 -0.553526,-1.709472 0.0029,-0.618219 -0.146541,-1.283135 -0.332171,-1.477591 -0.185631,-0.194457 -0.34428,-1.301815 -0.352555,-2.107236 l -0.01505,-2.107236 -2.104265,-0.112842 c -1.157347,-0.06206 -2.256145,-0.271941 -2.441775,-0.466398 -0.185631,-0.194457 -0.842892,-0.374637 -1.46058,-0.400398 -1.429814,-0.05964 -2.242262,-0.910716 -2.235465,-2.341754 0.0029,-0.61822 0.259231,-1.366403 0.569544,-1.662631 0.726573,-0.693595 2.649514,-0.613391 3.369211,0.140526 0.307377,0.321991 0.556464,1.091254 0.55353,1.709473 -0.0071,1.485811 0.131955,1.586496 2.267271,1.642168 1.602308,0.04178 2.011707,-0.132241 3.376698,-1.435278 1.386711,-1.32377 1.551191,-1.678673 1.533505,-3.308807 -0.02332,-2.149449 -0.0728,-2.223042 -1.535428,-2.284045 -0.617688,-0.02576 -1.37456,-0.310291 -1.681937,-0.632283 -0.719697,-0.753916 -0.710556,-2.678507 0.01602,-3.372101 0.726573,-0.693595 2.649514,-0.613391 3.369211,0.140525 0.307377,0.321992 0.556464,1.091255 0.553529,1.709475 -0.0029,0.618216 0.14654,1.283133 0.332171,1.47759 0.18563,0.194456 0.344279,1.301812 0.352555,2.460791 l 0.01504,2.107237 2.104268,0.112841 c 1.157345,0.06206 2.256144,0.271942 2.441775,0.4664 0.18563,0.194455 0.842892,0.374635 1.460579,0.400399 0.61769,0.02576 1.374562,0.310289 1.681937,0.632279 0.307376,0.321991 0.556464,1.091255 0.553527,1.709474 -0.0029,0.618219 -0.259229,1.366402 -0.569542,1.662631 -0.310312,0.296227 -1.069587,0.517517 -1.687276,0.491753 -0.617688,-0.02576 -1.37456,-0.310291 -1.681937,-0.632282 -0.307375,-0.321989 -0.556462,-1.091252 -0.553527,-1.709471 0.0071,-1.485809 -0.131955,-1.586496 -2.267274,-1.642169 -1.602306,-0.04177 -2.011707,0.132241 -3.376697,1.435277 -1.386712,1.32377 -1.551191,1.678672 -1.533505,3.308811 0.02332,2.149447 0.0728,2.223039 1.535429,2.284043 1.429812,0.05964 2.24226,0.910713 2.235464,2.341753 -0.0029,0.61822 -0.259231,1.366404 -0.569543,1.662632 -0.310313,0.296228 -1.069586,0.517518 -1.687276,0.491754 z m 0.574881,-2.786666 c -0.372576,-0.390291 -0.746932,-0.405904 -1.123069,-0.04684 -0.376136,0.359065 -0.377917,0.733743 -0.0053,1.124034 0.372578,0.390293 0.746935,0.405907 1.123072,0.04684 0.376136,-0.359064 0.377916,-0.733742 0.0053,-1.124035 z m 7.898867,-7.540348 c -0.372577,-0.390291 -0.746935,-0.405903 -1.12307,-0.04684 -0.376136,0.359064 -0.377916,0.733741 -0.0053,1.124032 0.372578,0.390293 0.746934,0.405908 1.12307,0.04684 0.376136,-0.359063 0.377917,-0.733743 0.0053,-1.124036 z M 21.466503,27.652964 c -0.372577,-0.390292 -0.746934,-0.405906 -1.12307,-0.04684 -0.376137,0.359064 -0.377917,0.733743 -0.0053,1.124035 0.372578,0.390293 0.746935,0.405906 1.123072,0.04684 0.376136,-0.359064 0.377916,-0.733742 0.0053,-1.124035 z m 7.898866,-7.540348 c -0.372577,-0.390292 -0.746935,-0.405904 -1.123071,-0.04684 -0.376136,0.359064 -0.377915,0.733741 -0.0053,1.124033 0.372578,0.390293 0.746934,0.405907 1.12307,0.04684 0.376136,-0.359063 0.377918,-0.733742 0.0053,-1.124035 z m -6.259637,17.164905 c -0.61769,-0.02576 -1.374562,-0.31029 -1.681938,-0.632281 -0.719697,-0.753916 -0.710557,-2.678509 0.01602,-3.372103 0.726572,-0.693594 2.649515,-0.61339 3.369212,0.140526 0.719698,0.753917 0.710556,2.67851 -0.01601,3.372103 -0.310313,0.296229 -1.069589,0.517517 -1.687275,0.491755 z m 0.57488,-2.786665 c -0.372578,-0.390293 -0.746934,-0.405907 -1.12307,-0.04684 -0.376138,0.359065 -0.377917,0.733743 -0.0053,1.124035 0.372577,0.390292 0.746933,0.405906 1.123071,0.04684 0.376136,-0.359064 0.377916,-0.733741 0.0053,-1.124033 z m 11.837622,-9.062452 c -0.617688,-0.02576 -1.37456,-0.310291 -1.681936,-0.632282 -0.307375,-0.321989 -0.556464,-1.091254 -0.553528,-1.709471 0.0029,-0.61822 0.259231,-1.366403 0.569544,-1.662631 0.726572,-0.693595 2.649515,-0.61339 3.369212,0.140525 0.307376,0.321991 0.556463,1.091254 0.553527,1.709474 -0.0029,0.618217 -0.259231,1.366403 -0.569543,1.66263 -0.310313,0.296229 -1.069588,0.517517 -1.687276,0.491755 z m 0.574882,-2.786666 c -0.372578,-0.390292 -0.746934,-0.405907 -1.123071,-0.04684 -0.376137,0.359065 -0.377916,0.733743 -0.0053,1.124035 0.372577,0.390293 0.746933,0.405907 1.12307,0.04684 0.376137,-0.359064 0.377916,-0.733741 0.0053,-1.124034 z m -8.99778,4.871247 c -0.212332,-0.0089 -0.805206,-0.455181 -1.317499,-0.991833 -0.558867,-0.585438 -1.380672,-0.994467 -2.054516,-1.022573 -0.617688,-0.02576 -1.374559,-0.310289 -1.681935,-0.63228 -0.307377,-0.321991 -0.556463,-1.091253 -0.553529,-1.709472 0.0068,-1.43104 0.827008,-2.214022 2.256819,-2.154385 1.418638,0.05917 2.242271,0.908606 2.235632,2.305679 -0.0028,0.598377 0.424842,1.618269 0.95041,2.266428 0.914615,1.127957 0.986353,1.972713 0.164614,1.93844 z m -2.797132,-4.80107 c -0.372577,-0.390292 -0.746933,-0.405907 -1.12307,-0.04684 -0.376137,0.359065 -0.377916,0.733743 -0.0053,1.124035 0.372578,0.390293 0.746933,0.405906 1.123071,0.04684 0.376136,-0.359064 0.377916,-0.73374 0.0053,-1.124033 z" fill="rgba(208,208,208,0.9)" strokeWidth="0.397275" />
    </svg>
  );
}

interface Props {
  onLogin: (token: string, user: AuthUser) => void;
}

export interface AuthUser {
  id: number;
  username: string;
  first_name?: string;
  last_name?: string;
}

export function Login({ onLogin }: Props) {
  const { t } = useLocale();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const FOOD_FEATURES = [
    { icon: '🥦', label: t.login_feature_inventory },
    { icon: '🍽️', label: t.login_feature_mealplan },
    { icon: '🛒', label: t.login_feature_shopping },
    { icon: '🤖', label: t.login_feature_chat },
  ];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json() as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error ?? t.login_error_default);
        return;
      }
      onLogin(data.token, data.user);
    } catch {
      setError(t.login_error_network);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* Left panel — hero */}
      <div
        className="hidden lg:flex lg:w-1/2 xl:w-3/5 relative flex-col justify-between p-12 overflow-hidden"
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e3a2f 50%, #14532d 100%)',
        }}
      >
        {/* Background photo */}
        <img
          src="https://images.pexels.com/photos/1640777/pexels-photo-1640777.jpeg?auto=compress&cs=tinysrgb&w=1920&q=80"
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-25"
        />
        {/* Gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-br from-black/60 via-black/30 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />

        {/* Brand */}
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center">
              <NeuroKitchenLogo className="w-7 h-7" />
            </div>
            <span className="text-white font-semibold text-lg tracking-wide">NeuroKitchen</span>
          </div>
        </div>

        {/* Hero copy */}
        <div className="relative z-10 max-w-lg">
          <h2 className="text-4xl xl:text-5xl font-bold text-white leading-tight mb-4">
            {t.login_hero_heading_1}<br />
            <span className="text-emerald-400">{t.login_hero_heading_2}</span>{' '}
            {t.login_hero_heading_3}
          </h2>
          <p className="text-white/70 text-lg leading-relaxed mb-10">
            {t.login_hero_description}
          </p>

          {/* Feature pills */}
          <div className="flex flex-wrap gap-3">
            {FOOD_FEATURES.map(f => (
              <div
                key={f.label}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 text-white text-sm font-medium"
              >
                <span>{f.icon}</span>
                {f.label}
              </div>
            ))}
          </div>
        </div>

        {/* Bottom credit */}
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-white/20" />
            <span className="text-white/40 text-xs">{t.login_powered_by}</span>
            <div className="h-px flex-1 bg-white/20" />
          </div>
        </div>
      </div>

      {/* Right panel — form */}
      <div className="flex-1 flex flex-col min-h-screen bg-white relative">
        {/* Mobile background */}
        <div className="lg:hidden absolute inset-0 overflow-hidden">
          <img
            src="https://images.pexels.com/photos/1640777/pexels-photo-1640777.jpeg?auto=compress&cs=tinysrgb&w=800&q=80"
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-10"
          />
        </div>

        {/* Language switcher — top right */}
        <div className="relative z-10 flex justify-end p-4">
          <LanguageSwitcher />
        </div>

        <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 sm:p-10 pt-0">
          {/* Mobile brand */}
          <div className="lg:hidden text-center mb-10">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gray-900 shadow-xl mb-4">
              <NeuroKitchenLogo className="w-10 h-10" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900">NeuroKitchen</h1>
            <p className="text-sm text-gray-500 mt-1">{t.login_mobile_tagline}</p>
          </div>

          {/* Desktop heading */}
          <div className="hidden lg:block text-center mb-8 w-full max-w-sm">
            <h2 className="text-2xl font-bold text-gray-900 tracking-tight">{t.login_welcome}</h2>
            <p className="text-sm text-gray-500 mt-1.5">{t.login_subtitle}</p>
          </div>

          {/* Form card */}
          <div className="w-full max-w-sm">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-xl p-8">
              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    {t.login_username_label}
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    className="w-full px-4 py-3 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent placeholder:text-gray-400 transition-all duration-150"
                    placeholder={t.login_username_placeholder}
                    autoComplete="username"
                    autoFocus
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    {t.login_password_label}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      className="w-full px-4 py-3 pr-11 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent placeholder:text-gray-400 transition-all duration-150"
                      placeholder="••••••••"
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(v => !v)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 animate-fade-in flex items-start gap-2">
                    <span className="mt-0.5 flex-shrink-0">⚠</span>
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !username || !password}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition-all duration-150 shadow-sm hover:shadow-md"
                >
                  {loading ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  {loading ? t.login_signing_in : t.login_sign_in}
                </button>
              </form>
            </div>

            <p className="text-center text-xs text-gray-400 mt-5 leading-relaxed">
              {t.login_help}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="relative z-10 pb-6 text-center">
          <p className="text-xs text-gray-300">{t.login_footer}</p>
        </div>
      </div>
    </div>
  );
}
