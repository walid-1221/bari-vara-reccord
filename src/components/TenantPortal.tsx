import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  KeyRound,
  Plus,
  Send,
  Shield,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  cancelPendingPaymentRequestApi,
  deleteMaintenanceCostApi,
  joinPropertyWithCodeApi,
  lookupAccessCodeApi,
  submitMaintenanceCostApi,
  submitTenantPaymentRequestApi,
  updateMembershipApi,
} from '../lib/apiClient';
import {
  type AccessCodeDoc,
  type AuthUser,
  compressReceiptImage,
  formatDateLabel,
  formatMoney,
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayDateKey,
  isoToMillis,
  LIMITS,
  MAINTENANCE_CATEGORIES,
  type MaintenanceCategory,
  type MaintenanceCostDoc,
  type MembershipDoc,
  PAYMENT_METHODS,
  type PaymentMethod,
  type PaymentRequestDoc,
} from '../types/ledger';

export type TenantTab = 'submit' | 'history' | 'maintenance' | 'unit';

interface TenantPortalProps {
  user: AuthUser;
  activeTab: TenantTab;
  onChangeTab: (tab: TenantTab) => void;
  memberships: MembershipDoc[];
  paymentRequests: PaymentRequestDoc[];
  maintenanceCosts: MaintenanceCostDoc[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export function TenantPortal({
  user,
  activeTab,
  onChangeTab,
  memberships,
  paymentRequests,
  maintenanceCosts,
  loading,
  onRefresh,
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

  const isModeratorOrAdmin =
    currentMembership?.role === 'moderator' || currentMembership?.role === 'admin';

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
  const [serviceChargeAmount, setServiceChargeAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [note, setNote] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [submitBanner, setSubmitBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Maintenance cost submission state (for Moderator / Admin)
  const [maintCategory, setMaintCategory] =
    useState<MaintenanceCategory>('Electric Meter Recharge');
  const [maintTitle, setMaintTitle] = useState('');
  const [maintAmount, setMaintAmount] = useState('');
  const [maintDate, setMaintDate] = useState(getTodayDateKey());
  const [maintNote, setMaintNote] = useState('');
  const [maintReceiptUrl, setMaintReceiptUrl] = useState('');
  const [maintReceiptName, setMaintReceiptName] = useState('');
  const [maintReceiptError, setMaintReceiptError] = useState<string | null>(null);
  const [submittingMaint, setSubmittingMaint] = useState(false);
  const [maintBanner, setMaintBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<{
    url: string;
    name: string;
    title: string;
  } | null>(null);

  // History filter
  const [historyFilter, setHistoryFilter] = useState<
    'all' | 'accepted' | 'pending' | 'rejected'
  >('all');
  const [yearFilter, setYearFilter] = useState<string>(String(new Date().getFullYear()));

  // Edit unit info state
  const [editingUnit, setEditingUnit] = useState(false);
  const [editUnitNumber, setEditUnitNumber] = useState('');
  const [editFamilyName, setEditFamilyName] = useState('');
  const [savingUnit, setSavingUnit] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const parsedRent = Number(rentAmount) || 0;
  const parsedGas = Number(gasAmount) || 0;
  const parsedWasa = Number(wasaAmount) || 0;
  const parsedServiceCharge = Number(serviceChargeAmount) || 0;
  const computedTotal =
    Math.round((parsedRent + parsedGas + parsedWasa + parsedServiceCharge) * 100) / 100;

  const myRequestsSorted = useMemo(() => {
    return paymentRequests
      .filter((r) => !currentMembership || r.propertyId === currentMembership.propertyId)
      .slice()
      .sort((a, b) => {
        const monthDiff = b.billingMonth.localeCompare(a.billingMonth);
        if (monthDiff !== 0) return monthDiff;
        return isoToMillis(b.requestedAt) - isoToMillis(a.requestedAt);
      });
  }, [paymentRequests, currentMembership]);

  const myMaintSorted = useMemo(() => {
    return maintenanceCosts
      .filter((c) => !currentMembership || c.propertyId === currentMembership.propertyId)
      .slice()
      .sort((a, b) => {
        const d = b.expenseDate.localeCompare(a.expenseDate);
        if (d !== 0) return d;
        return isoToMillis(b.createdAt) - isoToMillis(a.createdAt);
      });
  }, [maintenanceCosts, currentMembership]);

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
        serviceCharge: acc.serviceCharge + (r.serviceChargeAmount ?? 0),
        total: acc.total + r.totalAmount,
        count: acc.count + 1,
      }),
      { rent: 0, gas: 0, wasa: 0, serviceCharge: 0, total: 0, count: 0 },
    );
  }, [myRequestsSorted, yearFilter]);

  async function handleLookupCode(e: React.FormEvent) {
    e.preventDefault();
    setLookupError(null);
    setVerifiedCodeDoc(null);
    setLookingUp(true);
    try {
      const found = await lookupAccessCodeApi(codeInput);
      if (!found) {
        setLookupError(
          'No active property found for that access code. Please check with your property owner.',
        );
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
      const created = await joinPropertyWithCodeApi({
        code: verifiedCodeDoc.code,
        unitNumber: finalUnit,
        familyName: joinFamilyName,
        tenantName: joinTenantName,
      });
      await onRefresh();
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
        text: 'Please enter at least one positive amount for Rent, Gas, WASA, or Service Charge.',
      });
      return;
    }

    setSubmittingPayment(true);
    try {
      await submitTenantPaymentRequestApi({
        propertyId: currentMembership.propertyId,
        billingMonth,
        rentAmount: parsedRent,
        gasAmount: parsedGas,
        wasaAmount: parsedWasa,
        serviceChargeAmount: parsedServiceCharge,
        paymentMethod,
        note,
      });
      await onRefresh();
      setRentAmount('');
      setGasAmount('');
      setWasaAmount('');
      setServiceChargeAmount('');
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

  async function handleMaintReceiptFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setMaintReceiptError(null);
    if (!file) return;
    try {
      const { dataUrl, fileName } = await compressReceiptImage(file);
      setMaintReceiptUrl(dataUrl);
      setMaintReceiptName(fileName);
    } catch (err) {
      setMaintReceiptError(
        err instanceof Error ? err.message : 'Unable to process receipt photo.',
      );
    }
  }

  async function handleSubmitMaintCost(e: React.FormEvent) {
    e.preventDefault();
    if (!currentMembership) return;
    setMaintBanner(null);
    setSubmittingMaint(true);
    try {
      await submitMaintenanceCostApi({
        propertyId: currentMembership.propertyId,
        category: maintCategory,
        title: maintTitle,
        amount: Number(maintAmount) || 0,
        expenseDate: maintDate,
        note: maintNote,
        receiptDataUrl: maintReceiptUrl,
        receiptName: maintReceiptName,
      });
      await onRefresh();
      setMaintTitle('');
      setMaintAmount('');
      setMaintNote('');
      setMaintReceiptUrl('');
      setMaintReceiptName('');
      setMaintBanner({
        type: 'success',
        text: `Maintenance cost sent to ${currentMembership.ownerName} for Maintain Cost records.`,
      });
    } catch (err) {
      setMaintBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit maintenance cost.',
      });
    } finally {
      setSubmittingMaint(false);
    }
  }

  async function handleSaveUnitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!currentMembership) return;
    setActionError(null);
    setSavingUnit(true);
    try {
      await updateMembershipApi(currentMembership.id, {
        unitNumber: editUnitNumber,
        familyName: editFamilyName,
      });
      setEditingUnit(false);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update unit details.');
    } finally {
      setSavingUnit(false);
    }
  }

  async function handleCancelRequest(requestId: string) {
    setActionError(null);
    try {
      await cancelPendingPaymentRequestApi(requestId);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to cancel payment request.');
    }
  }

  async function handleDeleteMaintCost(costId: string) {
    setActionError(null);
    try {
      await deleteMaintenanceCostApi(costId);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete maintenance cost.');
    }
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Loading tenant portal...
      </div>
    );
  }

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
              Ask your property owner for the 8-character property access code. Once verified, you can select your flat and send monthly rent, gas, WASA, and service charge payments.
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
      {actionError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between gap-4">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-xs font-semibold underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Property Header Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{currentMembership.propertyName}</span>
            <span aria-hidden="true">·</span>
            <span>Owner: {currentMembership.ownerName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{currentMembership.unitNumber}</span>
            {isModeratorOrAdmin && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-teal-700">
                  <Shield className="w-3.5 h-3.5" />
                  {currentMembership.role === 'admin' ? 'Admin' : 'Moderator'}
                </span>
              </>
            )}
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
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto">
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
        {isModeratorOrAdmin && (
          <button
            type="button"
            onClick={() => onChangeTab('maintenance')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'maintenance'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Maintain Cost ({myMaintSorted.length})
          </button>
        )}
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
                Report Rent, Gas, WASA &amp; Service Charge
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                  Service Charge ({currentMembership.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  max={LIMITS.BILL_MAX}
                  step="any"
                  value={serviceChargeAmount}
                  onChange={(e) => setServiceChargeAmount(e.target.value)}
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
                        Rent {formatMoney(req.rentAmount, req.currency)} · Gas{' '}
                        {formatMoney(req.gasAmount, req.currency)} · WASA{' '}
                        {formatMoney(req.wasaAmount, req.currency)} · Svc{' '}
                        {formatMoney(req.serviceChargeAmount ?? 0, req.currency)}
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
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">
                Recorded Total ({yearFilter === 'all' ? 'All Years' : yearFilter})
              </p>
              <p className="font-mono tabular-nums text-xl font-bold text-slate-900 mt-1">
                {formatMoney(acceptedYearTotals.total, currentMembership.currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">House Rent Paid</p>
              <p className="font-mono tabular-nums text-xl font-bold text-slate-900 mt-1">
                {formatMoney(acceptedYearTotals.rent, currentMembership.currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Gas Bills Paid</p>
              <p className="font-mono tabular-nums text-xl font-bold text-slate-900 mt-1">
                {formatMoney(acceptedYearTotals.gas, currentMembership.currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">WASA Bills Paid</p>
              <p className="font-mono tabular-nums text-xl font-bold text-slate-900 mt-1">
                {formatMoney(acceptedYearTotals.wasa, currentMembership.currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Service Charges</p>
              <p className="font-mono tabular-nums text-xl font-bold text-slate-900 mt-1">
                {formatMoney(acceptedYearTotals.serviceCharge, currentMembership.currency)}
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
                      <th className="py-3 px-4 text-right">Service</th>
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
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(req.serviceChargeAmount ?? 0, req.currency)}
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

      {/* TAB 3: MAINTAIN COST (ONLY FOR ASSIGNED MODERATOR / ADMIN) */}
      {activeTab === 'maintenance' && isModeratorOrAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleSubmitMaintCost(e)}
            className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-teal-700">
                <Shield className="w-3.5 h-3.5" />
                <span>
                  {currentMembership.role === 'admin' ? 'Admin' : 'Moderator'} Access · Maintain Cost
                </span>
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Submit Building Maintenance Cost
              </h2>
              <p className="text-sm text-slate-600">
                Log shared expenses such as electric meter recharges or building WASA bills, upload the payment receipt, and send notes to {currentMembership.ownerName}.
              </p>
            </div>

            {maintBanner && (
              <div
                className={`p-3.5 rounded-lg border text-sm ${
                  maintBanner.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {maintBanner.text}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Category
                </label>
                <select
                  value={maintCategory}
                  onChange={(e) => setMaintCategory(e.target.value as MaintenanceCategory)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  {MAINTENANCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Payment Date
                </label>
                <input
                  type="date"
                  value={maintDate}
                  onChange={(e) => setMaintDate(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Cost Description
                </label>
                <input
                  type="text"
                  value={maintTitle}
                  onChange={(e) => setMaintTitle(e.target.value)}
                  maxLength={LIMITS.TITLE_MAX}
                  placeholder="e.g. Electric meter recharge"
                  required
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Amount ({currentMembership.currency})
                </label>
                <input
                  type="number"
                  min="1"
                  max={LIMITS.RENT_MAX}
                  step="any"
                  value={maintAmount}
                  onChange={(e) => setMaintAmount(e.target.value)}
                  placeholder="3000"
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">
                Upload Payment Receipt (Photo)
              </label>
              <label className="flex items-center justify-center gap-2 px-4 py-3.5 border border-dashed border-slate-300 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-4 h-4 text-teal-700 shrink-0" />
                <span className="truncate">
                  {maintReceiptName || 'Choose receipt image (JPG, PNG, WebP)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleMaintReceiptFile(e)}
                  className="hidden"
                />
              </label>
              {maintReceiptError && (
                <p className="text-xs text-red-700">{maintReceiptError}</p>
              )}
              {maintReceiptUrl && (
                <div className="flex items-center justify-between gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <img
                    src={maintReceiptUrl}
                    alt="Receipt preview"
                    className="h-16 w-16 object-cover rounded border border-slate-200"
                  />
                  <span className="text-xs text-slate-600 truncate flex-1">
                    {maintReceiptName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMaintReceiptUrl('');
                      setMaintReceiptName('');
                    }}
                    className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Additional Message / Details to Owner
              </label>
              <textarea
                rows={3}
                value={maintNote}
                onChange={(e) => setMaintNote(e.target.value)}
                maxLength={LIMITS.MAINT_NOTE_MAX}
                placeholder="Write meter token, slip details, or extra explanation for the owner..."
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={submittingMaint}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {submittingMaint ? 'Sending to Owner...' : 'Submit Maintenance Cost'}
            </button>
          </form>

          {/* Submitted Maintenance Cost History */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Your Submitted Maintenance Costs ({myMaintSorted.length})
            </h3>

            {myMaintSorted.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">
                No maintenance costs submitted yet. Upload a receipt or log an expense using the form.
              </p>
            ) : (
              <div className="divide-y divide-slate-200">
                {myMaintSorted.map((c) => (
                  <div key={c.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{c.title}</p>
                        <p className="text-xs text-slate-500">
                          {c.category} · {formatDateLabel(c.expenseDate)}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-base font-bold text-slate-900">
                        {formatMoney(c.amount, c.currency)}
                      </span>
                    </div>

                    {c.note && <p className="text-xs text-slate-600">{c.note}</p>}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-3">
                        {c.status === 'approved' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approved by owner
                          </span>
                        )}
                        {c.status === 'pending' && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            Pending owner review
                          </span>
                        )}
                        {c.status === 'rejected' && (
                          <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            Declined
                          </span>
                        )}

                        {c.receiptDataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewReceipt({
                                url: c.receiptDataUrl,
                                name: c.receiptName || 'Receipt',
                                title: `${c.title} (${formatDateLabel(c.expenseDate)})`,
                              })
                            }
                            className="inline-flex items-center gap-1 text-teal-700 font-medium hover:underline cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            Receipt
                          </button>
                        )}
                      </div>

                      {c.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteMaintCost(c.id)}
                          className="text-red-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      )}
                    </div>

                    {c.ownerNote && (
                      <p className="text-xs text-slate-500">Owner note: {c.ownerNote}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: UNIT DETAILS */}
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
                <dd className="font-mono font-medium text-slate-900">
                  {currentMembership.unitNumber}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Family Name</dt>
                <dd className="font-medium text-slate-900">{currentMembership.familyName}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500">Assigned Role</dt>
                <dd className="font-medium text-slate-900 capitalize">
                  {currentMembership.role || 'tenant'}
                </dd>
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

      {/* Receipt Preview Lightbox */}
      {previewReceipt && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4"
          onClick={() => setPreviewReceipt(null)}
        >
          <div
            className="bg-white rounded-xl max-w-2xl w-full overflow-hidden border border-slate-200 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {previewReceipt.title}
                </p>
                <p className="text-xs text-slate-500 truncate">{previewReceipt.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={previewReceipt.url}
                alt={previewReceipt.name}
                className="max-w-full max-h-[68vh] object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
