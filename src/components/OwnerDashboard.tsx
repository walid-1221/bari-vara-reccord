import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Image as ImageIcon,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  addPropertyUnitApi,
  createPropertyWithUnitsApi,
  deleteMaintenanceCostApi,
  deletePropertyUnitApi,
  recordDirectOwnerPaymentApi,
  regeneratePropertyAccessCodeApi,
  reviewMaintenanceCostApi,
  reviewPaymentRequestApi,
  submitMaintenanceCostApi,
  updateMembershipApi,
  updateUnitDetailsApi,
} from '../lib/apiClient';
import {
  type AuthUser,
  compressReceiptImage,
  CURRENCIES,
  type CurrencyCode,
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
  type MemberRole,
  type MembershipDoc,
  PAYMENT_METHODS,
  type PaymentMethod,
  type PaymentRequestDoc,
  type PropertyDoc,
  shiftMonthKey,
  SHORT_MONTHS,
  type UnitDoc,
} from '../types/ledger';

export type OwnerTab = 'overview' | 'ledger' | 'matrix' | 'maintenance' | 'units';

interface OwnerDashboardProps {
  user: AuthUser;
  activeTab: OwnerTab;
  onChangeTab: (tab: OwnerTab) => void;
  properties: PropertyDoc[];
  selectedProperty: PropertyDoc | null;
  onSelectProperty: (propertyId: string) => void;
  units: UnitDoc[];
  memberships: MembershipDoc[];
  paymentRequests: PaymentRequestDoc[];
  maintenanceCosts: MaintenanceCostDoc[];
  loading: boolean;
  showCreateProperty: boolean;
  onSetShowCreateProperty: (open: boolean) => void;
  onRefresh: () => Promise<void>;
}

export function OwnerDashboard({
  user,
  activeTab,
  onChangeTab,
  properties,
  selectedProperty,
  onSelectProperty,
  units,
  memberships,
  paymentRequests,
  maintenanceCosts,
  loading,
  showCreateProperty,
  onSetShowCreateProperty,
  onRefresh,
}: OwnerDashboardProps) {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending' | 'unpaid'>('all');
  const [copiedCode, setCopiedCode] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create property form state
  const [newPropName, setNewPropName] = useState('');
  const [newPropAddress, setNewPropAddress] = useState('');
  const [newPropCurrency, setNewPropCurrency] = useState<CurrencyCode>('BDT');
  const [newPropUnitCount, setNewPropUnitCount] = useState('11');
  const [newPropNaming, setNewPropNaming] = useState<'flat' | 'unit'>('flat');
  const [newPropRent, setNewPropRent] = useState('15000');
  const [newPropGas, setNewPropGas] = useState('1080');
  const [newPropWasa, setNewPropWasa] = useState('850');
  const [newPropServiceCharge, setNewPropServiceCharge] = useState('1000');
  const [creatingProp, setCreatingProp] = useState(false);
  const [createPropError, setCreatePropError] = useState<string | null>(null);

  // Review request notes & busy state
  const [ownerNotes, setOwnerNotes] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  // Direct payment modal state
  const [directModalUnit, setDirectModalUnit] = useState<{
    unitNumber: string;
    familyName: string;
    rent: number;
    gas: number;
    wasa: number;
    serviceCharge: number;
  } | null>(null);
  const [directRent, setDirectRent] = useState('');
  const [directGas, setDirectGas] = useState('');
  const [directWasa, setDirectWasa] = useState('');
  const [directServiceCharge, setDirectServiceCharge] = useState('');
  const [directMethod, setDirectMethod] = useState<PaymentMethod>('Cash');
  const [directDate, setDirectDate] = useState(getTodayDateKey());
  const [directNote, setDirectNote] = useState('');
  const [savingDirect, setSavingDirect] = useState(false);

  // Unit editing state
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editUnitNumber, setEditUnitNumber] = useState('');
  const [editFamilyName, setEditFamilyName] = useState('');
  const [editRent, setEditRent] = useState('');
  const [editGas, setEditGas] = useState('');
  const [editWasa, setEditWasa] = useState('');
  const [editServiceCharge, setEditServiceCharge] = useState('');
  const [savingUnitId, setSavingUnitId] = useState<string | null>(null);

  // Add unit state
  const [showAddUnit, setShowAddUnit] = useState(false);
  const [addUnitNumber, setAddUnitNumber] = useState('');
  const [addFamilyName, setAddFamilyName] = useState('');
  const [addUnitRent, setAddUnitRent] = useState('');
  const [addUnitGas, setAddUnitGas] = useState('');
  const [addUnitWasa, setAddUnitWasa] = useState('');
  const [addUnitServiceCharge, setAddUnitServiceCharge] = useState('');
  const [addingUnit, setAddingUnit] = useState(false);

  // Regenerating code & role change state
  const [regeneratingCode, setRegeneratingCode] = useState(false);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);

  // Maintenance cost state
  const [maintScope, setMaintScope] = useState<'month' | 'all'>('month');
  const [maintOwnerNotes, setMaintOwnerNotes] = useState<Record<string, string>>({});
  const [reviewingMaintId, setReviewingMaintId] = useState<string | null>(null);
  const [showAddMaintModal, setShowAddMaintModal] = useState(false);
  const [maintCategory, setMaintCategory] = useState<MaintenanceCategory>('Electric Meter Recharge');
  const [maintTitle, setMaintTitle] = useState('');
  const [maintAmount, setMaintAmount] = useState('');
  const [maintDate, setMaintDate] = useState(getTodayDateKey());
  const [maintNote, setMaintNote] = useState('');
  const [maintReceiptUrl, setMaintReceiptUrl] = useState('');
  const [maintReceiptName, setMaintReceiptName] = useState('');
  const [maintReceiptError, setMaintReceiptError] = useState<string | null>(null);
  const [savingMaint, setSavingMaint] = useState(false);

  // Lightbox receipt preview
  const [previewReceipt, setPreviewReceipt] = useState<{
    url: string;
    name: string;
    title: string;
  } | null>(null);

  const propUnits = useMemo(() => {
    if (!selectedProperty) return [];
    return units
      .filter((u) => u.propertyId === selectedProperty.id)
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [units, selectedProperty]);

  const propMemberships = useMemo(() => {
    if (!selectedProperty) return [];
    return memberships.filter(
      (m) => m.propertyId === selectedProperty.id && m.status === 'active',
    );
  }, [memberships, selectedProperty]);

  const propRequests = useMemo(() => {
    if (!selectedProperty) return [];
    return paymentRequests
      .filter((r) => r.propertyId === selectedProperty.id)
      .slice()
      .sort((a, b) => isoToMillis(b.requestedAt) - isoToMillis(a.requestedAt));
  }, [paymentRequests, selectedProperty]);

  const propMaintenanceCosts = useMemo(() => {
    if (!selectedProperty) return [];
    return maintenanceCosts
      .filter((c) => c.propertyId === selectedProperty.id)
      .slice()
      .sort((a, b) => {
        const d = b.expenseDate.localeCompare(a.expenseDate);
        if (d !== 0) return d;
        return isoToMillis(b.createdAt) - isoToMillis(a.createdAt);
      });
  }, [maintenanceCosts, selectedProperty]);

  const pendingMaintenanceCosts = useMemo(
    () => propMaintenanceCosts.filter((c) => c.status === 'pending'),
    [propMaintenanceCosts],
  );

  const monthApprovedMaintenanceTotal = useMemo(
    () =>
      propMaintenanceCosts
        .filter((c) => c.status === 'approved' && c.billingMonth === selectedMonth)
        .reduce((s, c) => s + c.amount, 0),
    [propMaintenanceCosts, selectedMonth],
  );

  const displayedMaintenanceCosts = useMemo(() => {
    if (maintScope === 'all') return propMaintenanceCosts;
    return propMaintenanceCosts.filter((c) => c.billingMonth === selectedMonth);
  }, [propMaintenanceCosts, maintScope, selectedMonth]);

  const pendingRequests = useMemo(
    () => propRequests.filter((r) => r.status === 'pending'),
    [propRequests],
  );

  const monthAcceptedRequests = useMemo(
    () =>
      propRequests.filter(
        (r) => r.status === 'accepted' && r.billingMonth === selectedMonth,
      ),
    [propRequests, selectedMonth],
  );

  const monthPendingRequests = useMemo(
    () =>
      propRequests.filter(
        (r) => r.status === 'pending' && r.billingMonth === selectedMonth,
      ),
    [propRequests, selectedMonth],
  );

  const monthlyUnitRows = useMemo(() => {
    const matchedRequestIds = new Set<string>();
    const rows = propUnits.map((unit) => {
      const normalized = unit.unitNumber.trim().toLowerCase();
      const accepted = monthAcceptedRequests.filter((r) => {
        if (r.unitNumber.trim().toLowerCase() === normalized) {
          matchedRequestIds.add(r.id);
          return true;
        }
        return false;
      });
      const pending = monthPendingRequests.filter((r) => {
        if (r.unitNumber.trim().toLowerCase() === normalized) {
          matchedRequestIds.add(r.id);
          return true;
        }
        return false;
      });

      const linkedMember = propMemberships.find(
        (m) => m.unitNumber.trim().toLowerCase() === normalized,
      );

      const rentPaid = accepted.reduce((s, r) => s + r.rentAmount, 0);
      const gasPaid = accepted.reduce((s, r) => s + r.gasAmount, 0);
      const wasaPaid = accepted.reduce((s, r) => s + r.wasaAmount, 0);
      const serviceChargePaid = accepted.reduce(
        (s, r) => s + (r.serviceChargeAmount ?? 0),
        0,
      );
      const totalPaid = accepted.reduce((s, r) => s + r.totalAmount, 0);
      const latestRecordedDate =
        accepted.length > 0 ? accepted[0].recordedDate : '';

      const status: 'paid' | 'pending' | 'unpaid' =
        accepted.length > 0
          ? 'paid'
          : pending.length > 0
            ? 'pending'
            : 'unpaid';

      return {
        unit,
        displayFamily:
          linkedMember?.familyName || unit.familyName || 'Unassigned',
        linkedMember,
        accepted,
        pending,
        rentPaid,
        gasPaid,
        wasaPaid,
        serviceChargePaid,
        totalPaid,
        latestRecordedDate,
        status,
      };
    });

    const unmatchedAccepted = monthAcceptedRequests.filter(
      (r) => !matchedRequestIds.has(r.id),
    );
    const unmatchedPending = monthPendingRequests.filter(
      (r) => !matchedRequestIds.has(r.id),
    );
    const extraUnitNames = Array.from(
      new Set([
        ...unmatchedAccepted.map((r) => r.unitNumber),
        ...unmatchedPending.map((r) => r.unitNumber),
      ]),
    );
    extraUnitNames.forEach((uName) => {
      const acc = unmatchedAccepted.filter((r) => r.unitNumber === uName);
      const pend = unmatchedPending.filter((r) => r.unitNumber === uName);
      rows.push({
        unit: {
          id: `extra_${uName}`,
          propertyId: selectedProperty?.id || '',
          ownerId: user.uid,
          unitNumber: uName,
          familyName: acc[0]?.familyName || pend[0]?.familyName || '',
          expectedRent: selectedProperty?.defaultRent || 0,
          expectedGas: selectedProperty?.defaultGas || 0,
          expectedWasa: selectedProperty?.defaultWasa || 0,
          expectedServiceCharge: selectedProperty?.defaultServiceCharge || 0,
          sortOrder: 999,
          createdAt: acc[0]?.requestedAt || pend[0]?.requestedAt || '',
          updatedAt: acc[0]?.requestedAt || pend[0]?.requestedAt || '',
        } as UnitDoc,
        displayFamily: acc[0]?.familyName || pend[0]?.familyName || 'Tenant',
        linkedMember: undefined,
        accepted: acc,
        pending: pend,
        rentPaid: acc.reduce((s, r) => s + r.rentAmount, 0),
        gasPaid: acc.reduce((s, r) => s + r.gasAmount, 0),
        wasaPaid: acc.reduce((s, r) => s + r.wasaAmount, 0),
        serviceChargePaid: acc.reduce((s, r) => s + (r.serviceChargeAmount ?? 0), 0),
        totalPaid: acc.reduce((s, r) => s + r.totalAmount, 0),
        latestRecordedDate: acc[0]?.recordedDate || '',
        status: acc.length > 0 ? 'paid' : 'pending',
      });
    });

    return rows;
  }, [
    propUnits,
    monthAcceptedRequests,
    monthPendingRequests,
    propMemberships,
    selectedProperty,
    user.uid,
  ]);

  const filteredLedgerRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthlyUnitRows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (
        q &&
        !row.unit.unitNumber.toLowerCase().includes(q) &&
        !row.displayFamily.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [monthlyUnitRows, searchQuery, statusFilter]);

  const monthTotals = useMemo(() => {
    return monthAcceptedRequests.reduce(
      (acc, r) => ({
        rent: acc.rent + r.rentAmount,
        gas: acc.gas + r.gasAmount,
        wasa: acc.wasa + r.wasaAmount,
        serviceCharge: acc.serviceCharge + (r.serviceChargeAmount ?? 0),
        total: acc.total + r.totalAmount,
      }),
      { rent: 0, gas: 0, wasa: 0, serviceCharge: 0, total: 0 },
    );
  }, [monthAcceptedRequests]);

  const paidUnitCount = useMemo(
    () => monthlyUnitRows.filter((r) => r.status === 'paid').length,
    [monthlyUnitRows],
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>([String(new Date().getFullYear())]);
    propRequests.forEach((r) => {
      const y = r.billingMonth.slice(0, 4);
      if (y) years.add(y);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [propRequests]);

  const yearAccepted = useMemo(
    () =>
      propRequests.filter(
        (r) => r.status === 'accepted' && r.billingMonth.startsWith(`${selectedYear}-`),
      ),
    [propRequests, selectedYear],
  );

  const monthKeysForYear = useMemo(
    () =>
      Array.from({ length: 12 }, (_, idx) => {
        const m = String(idx + 1).padStart(2, '0');
        return `${selectedYear}-${m}`;
      }),
    [selectedYear],
  );

  async function handleCreateProperty(e: React.FormEvent) {
    e.preventDefault();
    setCreatePropError(null);
    setCreatingProp(true);
    try {
      const created = await createPropertyWithUnitsApi({
        name: newPropName,
        address: newPropAddress,
        currency: newPropCurrency,
        unitCount: Number(newPropUnitCount) || 11,
        defaultRent: Number(newPropRent) || 0,
        defaultGas: Number(newPropGas) || 0,
        defaultWasa: Number(newPropWasa) || 0,
        defaultServiceCharge: Number(newPropServiceCharge) || 0,
        unitNamingStyle: newPropNaming,
      });
      await onRefresh();
      onSelectProperty(created.id);
      setNewPropName('');
      setNewPropAddress('');
      onSetShowCreateProperty(false);
    } catch (err) {
      setCreatePropError(err instanceof Error ? err.message : 'Failed to create property.');
    } finally {
      setCreatingProp(false);
    }
  }

  async function handleReview(requestId: string, decision: 'accepted' | 'rejected') {
    setActionError(null);
    setReviewingId(requestId);
    try {
      await reviewPaymentRequestApi(requestId, decision, ownerNotes[requestId] || '');
      setOwnerNotes((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to review payment request.');
    } finally {
      setReviewingId(null);
    }
  }

  function openDirectModal(
    unitNumber: string,
    familyName: string,
    rent: number,
    gas: number,
    wasa: number,
    serviceCharge: number,
  ) {
    setDirectModalUnit({ unitNumber, familyName, rent, gas, wasa, serviceCharge });
    setDirectRent(String(rent));
    setDirectGas(String(gas));
    setDirectWasa(String(wasa));
    setDirectServiceCharge(String(serviceCharge));
    setDirectDate(getTodayDateKey());
    setDirectMethod('Cash');
    setDirectNote('');
  }

  async function handleSaveDirectPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProperty || !directModalUnit) return;
    setActionError(null);
    setSavingDirect(true);
    try {
      await recordDirectOwnerPaymentApi({
        propertyId: selectedProperty.id,
        unitNumber: directModalUnit.unitNumber,
        familyName: directModalUnit.familyName,
        billingMonth: selectedMonth,
        recordedDate: directDate,
        rentAmount: Number(directRent) || 0,
        gasAmount: Number(directGas) || 0,
        wasaAmount: Number(directWasa) || 0,
        serviceChargeAmount: Number(directServiceCharge) || 0,
        paymentMethod: directMethod,
        note: directNote,
      });
      setDirectModalUnit(null);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setSavingDirect(false);
    }
  }

  async function handleCopyCode() {
    if (!selectedProperty) return;
    try {
      await navigator.clipboard.writeText(selectedProperty.accessCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  }

  async function handleRegenerateCode() {
    if (!selectedProperty) return;
    setActionError(null);
    setRegeneratingCode(true);
    try {
      await regeneratePropertyAccessCodeApi(selectedProperty.id);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to regenerate access code.');
    } finally {
      setRegeneratingCode(false);
    }
  }

  async function handleSaveUnit(unit: UnitDoc) {
    setActionError(null);
    setSavingUnitId(unit.id);
    try {
      await updateUnitDetailsApi(unit.id, {
        unitNumber: editUnitNumber,
        familyName: editFamilyName,
        expectedRent: Number(editRent) || 0,
        expectedGas: Number(editGas) || 0,
        expectedWasa: Number(editWasa) || 0,
        expectedServiceCharge: Number(editServiceCharge) || 0,
      });
      setEditingUnitId(null);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save unit changes.');
    } finally {
      setSavingUnitId(null);
    }
  }

  async function handleAddUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProperty) return;
    setActionError(null);
    setAddingUnit(true);
    try {
      await addPropertyUnitApi(selectedProperty.id, {
        unitNumber: addUnitNumber,
        familyName: addFamilyName,
        expectedRent: Number(addUnitRent) || selectedProperty.defaultRent,
        expectedGas: Number(addUnitGas) || selectedProperty.defaultGas,
        expectedWasa: Number(addUnitWasa) || selectedProperty.defaultWasa,
        expectedServiceCharge:
          Number(addUnitServiceCharge) || (selectedProperty.defaultServiceCharge ?? 0),
      });
      setAddUnitNumber('');
      setAddFamilyName('');
      setShowAddUnit(false);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to add unit.');
    } finally {
      setAddingUnit(false);
    }
  }

  async function handleDeleteUnit(unit: UnitDoc) {
    setActionError(null);
    try {
      await deletePropertyUnitApi(unit.id);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete unit.');
    }
  }

  async function handleRoleChange(membershipId: string, role: MemberRole) {
    setActionError(null);
    setUpdatingRoleId(membershipId);
    try {
      await updateMembershipApi(membershipId, { role });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update member role.');
    } finally {
      setUpdatingRoleId(null);
    }
  }

  async function handleRemoveMember(membershipId: string) {
    setActionError(null);
    try {
      await updateMembershipApi(membershipId, { status: 'removed' });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to remove tenant.');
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
      setMaintReceiptError(err instanceof Error ? err.message : 'Unable to attach receipt image.');
    }
  }

  async function handleSaveOwnerMaintenance(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProperty) return;
    setActionError(null);
    setSavingMaint(true);
    try {
      await submitMaintenanceCostApi({
        propertyId: selectedProperty.id,
        category: maintCategory,
        title: maintTitle,
        amount: Number(maintAmount) || 0,
        expenseDate: maintDate,
        note: maintNote,
        receiptDataUrl: maintReceiptUrl,
        receiptName: maintReceiptName,
      });
      setMaintTitle('');
      setMaintAmount('');
      setMaintNote('');
      setMaintReceiptUrl('');
      setMaintReceiptName('');
      setShowAddMaintModal(false);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save maintenance cost.');
    } finally {
      setSavingMaint(false);
    }
  }

  async function handleReviewMaint(costId: string, decision: 'approved' | 'rejected') {
    setActionError(null);
    setReviewingMaintId(costId);
    try {
      await reviewMaintenanceCostApi(costId, decision, maintOwnerNotes[costId] || '');
      setMaintOwnerNotes((prev) => {
        const next = { ...prev };
        delete next[costId];
        return next;
      });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to review maintenance cost.');
    } finally {
      setReviewingMaintId(null);
    }
  }

  async function handleDeleteMaint(costId: string) {
    setActionError(null);
    try {
      await deleteMaintenanceCostApi(costId);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete maintenance cost.');
    }
  }

  function exportMonthCsv() {
    if (!selectedProperty) return;
    const headers = [
      'Property',
      'Month',
      'Unit',
      'Family',
      'Status',
      'Recorded Date',
      'Rent',
      'Gas',
      'WASA',
      'Service Charge',
      'Total',
    ];
    const lines = monthlyUnitRows.map((row) =>
      [
        selectedProperty.name,
        selectedMonth,
        row.unit.unitNumber,
        row.displayFamily,
        row.status,
        row.latestRecordedDate || '-',
        row.rentPaid,
        row.gasPaid,
        row.wasaPaid,
        row.serviceChargePaid,
        row.totalPaid,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    );
    const csv = [headers.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedProperty.name.replace(/\s+/g, '_')}_${selectedMonth}_ledger.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Loading property workspace...
      </div>
    );
  }

  // Create Property Modal / Empty Onboarding
  if (properties.length === 0 || showCreateProperty) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        {properties.length > 0 && (
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Add New Property
            </h2>
            <button
              type="button"
              onClick={() => onSetShowCreateProperty(false)}
              className="text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => void handleCreateProperty(e)}
          className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-teal-700">Property Setup</p>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              {properties.length === 0
                ? 'Add your rental property'
                : 'Create another property'}
            </h2>
            <p className="text-sm text-slate-600">
              Set the number of family units (pre-configured for 11 families), default monthly bills &amp; service charge, and generate a unique access code.
            </p>
          </div>

          {createPropError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {createPropError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Property / Building Name
              </label>
              <input
                type="text"
                value={newPropName}
                onChange={(e) => setNewPropName(e.target.value)}
                maxLength={LIMITS.PROPERTY_NAME_MAX}
                placeholder="e.g. Greenview Apartment"
                required
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Address (Optional)
              </label>
              <input
                type="text"
                value={newPropAddress}
                onChange={(e) => setNewPropAddress(e.target.value)}
                maxLength={LIMITS.ADDRESS_MAX}
                placeholder="e.g. House 14, Road 6"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Number of Families / Units
              </label>
              <input
                type="number"
                min="1"
                max={LIMITS.UNIT_COUNT_MAX}
                value={newPropUnitCount}
                onChange={(e) => setNewPropUnitCount(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Currency
              </label>
              <select
                value={newPropCurrency}
                onChange={(e) => setNewPropCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Unit Naming Pattern
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setNewPropNaming('flat')}
                  className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    newPropNaming === 'flat'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Flat 1A, 1B, 2A...
                </button>
                <button
                  type="button"
                  onClick={() => setNewPropNaming('unit')}
                  className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    newPropNaming === 'unit'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Unit 01, Unit 02...
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Default Monthly Rent
              </label>
              <input
                type="number"
                min="0"
                max={LIMITS.RENT_MAX}
                value={newPropRent}
                onChange={(e) => setNewPropRent(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Default Service Charge
              </label>
              <input
                type="number"
                min="0"
                max={LIMITS.BILL_MAX}
                value={newPropServiceCharge}
                onChange={(e) => setNewPropServiceCharge(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Default Gas Bill
              </label>
              <input
                type="number"
                min="0"
                max={LIMITS.BILL_MAX}
                value={newPropGas}
                onChange={(e) => setNewPropGas(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Default WASA Bill
              </label>
              <input
                type="number"
                min="0"
                max={LIMITS.BILL_MAX}
                value={newPropWasa}
                onChange={(e) => setNewPropWasa(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={creatingProp}
            className="w-full sm:w-auto px-6 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            {creatingProp ? 'Creating Property...' : 'Create Property & Generate Access Code'}
          </button>
        </form>
      </div>
    );
  }

  if (!selectedProperty) return null;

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

      {/* Property Header & Access Code Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{propUnits.length} Family Units</span>
            <span aria-hidden="true">·</span>
            <span>{propMemberships.length} Connected Tenants</span>
            {selectedProperty.address && (
              <>
                <span aria-hidden="true">·</span>
                <span>{selectedProperty.address}</span>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {properties.length > 1 ? (
              <select
                value={selectedProperty.id}
                onChange={(e) => onSelectProperty(e.target.value)}
                className="font-display text-lg font-bold text-slate-900 bg-transparent border border-slate-300 rounded-lg px-2.5 py-1"
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <h1 className="font-display text-xl font-bold text-slate-900">
                {selectedProperty.name}
              </h1>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg">
            <KeyRound className="w-4 h-4 text-teal-700 shrink-0" />
            <div className="text-xs">
              <span className="text-slate-500 mr-2">Tenant Access Code</span>
              <span className="font-mono font-semibold text-sm text-slate-900 tracking-wider">
                {selectedProperty.accessCode}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 hover:text-teal-800 bg-white border border-slate-200 rounded-md cursor-pointer"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCode ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => onChangeTab('overview')}
            className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Approval Queue {pendingRequests.length > 0 ? `(${pendingRequests.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('ledger')}
            className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'ledger'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Monthly Ledger
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('matrix')}
            className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'matrix'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All-Month Record
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('maintenance')}
            className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'maintenance'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Maintain Cost {pendingMaintenanceCosts.length > 0 ? `(${pendingMaintenanceCosts.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('units')}
            className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'units'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Units &amp; Tenants
          </button>
        </div>

        {(activeTab === 'overview' || activeTab === 'ledger' || activeTab === 'maintenance') && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
              aria-label="Previous month"
              className="p-2 bg-white border border-slate-300 rounded-lg text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900"
            />
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
              aria-label="Next month"
              className="p-2 bg-white border border-slate-300 rounded-lg text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* KPI Strip for Overview / Ledger */}
      {(activeTab === 'overview' || activeTab === 'ledger') && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">
              Collected ({formatMonthLabel(selectedMonth)})
            </p>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
              {formatMoney(monthTotals.total, selectedProperty.currency)}
            </p>
            <p className="font-mono tabular-nums text-xs text-slate-500 mt-1">
              Rent: {formatMoney(monthTotals.rent, selectedProperty.currency)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Gas, WASA &amp; Service Charge</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
              {formatMoney(
                monthTotals.gas + monthTotals.wasa + monthTotals.serviceCharge,
                selectedProperty.currency,
              )}
            </p>
            <p className="font-mono tabular-nums text-xs text-slate-500 mt-1">
              Gas {formatMoney(monthTotals.gas, selectedProperty.currency)} · WASA{' '}
              {formatMoney(monthTotals.wasa, selectedProperty.currency)} · Svc{' '}
              {formatMoney(monthTotals.serviceCharge, selectedProperty.currency)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Families Recorded</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
              {paidUnitCount} / {monthlyUnitRows.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {Math.max(0, monthlyUnitRows.length - paidUnitCount)} unpaid in{' '}
              {formatMonthLabel(selectedMonth)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Pending Requests</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1">
              {pendingRequests.length}
            </p>
            <p className="font-mono tabular-nums text-xs text-slate-500 mt-1">
              {formatMoney(
                pendingRequests.reduce((s, r) => s + r.totalAmount, 0),
                selectedProperty.currency,
              )}{' '}
              awaiting approval
            </p>
          </div>
        </div>
      )}

      {/* TAB 1: OVERVIEW & APPROVAL QUEUE */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Tenant Payment Requests Awaiting Approval
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Accepting a request records today&apos;s date ({formatDateLabel(getTodayDateKey())}) and adds the payment to that month&apos;s permanent ledger.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeTab('ledger')}
                className="text-sm font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                Open {formatMonthLabel(selectedMonth)} Ledger
              </button>
            </div>

            {pendingRequests.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto" />
                <p className="text-sm font-medium text-slate-900">
                  All caught up — no pending tenant requests
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Share access code{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    {selectedProperty.accessCode}
                  </span>{' '}
                  with your families so they can submit rent, gas, WASA, and service charge payments.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
                  >
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-900">
                          {req.unitNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-800">{req.familyName}</span>
                        <span aria-hidden="true">·</span>
                        <span>Submitted by {req.tenantName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-teal-700">
                          For {formatMonthLabel(req.billingMonth)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-4 pt-1">
                        <span className="font-mono tabular-nums text-xl font-bold text-slate-900">
                          {formatMoney(req.totalAmount, req.currency)}
                        </span>
                        <span className="font-mono tabular-nums text-xs text-slate-600">
                          Rent {formatMoney(req.rentAmount, req.currency)} · Gas{' '}
                          {formatMoney(req.gasAmount, req.currency)} · WASA{' '}
                          {formatMoney(req.wasaAmount, req.currency)} · Service{' '}
                          {formatMoney(req.serviceChargeAmount ?? 0, req.currency)}
                        </span>
                        <span className="text-xs text-slate-500">
                          via {req.paymentMethod}
                        </span>
                      </div>

                      {req.note && (
                        <p className="text-xs text-slate-600 pt-0.5">
                          Tenant note: &ldquo;{req.note}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                      <input
                        type="text"
                        value={ownerNotes[req.id] || ''}
                        onChange={(e) =>
                          setOwnerNotes((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                        maxLength={LIMITS.NOTE_MAX}
                        placeholder="Optional owner note..."
                        className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg w-full sm:w-48"
                      />
                      <button
                        type="button"
                        disabled={reviewingId === req.id}
                        onClick={() => void handleReview(req.id, 'accepted')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {reviewingId === req.id ? 'Recording...' : 'Accept & Record'}
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === req.id}
                        onClick={() => void handleReview(req.id, 'rejected')}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MONTHLY LEDGER */}
      {activeTab === 'ledger' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search unit or family..."
                  className="pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg w-56"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['all', 'paid', 'pending', 'unpaid'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'all'
                      ? 'All'
                      : st === 'paid'
                        ? 'Recorded'
                        : st === 'pending'
                          ? 'Pending'
                          : 'Unpaid'}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={exportMonthCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Month CSV
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Unit &amp; Family</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Recorded Day</th>
                  <th className="py-3 px-4 text-right">Rent</th>
                  <th className="py-3 px-4 text-right">Gas</th>
                  <th className="py-3 px-4 text-right">WASA</th>
                  <th className="py-3 px-4 text-right">Service</th>
                  <th className="py-3 px-4 text-right">Total Paid</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredLedgerRows.map((row) => (
                  <tr key={row.unit.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900">
                        {row.unit.unitNumber}
                      </div>
                      <div className="text-xs text-slate-500">{row.displayFamily}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.status === 'paid' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-4 h-4" />
                          Recorded
                        </span>
                      )}
                      {row.status === 'pending' && (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                          <Clock className="w-4 h-4" />
                          Pending (
                          {formatMoney(row.pending[0].totalAmount, selectedProperty.currency)})
                        </span>
                      )}
                      {row.status === 'unpaid' && (
                        <span className="text-slate-500">Unpaid</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {row.latestRecordedDate ? formatDateLabel(row.latestRecordedDate) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.rentPaid > 0
                        ? formatMoney(row.rentPaid, selectedProperty.currency)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.gasPaid > 0
                        ? formatMoney(row.gasPaid, selectedProperty.currency)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.wasaPaid > 0
                        ? formatMoney(row.wasaPaid, selectedProperty.currency)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.serviceChargePaid > 0
                        ? formatMoney(row.serviceChargePaid, selectedProperty.currency)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {row.totalPaid > 0
                        ? formatMoney(row.totalPaid, selectedProperty.currency)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {row.pending.length > 0 ? (
                        <button
                          type="button"
                          disabled={reviewingId === row.pending[0].id}
                          onClick={() => void handleReview(row.pending[0].id, 'accepted')}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                        >
                          Accept &amp; Record
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            openDirectModal(
                              row.unit.unitNumber,
                              row.displayFamily,
                              row.unit.expectedRent,
                              row.unit.expectedGas,
                              row.unit.expectedWasa,
                              row.unit.expectedServiceCharge ??
                                (selectedProperty.defaultServiceCharge ?? 0),
                            )
                          }
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          {row.status === 'paid' ? 'Add Payment' : 'Record Payment'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-300 bg-slate-50 font-semibold text-sm">
                  <td colSpan={3} className="py-3 px-4 text-slate-700">
                    Month Total ({formatMonthLabel(selectedMonth)})
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {formatMoney(monthTotals.rent, selectedProperty.currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {formatMoney(monthTotals.gas, selectedProperty.currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {formatMoney(monthTotals.wasa, selectedProperty.currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {formatMoney(monthTotals.serviceCharge, selectedProperty.currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-teal-800">
                    {formatMoney(monthTotals.total, selectedProperty.currency)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ALL-MONTH RECORD MATRIX & LOG */}
      {activeTab === 'matrix' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  12-Month Collection Matrix ({selectedYear})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every accepted rent, gas, WASA, and service charge payment recorded across all 12 months.
                </p>
              </div>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                    <th className="py-3 px-3 sticky left-0 bg-slate-50 z-10 min-w-[130px]">
                      Unit / Family
                    </th>
                    {SHORT_MONTHS.map((m) => (
                      <th key={m} className="py-3 px-2.5 text-right min-w-[72px]">
                        {m}
                      </th>
                    ))}
                    <th className="py-3 px-3 text-right min-w-[90px]">Year Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {propUnits.map((unit) => {
                    const norm = unit.unitNumber.trim().toLowerCase();
                    let unitYearTotal = 0;
                    return (
                      <tr key={unit.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 sticky left-0 bg-white z-10 border-r border-slate-100">
                          <div className="font-mono font-semibold text-slate-900">
                            {unit.unitNumber}
                          </div>
                          <div className="text-slate-500 truncate max-w-[120px]">
                            {unit.familyName}
                          </div>
                        </td>
                        {monthKeysForYear.map((mKey) => {
                          const cellItems = yearAccepted.filter(
                            (r) =>
                              r.billingMonth === mKey &&
                              r.unitNumber.trim().toLowerCase() === norm,
                          );
                          const sum = cellItems.reduce((s, r) => s + r.totalAmount, 0);
                          unitYearTotal += sum;
                          return (
                            <td
                              key={mKey}
                              className="py-2.5 px-2.5 text-right font-mono tabular-nums"
                              title={
                                cellItems.length > 0
                                  ? `Recorded ${formatDateLabel(cellItems[0].recordedDate)}`
                                  : 'Not recorded'
                              }
                            >
                              {sum > 0 ? (
                                <span className="text-emerald-700 font-medium">
                                  {formatMoney(sum, selectedProperty.currency)}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatMoney(unitYearTotal, selectedProperty.currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-300 bg-slate-50 font-semibold">
                    <td className="py-3 px-3 sticky left-0 bg-slate-50 z-10 text-slate-700">
                      Month Total
                    </td>
                    {monthKeysForYear.map((mKey) => {
                      const sum = yearAccepted
                        .filter((r) => r.billingMonth === mKey)
                        .reduce((s, r) => s + r.totalAmount, 0);
                      return (
                        <td
                          key={mKey}
                          className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-900"
                        >
                          {sum > 0 ? formatMoney(sum, selectedProperty.currency) : '—'}
                        </td>
                      );
                    })}
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-teal-800">
                      {formatMoney(
                        yearAccepted.reduce((s, r) => s + r.totalAmount, 0),
                        selectedProperty.currency,
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Recorded Payment Log ({selectedYear})
              </h3>
            </div>
            {yearAccepted.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">
                No accepted payments recorded for {selectedYear} yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Recorded Day</th>
                      <th className="py-3 px-4">Billing Month</th>
                      <th className="py-3 px-4">Unit &amp; Family</th>
                      <th className="py-3 px-4 text-right">Rent</th>
                      <th className="py-3 px-4 text-right">Gas</th>
                      <th className="py-3 px-4 text-right">WASA</th>
                      <th className="py-3 px-4 text-right">Service</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4">Method</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {yearAccepted.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {formatDateLabel(r.recordedDate)}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {formatMonthLabel(r.billingMonth)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono font-semibold text-slate-900 mr-2">
                            {r.unitNumber}
                          </span>
                          <span className="text-slate-600">{r.familyName}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(r.rentAmount, r.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(r.gasAmount, r.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(r.wasaAmount, r.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatMoney(r.serviceChargeAmount ?? 0, r.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {formatMoney(r.totalAmount, r.currency)}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">{r.paymentMethod}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: MAINTAIN COST */}
      {activeTab === 'maintenance' && (
        <div className="space-y-6">
          {/* Maintenance Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">
                Service Charge Collected ({formatMonthLabel(selectedMonth)})
              </p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                {formatMoney(monthTotals.serviceCharge, selectedProperty.currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">
                Approved Maintain Cost ({formatMonthLabel(selectedMonth)})
              </p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                {formatMoney(monthApprovedMaintenanceTotal, selectedProperty.currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Service Balance</p>
              <p
                className={`font-mono tabular-nums text-2xl font-bold mt-1 ${
                  monthTotals.serviceCharge - monthApprovedMaintenanceTotal >= 0
                    ? 'text-emerald-700'
                    : 'text-red-700'
                }`}
              >
                {formatMoney(
                  monthTotals.serviceCharge - monthApprovedMaintenanceTotal,
                  selectedProperty.currency,
                )}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Pending Moderator Entries</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1">
                {pendingMaintenanceCosts.length}
              </p>
              <p className="font-mono tabular-nums text-xs text-slate-500 mt-1">
                {formatMoney(
                  pendingMaintenanceCosts.reduce((s, c) => s + c.amount, 0),
                  selectedProperty.currency,
                )}{' '}
                to review
              </p>
            </div>
          </div>

          {/* Pending Submissions from Moderators / Admins */}
          {pendingMaintenanceCosts.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Maintenance Cost Reports from Moderators &amp; Admins
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Review submitted electric meter recharges, WASA bills, receipts, and notes before approving into the maintenance ledger.
                </p>
              </div>
              <div className="divide-y divide-slate-200">
                {pendingMaintenanceCosts.map((cost) => (
                  <div
                    key={cost.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
                  >
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900">{cost.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{formatDateLabel(cost.expenseDate)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          By {cost.submittedByName} ({cost.unitNumber} · {cost.submittedByRole})
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-4 pt-1">
                        <span className="font-mono tabular-nums text-xl font-bold text-slate-900">
                          {formatMoney(cost.amount, cost.currency)}
                        </span>
                        <span className="text-sm font-medium text-slate-800">{cost.title}</span>
                      </div>

                      {cost.note && (
                        <p className="text-xs text-slate-600">
                          Message to owner: &ldquo;{cost.note}&rdquo;
                        </p>
                      )}

                      {cost.receiptDataUrl && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewReceipt({
                                url: cost.receiptDataUrl,
                                name: cost.receiptName || 'Receipt',
                                title: `${cost.category} — ${formatMoney(cost.amount, cost.currency)}`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-md cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            View Uploaded Receipt {cost.receiptName ? `(${cost.receiptName})` : ''}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                      <input
                        type="text"
                        value={maintOwnerNotes[cost.id] || ''}
                        onChange={(e) =>
                          setMaintOwnerNotes((prev) => ({
                            ...prev,
                            [cost.id]: e.target.value,
                          }))
                        }
                        maxLength={LIMITS.NOTE_MAX}
                        placeholder="Optional owner note..."
                        className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg w-full sm:w-44"
                      />
                      <button
                        type="button"
                        disabled={reviewingMaintId === cost.id}
                        onClick={() => void handleReviewMaint(cost.id, 'approved')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Approve Cost
                      </button>
                      <button
                        type="button"
                        disabled={reviewingMaintId === cost.id}
                        onClick={() => void handleReviewMaint(cost.id, 'rejected')}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <XCircle className="w-4 h-4" />
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Maintain Cost Ledger */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Building Maintenance Cost Ledger
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assign a Moderator or Admin in Units &amp; Tenants so a trusted renter can log meter recharges, WASA bills, and upload receipts.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setMaintScope('month')}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      maintScope === 'month'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    {formatMonthLabel(selectedMonth)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaintScope('all')}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      maintScope === 'all'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    All Months
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMaintDate(getTodayDateKey());
                    setMaintReceiptError(null);
                    setShowAddMaintModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Maintain Cost
                </button>
              </div>
            </div>

            {displayedMaintenanceCosts.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Wrench className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-900">
                  No maintenance costs recorded for{' '}
                  {maintScope === 'month' ? formatMonthLabel(selectedMonth) : 'this property'}
                </p>
                <p className="text-xs text-slate-500">
                  Log an expense directly or assign a renter as Moderator / Admin in Units &amp; Tenants.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Category &amp; Details</th>
                      <th className="py-3 px-4">Submitted By</th>
                      <th className="py-3 px-4">Receipt</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {displayedMaintenanceCosts.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                          {formatDateLabel(c.expenseDate)}
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="font-medium text-slate-900">{c.title}</div>
                          <div className="text-xs text-slate-500">{c.category}</div>
                          {c.note && (
                            <div className="text-xs text-slate-600 mt-0.5">{c.note}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                          <div>{c.submittedByName}</div>
                          <div className="text-slate-500">
                            {c.unitNumber} · {c.submittedByRole}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {c.receiptDataUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewReceipt({
                                  url: c.receiptDataUrl,
                                  name: c.receiptName || 'Receipt',
                                  title: `${c.title} (${formatDateLabel(c.expenseDate)})`,
                                })
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline cursor-pointer"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              View Receipt
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-xs">
                          {c.status === 'approved' && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approved
                            </span>
                          )}
                          {c.status === 'pending' && (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <Clock className="w-3.5 h-3.5" />
                              Pending
                            </span>
                          )}
                          {c.status === 'rejected' && (
                            <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                              <XCircle className="w-3.5 h-3.5" />
                              Declined
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatMoney(c.amount, c.currency)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void handleDeleteMaint(c.id)}
                            aria-label="Delete maintenance cost"
                            className="text-slate-400 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* TAB 5: UNITS & TENANTS */}
      {activeTab === 'units' && (
        <div className="space-y-6">
          {/* Access Code Management */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Property Invitation Code
              </h2>
              <p className="text-sm text-slate-600">
                Give code{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {selectedProperty.accessCode}
                </span>{' '}
                to your rental families so they can log in and submit rent, gas, WASA, and service charge payment requests.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                {copiedCode ? (
                  <Check className="w-4 h-4 text-emerald-700" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
              <button
                type="button"
                disabled={regeneratingCode}
                onClick={() => void handleRegenerateCode()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${regeneratingCode ? 'animate-spin' : ''}`} />
                New Code
              </button>
            </div>
          </div>

          {/* Connected Tenant Accounts + Moderator / Admin Assignment */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-teal-700" />
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Connected Tenant Accounts &amp; Moderator Roles ({propMemberships.length})
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Assign a trusted renter as <span className="font-medium text-slate-700">Moderator</span> or{' '}
                  <span className="font-medium text-slate-700">Admin</span> so they can submit maintenance cost data (electric meter recharge, WASA bill, receipts, and notes) to you.
                </p>
              </div>
            </div>
            {propMemberships.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">
                No tenants have joined with code{' '}
                <span className="font-mono font-semibold">{selectedProperty.accessCode}</span> yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-200">
                {propMemberships.map((m) => {
                  const currentRole: MemberRole = m.role || 'tenant';
                  return (
                    <div
                      key={m.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                    >
                      <div className="space-y-0.5">
                        <div className="font-medium text-slate-900 flex flex-wrap items-center gap-2">
                          <span>{m.tenantName}</span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-slate-700">{m.unitNumber}</span>
                          {currentRole !== 'tenant' && (
                            <>
                              <span className="text-slate-400">·</span>
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
                                <Shield className="w-3.5 h-3.5" />
                                {currentRole === 'admin' ? 'Admin' : 'Moderator'}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{m.familyName}</div>
                      </div>

                      <div className="flex items-center gap-3 self-start sm:self-center">
                        <label className="text-xs text-slate-500 flex items-center gap-2">
                          <span>Role</span>
                          <select
                            value={currentRole}
                            disabled={updatingRoleId === m.id}
                            onChange={(e) =>
                              void handleRoleChange(m.id, e.target.value as MemberRole)
                            }
                            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-800"
                          >
                            <option value="tenant">Tenant</option>
                            <option value="moderator">Moderator (Maintain Cost)</option>
                            <option value="admin">Admin (Maintain Cost)</option>
                          </select>
                        </label>

                        <button
                          type="button"
                          onClick={() => void handleRemoveMember(m.id)}
                          className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Family Units Roster */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Family Units ({propUnits.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customize flat numbers, family names, and expected monthly rent, gas, WASA, and service charge amounts.
                </p>
              </div>
              {propUnits.length < LIMITS.UNIT_COUNT_MAX && (
                <button
                  type="button"
                  onClick={() => {
                    setAddUnitNumber(`Unit ${String(propUnits.length + 1).padStart(2, '0')}`);
                    setAddFamilyName(`Family ${propUnits.length + 1}`);
                    setAddUnitRent(String(selectedProperty.defaultRent));
                    setAddUnitGas(String(selectedProperty.defaultGas));
                    setAddUnitWasa(String(selectedProperty.defaultWasa));
                    setAddUnitServiceCharge(
                      String(selectedProperty.defaultServiceCharge ?? 0),
                    );
                    setShowAddUnit(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Unit
                </button>
              )}
            </div>

            {showAddUnit && (
              <form
                onSubmit={(e) => void handleAddUnit(e)}
                className="p-5 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-7 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Unit</label>
                  <input
                    type="text"
                    value={addUnitNumber}
                    onChange={(e) => setAddUnitNumber(e.target.value)}
                    required
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Family</label>
                  <input
                    type="text"
                    value={addFamilyName}
                    onChange={(e) => setAddFamilyName(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Rent</label>
                  <input
                    type="number"
                    min="0"
                    value={addUnitRent}
                    onChange={(e) => setAddUnitRent(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Gas</label>
                  <input
                    type="number"
                    min="0"
                    value={addUnitGas}
                    onChange={(e) => setAddUnitGas(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">WASA</label>
                  <input
                    type="number"
                    min="0"
                    value={addUnitWasa}
                    onChange={(e) => setAddUnitWasa(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Service</label>
                  <input
                    type="number"
                    min="0"
                    value={addUnitServiceCharge}
                    onChange={(e) => setAddUnitServiceCharge(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={addingUnit}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddUnit(false)}
                    className="px-2 py-1.5 text-xs text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Unit</th>
                    <th className="py-3 px-4">Family Name</th>
                    <th className="py-3 px-4 text-right">Rent</th>
                    <th className="py-3 px-4 text-right">Gas</th>
                    <th className="py-3 px-4 text-right">WASA</th>
                    <th className="py-3 px-4 text-right">Service Charge</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {propUnits.map((unit) => {
                    const isEditing = editingUnitId === unit.id;
                    return (
                      <tr key={unit.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editUnitNumber}
                              onChange={(e) => setEditUnitNumber(e.target.value)}
                              className="px-2.5 py-1 text-sm border border-slate-300 rounded w-24"
                            />
                          ) : (
                            <span className="font-mono font-semibold text-slate-900">
                              {unit.unitNumber}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editFamilyName}
                              onChange={(e) => setEditFamilyName(e.target.value)}
                              className="px-2.5 py-1 text-sm border border-slate-300 rounded w-36"
                            />
                          ) : (
                            <span className="text-slate-700">{unit.familyName || '—'}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {isEditing ? (
                            <input
                              type="number"
                              min="0"
                              value={editRent}
                              onChange={(e) => setEditRent(e.target.value)}
                              className="px-2 py-1 text-sm border border-slate-300 rounded w-24 text-right"
                            />
                          ) : (
                            formatMoney(unit.expectedRent, selectedProperty.currency)
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {isEditing ? (
                            <input
                              type="number"
                              min="0"
                              value={editGas}
                              onChange={(e) => setEditGas(e.target.value)}
                              className="px-2 py-1 text-sm border border-slate-300 rounded w-20 text-right"
                            />
                          ) : (
                            formatMoney(unit.expectedGas, selectedProperty.currency)
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {isEditing ? (
                            <input
                              type="number"
                              min="0"
                              value={editWasa}
                              onChange={(e) => setEditWasa(e.target.value)}
                              className="px-2 py-1 text-sm border border-slate-300 rounded w-20 text-right"
                            />
                          ) : (
                            formatMoney(unit.expectedWasa, selectedProperty.currency)
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {isEditing ? (
                            <input
                              type="number"
                              min="0"
                              value={editServiceCharge}
                              onChange={(e) => setEditServiceCharge(e.target.value)}
                              className="px-2 py-1 text-sm border border-slate-300 rounded w-20 text-right"
                            />
                          ) : (
                            formatMoney(
                              unit.expectedServiceCharge ?? 0,
                              selectedProperty.currency,
                            )
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={savingUnitId === unit.id}
                                onClick={() => void handleSaveUnit(unit)}
                                className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingUnitId(null)}
                                className="text-xs text-slate-500 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingUnitId(unit.id);
                                  setEditUnitNumber(unit.unitNumber);
                                  setEditFamilyName(unit.familyName);
                                  setEditRent(String(unit.expectedRent));
                                  setEditGas(String(unit.expectedGas));
                                  setEditWasa(String(unit.expectedWasa));
                                  setEditServiceCharge(
                                    String(unit.expectedServiceCharge ?? 0),
                                  );
                                }}
                                className="text-xs font-medium text-slate-700 hover:text-teal-700 cursor-pointer"
                              >
                                Edit
                              </button>
                              {propUnits.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteUnit(unit)}
                                  aria-label={`Delete ${unit.unitNumber}`}
                                  className="text-slate-400 hover:text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Direct Payment Modal */}
      {directModalUnit && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveDirectPayment(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5 shadow-lg"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Record Payment — {directModalUnit.unitNumber}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {directModalUnit.familyName} · For {formatMonthLabel(selectedMonth)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDirectModalUnit(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Rent</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={directRent}
                  onChange={(e) => setDirectRent(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Service Charge
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={directServiceCharge}
                  onChange={(e) => setDirectServiceCharge(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Gas</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={directGas}
                  onChange={(e) => setDirectGas(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">WASA</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={directWasa}
                  onChange={(e) => setDirectWasa(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Recorded Date
                </label>
                <input
                  type="date"
                  value={directDate}
                  onChange={(e) => setDirectDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Method</label>
                <select
                  value={directMethod}
                  onChange={(e) => setDirectMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Note (Optional)
              </label>
              <input
                type="text"
                value={directNote}
                onChange={(e) => setDirectNote(e.target.value)}
                maxLength={LIMITS.NOTE_MAX}
                placeholder="e.g. Received cash in person"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-4">
              <span className="font-mono tabular-nums text-base font-bold text-slate-900">
                Total:{' '}
                {formatMoney(
                  (Number(directRent) || 0) +
                    (Number(directGas) || 0) +
                    (Number(directWasa) || 0) +
                    (Number(directServiceCharge) || 0),
                  selectedProperty.currency,
                )}
              </span>
              <button
                type="submit"
                disabled={savingDirect}
                className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                {savingDirect ? 'Saving...' : 'Save Record'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Owner Add Maintenance Cost Modal */}
      {showAddMaintModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveOwnerMaintenance(e)}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Record Maintenance Cost
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Log a building expense directly to {selectedProperty.name}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddMaintModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cost Category
                </label>
                <select
                  value={maintCategory}
                  onChange={(e) => setMaintCategory(e.target.value as MaintenanceCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {MAINTENANCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  value={maintDate}
                  onChange={(e) => setMaintDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={maintTitle}
                  onChange={(e) => setMaintTitle(e.target.value)}
                  maxLength={LIMITS.TITLE_MAX}
                  placeholder="e.g. Electric meter recharge"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Amount ({selectedProperty.currency})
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
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Additional Note (Optional)
              </label>
              <textarea
                rows={2}
                value={maintNote}
                onChange={(e) => setMaintNote(e.target.value)}
                maxLength={LIMITS.MAINT_NOTE_MAX}
                placeholder="Meter number, invoice note, or details..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Receipt Photo (Optional)
              </label>
              <label className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-slate-300 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-4 h-4 text-teal-700" />
                <span>{maintReceiptName || 'Upload payment receipt image (JPG/PNG)'}</span>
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
                <div className="flex items-center justify-between gap-3 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                  <img
                    src={maintReceiptUrl}
                    alt="Receipt preview"
                    className="h-14 w-14 object-cover rounded border border-slate-200"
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
                    className="text-xs text-red-700 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowAddMaintModal(false)}
                className="px-4 py-2 text-sm text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMaint}
                className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                {savingMaint ? 'Saving...' : 'Save Maintenance Cost'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receipt Lightbox Modal */}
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
