import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  Plus,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  cancelPendingPaymentRequest,
  joinPropertyWithCode,
  lookupAccessCode,
  submitTenantPaymentRequest,
  updateMembershipUnit,
} from '../lib/firestoreService';
import {
  type AccessCodeDoc,
  formatDateLabel,
  formatMoney,
  formatMonthLabel,
  getCurrentMonthKey,
  LIMITS,
  type MembershipDoc,
  PAYMENT_METHODS,
  type PaymentMethod,
  type PaymentRequestDoc,
} from '../types/ledger';

interface TenantPortalProps {
  user: User;
  activeTab: 'submit' | 'history' | 'unit';
  onChangeTab: (tab: 'submit' | 'history' | 'unit') => void;
  memberships: MembershipDoc[];
  paymentRequests: PaymentRequestDoc[];
  loading: boolean;
}

export function TenantPortal({
  user,
  activeTab,
  onChangeTab,
  memberships,
  paymentRequests,
  loading,
}: TenantPortalProps) {
  const activeMemberships = useMemo(
    () => memberships.filter((m) => m.status === 'active'),
    [memberships],
  );

  const [selectedMembershipId, setSelectedMembershipId] = useState<string>('');
  const currentMembership = useMemo(() => {
    if (activeMemberships.length === 0) return null;
    return (
      activeMemberships.find((m) => m.id === selectedMembershipId) ||
      activeMemberships[0]
    );
  }, [activeMemberships, selectedMembershipId]);

  // Access code join state
  const [showJoinForm, setShowJoinForm] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [verifiedCodeDoc, setVerifiedCodeDoc] = useState<AccessCodeDoc | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const [joinUnitNumber, setJoinUnitNumber] = useState('');
  const [customUnitNumber, setCustomUnitNumber] = useState('');
  const [joinFamilyName, setJoinFamilyName] = useState(
    user.displayName ? `${user.displayName.split(' ')[0]} Family` : '',
  );
  const [joinTenantName, setJoinTenantName] = useState(user.displayName || '');
  const [joining, setJoining] = useState(false);
  const [joinFeedback, setJoinFeedback] = useState<string | null>(null);

  // Payment submission state
  const [billingMonth, setBillingMonth] = useState(getCurrentMonthKey());
  const [rentAmount, setRentAmount] = useState('');
  const [gasAmount, setGasAmount] = useState('');
  const [wasaAmount, setWasaAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [note, setNote] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [submitBanner, setSubmitBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // History filter
  const [historyFilter, setHistoryFilter] = useState<'all' | 'accepted' | 'pending' | 'rejected'>('all');
  const [yearFilter, setYearFilter] = useState<string>(String(new Date().getFullYear()));

  // Edit unit info state
  const [editingUnit, setEditingUnit] = useState(false);
  const [editUnitNumber, setEditUnitNumber] = useState('');
  const [editFamilyName, setEditFamilyName] = useState('');
  const [savingUnit, setSavingUnit] = useState(false);

  const parsedRent = Number(rentAmount) || 0;
  const parsedGas = Number(gasAmount) || 0;
  const parsedWasa = Number(wasaAmount) || 0;
  const computedTotal = Math.round((parsedRent + parsedGas + parsedWasa) * 100) / 100;

  const myRequestsSorted = useMemo(() => {
    return paymentRequests
      .filter((r) => !currentMembership || r.propertyId === currentMembership.propertyId)
      .slice()
      .sort((a, b) => {
        const monthDiff = b.billingMonth.localeCompare(a.billingMonth);
        if (monthDiff !== 0) return monthDiff;
        const aSec = a.requestedAt?.seconds ?? 0;
        const bSec = b.requestedAt?.seconds ?? 0;
        return bSec - aSec;
      });
  }, [paymentRequests, currentMembership]);

  const filteredHistory = useMemo(() => {
    return myRequestsSorted.filter((r) => {
      if (yearFilter !== 'all' && !r.billingMonth.startsWith(`${yearFilter}-`)) {
        return false;
      }
      if (historyFilter !== 'all' && r.status !== historyFilter) {
        return false;
      }
      return true;
    });
  }, [myRequestsSorted, yearFilter, historyFilter]);

  const availableYears = useMemo(() => {
    const years = new Set<string>([String(new Date().getFullYear())]);
    myRequestsSorted.forEach((r) => {
      const y = r.billingMonth.slice(0, 4);
      if (y) years.add(y);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [myRequestsSorted]);

  const acceptedYearTotals = useMemo(() => {
    const matching = myRequestsSorted.filter(
      (r) =>
        r.status === 'accepted' &&
        (yearFilter === 'all' || r.billingMonth.startsWith(`${yearFilter}-`)),
    );
    return matching.reduce(
      (acc, r) => ({
        rent: acc.rent + r.rentAmount,
        gas: acc.gas + r.gasAmount,
        wasa: acc.wasa + r.wasaAmount,
        total: acc.total + r.totalAmount,
        count: acc.count + 1,
      }),
      { rent: 0, gas: 0, wasa: 0, total: 0, count: 0 },
    );
  }, [myRequestsSorted, yearFilter]);

  async function handleLookupCode(e: React.FormEvent) {
    e.preventDefault();
    setLookupError(null);
    setVerifiedCodeDoc(null);
    setLookingUp(true);
    try {
      const found = await lookupAccessCode(codeInput);
      if (!found) {
        setLookupError('No active property found for that access code. Please check with your property owner.');
        return;
      }
      setVerifiedCodeDoc(found);
      if (found.unitNames.length > 0) {
        setJoinUnitNumber(found.unitNames[0]);
      } else {
        setJoinUnitNumber('__custom__');
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to verify access code.');
    } finally {
      setLookingUp(false);
    }
  }

  async function handleJoinProperty(e: React.FormEvent) {
    e.preventDefault();
    if (!verifiedCodeDoc) return;
    setJoining(true);
    setLookupError(null);
    const finalUnit =
      joinUnitNumber === '__custom__' ? customUnitNumber.trim() : joinUnitNumber.trim();
    try {
      const created = await joinPropertyWithCode(
        user,
        verifiedCodeDoc,
        finalUnit,
        joinFamilyName,
        joinTenantName,
      );
      setSelectedMembershipId(created.id);
      setVerifiedCodeDoc(null);
      setCodeInput('');
      setShowJoinForm(false);
      setJoinFeedback(`Connected to ${created.propertyName} (${created.unitNumber}).`);
      onChangeTab('submit');
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Could not join property.');
    } finally {
      setJoining(false);
    }
  }

  async function handleSubmitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!currentMembership) return;
    setSubmitBanner(null);

    if (computedTotal <= 0) {
      setSubmitBanner({
        type: 'error',
        text: 'Please enter at least one positive amount for Rent, Gas, or WASA bill.',
      });
      return;
    }

    setSubmittingPayment(true);
    try {
      await submitTenantPaymentRequest(user, currentMembership, {
        billingMonth,
        rentAmount: parsedRent,
        gasAmount: parsedGas,
        wasaAmount: parsedWasa,
        paymentMethod,
        note,
      });
      setRentAmount('');
      setGasAmount('');
      setWasaAmount('');
      setNote('');
      setSubmitBanner({
        type: 'success',
        text: `Payment request for ${formatMonthLabel(billingMonth)} sent to ${currentMembership.ownerName}. It will be recorded on the day the owner accepts it.`,
      });
    } catch (err) {
      setSubmitBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit payment request.',
      });
    } finally {
      setSubmittingPayment(false);
    }
  }

  async function handleSaveUnitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!currentMembership) return;
    setSavingUnit(true);
    try {
      await updateMembershipUnit(currentMembership.id, editUnitNumber, editFamilyName);
      setEditingUnit(false);
    } finally {
      setSavingUnit(false);
    }
  }

  async function handleCancelRequest(requestId: string) {
    await cancelPendingPaymentRequest(requestId);
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  // Show Join Property screen if no memberships yet OR user clicked Join Another Property
  if (!currentMembership || showJoinForm) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        {currentMembership && (
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Join Another Property
            </h2>
            <button
              type="button"
              onClick={() => setShowJoinForm(false)}
              className="text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Back to My Rental
            </button>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-teal-700 text-sm font-medium">
              <KeyRound className="w-4 h-4" />
              <span>Tenant Access Code</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Connect to your rental property
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Ask your property owner for the 8-character property access code. Once verified, you can select your flat and send monthly rent, gas, and WASA payment requests.
            </p>
          </div>

          <form onSubmit={(e) => void handleLookupCode(e)} className="space-y-4">
            <div>
              <label
                htmlFor="access-code-input"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Property Access Code
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  id="access-code-input"
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="e.g. K9M4P2XQ"
                  maxLength={LIMITS.CODE_MAX}
                  required
                  className="flex-1 px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
                />
                <button
                  type="submit"
                  disabled={lookingUp || codeInput.trim().length < 6}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {lookingUp ? 'Checking...' : 'Verify Code'}
                </button>
              </div>
            </div>
          </form>

          {lookupError && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {lookupError}
            </div>
          )}

          {verifiedCodeDoc && (
            <form
              onSubmit={(e) => void handleJoinProperty(e)}
              className="pt-6 border-t border-slate-200 space-y-5"
            >
              <div className="flex items-start justify-between gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <div>
                  <p className="text-xs font-medium text-teal-700">Verified Property</p>
                  <p className="text-base font-semibold text-slate-900 mt-0.5">
                    {verifiedCodeDoc.propertyName}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Owner: {verifiedCodeDoc.ownerName} · Currency: {verifiedCodeDoc.currency}
                  </p>
                </div>
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Select Your Flat / Unit
                  </label>
                  <select
                    value={joinUnitNumber}
                    onChange={(e) => setJoinUnitNumber(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  >
                    {verifiedCodeDoc.unitNames.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                    <option value="__custom__">Other / Enter manually</option>
                  </select>
                </div>

                {joinUnitNumber === '__custom__' && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                      Custom Flat / Unit Label
                    </label>
                    <input
                      type="text"
                      value={customUnitNumber}
                      onChange={(e) => setCustomUnitNumber(e.target.value)}
                      maxLength={LIMITS.UNIT_NAME_MAX}
                      placeholder="e.g. Flat 3B"
                      required
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Family Name
                  </label>
                  <input
                    type="text"
                    value={joinFamilyName}
                    onChange={(e) => setJoinFamilyName(e.target.value)}
                    maxLength={LIMITS.PERSON_NAME_MAX}
                    placeholder="e.g. Rahman Family"
                    required
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Your Name
                  </label>
                  <input
                    type="text"
                    value={joinTenantName}
                    onChange={(e) => setJoinTenantName(e.target.value)}
                    maxLength={LIMITS.PERSON_NAME_MAX}
                    placeholder="Your full name"
                    required
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={joining}
                className="w-full sm:w-auto px-6 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                {joining ? 'Connecting...' : 'Join Property'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Property Header Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{currentMembership.propertyName}</span>
            <span aria-hidden="true">·</span>
            <span>Owner: {currentMembership.ownerName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{currentMembership.unitNumber}</span>
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            {currentMembership.familyName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {activeMemberships.length > 1 && (
            <select
              value={currentMembership.id}
              onChange={(e) => setSelectedMembershipId(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-800"
            >
              {activeMemberships.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.propertyName} ({m.unitNumber})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setShowJoinForm(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Join Another Property
          </button>
        </div>
      </div>

      {joinFeedback && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center justify-between gap-4">
          <span>{joinFeedback}</span>
          <button
            type="button"
            onClick={() => setJoinFeedback(null)}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => onChangeTab('submit')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'submit'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Submit Payment
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('history')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'history'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Payment History ({myRequestsSorted.length})
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('unit')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'unit'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          My Unit Details
        </button>
      </div>

      {/* TAB 1: SUBMIT PAYMENT */}
      {activeTab === 'submit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleSubmitPayment(e)}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="space-y-1">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Report Rent, Gas &amp; WASA Payment
              </h2>
              <p className="text-sm text-slate-600">
                Write the exact amount of money you have given to the property owner for the selected month.
              </p>
            </div>

            {submitBanner && (
              <div
                className={`p-3.5 rounded-lg border text-sm ${
                  submitBanner.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {submitBanner.text}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Billing Month
                </label>
                <input
                  type="month"
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  House Rent ({currentMembership.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  max={LIMITS.RENT_MAX}
                  step="any"
                  value={rentAmount}
                  onChange={(e) => setRentAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Gas Bill ({currentMembership.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  max={LIMITS.BILL_MAX}
                  step="any"
                  value={gasAmount}
                  onChange={(e) => setGasAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  WASA Water Bill ({currentMembership.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  max={LIMITS.BILL_MAX}
                  step="any"
                  value={wasaAmount}
                  onChange={(e) => setWasaAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Note or Transaction Reference (Optional)
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={LIMITS.NOTE_MAX}
                placeholder="e.g. Paid cash directly on 5th, or bKash TrxID..."
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 resize-none"
              />
            </div>

            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="block text-xs text-slate-500">Total Money Given</span>
                <span className="font-mono tabular-nums text-2xl font-bold text-slate-900">
                  {formatMoney(computedTotal, currentMembership.currency)}
                </span>
              </div>
              <button
                type="submit"
                disabled={submittingPayment || computedTotal <= 0}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {submittingPayment ? 'Submitting...' : 'Send Payment Request'}
              </button>
            </div>
          </form>

          {/* Recent Submissions Sidebar */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Recent Submissions
              </h3>
              <button
                type="button"
                onClick={() => onChangeTab('history')}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                View All Months
              </button>
            </div>

            {myRequestsSorted.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">
                No payment requests submitted yet. Your monthly submissions and owner approvals will appear here.
              </p>
            ) : (
              <div className="divide-y divide-slate-200">
                {myRequestsSorted.slice(0, 5).map((req) => (
                  <div key={req.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {formatMonthLabel(req.billingMonth)}
                      </span>
                      <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                        {formatMoney(req.totalAmount, req.currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        Rent {formatMoney(req.rentAmount, req.currency)} · Gas {formatMoney(req.gasAmount, req.currency)} · WASA {formatMoney(req.wasaAmount, req.currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      {req.status === 'accepted' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Recorded on {formatDateLabel(req.recordedDate)}
                        </span>
                      )}
                      {req.status === 'pending' && (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          Waiting for owner approval
                        </span>
                      )}
                      {req.status === 'rejected' && (
                        <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
                          <XCircle className="w-3.5 h-3.5" />
                          Declined by owner
                        </span>
                      )}
                      {req.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleCancelRequest(req.id)}
                          className="text-slate-500 hover:text-red-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      )}
                    </div>
                    {req.ownerNote && (
                      <p className="text-xs text-slate-600">Owner note: {req.ownerNote}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PAYMENT HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          {/* Year Totals */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Recorded Total ({yearFilter === 'all' ? 'All Years' : yearFilter})</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                {formatMoney(acceptedYearTotals.total, currentMembership.currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">House Rent Paid</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                {formatMoney(acceptedYearTotals.rent, currentMembership.currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Gas Bills Paid</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                {formatMoney(acceptedYearTotals.gas, currentMembership.currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">WASA Bills Paid</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                {formatMoney(acceptedYearTotals.wasa, currentMembership.currency)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                All Monthly Records
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">All Years</option>
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['all', 'accepted', 'pending', 'rejected'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setHistoryFilter(status)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        historyFilter === status
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {status === 'all'
                        ? 'All'
                        : status === 'accepted'
                          ? 'Recorded'
                          : status === 'pending'
                            ? 'Pending'
                            : 'Declined'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  No payment records match your current filter.
                </p>
                <button
                  type="button"
                  onClick={() => onChangeTab('submit')}
                  className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
                >
                  Submit a Payment
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                      <th className="py-3 px-4">Billing Month</th>
                      <th className="py-3 px-4">Status &amp; Recorded Day</th>
                      <th className="py-3 px-4 text-right">Rent</th>
                      <th className="py-3 px-4 text-right">Gas</th>
                      <th className="py-3 px-4 text-right">WASA</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4">Method &amp; Notes</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredHistory.map((req) => (
                      <tr key={req.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {formatMonthLabel(req.billingMonth)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {req.status === 'accepted' && (
                            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              Recorded {formatDateLabel(req.recordedDate)}
                            </span>
                          )}
                          {req.status === 'pending' && (
                            <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                              <Clock className="w-4 h-4 shrink-0" />
                              Pending Approval
                            </span>
                          )}
                          {req.status === 'rejected' && (
                            <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
                              <XCircle className="w-4 h-4 shrink-0" />
                              Declined
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(req.rentAmount, req.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(req.gasAmount, req.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(req.wasaAmount, req.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatMoney(req.totalAmount, req.currency)}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                          <div className="font-medium text-slate-800">{req.paymentMethod}</div>
                          {req.note && <div className="truncate">{req.note}</div>}
                          {req.ownerNote && (
                            <div className="text-slate-500 truncate">Owner: {req.ownerNote}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {req.status === 'pending' ? (
                            <button
                              type="button"
                              onClick={() => void handleCancelRequest(req.id)}
                              className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: UNIT DETAILS */}
      {activeTab === 'unit' && (
        <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              My Rental Unit Details
            </h2>
            {!editingUnit && (
              <button
                type="button"
                onClick={() => {
                  setEditUnitNumber(currentMembership.unitNumber);
                  setEditFamilyName(currentMembership.familyName);
                  setEditingUnit(true);
                }}
                className="px-3.5 py-1.5 text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Edit Unit Info
              </button>
            )}
          </div>

          {!editingUnit ? (
            <dl className="divide-y divide-slate-200 text-sm">
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Property</dt>
                <dd className="font-medium text-slate-900">{currentMembership.propertyName}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Property Owner</dt>
                <dd className="font-medium text-slate-900">{currentMembership.ownerName}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Flat / Unit Number</dt>
                <dd className="font-mono font-medium text-slate-900">{currentMembership.unitNumber}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Family Name</dt>
                <dd className="font-medium text-slate-900">{currentMembership.familyName}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Access Code Used</dt>
                <dd className="font-mono text-slate-700">{currentMembership.accessCode}</dd>
              </div>
            </dl>
          ) : (
            <form onSubmit={(e) => void handleSaveUnitEdit(e)} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Flat / Unit Number
                </label>
                <input
                  type="text"
                  value={editUnitNumber}
                  onChange={(e) => setEditUnitNumber(e.target.value)}
                  maxLength={LIMITS.UNIT_NAME_MAX}
                  required
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Family Name
                </label>
                <input
                  type="text"
                  value={editFamilyName}
                  onChange={(e) => setEditFamilyName(e.target.value)}
                  maxLength={LIMITS.PERSON_NAME_MAX}
                  required
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={savingUnit}
                  className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  {savingUnit ? 'Saving...' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingUnit(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
