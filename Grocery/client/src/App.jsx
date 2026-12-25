import React, { lazy, Suspense, useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { api } from './services/api';
import CounterPOSPage from './pages/CounterPOSPage';
import LoginPage from './pages/LoginPage';
import PriceScannerPage from './pages/PriceScannerPage';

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
  const [isShortcutMenuOpen, setIsShortcutMenuOpen] = useState(false);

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
    const handlePriceScannerShortcut = (event) => {
      const isPriceCheckerShortcut = event.ctrlKey && !event.altKey && !event.shiftKey
        && (event.key === '9' || event.code === 'Digit9' || event.code === 'Numpad9');
      if (isPriceCheckerShortcut) {
        event.preventDefault();
        event.stopPropagation();
        setActiveTab((current) => current === 'price-checker' ? 'pos' : 'price-checker');
        return;
      }

      if (event.key === 'Escape' && activeTab === 'price-checker') {
        event.preventDefault();
        setActiveTab('pos');
      }
    };

    window.addEventListener('keydown', handlePriceScannerShortcut, true);
    return () => window.removeEventListener('keydown', handlePriceScannerShortcut, true);
  }, [activeTab]);

  useEffect(() => {
    const handleGlobalEscape = (event) => {
      if (event.key !== 'Escape') return;
      if (activeTab !== 'pos') setActiveTab('pos');
    };

    window.addEventListener('keydown', handleGlobalEscape);
    return () => window.removeEventListener('keydown', handleGlobalEscape);
  }, [activeTab]);

  useEffect(() => {
    const handleShortcutMenu = (event) => {
      const isMenuShortcut = event.ctrlKey && !event.altKey && !event.shiftKey
        && (event.key === '0' || event.code === 'Digit0' || event.code === 'Numpad0');

      if (isMenuShortcut) {
        event.preventDefault();
        event.stopPropagation();
        setIsShortcutMenuOpen((open) => !open);
      } else if (event.key === 'Escape' && isShortcutMenuOpen) {
        event.preventDefault();
        setIsShortcutMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleShortcutMenu, true);
    return () => window.removeEventListener('keydown', handleShortcutMenu, true);
  }, [isShortcutMenuOpen]);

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
    if (user && !isAdmin && !['pos', 'products', 'cash', 'transactions', 'price-checker'].includes(activeTab)) {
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

  const shortcutMenuItems = [
    { tab: 'pos', label: 'Counter POS', available: !isSuperAdmin && (isAdmin || cashDrawerOpen === true) },
    { tab: 'price-checker', label: 'Price Checker', available: !isSuperAdmin },
    { tab: 'products', label: 'Products', available: isAdmin && !isSuperAdmin },
    { tab: 'inventory', label: 'Inventory', available: isAdmin },
    { tab: 'transactions', label: 'Transactions', available: isAdmin || user?.role === 'CASHIER' },
    { tab: 'cash', label: 'Cash Drawer', available: !isSuperAdmin },
    { tab: 'reports', label: 'Reports & Stats', available: isAdmin },
    { tab: 'settings', label: 'Settings', available: isAdmin },
  ].filter((item) => item.available);

  return (
    <div className={`app-container app-${activeTab}`}>
      {isShortcutMenuOpen && (
        <div className="modal-overlay shortcut-menu-overlay" role="dialog" aria-modal="true" aria-labelledby="shortcut-menu-title" onMouseDown={() => setIsShortcutMenuOpen(false)}>
          <div className="shortcut-menu-dialog" onMouseDown={(event) => event.stopPropagation()}>
            <div className="shortcut-menu-header">
              <div>
                <h2 id="shortcut-menu-title">Settings</h2>
              </div>
              <button type="button" onClick={() => setIsShortcutMenuOpen(false)} aria-label="Close menu">×</button>
            </div>
            <div className="shortcut-menu-options">
              {shortcutMenuItems.map((item, index) => (
                <button
                  type="button"
                  key={item.tab}
                  className={activeTab === item.tab ? 'is-active' : ''}
                  onClick={() => { setActiveTab(item.tab); setIsShortcutMenuOpen(false); }}
                >
                  <span className="shortcut-menu-index">{index + 1}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
            <div className="shortcut-menu-footer">Press Esc to close</div>
          </div>
        </div>
      )}

      <main className={`main-viewport ${activeTab === 'pos' ? 'pos-main-viewport' : ''}`}>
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
          {activeTab === 'price-checker' && !isSuperAdmin && (
            <PriceScannerPage />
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
