import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  Building2,
  CalendarRange,
  CheckSquare,
  FileSpreadsheet,
  History,
  Home,
  LogOut,
  Menu,
  Plus,
  Send,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { AuthLanding } from './components/AuthLanding';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OwnerDashboard, type OwnerTab } from './components/OwnerDashboard';
import { TenantPortal, type TenantTab } from './components/TenantPortal';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import { ensureUserProfile, updatePreferredMode } from './lib/firestoreService';
import type {
  MaintenanceCostDoc,
  MembershipDoc,
  PaymentRequestDoc,
  PropertyDoc,
  UnitDoc,
  WorkspaceMode,
} from './types/ledger';

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>(() => {
    const saved = localStorage.getItem('rentledger_mode');
    return saved === 'tenant' ? 'tenant' : 'owner';
  });
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Navigation state
  const [ownerTab, setOwnerTab] = useState<OwnerTab>('overview');
  const [tenantTab, setTenantTab] = useState<TenantTab>('submit');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showCreateProperty, setShowCreateProperty] = useState(false);

  // Firestore real-time state
  const [properties, setProperties] = useState<PropertyDoc[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('');
  const [units, setUnits] = useState<UnitDoc[]>([]);
  const [ownerMemberships, setOwnerMemberships] = useState<MembershipDoc[]>([]);
  const [tenantMemberships, setTenantMemberships] = useState<MembershipDoc[]>([]);
  const [ownerRequests, setOwnerRequests] = useState<PaymentRequestDoc[]>([]);
  const [tenantRequests, setTenantRequests] = useState<PaymentRequestDoc[]>([]);
  const [ownerMaintenanceCosts, setOwnerMaintenanceCosts] = useState<MaintenanceCostDoc[]>([]);
  const [tenantMaintenanceCosts, setTenantMaintenanceCosts] = useState<MaintenanceCostDoc[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          const savedIntent =
            localStorage.getItem('rentledger_mode') === 'tenant' ? 'tenant' : 'owner';
          const profile = await ensureUserProfile(nextUser, savedIntent);
          if (!localStorage.getItem('rentledger_mode')) {
            setMode(profile.preferredMode);
          }
        } catch (err) {
          console.error('Profile sync warning:', err);
        }
      } else {
        setProperties([]);
        setUnits([]);
        setOwnerMemberships([]);
        setTenantMemberships([]);
        setOwnerRequests([]);
        setTenantRequests([]);
        setOwnerMaintenanceCosts([]);
        setTenantMaintenanceCosts([]);
        setLoadingData(false);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    setLoadingData(true);

    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      if (loadedCount >= 6) {
        setLoadingData(false);
      }
    };

    const unsubProps = onSnapshot(
      query(collection(db, 'properties'), where('ownerId', '==', user.uid)),
      (snap) => {
        setProperties(snap.docs.map((d) => d.data() as PropertyDoc));
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'properties'),
    );

    const unsubUnits = onSnapshot(
      query(collection(db, 'units'), where('ownerId', '==', user.uid)),
      (snap) => {
        setUnits(snap.docs.map((d) => d.data() as UnitDoc));
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'units'),
    );

    const unsubOwnerMembers = onSnapshot(
      query(collection(db, 'memberships'), where('ownerId', '==', user.uid)),
      (snap) => {
        setOwnerMemberships(snap.docs.map((d) => d.data() as MembershipDoc));
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'memberships'),
    );

    const unsubTenantMembers = onSnapshot(
      query(collection(db, 'memberships'), where('tenantUid', '==', user.uid)),
      (snap) => {
        setTenantMemberships(snap.docs.map((d) => d.data() as MembershipDoc));
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'memberships'),
    );

    const unsubOwnerRequests = onSnapshot(
      query(collection(db, 'paymentRequests'), where('ownerId', '==', user.uid)),
      (snap) => {
        setOwnerRequests(snap.docs.map((d) => d.data() as PaymentRequestDoc));
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'paymentRequests'),
    );

    const unsubTenantRequests = onSnapshot(
      query(collection(db, 'paymentRequests'), where('tenantUid', '==', user.uid)),
      (snap) => {
        setTenantRequests(snap.docs.map((d) => d.data() as PaymentRequestDoc));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'paymentRequests'),
    );

    const unsubOwnerMaint = onSnapshot(
      query(collection(db, 'maintenanceCosts'), where('ownerId', '==', user.uid)),
      (snap) => {
        setOwnerMaintenanceCosts(snap.docs.map((d) => d.data() as MaintenanceCostDoc));
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'maintenanceCosts'),
    );

    const unsubTenantMaint = onSnapshot(
      query(collection(db, 'maintenanceCosts'), where('submittedByUid', '==', user.uid)),
      (snap) => {
        setTenantMaintenanceCosts(snap.docs.map((d) => d.data() as MaintenanceCostDoc));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'maintenanceCosts'),
    );

    return () => {
      unsubProps();
      unsubUnits();
      unsubOwnerMembers();
      unsubTenantMembers();
      unsubOwnerRequests();
      unsubTenantRequests();
      unsubOwnerMaint();
      unsubTenantMaint();
    };
  }, [authReady, user]);

  function handleSelectMode(nextMode: WorkspaceMode) {
    setMode(nextMode);
    localStorage.setItem('rentledger_mode', nextMode);
    if (user) {
      void updatePreferredMode(user.uid, nextMode);
    }
  }

  async function handleSignIn(chosenMode: WorkspaceMode) {
    setAuthError(null);
    setMode(chosenMode);
    localStorage.setItem('rentledger_mode', chosenMode);
    setIsSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.',
      );
    } finally {
      setIsSigningIn(false);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-500">Loading RentLedger...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthLanding
        selectedMode={mode}
        onSelectMode={handleSelectMode}
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        authError={authError}
      />
    );
  }

  const selectedProperty =
    properties.find((p) => p.id === selectedPropertyId) || properties[0] || null;

  const pendingCountForOwner = selectedProperty
    ? ownerRequests.filter(
        (r) => r.propertyId === selectedProperty.id && r.status === 'pending',
      ).length
    : 0;

  const pendingMaintCountForOwner = selectedProperty
    ? ownerMaintenanceCosts.filter(
        (c) => c.propertyId === selectedProperty.id && c.status === 'pending',
      ).length
    : 0;

  const hasModeratorRole = tenantMemberships.some(
    (m) => m.status === 'active' && (m.role === 'moderator' || m.role === 'admin'),
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            RentLedger
          </span>
        </div>

        <div className="p-4 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500 mb-2">Portal Mode</p>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => handleSelectMode('owner')}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'owner'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Owner
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('tenant')}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'tenant'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tenant
            </button>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {mode === 'owner' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowCreateProperty(false);
                  setOwnerTab('overview');
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  ownerTab === 'overview' && !showCreateProperty
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <CheckSquare className="w-4 h-4 shrink-0" />
                  Approval Queue
                </span>
                {pendingCountForOwner > 0 && (
                  <span className="font-mono text-xs font-semibold text-amber-700">
                    {pendingCountForOwner}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateProperty(false);
                  setOwnerTab('ledger');
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  ownerTab === 'ledger' && !showCreateProperty
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                Monthly Ledger
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateProperty(false);
                  setOwnerTab('matrix');
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  ownerTab === 'matrix' && !showCreateProperty
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <CalendarRange className="w-4 h-4 shrink-0" />
                All-Month Record
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateProperty(false);
                  setOwnerTab('maintenance');
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  ownerTab === 'maintenance' && !showCreateProperty
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Wrench className="w-4 h-4 shrink-0" />
                  Maintain Cost
                </span>
                {pendingMaintCountForOwner > 0 && (
                  <span className="font-mono text-xs font-semibold text-amber-700">
                    {pendingMaintCountForOwner}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateProperty(false);
                  setOwnerTab('units');
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  ownerTab === 'units' && !showCreateProperty
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                Units &amp; Tenants
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setTenantTab('submit')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  tenantTab === 'submit'
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Send className="w-4 h-4 shrink-0" />
                Submit Payment
              </button>
              <button
                type="button"
                onClick={() => setTenantTab('history')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  tenantTab === 'history'
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <History className="w-4 h-4 shrink-0" />
                Payment History
              </button>
              {hasModeratorRole && (
                <button
                  type="button"
                  onClick={() => setTenantTab('maintenance')}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    tenantTab === 'maintenance'
                      ? 'bg-teal-50 text-teal-800'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Wrench className="w-4 h-4 shrink-0" />
                  Maintain Cost
                </button>
              )}
              <button
                type="button"
                onClick={() => setTenantTab('unit')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  tenantTab === 'unit'
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Home className="w-4 h-4 shrink-0" />
                My Unit Details
              </button>
            </>
          )}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 truncate">
              {user.displayName || 'Account'}
            </p>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0 truncate">
              <Building2 className="w-4 h-4 text-teal-700 shrink-0 hidden sm:block" />
              <span className="font-medium text-slate-900 whitespace-nowrap">
                {mode === 'owner' ? 'Owner Workspace' : 'Tenant Portal'}
              </span>
              {mode === 'owner' && selectedProperty && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="truncate">{selectedProperty.name}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {mode === 'owner' && (
              <button
                type="button"
                onClick={() => setShowCreateProperty(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Property
              </button>
            )}
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-900/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative w-72 max-w-[85vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
              <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
                <span className="font-display text-lg font-bold text-slate-900">
                  RentLedger
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 border-b border-slate-200">
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectMode('owner');
                      setMobileMenuOpen(false);
                    }}
                    className={`py-2 text-xs font-medium rounded-md ${
                      mode === 'owner' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Owner
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectMode('tenant');
                      setMobileMenuOpen(false);
                    }}
                    className={`py-2 text-xs font-medium rounded-md ${
                      mode === 'tenant' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Tenant
                  </button>
                </div>
              </div>
              <nav className="flex-1 p-4 space-y-1">
                {mode === 'owner' ? (
                  <>
                    {(
                      [
                        ['overview', 'Approval Queue'],
                        ['ledger', 'Monthly Ledger'],
                        ['matrix', 'All-Month Record'],
                        ['maintenance', 'Maintain Cost'],
                        ['units', 'Units & Tenants'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setShowCreateProperty(false);
                          setOwnerTab(id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2.5 text-sm font-medium rounded-lg ${
                          ownerTab === id ? 'bg-teal-50 text-teal-800' : 'text-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    {(
                      [
                        ['submit', 'Submit Payment'],
                        ['history', 'Payment History'],
                        ...(hasModeratorRole
                          ? ([['maintenance', 'Maintain Cost']] as const)
                          : []),
                        ['unit', 'My Unit Details'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setTenantTab(id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2.5 text-sm font-medium rounded-lg ${
                          tenantTab === id ? 'bg-teal-50 text-teal-800' : 'text-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </>
                )}
              </nav>
              <div className="p-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 rounded-lg"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Viewport Container */}
        <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8">
          {mode === 'owner' ? (
            <OwnerDashboard
              user={user}
              activeTab={ownerTab}
              onChangeTab={setOwnerTab}
              properties={properties}
              selectedProperty={selectedProperty}
              onSelectProperty={setSelectedPropertyId}
              units={units}
              memberships={ownerMemberships}
              paymentRequests={ownerRequests}
              maintenanceCosts={ownerMaintenanceCosts}
              loading={loadingData}
              showCreateProperty={showCreateProperty}
              onSetShowCreateProperty={setShowCreateProperty}
            />
          ) : (
            <TenantPortal
              user={user}
              activeTab={tenantTab}
              onChangeTab={setTenantTab}
              memberships={tenantMemberships}
              paymentRequests={tenantRequests}
              maintenanceCosts={tenantMaintenanceCosts}
              loading={loadingData}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
