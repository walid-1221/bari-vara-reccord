import { useState } from 'react';
import { Building2, Check, KeyRound, Lock, Mail, ShieldCheck, User as UserIcon } from 'lucide-react';
import { LIMITS, type WorkspaceMode } from '../types/ledger';

interface AuthLandingProps {
  selectedMode: WorkspaceMode;
  onSelectMode: (mode: WorkspaceMode) => void;
  onLogin: (payload: {
    email: string;
    password: string;
    preferredMode: WorkspaceMode;
  }) => Promise<void>;
  onRegister: (payload: {
    displayName: string;
    email: string;
    password: string;
    preferredMode: WorkspaceMode;
  }) => Promise<void>;
  isSubmitting: boolean;
  authError: string | null;
}

export function AuthLanding({
  selectedMode,
  onSelectMode,
  onLogin,
  onRegister,
  isSubmitting,
  authError,
}: AuthLandingProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (authTab === 'login') {
      await onLogin({
        email,
        password,
        preferredMode: selectedMode,
      });
    } else {
      await onRegister({
        displayName,
        email,
        password,
        preferredMode: selectedMode,
      });
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Clean 3-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200 px-6 lg:px-10 py-4 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          RentLedger
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a href="#workflow" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            How It Works
          </a>
          <a href="#roles" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Owner &amp; Tenant Access
          </a>
        </nav>
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setAuthTab(authTab === 'login' ? 'register' : 'login')}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {authTab === 'login' ? 'Create Account' : 'Sign In'}
          </button>
        </div>
      </header>

      {/* Main Split Frame */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left Column: Primary Focal Sign-In & Role Choice */}
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="space-y-3">
              <p className="text-sm font-medium text-teal-700">
                Multi-Family Rent, Gas, WASA &amp; Service Charge Ledger
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
                Clear monthly records for owners and every family on the property.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Add your property once, share an access code with all 11 families, and approve monthly rent, gas, WASA, and service charge payments the exact day they arrive.
              </p>
            </div>

            {/* Auth Card + Role Intent Selector */}
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              {/* Sign In / Create Account Switcher */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  className={`px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    authTab === 'login'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className={`px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    authTab === 'register'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {/* Portal Role Choice */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Portal Mode
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => onSelectMode('owner')}
                    className={`px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      selectedMode === 'owner'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Property Owner
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectMode('tenant')}
                    className={`px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      selectedMode === 'tenant'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tenant (Resident)
                  </button>
                </div>
              </div>

              {authTab === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={LIMITS.PERSON_NAME_MAX}
                      placeholder="e.g. Mahmud Walid"
                      required
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    maxLength={LIMITS.EMAIL_MAX}
                    placeholder="name@example.com"
                    required
                    autoComplete="email"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={6}
                    maxLength={128}
                    placeholder={authTab === 'register' ? 'At least 6 characters' : 'Enter password'}
                    required
                    autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>

              {authError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <span>
                  {isSubmitting
                    ? authTab === 'login'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : authTab === 'login'
                      ? `Sign In as ${selectedMode === 'owner' ? 'Owner' : 'Tenant'}`
                      : `Create ${selectedMode === 'owner' ? 'Owner' : 'Tenant'} Account`}
                </span>
              </button>
            </form>
          </div>

          {/* Right Column: Architectural Visual */}
          <div className="lg:col-span-6 flex">
            <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-white flex flex-col">
              <div className="relative flex-1 min-h-[280px] lg:min-h-[420px] bg-slate-100">
                {!imgFailed ? (
                  <img
                    src="/src/assets/images/residential_apartment_building_1795794967548.jpg"
                    alt="Multi-family residential apartment building with warm timber balconies and sunlit courtyard"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-slate-500 gap-3">
                    <Building2 className="w-12 h-12 text-slate-400" />
                    <p className="text-sm font-medium text-slate-600">Multi-Family Residential Ledger</p>
                  </div>
                )}
              </div>
              <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-between gap-4 text-xs text-slate-500">
                <span>11-Family Building Ready</span>
                <span>Rent · Gas · WASA · Service Charge</span>
              </div>
            </div>
          </div>
        </div>

        {/* Concise Workflow Section */}
        <section id="workflow" className="mt-16 pt-12 border-t border-slate-200">
          <div id="roles" className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
              <div className="flex items-center gap-2.5 text-slate-900 font-semibold text-base">
                <KeyRound className="w-4 h-4 text-teal-700 shrink-0" />
                <span>01. Property &amp; Access Code</span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Owner adds the building, sets up all 11 family flats, and receives an 8-character access code to share with residents.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
              <div className="flex items-center gap-2.5 text-slate-900 font-semibold text-base">
                <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
                <span>02. Payment &amp; Maintain Cost</span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Residents submit Rent, Gas, WASA, and Service Charge amounts, while assigned Moderators log maintenance bills and receipts.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
              <div className="flex items-center gap-2.5 text-slate-900 font-semibold text-base">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                <span>03. Same-Day Approval &amp; History</span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                When the owner accepts a request, that exact date is permanently recorded in the monthly ledger and full-year matrix.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-5">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>RentLedger · Multi-Family Property Accounting</span>
          <span className="inline-flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-teal-700" />
            MongoDB Cloud Ledger · Role-Verified Access
          </span>
        </div>
      </footer>
    </div>
  );
}
