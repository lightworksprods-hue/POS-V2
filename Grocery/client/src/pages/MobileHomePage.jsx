import React, { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import AnimatedNumber from '../components/AnimatedNumber';

function ActionIcon({ type }) {
  const paths = {
    order: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 3.5h8M8 8h8M8 12h8M8 16h5" /></>,
    products: <><path d="m4 8 8-4 8 4-8 4-8-4Z" /><path d="M4 8v8l8 4 8-4V8M12 12v8" /></>,
    inventory: <><path d="M3 9.5 12 4l9 5.5v9.25a1.25 1.25 0 0 1-1.25 1.25H4.25A1.25 1.25 0 0 1 3 18.75V9.5Z" /><path d="M3 10h18M7 20v-6h3v6m4 0v-6h3v6" /></>,
    report: <><path d="M5 3h14v18H5z" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
  };
  return <span aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false">{paths[type] || paths.report}</svg></span>;
}

function getTodayInput() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

export default function MobileHomePage({ user, onNavigate, isAdmin }) {
  const [stats, setStats] = useState(null);
  const [activeStat, setActiveStat] = useState(0);
  const carouselTouchStart = useRef(null);
  const [isTodayTransactionsOpen, setIsTodayTransactionsOpen] = useState(false);
  const [todayTransactions, setTodayTransactions] = useState([]);
  const [isTodayTransactionsLoading, setIsTodayTransactionsLoading] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);

  useEffect(() => {
    if (!isLogoutConfirmOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsLogoutConfirmOpen(false);
      if (event.key === 'Enter') onNavigate('logout');
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLogoutConfirmOpen, onNavigate]);

  useEffect(() => {
    let cancelled = false;
    const loadStats = () => Promise.all([
      api.getDashboardStats(),
      // Use the same daily summary as the Transactions page for the amount
      // shown in the home card. This keeps both screens synchronized.
      api.getSales({ startDate: getTodayInput(), endDate: getTodayInput(), page: 1, limit: 1 }),
    ])
      .then(([dashboardResponse, transactionsResponse]) => {
        if (cancelled) return;
        const dashboardData = dashboardResponse.data || {};
        const transactionSummary = transactionsResponse.data?.summary;
        const transactionTotal = Number(transactionSummary?.totalAmount);
        const transactionCount = Number(transactionsResponse.data?.total);
        const hasTransactionSummary = Number.isFinite(transactionTotal);
        setStats({
          ...dashboardData,
          today: {
            ...(dashboardData.today || {}),
            ...(hasTransactionSummary ? {
              salesTotal: transactionTotal,
              grossSalesTotal: transactionTotal,
              transactionCount: Number.isFinite(transactionCount) ? transactionCount : dashboardData.today?.transactionCount,
            } : {}),
          },
        });
      })
      .catch(() => {
        if (!cancelled) setStats({});
      });
    loadStats();
    const refreshTimer = window.setInterval(loadStats, 60000);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
    };
  }, []);

  const today = stats?.today || {};
  const displayName = user?.fullName || user?.username || 'Cashier';
  const salesTotal = Number(today.salesTotal || 0);
  const transactionCount = Number(today.transactionCount || 0);
  const lowStockCount = Number(stats?.lowStockCount || 0);
  const customerCount = Number(stats?.customerCount || 0);
  const salesTrend = Array.isArray(stats?.salesTrend) && stats.salesTrend.length
    ? stats.salesTrend.map((value) => Number(value || 0))
    : [0, 0, 0, 0, 0, 0, salesTotal];
  const latestSales = salesTrend[salesTrend.length - 1] || 0;
  const previousSales = salesTrend[salesTrend.length - 2] || 0;
  const isTrendRising = latestSales >= previousSales;
  const trendPercent = previousSales > 0
    ? Math.abs(((latestSales - previousSales) / previousSales) * 100)
    : latestSales > 0 ? 100 : 0;
  const statSlides = [
    { label: 'Inventory alerts', value: lowStockCount, note: lowStockCount ? 'Needs attention' : 'All stock is healthy' },
    { label: 'Loyalty customers', value: customerCount, note: 'Registered customers' },
    { label: 'Transactions today', value: transactionCount, note: transactionCount ? 'Completed today' : 'No transactions yet' },
    { label: 'Items sold today', value: Number(today.itemsSold || 0), note: 'Units sold today' },
  ];

  useEffect(() => {
    const carouselTimer = window.setInterval(() => {
      setActiveStat((current) => (current + 1) % 4);
    }, 4500);
    return () => window.clearInterval(carouselTimer);
  }, []);

  const currentStat = statSlides[activeStat];

  const openTodayTransactions = async () => {
    setIsTodayTransactionsOpen(true);
    setIsTodayTransactionsLoading(true);
    try {
      const date = getTodayInput();
      const response = await api.getSales({ startDate: date, endDate: date, page: 1, limit: 20 });
      setTodayTransactions(response.data?.sales || []);
    } catch {
      setTodayTransactions([]);
    } finally {
      setIsTodayTransactionsLoading(false);
    }
  };

  return (
    <section className="mobile-home-page" aria-label="Mobile dashboard">
      <div className="mobile-home-hero">
        <div className="mobile-home-topline">
          <img className="mobile-home-brand-logo" src="/JAT POS LOGO.jpg" alt="JAT POS" />
          <div className="mobile-home-top-actions">
            <button type="button" aria-label="View today’s transaction history" title="Today’s transactions" onClick={openTodayTransactions}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a8 8 0 1 0 8 8" /><path d="M12 8v5l3 2" /><path d="M18 3v4M16 5h4" /></svg>
            </button>
            <button
              type="button"
              aria-label="Sign out"
              onClick={() => setIsLogoutConfirmOpen(true)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h5M15 16l4-4-4-4M19 12H9" /></svg>
            </button>
          </div>
        </div>
        <h1>Good day, {displayName}! <span aria-hidden="true">👋</span></h1>

        <div className="mobile-home-sales-card">
          <div>
            <span>Total Sales (Today)</span>
            <AnimatedNumber as="strong" value={salesTotal} pageKey="home" format={formatCurrency} />
            <small>— {transactionCount ? `${transactionCount} completed order${transactionCount === 1 ? '' : 's'}` : 'No completed orders yet'}</small>
          </div>
          <span className="mobile-home-store-icon" aria-hidden="true">
            <svg viewBox="0 0 64 64" focusable="false">
              <path d="M10 25h44l-4-12H14l-4 12Z" />
              <path d="M13 25v25h38V25M9 25h46" />
              <path d="M20 50V35h10v15M38 32h7v7h-7M38 43h7v7h-7" />
              <path d="M10 25c0 4 3 7 7 7s7-3 7-7c0 4 3 7 7 7s7-3 7-7c0 4 3 7 7 7s7-3 7-7" />
            </svg>
          </span>
        </div>

        <div
          className="mobile-home-stat-carousel"
          aria-label="Business summary"
          onTouchStart={(event) => {
            carouselTouchStart.current = event.changedTouches[0]?.clientX ?? null;
          }}
          onTouchEnd={(event) => {
            const startX = carouselTouchStart.current;
            const endX = event.changedTouches[0]?.clientX;
            carouselTouchStart.current = null;
            if (startX == null || endX == null || Math.abs(endX - startX) < 40) return;
            setActiveStat((current) => (current + (endX < startX ? 1 : 3)) % 4);
          }}
        >
          <div className="mobile-home-stat-card" key={currentStat.label}>
            <div className="mobile-home-stat-content">
              <span>{currentStat.label}</span>
              <AnimatedNumber as="strong" value={currentStat.value} pageKey="home" integer />
              <small>{currentStat.note}</small>
            </div>
          </div>
          <div className="mobile-home-stat-dots" role="tablist" aria-label="Summary cards">
            {statSlides.map((slide, index) => (
              <button
                key={slide.label}
                type="button"
                className={index === activeStat ? 'is-active' : ''}
                onClick={() => setActiveStat(index)}
                aria-label={`Show ${slide.label}`}
                aria-selected={index === activeStat}
                role="tab"
              />
            ))}
          </div>
        </div>

        <div className="mobile-home-month-card">
          <span>Today’s Sales</span>
          <AnimatedNumber as="strong" value={salesTotal} pageKey="home" format={formatCurrency} />
          <span className={`mobile-home-trend-badge ${isTrendRising ? 'is-rising' : 'is-falling'}`}>
            <span aria-hidden="true">{isTrendRising ? '↗' : '↘'}</span> {trendPercent.toFixed(1)}%
          </span>
        </div>
      </div>

      <div className="mobile-home-content">
        <h2>Quick Actions</h2>
        <div className="mobile-home-actions">
          <button type="button" onClick={() => onNavigate('pos')}><ActionIcon type="order" /><strong>New Order</strong></button>
          <button type="button" onClick={() => onNavigate('products')}><ActionIcon type="products" /><strong>Products</strong></button>
          <button type="button" onClick={() => onNavigate(isAdmin ? 'inventory' : 'products')}><ActionIcon type="inventory" /><strong>Inventory</strong></button>
          <button type="button" onClick={() => onNavigate(isAdmin ? 'reports' : 'transactions')}><ActionIcon type="report" /><strong>Reports</strong></button>
        </div>

        <div className="mobile-home-message">
          <div>
            <strong>You can do this!</strong>
            <span>Keep going and grow your business! 💚</span>
          </div>
          <img className="mobile-home-mascot" src="/JAT MARKET AVATAR.jpg" alt="JAT Marketing store avatar" />
        </div>
      </div>

      {isTodayTransactionsOpen && (
        <div className="mobile-home-transactions-overlay" role="presentation" onClick={() => setIsTodayTransactionsOpen(false)}>
          <div className="mobile-home-transactions-modal" role="dialog" aria-modal="true" aria-labelledby="today-transactions-title" onClick={(event) => event.stopPropagation()}>
            <div className="mobile-home-transactions-header">
              <div>
                <span>TRANSACTION HISTORY</span>
                <h2 id="today-transactions-title">Today’s transactions</h2>
              </div>
              <button type="button" aria-label="Close today’s transactions" onClick={() => setIsTodayTransactionsOpen(false)}>×</button>
            </div>
            <div className="mobile-home-transactions-summary">
              <strong>{todayTransactions.length}</strong>
              <span>{todayTransactions.length === 1 ? 'transaction today' : 'transactions today'}</span>
            </div>
            <div className="mobile-home-transactions-list">
              {isTodayTransactionsLoading ? (
                <p className="mobile-home-transactions-empty">Loading today’s transactions…</p>
              ) : todayTransactions.length === 0 ? (
                <p className="mobile-home-transactions-empty">No transactions recorded today.</p>
              ) : todayTransactions.map((sale) => (
                <div className="mobile-home-transaction-row" key={sale.id}>
                  <div>
                    <strong>{sale.transactionNumber || 'Transaction'}</strong>
                    <small>{formatDateTime(sale.createdAt)} · {sale.paymentMethod || 'Payment'}</small>
                  </div>
                  <b>{formatCurrency(sale.totalAmount)}</b>
                </div>
              ))}
            </div>
            <button className="mobile-home-transactions-close" type="button" onClick={() => setIsTodayTransactionsOpen(false)}>Close</button>
          </div>
        </div>
      )}

      {isLogoutConfirmOpen && (
        <div className="modal-overlay logout-overlay" onMouseDown={() => setIsLogoutConfirmOpen(false)}>
          <div
            className="modal-dialog logout-dialog mobile-logout-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-logout-dialog-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title" id="mobile-logout-dialog-title">Confirm sign out</div>
              <button className="modal-close-btn" type="button" onClick={() => setIsLogoutConfirmOpen(false)} aria-label="Close">×</button>
            </div>
            <div className="modal-body logout-body">
              <div className="logout-icon" aria-hidden="true">↪</div>
              <div>
                <h2>Sign out of JAT POS?</h2>
                <p>Your current session will be ended securely.</p>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" type="button" onClick={() => setIsLogoutConfirmOpen(false)}>Cancel</button>
              <button className="btn btn-primary logout-confirm-btn" type="button" onClick={() => onNavigate('logout')}>Sign out</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
