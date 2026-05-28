import { useState, useEffect } from 'react';
import { CheckCircle, XCircle, RefreshCw, Server } from 'lucide-react';

type Status = 'idle' | 'checking' | 'ok' | 'error';

export function Settings() {
  const [status, setStatus] = useState<Status>('idle');
  const [grocyVersion, setGrocyVersion] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const checkConnection = async () => {
    setStatus('checking');
    setErrorMsg(null);
    try {
      const res = await fetch('/api/health');
      if (!res.ok) throw new Error('Health check failed');
      await res.json();

      // Try to reach Grocy system info
      const grocyRes = await fetch('/api/grocy/system/info');
      if (!grocyRes.ok) throw new Error(`Grocy returned ${grocyRes.status}`);
      const grocyData = await grocyRes.json() as { grocy_version?: { Version: string } };
      setGrocyVersion(grocyData.grocy_version?.Version ?? 'Unknown');
      setStatus('ok');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unknown error');
      setStatus('error');
    }
  };

  useEffect(() => { checkConnection(); }, []);

  return (
    <div className="max-w-xl animate-fade-in">
      <div className="card p-6 space-y-6">
        <div>
          <h2 className="font-semibold text-gray-800 mb-1">Connection Status</h2>
          <p className="text-sm text-gray-500">
            Grocy API URL and credentials are configured via environment variables in the server.
          </p>
        </div>

        {/* Status card */}
        <div className={`flex items-start gap-4 p-4 rounded-xl border ${
          status === 'ok' ? 'bg-success-50 border-success-100' :
          status === 'error' ? 'bg-danger-50 border-danger-100' :
          'bg-surface-50 border-surface-200'
        }`}>
          <div className="flex-shrink-0 mt-0.5">
            {status === 'checking' && <RefreshCw className="w-5 h-5 text-gray-400 animate-spin" />}
            {status === 'ok' && <CheckCircle className="w-5 h-5 text-success-600" />}
            {status === 'error' && <XCircle className="w-5 h-5 text-danger-600" />}
            {status === 'idle' && <Server className="w-5 h-5 text-gray-400" />}
          </div>
          <div className="flex-1 min-w-0">
            <p className={`text-sm font-medium ${
              status === 'ok' ? 'text-success-700' :
              status === 'error' ? 'text-danger-700' :
              'text-gray-600'
            }`}>
              {status === 'checking' ? 'Checking connection...' :
               status === 'ok' ? `Connected to Grocy${grocyVersion ? ` v${grocyVersion}` : ''}` :
               status === 'error' ? 'Connection failed' :
               'Not checked'}
            </p>
            {errorMsg && <p className="text-xs text-danger-600 mt-0.5">{errorMsg}</p>}
          </div>
          <button
            onClick={checkConnection}
            disabled={status === 'checking'}
            className="btn-ghost text-xs flex-shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${status === 'checking' ? 'animate-spin' : ''}`} />
            Test
          </button>
        </div>

        {/* Config info */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Configuration</h3>
          <div className="space-y-2">
            {[
              { label: 'Grocy API URL', env: 'GROCY_BASE_URL' },
              { label: 'Grocy API Key', env: 'GROCY_API_KEY', secret: true },
              { label: 'Hermes Agent URL', env: 'HERMES_BASE_URL' },
              { label: 'Hermes API Key', env: 'HERMES_API_KEY', secret: true },
            ].map(({ label, env, secret }) => (
              <div key={env} className="flex items-center justify-between p-3 bg-surface-50 rounded-lg border border-surface-200">
                <div>
                  <span className="text-sm font-medium text-gray-700">{label}</span>
                  <span className="text-xs text-gray-400 font-mono block">{env}</span>
                </div>
                <span className={`badge ${secret ? 'badge-neutral' : 'badge-success'}`}>
                  {secret ? 'Secret' : 'Configured'}
                </span>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-400 leading-relaxed">
            To change these values, update the <code className="bg-surface-100 px-1 py-0.5 rounded text-xs">.env</code> file and restart the Docker container.
          </p>
        </div>

        {/* About */}
        <div className="border-t border-surface-100 pt-4">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">About</h3>
          <div className="space-y-1.5 text-sm text-gray-500">
            <p>Grocy Frontend — minimalist interface for Grocy household management</p>
            <p>AI powered by Hermes (Nous Research) via OpenAI-compatible API</p>
          </div>
        </div>
      </div>
    </div>
  );
}
