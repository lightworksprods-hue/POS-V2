import React, { lazy, Suspense, useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { api } from './services/api';
import TopBar from './layouts/TopBar';
import CounterPOSPage from './pages/CounterPOSPage';
import LoginPage from './pages/LoginPage';

const ProductsPage = lazy(() => import('./pages/ProductsPage'));
const InventoryPage = lazy(() => import('./pages/InventoryPage'));
const TransactionsPage = lazy(() => import('./pages/TransactionsPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const CashDrawerPage = lazy(() => import('./pages/CashDrawerPage'));
import {
  cacheSettings,
  getFailedSales,
  getCachedSettings,
  getPendingSales,
  isNetworkError,
  markSaleFailed,
  removePendingSale,
  retryFailedSales,
} from './utils/offlineStore';

export default function App() {
  const { user, loading, isAdmin, isSuperAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState(() => localStorage.getItem('mona-active-tab') || 'pos');
  const [cashDrawerOpen, setCashDrawerOpen] = useState(null);
  const [storeInfo, setStoreInfo] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('mona-theme') || 'light');
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [pendingSales, setPendingSales] = useState(() => getPendingSales().length);
  const [failedSales, setFailedSales] = useState(() => getFailedSales().length);
  const [queueVersion, setQueueVersion] = useState(0);
  const [subscriptionStatus, setSubscriptionStatus] = useState(null);
  const [showSubscriptionReminder, setShowSubscriptionReminder] = useState(false);
  const [subscriptionCountdown, setSubscriptionCountdown] = useState(5);

  useEffect(() => {
    if (!showSubscriptionReminder || !subscriptionStatus?.overdue) return undefined;
    setSubscriptionCountdown(5);
    const timer = setInterval(() => {
      setSubscriptionCountdown((current) => {
        if (current <= 1) {
          clearInterval(timer);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [showSubscriptionReminder, subscriptionStatus?.overdue]);

  useEffect(() => {
    if (!user || isSuperAdmin) {
      setSubscriptionStatus(null);
      setShowSubscriptionReminder(false);
      return undefined;
    }
    let cancelled = false;
    const loadSubscriptionStatus = async () => {
      try {
        const response = await api.getSubscriptionStatus();
        if (!cancelled) {
          setSubscriptionStatus(response.data);
          setShowSubscriptionReminder(Boolean(response.data?.overdue));
        }
      } catch { /* Subscription reminders should not prevent POS access. */ }
    };
    loadSubscriptionStatus();
    const timer = setInterval(loadSubscriptionStatus, 300000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [user, isSuperAdmin]);

  useEffect(() => {
    if (!user || isAdmin) return undefined;

    const handleCashierPageShortcuts = (event) => {
      if (!event.ctrlKey || event.shiftKey) return;
      if (event.altKey) return;
      if (event.key.toLowerCase() === 'p') {
        event.preventDefault();
        setActiveTab('products');
      } else if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        setActiveTab('pos');
      } else if (event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setActiveTab('cash');
      } else if (event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setActiveTab('transactions');
      } else if (event.key.toLowerCase() === 'l') {
        event.preventDefault();
        setTheme((current) => current === 'light' ? 'dark' : 'light');
      }
    };

    window.addEventListener('keydown', handleCashierPageShortcuts, true);
    return () => window.removeEventListener('keydown', handleCashierPageShortcuts, true);
  }, [user, isAdmin]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('mona-theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('mona-active-tab', activeTab);
  }, [activeTab]);

  useEffect(() => {
    if (user && !isAdmin) setActiveTab('products');
  }, [user, isAdmin]);

  useEffect(() => {
    if (user) {
      const cached = getCachedSettings();
      if (cached) setStoreInfo(cached);
      loadStoreSettings();
    }
  }, [user]);

  useEffect(() => {
    let cancelled = false;

    if (!user || isAdmin) {
      setCashDrawerOpen(isAdmin ? true : null);
      return undefined;
    }

    api.getCashCurrent()
      .then((response) => {
        if (!cancelled) setCashDrawerOpen(Boolean(response.data?.session));
      })
      .catch(() => {
        if (!cancelled) setCashDrawerOpen(false);
      });

    return () => { cancelled = true; };
  }, [user, isAdmin]);

  useEffect(() => {
    if (user && isSuperAdmin && !['reports', 'inventory', 'transactions', 'settings'].includes(activeTab)) {
      setActiveTab('reports');
      return;
    }
    if (user && !isAdmin && !['pos', 'products', 'cash', 'transactions'].includes(activeTab)) {
      setActiveTab(cashDrawerOpen === false ? 'cash' : 'pos');
    }
  }, [user, isAdmin, isSuperAdmin, activeTab, cashDrawerOpen]);

  useEffect(() => {
    const updateOnlineStatus = () => setIsOnline(navigator.onLine);
    const updateQueueCount = () => {
      setPendingSales(getPendingSales().length);
      setFailedSales(getFailedSales().length);
    };
    const requestQueueRetry = () => setQueueVersion((version) => version + 1);
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    window.addEventListener('offline_queue_changed', updateQueueCount);
    window.addEventListener('offline_retry_requested', requestQueueRetry);
    return () => {
      window.removeEventListener('online', updateOnlineStatus);
      window.removeEventListener('offline', updateOnlineStatus);
      window.removeEventListener('offline_queue_changed', updateQueueCount);
      window.removeEventListener('offline_retry_requested', requestQueueRetry);
    };
  }, []);

  useEffect(() => {
    if (!isOnline || !user) return undefined;

    const syncPendingSales = async () => {
      const pending = getPendingSales();
      for (const sale of pending) {
        try {
          await api.checkout(sale.payload);
          removePendingSale(sale.id);
        } catch (error) {
          if (isNetworkError(error) || error.status === 401) break;
          if (error.status === 400 || error.status === 409) {
            markSaleFailed(sale.id, error.message || 'The sale was rejected by the server.');
            continue;
          }
          break;
        }
      }
      setPendingSales(getPendingSales().length);
    };

    syncPendingSales();
    const timer = setInterval(syncPendingSales, 30000);
    return () => clearInterval(timer);
  }, [isOnline, user, queueVersion]);

  const loadStoreSettings = async () => {
    try {
      const res = await api.getSettings();
      setStoreInfo(res.data);
      cacheSettings(res.data);
    } catch (err) {
      const cached = getCachedSettings();
      if (cached) setStoreInfo(cached);
    }
  };

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'var(--soft-pink-bg)',
          color: 'var(--dark-pink)',
          fontWeight: 'bold',
          fontSize: '16px',
        }}
      >
        Initializing Counter POS System...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <div className={`app-container app-${activeTab}`}>
      <TopBar
        storeInfo={storeInfo}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        canUsePOS={isAdmin || cashDrawerOpen === true}
        theme={theme}
        onToggleTheme={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
      />

      <main className={`main-viewport ${activeTab === 'pos' ? 'pos-main-viewport' : ''}`}>
        {showSubscriptionReminder && subscriptionStatus?.overdue && (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="subscription-reminder-title">
            <div className="modal-dialog" style={{ maxWidth: '520px' }} onMouseDown={(event) => event.stopPropagation()}>
              <div className="modal-header">
                <h2 className="modal-title" id="subscription-reminder-title">Subscription payment overdue</h2>
              </div>
              <div className="modal-body">
                <p>The administrator subscription payment for <strong>{subscriptionStatus.billingMonth}/{subscriptionStatus.billingYear}</strong> has not been recorded.</p>
                <p style={{ color: 'var(--error)' }}>Payment was due on the {subscriptionStatus.dueDay}th day of the month. Please contact the superadmin to confirm payment.</p>
                <p style={{ textAlign: 'center', fontWeight: 'bold', marginBottom: 0 }}>
                  {subscriptionCountdown > 0 ? `Please wait ${subscriptionCountdown} seconds...` : 'You may continue.'}
                </p>
              </div>
              <div className="modal-footer"><button className="btn btn-primary" disabled={subscriptionCountdown > 0} onClick={() => setShowSubscriptionReminder(false)}>{subscriptionCountdown > 0 ? `Continue (${subscriptionCountdown})` : 'Continue'}</button></div>
            </div>
          </div>
        )}
        {failedSales > 0 && (
          <div className="offline-queue-warning">
            <span>{failedSales} offline sale{failedSales === 1 ? '' : 's'} need attention because the server rejected them.</span>
            <button className="btn btn-secondary btn-sm" onClick={retryFailedSales}>Retry failed sales</button>
          </div>
        )}
        <Suspense fallback={<div className="page-state">Loading page...</div>}>
          {activeTab === 'pos' && !isSuperAdmin && (
            <CounterPOSPage
              storeInfo={storeInfo}
              cashDrawerOpen={cashDrawerOpen}
              onOpenCashDrawer={() => setActiveTab('cash')}
            />
          )}
          {activeTab === 'products' && !isSuperAdmin && <ProductsPage />}
          {activeTab === 'inventory' && isAdmin && <InventoryPage />}
          {activeTab === 'transactions' && isAdmin && user && <TransactionsPage storeInfo={storeInfo} />}
          {activeTab === 'cash' && !isSuperAdmin && <CashDrawerPage onSessionChange={setCashDrawerOpen} />}
          {activeTab === 'reports' && isAdmin && <ReportsPage storeInfo={storeInfo} />}
          {activeTab === 'settings' && isAdmin && (
            <SettingsPage storeInfo={storeInfo} onStoreUpdate={setStoreInfo} />
          )}
        </Suspense>
      </main>
    </div>
  );
}
