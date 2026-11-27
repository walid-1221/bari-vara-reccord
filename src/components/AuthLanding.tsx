import { useState } from 'react';
import { Building2, Check, KeyRound, ShieldCheck } from 'lucide-react';
import type { WorkspaceMode } from '../types/ledger';

interface AuthLandingProps {
  selectedMode: WorkspaceMode;
  onSelectMode: (mode: WorkspaceMode) => void;
  onSignIn: (mode: WorkspaceMode) => Promise<void>;
  isSigningIn: boolean;
  authError: string | null;
}

export function AuthLanding({
  selectedMode,
  onSelectMode,
  onSignIn,
  isSigningIn,
  authError,
}: AuthLandingProps) {
  const [imgFailed, setImgFailed] = useState(false);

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
            disabled={isSigningIn}
            onClick={() => void onSignIn(selectedMode)}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </header>

      {/* Main Split Frame */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left Column: Primary Focal Sign-In & Role Choice */}
          <div className="lg:col-span-6 flex flex-col justify-center space-y-8">
            <div className="space-y-4">
              <p className="text-sm font-medium text-teal-700">
                Multi-Family Rent, Gas &amp; WASA Ledger
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
                Clear monthly records for owners and every family on the property.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Add your property once, share a single access code with all 11 families, and approve monthly rent, gas, and WASA bill payments the exact day they arrive.
              </p>
            </div>

            {/* Role Intent Selector */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-slate-900">
                  Choose your portal to sign in
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => onSelectMode('owner')}
                    className={`px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
                    className={`px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      selectedMode === 'tenant'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tenant (Resident)
                  </button>
                </div>
              </div>

              <p className="text-sm text-slate-600 leading-relaxed">
                {selectedMode === 'owner'
                  ? 'Manage properties and family units, generate tenant access codes, review payment requests, and keep a permanent monthly ledger.'
                  : 'Enter your property access code, write the rent, gas, and WASA amounts you paid, and track your owner-approved monthly receipts.'}
              </p>

              {authError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {authError}
                </div>
              )}

              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void onSignIn(selectedMode)}
                className="w-full flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>
                  {isSigningIn
                    ? 'Connecting with Google...'
                    : `Continue with Google as ${selectedMode === 'owner' ? 'Owner' : 'Tenant'}`}
                </span>
              </button>
            </div>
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
                <span>Rent · Gas · WASA Monthly Tracking</span>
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
                <span>02. Tenant Payment Request</span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Rental residents log in with the code, enter the exact Rent, Gas, and WASA amounts paid, and submit for confirmation.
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
            Verified Google Sign-In &amp; Cloud Ledger Sync
          </span>
        </div>
      </footer>
    </div>
  );
}
