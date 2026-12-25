import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';

export default function TopBar({ storeInfo, activeTab, setActiveTab, theme, onToggleTheme, canUsePOS = true }) {
  const { user, logout, isAdmin, isSuperAdmin } = useAuth();
  const [currentTime, setCurrentTime] = useState(new Date());
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isNavMenuOpen, setIsNavMenuOpen] = useState(false);
  const headerRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedTime = currentTime.toLocaleDateString('en-PH', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }) + ' | ' + currentTime.toLocaleTimeString('en-PH', { hour12: true });

  const handleLogout = () => {
    setShowLogoutConfirm(true);
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setIsNavMenuOpen(false);
  };

  useEffect(() => {
    if (!showLogoutConfirm) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setShowLogoutConfirm(false);
      if (event.key === 'Enter') logout();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showLogoutConfirm, logout]);

  useEffect(() => {
    if (!isNavMenuOpen) return undefined;
    const closeMenuOutside = (event) => {
      if (!headerRef.current?.contains(event.target)) setIsNavMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeMenuOutside);
    return () => document.removeEventListener('pointerdown', closeMenuOutside);
  }, [isNavMenuOpen]);

  useEffect(() => {
    if (isAdmin) return undefined;
    const handleCashierLogoutShortcut = (event) => {
      if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'x') {
        event.preventDefault();
        setShowLogoutConfirm(true);
      }
    };

    window.addEventListener('keydown', handleCashierLogoutShortcut, true);
    return () => window.removeEventListener('keydown', handleCashierLogoutShortcut, true);
  }, [isAdmin]);

  return (
    <header ref={headerRef} className={!isAdmin ? 'cashier-shell-hidden' : ''}>
      <div className="top-bar">
        <div className="top-bar-left">
          <img className="top-bar-logo" src="/JAT POS LOGO.jpg" alt="JAT POS" />
          <span className="brand-title">{storeInfo?.storeName || 'JAT Marketing'}</span>
          <span className="badge-tag">Point of Sale</span>
        </div>

        <div className="top-bar-center">
          {formattedTime}
        </div>

        <div className="top-bar-right">
          <span className="user-status">
            Staff: <strong>{user?.fullName || user?.username}</strong>
          </span>
          {isAdmin && (
            <button
              type="button"
              className="menu-toggle"
              onClick={() => setIsNavMenuOpen((open) => !open)}
              aria-expanded={isNavMenuOpen}
              aria-controls="main-navigation"
            >
              Menu
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className="theme-toggle"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          >
            {theme === 'light' ? '☾ Dark' : '☀ Light'}
          </button>
          )}
          {isAdmin && (
            <button id="btn-logout" className="btn btn-secondary btn-sm" onClick={handleLogout}>
              Logout
            </button>
          )}
        </div>
      </div>

      <nav id="main-navigation" className={`nav-bar ${isNavMenuOpen ? 'is-open' : ''}`}>
        {!isSuperAdmin && <button
          id="nav-pos"
          className={`nav-tab ${activeTab === 'pos' ? 'active' : ''}`}
          onClick={() => handleTabChange('pos')}
          disabled={!canUsePOS}
          title={canUsePOS ? 'Open Counter POS' : 'Open the cash drawer before using the POS'}
        >
          Counter POS{!canUsePOS ? ' (Open drawer first)' : ''}
        </button>}

        {isAdmin && !isSuperAdmin && (
          <button
            id="nav-products"
            className={`nav-tab ${activeTab === 'products' ? 'active' : ''}`}
            onClick={() => handleTabChange('products')}
          >
            Products
          </button>
        )}

        {isAdmin && (
          <button
            id="nav-inventory"
            className={`nav-tab ${activeTab === 'inventory' ? 'active' : ''}`}
            onClick={() => handleTabChange('inventory')}
          >
            Inventory
          </button>
        )}

        {(isAdmin || user?.role === 'CASHIER') && (
          <button
            id="nav-transactions"
            className={`nav-tab ${activeTab === 'transactions' ? 'active' : ''}`}
            onClick={() => handleTabChange('transactions')}
          >
            Transactions
          </button>
        )}

        {!isSuperAdmin && <button
          id="nav-cash"
          className={`nav-tab ${activeTab === 'cash' ? 'active' : ''}`}
          onClick={() => handleTabChange('cash')}
        >
          Cash Drawer
        </button>}

        {isAdmin && (
          <button
            id="nav-reports"
            className={`nav-tab ${activeTab === 'reports' ? 'active' : ''}`}
            onClick={() => handleTabChange('reports')}
          >
            Reports & Stats
          </button>
        )}

        {isAdmin && (
          <button
            id="nav-settings"
            className={`nav-tab ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => handleTabChange('settings')}
          >
            Settings
          </button>
        )}
      </nav>

      {showLogoutConfirm && (
        <div className="modal-overlay logout-overlay" onMouseDown={() => setShowLogoutConfirm(false)}>
          <div
            className="modal-dialog logout-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-dialog-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title" id="logout-dialog-title">Confirm logout</div>
              <button className="modal-close-btn" type="button" onClick={() => setShowLogoutConfirm(false)} aria-label="Close">×</button>
            </div>
            <div className="modal-body logout-body">
              <div className="logout-icon">↪</div>
              <div>
                <h2>Leave JAT POS?</h2>
                <p>Your current session will be signed out securely.</p>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" type="button" onClick={() => setShowLogoutConfirm(false)}>Cancel</button>
              <button className="btn btn-primary logout-confirm-btn" type="button" onClick={logout}>Log out</button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
