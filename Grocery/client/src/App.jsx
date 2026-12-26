import React, { lazy, Suspense, useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { api } from './services/api';
import CounterPOSPage from './pages/CounterPOSPage';
import MobileHomePage from './pages/MobileHomePage';
import UtangTrackerPage from './pages/UtangTrackerPage';
import LoginPage from './pages/LoginPage';
import PriceScannerPage from './pages/PriceScannerPage';
import CameraScannerModal from './components/CameraScannerModal';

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

const APP_TABS = ['home', 'pos', 'products', 'inventory', 'cash', 'transactions', 'price-checker', 'utang', 'reports', 'settings'];

function getInitialActiveTab() {
  const storedTab = localStorage.getItem('mona-active-tab');
  const isMobile = window.matchMedia?.('(max-width: 1024px)').matches;

  if (!APP_TABS.includes(storedTab)) return isMobile ? 'home' : 'pos';
  if (isMobile && storedTab === 'pos') return 'home';
  if (!isMobile && storedTab === 'home') return 'pos';
  return storedTab;
}

export default function App() {
  const { user, loading, isAdmin, isSuperAdmin, logout } = useAuth();
  const [activeTab, setActiveTab] = useState(getInitialActiveTab);
  const [cashDrawerOpen, setCashDrawerOpen] = useState(null);
  const [storeInfo, setStoreInfo] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('mona-theme') || 'light');
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [pendingSales, setPendingSales] = useState(() => getPendingSales().length);
  const [failedSales, setFailedSales] = useState(() => getFailedSales().length);
  const [queueVersion, setQueueVersion] = useState(0);
  const [isShortcutMenuOpen, setIsShortcutMenuOpen] = useState(false);
  const [isSettingsButtonAnimating, setIsSettingsButtonAnimating] = useState(false);
  const [requestedSettingsTab, setRequestedSettingsTab] = useState('store');
  const [isMobileScannerOpen, setIsMobileScannerOpen] = useState(false);
  const [mobileScannedCart, setMobileScannedCart] = useState([]);
  const [isCartBadgeAnimating, setIsCartBadgeAnimating] = useState(false);
  const mobileScannerSuccessRef = React.useRef(null);
  const activeTabRef = React.useRef(activeTab);
  const isMobileScannerOpenRef = React.useRef(isMobileScannerOpen);
  const [isMobileNavHidden, setIsMobileNavHidden] = useState(false);
  const mobileNavIdleTimerRef = React.useRef(null);
  const mobileNavLastScrollRef = React.useRef(0);
  const mobileNavLastActivityRef = React.useRef(Date.now());

  activeTabRef.current = activeTab;
  isMobileScannerOpenRef.current = isMobileScannerOpen;

  const openMobileScanner = (onScanSuccess = null, openPOS = true) => {
    setIsMobileNavHidden(false);
    mobileScannerSuccessRef.current = onScanSuccess;
    if (openPOS) setActiveTab('pos');
    setIsMobileScannerOpen(true);
  };

  const openMobileCart = () => {
    // The scanner is an overlay above the POS page. Close it first so the
    // bottom-nav Cart action always takes the user to the cart immediately.
    mobileScannerSuccessRef.current = null;
    if (isMobileScannerOpenRef.current) setIsMobileScannerOpen(false);
    setActiveTab('pos');
    window.setTimeout(() => window.dispatchEvent(new Event('focus-pos-cart')), 0);
  };

  const toggleShortcutMenu = () => {
    setIsSettingsButtonAnimating(true);
    window.setTimeout(() => setIsSettingsButtonAnimating(false), 600);
    setIsShortcutMenuOpen((isOpen) => !isOpen);
  };

  useEffect(() => {
    const handleCartUpdate = (event) => setMobileScannedCart(event.detail || []);
    window.addEventListener('pos-cart-updated', handleCartUpdate);
    return () => window.removeEventListener('pos-cart-updated', handleCartUpdate);
  }, []);

  useEffect(() => {
    let animationTimer;
    const handleCartItemAdded = () => {
      setIsCartBadgeAnimating(true);
      window.clearTimeout(animationTimer);
      animationTimer = window.setTimeout(() => setIsCartBadgeAnimating(false), 760);
    };
    window.addEventListener('pos-cart-item-added', handleCartItemAdded);
    return () => {
      window.removeEventListener('pos-cart-item-added', handleCartItemAdded);
      window.clearTimeout(animationTimer);
    };
  }, []);

  useEffect(() => {
    if (!window.matchMedia?.('(max-width: 1024px)').matches) return undefined;

    const appHistoryState = { jatPosApp: true };
    window.history.pushState(appHistoryState, '', window.location.href);

    const handleMobileBack = () => {
      if (isMobileScannerOpenRef.current) {
        mobileScannerSuccessRef.current = null;
        setIsMobileScannerOpen(false);
      } else if (activeTabRef.current !== 'home') {
        setActiveTab('home');
      }
      window.history.pushState(appHistoryState, '', window.location.href);
    };

    window.addEventListener('popstate', handleMobileBack);
    return () => window.removeEventListener('popstate', handleMobileBack);
  }, []);

  useEffect(() => {
    const handleProductBarcodeScanner = (event) => {
      openMobileScanner(event.detail?.onScanSuccess || null, false);
    };
    window.addEventListener('open-product-barcode-scanner', handleProductBarcodeScanner);
    const handlePriceCheckerScanner = (event) => {
      openMobileScanner(event.detail?.onScanSuccess || null, false);
    };
    window.addEventListener('open-price-checker-scanner', handlePriceCheckerScanner);
    return () => {
      window.removeEventListener('open-product-barcode-scanner', handleProductBarcodeScanner);
      window.removeEventListener('open-price-checker-scanner', handlePriceCheckerScanner);
    };
  }, []);

  useEffect(() => {
    const isMobileOrTablet = () => window.matchMedia?.('(max-width: 1024px)').matches;
    const markActivity = () => {
      mobileNavLastActivityRef.current = Date.now();
      setIsMobileNavHidden(false);
    };

    const handleMobileScroll = () => {
      const currentScroll = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
      const distance = currentScroll - mobileNavLastScrollRef.current;
      if (currentScroll <= 8 || distance < -4) setIsMobileNavHidden(false);
      else if (distance > 4) setIsMobileNavHidden(true);
      mobileNavLastScrollRef.current = currentScroll;
      mobileNavLastActivityRef.current = Date.now();
    };

    const idleCheck = () => {
      if (isMobileOrTablet() && Date.now() - mobileNavLastActivityRef.current >= 120000) {
        setIsMobileNavHidden(true);
      }
    };

    window.addEventListener('scroll', handleMobileScroll, { passive: true });
    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('touchstart', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity);
    mobileNavIdleTimerRef.current = window.setInterval(idleCheck, 1000);
    return () => {
      window.removeEventListener('scroll', handleMobileScroll);
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('touchstart', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.clearInterval(mobileNavIdleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!window.matchMedia?.('(max-width: 1024px)').matches) return;
    // Each page starts with the navigation available, even when the previous
    // page was scrolled far enough to hide it.
    mobileNavLastActivityRef.current = Date.now();
    mobileNavLastScrollRef.current = window.scrollY || document.documentElement.scrollTop || 0;
    setIsMobileNavHidden(false);
  }, [activeTab]);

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

  // The dashboard Home screen is mobile-only. If the same browser switches
  // back to desktop after saving Home in localStorage, return to the POS page
  // instead of displaying an intentionally hidden mobile screen.
  useEffect(() => {
    if (activeTab === 'home' && !window.matchMedia?.('(max-width: 1024px)').matches) {
      setActiveTab('pos');
    }
  }, [activeTab]);

  useEffect(() => {
    if (user && !isAdmin && !['home', 'pos', 'products', 'cash', 'transactions', 'price-checker', 'utang'].includes(activeTab)) {
      setActiveTab('products');
    }
  }, [user, isAdmin, activeTab]);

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
    if (user && !isAdmin && !['home', 'pos', 'products', 'cash', 'transactions', 'price-checker', 'utang'].includes(activeTab)) {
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
    { tab: 'cash', label: 'Cash Drawer', available: !isSuperAdmin },
    { tab: 'transactions', label: 'Transactions', available: isAdmin || user?.role === 'CASHIER' },
    { tab: 'settings', settingsTab: 'store', label: 'Store Information', available: isAdmin },
    { tab: 'settings', settingsTab: 'users', label: 'User Accounts', available: isAdmin && !isSuperAdmin },
    { tab: 'settings', settingsTab: 'devices', label: 'Authorized Devices', available: isAdmin && !isSuperAdmin },
    { tab: 'settings', settingsTab: 'customers', label: 'Customers & Loyalty', available: isAdmin },
    { tab: 'settings', settingsTab: 'rewards', label: 'Rewards Catalog', available: isAdmin && !isSuperAdmin },
    { tab: 'price-checker', label: 'Price Checker', available: !isSuperAdmin },
    { tab: 'products', label: 'Products', available: isAdmin && !isSuperAdmin },
    { tab: 'inventory', label: 'Inventory', available: isAdmin },
    { tab: 'utang', label: 'Utang Tracker', available: !isSuperAdmin },
    { tab: 'reports', label: 'Reports & Stats', available: isAdmin },
    { tab: 'logout', label: 'Sign out', available: true },
  ].filter((item) => item.available);

  const shortcutMenuIcon = (item) => ({
    pos: 'POS',
    cash: 'CASH',
    transactions: 'TXN',
    store: 'STORE',
    users: 'USERS',
    devices: 'DEV',
    customers: 'CRM',
    rewards: 'REWARD',
    'price-checker': 'PRICE',
    products: 'ITEMS',
    inventory: 'STOCK',
    utang: 'UTANG',
    reports: 'REPORT',
    logout: 'EXIT',
  })[item.settingsTab || item.tab] || '•';

  return (
    <div className={`app-container app-${activeTab}`}>
      {isMobileScannerOpen && (
        <CameraScannerModal
          isOpen
          cartItems={mobileScannedCart}
          onClose={() => {
            mobileScannerSuccessRef.current = null;
            setIsMobileScannerOpen(false);
          }}
          onScanSuccess={(code) => {
            const onScanSuccess = mobileScannerSuccessRef.current;
            mobileScannerSuccessRef.current = null;
            if (onScanSuccess) {
              onScanSuccess(code);
              setIsMobileScannerOpen(false);
            } else {
              window.dispatchEvent(new CustomEvent('pos-barcode-scanned', { detail: code }));
            }
          }}
        />
      )}
      {isShortcutMenuOpen && (
        <div className="modal-overlay shortcut-menu-overlay" role="dialog" aria-modal="true" aria-labelledby="shortcut-menu-title" onMouseDown={() => setIsShortcutMenuOpen(false)}>
          <div className="shortcut-menu-dialog" onMouseDown={(event) => event.stopPropagation()}>
            <div className="shortcut-menu-header">
              <div>
                <h2 id="shortcut-menu-title">Settings & Tools</h2>
              </div>
              <button type="button" onClick={() => setIsShortcutMenuOpen(false)} aria-label="Close menu">×</button>
            </div>
            <div className="shortcut-menu-options">
              {shortcutMenuItems.map((item, index) => (
                <button
                  type="button"
                  key={`${item.tab}-${item.settingsTab || item.label}`}
                  className={`${activeTab === item.tab ? 'is-active' : ''}${item.tab === 'logout' ? ' is-danger' : ''}`.trim()}
                  onClick={() => {
                    setIsShortcutMenuOpen(false);
                    if (item.tab === 'logout') logout();
                    else {
                      if (item.settingsTab) setRequestedSettingsTab(item.settingsTab);
                      setActiveTab(item.tab);
                    }
                  }}
                >
                  <span className="shortcut-menu-index" aria-hidden="true">{shortcutMenuIcon(item)}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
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
          {activeTab === 'home' && (
            <MobileHomePage
              user={user}
              isAdmin={isAdmin}
              onNavigate={(tab) => {
                if (tab === 'logout') {
                  logout();
                  return;
                }
                if (tab === 'scan') openMobileScanner();
                else setActiveTab(tab);
              }}
            />
          )}
          {activeTab === 'pos' && !isSuperAdmin && (
            <CounterPOSPage
              storeInfo={storeInfo}
              cashDrawerOpen={cashDrawerOpen}
              onOpenCashDrawer={() => setActiveTab('cash')}
              onOpenMobileMenu={() => setIsShortcutMenuOpen(true)}
            />
          )}
          {activeTab === 'price-checker' && !isSuperAdmin && (
            <PriceScannerPage />
          )}
          {activeTab === 'products' && !isSuperAdmin && <ProductsPage />}
          {activeTab === 'inventory' && isAdmin && <InventoryPage />}
          {activeTab === 'transactions' && isAdmin && user && <TransactionsPage storeInfo={storeInfo} />}
          {activeTab === 'cash' && !isSuperAdmin && <CashDrawerPage onSessionChange={setCashDrawerOpen} />}
          {activeTab === 'utang' && !isSuperAdmin && <UtangTrackerPage />}
          {activeTab === 'reports' && isAdmin && <ReportsPage storeInfo={storeInfo} />}
          {activeTab === 'settings' && isAdmin && (
            <SettingsPage storeInfo={storeInfo} onStoreUpdate={setStoreInfo} onNavigate={setActiveTab} initialTab={requestedSettingsTab} />
          )}
        </Suspense>
      </main>

      <nav className={`mobile-pos-nav app-mobile-pos-nav ${isMobileNavHidden ? 'is-hidden' : ''}`} aria-label="Mobile POS navigation">
        <button type="button" className={`mobile-pos-nav-item ${!isShortcutMenuOpen && activeTab === 'home' ? 'is-active' : ''}`} onClick={() => setActiveTab('home')} aria-label="Home">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V10Z" /></svg>
          <span>Home</span>
        </button>
        <button
          type="button"
          className={`mobile-pos-nav-item mobile-pos-cart-nav${!isShortcutMenuOpen && activeTab === 'pos' ? ' is-active' : ''}${isCartBadgeAnimating ? ' is-cart-updated' : ''}`}
          onClick={openMobileCart}
          aria-label="Open cart"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 1.9-1.4L21 8H6M10 20a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm9 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z" /></svg>
          {mobileScannedCart.length > 0 && <b>{mobileScannedCart.length}</b>}
          <span>Cart</span>
        </button>
        <button type="button" className="mobile-pos-scan" onClick={openMobileScanner} aria-label="Scan barcode">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M7 8v8M10 8v8M14 8v8M17 8v8" /></svg>
          <span>Scan</span>
        </button>
        <button
          type="button"
          className={`mobile-pos-nav-item ${!isShortcutMenuOpen && activeTab === 'utang' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('utang')}
          aria-label="Open Utang Tracker"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17H6z" /><path d="M9 7.5h6M9 11.5h6M9 15.5h4" /></svg>
          <span>Utang</span>
        </button>
        <button
          type="button"
          className={`mobile-pos-nav-item ${activeTab === 'settings' ? 'is-active' : ''}${isShortcutMenuOpen ? ' is-menu-open' : ''}${isSettingsButtonAnimating ? ' is-settings-animating' : ''}`}
          onClick={toggleShortcutMenu}
          aria-label="Open settings"
        >
          <svg className="settings-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.43 12.98c.04-.32.07-.65.07-.98s-.02-.66-.07-.98l2.11-1.65a.5.5 0 0 0 .12-.64l-2-3.46a.5.5 0 0 0-.61-.22l-2.49 1a7.4 7.4 0 0 0-1.69-.98L14.5 2.42A.49.49 0 0 0 14 2h-4a.49.49 0 0 0-.49.42l-.38 2.65c-.6.25-1.17.58-1.69.98l-2.49-1a.5.5 0 0 0-.61.22l-2 3.46a.5.5 0 0 0 .12.64l2.11 1.65c-.04.32-.08.65-.08.98s.03.66.08.98l-2.11 1.65a.5.5 0 0 0-.12.64l2 3.46c.14.24.43.34.7.22l2.49-1c.52.4 1.09.73 1.69.98l.38 2.65c.04.28.28.49.56.49h4c.28 0 .52-.21.56-.49l.38-2.65c.6-.25 1.17-.58 1.69-.98l2.49 1c.27.11.56.02.7-.22l2-3.46a.5.5 0 0 0-.12-.64l-2.11-1.65ZM12 15.5A3.5 3.5 0 1 1 12 8a3.5 3.5 0 0 1 0 7.5Z" /></svg>
          <span>Settings</span>
        </button>
      </nav>
    </div>
  );
}
