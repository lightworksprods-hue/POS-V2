import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import AlertToast from '../components/AlertToast';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { downloadCsv, printReport } from '../utils/reportExport';
import AnimatedNumber from '../components/AnimatedNumber';

const LOW_STOCK_ITEMS_PER_PAGE = 10;

export default function InventoryPage() {
  const [summary, setSummary] = useState(null);
  const [movements, setMovements] = useState([]);
  const [products, setProducts] = useState([]);
  const [activeTab, setActiveTab] = useState('summary'); // 'summary' | 'movements' | 'adjust'
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productCategory, setProductCategory] = useState('ALL');
  const [lowStockPage, setLowStockPage] = useState(1);
  const [lowStockFilter, setLowStockFilter] = useState('ALL');

  // Stock Adjustment Form
  const [adjustmentData, setAdjustmentData] = useState({
    productId: '',
    type: 'RESTOCK',
    quantity: '',
  });

  useEffect(() => {
    loadSummary();
    loadMovements();
    loadProducts();
  }, []);

  const loadSummary = async () => {
    try {
      const res = await api.getInventorySummary();
      setSummary(res.data);
      setLowStockPage(1);
    } catch (err) {
      console.error(err);
    }
  };

  const loadMovements = async () => {
    setIsLoading(true);
    try {
      const res = await api.getMovements({ limit: 100 });
      setMovements(res.data?.movements || []);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadProducts = async () => {
    try {
      const res = await api.getProducts();
      setProducts(res.data || []);
      if (res.data?.length > 0 && !adjustmentData.productId) {
        setAdjustmentData((prev) => ({ ...prev, productId: res.data[0].id }));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    try {
      await api.adjustStock(adjustmentData);
      setSuccessMessage('Stock adjustment successfully applied and logged.');
      setAdjustmentData({
        productId: products[0]?.id || '',
        type: 'RESTOCK',
        quantity: '',
      });
      loadSummary();
      loadMovements();
      loadProducts();
      setActiveTab('movements');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to record stock adjustment');
    }
  };

  const categoryOptions = Array.from(new Set(
    products.map((product) => product.category?.name || 'Uncategorized')
  )).sort((a, b) => a.localeCompare(b));
  const filteredAdjustmentProducts = products.filter((product) => {
    const query = productSearch.trim().toLowerCase();
    const matchesSearch = !query || [product.name, product.sku, product.barcode]
      .some((value) => String(value || '').toLowerCase().includes(query));
    const matchesCategory = productCategory === 'ALL'
      || (product.category?.name || 'Uncategorized') === productCategory;
    return matchesSearch && matchesCategory;
  });
  const lowStockItems = summary?.lowStockItems || [];
  const filteredLowStockItems = lowStockItems.filter((item) => (
    lowStockFilter === 'ALL' || item.status === lowStockFilter
  ));
  const lowStockTotalPages = Math.max(1, Math.ceil(filteredLowStockItems.length / LOW_STOCK_ITEMS_PER_PAGE));
  const visibleLowStockItems = filteredLowStockItems.slice(
    (lowStockPage - 1) * LOW_STOCK_ITEMS_PER_PAGE,
    lowStockPage * LOW_STOCK_ITEMS_PER_PAGE,
  );

  const exportInventoryCsv = () => {
    if (!summary) return;
    downloadCsv(`mona-inventory-${new Date().toISOString().slice(0, 10)}.csv`, [
      {
        title: 'Inventory Valuation', headers: ['Metric', 'Value'],
        rows: [['Total products', summary.totalProducts], ['Cost valuation', summary.totalValuationCost], ['Retail valuation', summary.totalValuationRetail], ['Potential profit', summary.potentialProfit], ['Low stock items', summary.lowStockCount], ['Out of stock items', summary.outOfStockCount]],
      },
      {
        title: 'Current Product Inventory', headers: ['Product', 'SKU', 'Barcode', 'Stock', 'Unit', 'Minimum level', 'Cost price', 'Selling price'],
        rows: products.map((product) => [product.name, product.sku, product.barcode, product.stockQuantity, product.unit, product.minStockLevel, product.costPrice, product.sellingPrice]),
      },
      {
        title: 'Low Stock Alerts', headers: ['Product', 'SKU', 'Barcode', 'Current stock', 'Minimum level', 'Status'],
        rows: (summary.lowStockItems || []).map((product) => [product.name, product.sku, product.barcode, product.stockQuantity, product.minStockLevel, product.status]),
      },
    ]);
  };

  const printInventoryReport = () => {
    if (!summary) return;
    printReport({
      title: 'Inventory Report', subtitle: 'Current stock and valuation',
      summary: [['Products', summary.totalProducts], ['Cost value', formatCurrency(summary.totalValuationCost)], ['Retail value', formatCurrency(summary.totalValuationRetail)], ['Low / out', `${summary.lowStockCount} / ${summary.outOfStockCount}`]],
      columns: ['Product', 'SKU', 'Stock', 'Unit', 'Minimum', 'Cost', 'Selling price'],
      rows: products.map((product) => [product.name, product.sku, product.stockQuantity, product.unit, product.minStockLevel, formatCurrency(product.costPrice), formatCurrency(product.sellingPrice)]),
    });
  };

  return (
    <div className="inventory-page">
      <div className="inventory-page-header">
        <div className="inventory-page-heading">
          <h1>Inventory &amp; Stock Control</h1>
          <p>Monitor valuation, stock levels, and product movement in one place.</p>
        </div>
        <div className="inventory-page-actions">
          <div className="inventory-tab-bar" role="tablist" aria-label="Inventory sections">
          <button
            className={`btn ${activeTab === 'summary' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            onClick={() => setActiveTab('summary')}
          >
            Overview & Alerts
          </button>
          <button
            className={`btn ${activeTab === 'movements' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            onClick={() => setActiveTab('movements')}
          >
            Stock History
          </button>
          <button
            className={`btn ${activeTab === 'adjust' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            onClick={() => setActiveTab('adjust')}
          >
            Adjust Stock
          </button>
          </div>
          <div className="inventory-export-actions">
            <button className="btn btn-secondary btn-sm" onClick={exportInventoryCsv} disabled={!summary}>Export CSV</button>
            <button className="btn btn-primary btn-sm" onClick={printInventoryReport} disabled={!summary}>Print / PDF</button>
          </div>
        </div>
      </div>

      {errorMessage && <AlertToast type="error" message={errorMessage} onClose={() => setErrorMessage('')} />}
      {successMessage && <AlertToast message={successMessage} onClose={() => setSuccessMessage('')} />}

      {/* OVERVIEW METRICS */}
      {activeTab === 'summary' && summary && (
        <div className="dashboard-grid inventory-metrics">
          <div className="metric-card inventory-metric-card">
            <div className="metric-card-label">Total Inventory Valuation (Cost)</div>
            <AnimatedNumber as="div" className="metric-card-value" value={summary.totalValuationCost} pageKey="inventory" format={formatCurrency} />
          </div>
          <div className="metric-card inventory-metric-card">
            <div className="metric-card-label">Retail Value (Expected Revenue)</div>
            <AnimatedNumber as="div" className="metric-card-value" value={summary.totalValuationRetail} pageKey="inventory" format={formatCurrency} />
          </div>
          <div className="metric-card inventory-metric-card inventory-metric-card-danger">
            <div className="metric-card-label">Out of Stock Items</div>
            <AnimatedNumber as="div" className="metric-card-value" value={summary.outOfStockCount} pageKey="inventory" integer />
          </div>
          <div className="metric-card inventory-metric-card inventory-metric-card-warning">
            <div className="metric-card-label">Low Stock Alerts</div>
            <AnimatedNumber as="div" className="metric-card-value" value={summary.lowStockCount} pageKey="inventory" integer />
          </div>
        </div>
      )}

      {/* TAB 1: LOW STOCK ALERTS TABLE */}
      {activeTab === 'summary' && (
        <>
        <div className="pos-panel inventory-alert-panel">
          <div className="pos-panel-header inventory-section-header">
            <div>
              <span className="pos-panel-title">Low &amp; Depleted Stock Items</span>
              <small>Products that need attention before the next sale.</small>
            </div>
            <select
              className="form-control inventory-alert-filter"
              value={lowStockFilter}
              onChange={(event) => {
                setLowStockFilter(event.target.value);
                setLowStockPage(1);
              }}
              aria-label="Filter low stock alerts"
            >
              <option value="ALL">All alerts</option>
              <option value="OUT_OF_STOCK">Out of stock</option>
              <option value="LOW_STOCK">Low stock</option>
            </select>
          </div>
          <div className="table-container">
            <table className="pos-table">
              <thead>
                <tr>
                  <th>Product Name</th>
                  <th>SKU</th>
                  <th>Barcode</th>
                  <th style={{ textAlign: 'center' }}>Current Stock</th>
                  <th style={{ textAlign: 'center' }}>Min Level</th>
                  <th style={{ textAlign: 'center' }}>Alert State</th>
                </tr>
              </thead>
              <tbody>
                {filteredLowStockItems.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="inventory-empty-cell">
                      {lowStockItems.length === 0
                        ? 'No stock alerts'
                        : 'No alerts match the selected filter.'}
                    </td>
                  </tr>
                ) : (
                  visibleLowStockItems.map((p) => (
                    <tr key={p.id}>
                      <td><strong>{p.name}</strong></td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{p.sku}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{p.barcode}</td>
                      <td style={{ textAlign: 'center', fontWeight: 'bold' }}>
                        {p.stockQuantity} {p.unit}
                      </td>
                      <td style={{ textAlign: 'center' }}>{p.minStockLevel}</td>
                      <td style={{ textAlign: 'center' }}>
                        <span
                          className="badge-tag"
                          style={{
                            backgroundColor: p.stockQuantity <= 0 ? 'var(--error-bg)' : 'var(--warning-bg)',
                            color: p.stockQuantity <= 0 ? 'var(--error)' : 'var(--warning)',
                          }}
                        >
                          {p.stockQuantity <= 0 ? 'OUT OF STOCK' : 'LOW STOCK ALERT'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {filteredLowStockItems.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '14px 16px', borderTop: '1px solid var(--border-color)', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--secondary-text)', fontSize: '13px' }}>
                Showing {(lowStockPage - 1) * LOW_STOCK_ITEMS_PER_PAGE + 1}-{Math.min(lowStockPage * LOW_STOCK_ITEMS_PER_PAGE, filteredLowStockItems.length)} of {filteredLowStockItems.length} alerts
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setLowStockPage((page) => Math.max(1, page - 1))}
                  disabled={lowStockPage === 1}
                >
                  Previous
                </button>
                <span aria-live="polite" style={{ fontSize: '13px', minWidth: '76px', textAlign: 'center' }}>
                  Page {lowStockPage} of {lowStockTotalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setLowStockPage((page) => Math.min(lowStockTotalPages, page + 1))}
                  disabled={lowStockPage === lowStockTotalPages}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
        </>
      )}

      {/* TAB 2: AUDIT TRAIL OF MOVEMENTS */}
      {activeTab === 'movements' && (
        <div className="pos-panel inventory-movement-panel">
          <div className="pos-panel-header inventory-section-header inventory-movement-header">
            <div>
              <span className="pos-panel-title">Stock Movement History</span>
              <small>Sales, restocks, and manual adjustments.</small>
            </div>
          </div>
          <div className="table-container inventory-movement-table-wrap">
            <table className="pos-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Product</th>
                  <th style={{ textAlign: 'center' }}>Type</th>
                  <th style={{ textAlign: 'right' }}>Quantity Delta</th>
                  <th style={{ textAlign: 'right' }}>Balance After</th>
                  <th>Reason / Reference</th>
                  <th>Staff Responsible</th>
                </tr>
              </thead>
              <tbody>
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: '24px' }}>
                      {isLoading ? 'Loading stock movements...' : 'No inventory movements recorded yet.'}
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '12px' }}>{formatDateTime(m.createdAt)}</td>
                      <td>
                        <strong>{m.product?.name}</strong>
                        <div style={{ fontSize: '11px', color: 'var(--secondary-text)' }}>
                          Barcode: {m.product?.barcode}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="badge-tag">{m.type}</span>
                      </td>
                      <td
                        style={{
                          textAlign: 'right',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 'bold',
                          color: m.quantity > 0 ? 'var(--success)' : 'var(--error)',
                        }}
                      >
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                        {m.balanceAfter}
                      </td>
                      <td>{m.reason || (m.sale ? `Sale #${m.sale.transactionNumber}` : '-')}</td>
                      <td>{m.user?.fullName || m.user?.username || 'System'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ADJUST STOCK FORM */}
      {activeTab === 'adjust' && (
        <div className="pos-panel inventory-adjust-panel">
          <div className="pos-panel-header inventory-section-header">
            <div>
              <span className="pos-panel-title">Adjust Stock</span>
              <small>Select a product, choose an action, and record the stock change.</small>
            </div>
          </div>
          <div className="inventory-adjust-layout">
          <form onSubmit={handleAdjustSubmit} className="inventory-adjust-form">
            <div className="form-group">
              <label className="field-label">Product *</label>
              <div className="inventory-product-filters">
                <input
                  type="search"
                  className="form-control"
                  placeholder="Search product, SKU, or barcode"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                />
                <select
                  className="form-control"
                  value={productCategory}
                  onChange={(e) => setProductCategory(e.target.value)}
                  aria-label="Filter products by category"
                >
                  <option value="ALL">All categories</option>
                  {categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
              </div>
              <small className="inventory-filter-count inventory-selection-hint">
                Select a product from the stock list below.
              </small>
            </div>

            <div className="form-group">
              <label className="field-label">What would you like to do? *</label>
              <select
                className="form-control"
                value={adjustmentData.type}
                onChange={(e) => setAdjustmentData({ ...adjustmentData, type: e.target.value })}
              >
                <option value="RESTOCK">Add stock — new delivery</option>
                <option value="MANUAL_ADJUSTMENT">Correct stock — physical count</option>
                <option value="DAMAGE">Remove stock — damaged goods</option>
                <option value="EXPIRED">Remove stock — expired goods</option>
              </select>
            </div>

            <div className="form-group">
              <label className="field-label">
                {adjustmentData.type === 'MANUAL_ADJUSTMENT' ? 'New total stock *' : 'Quantity *'}
              </label>
              <input
                type="number"
                min="1"
                required
                className="form-control"
                placeholder="Enter quantity"
                value={adjustmentData.quantity}
                onChange={(e) => setAdjustmentData({
                  ...adjustmentData,
                  quantity: e.target.value === '' ? '' : parseInt(e.target.value, 10) || '',
                })}
              />
              <small className="inventory-adjust-help">
                {adjustmentData.type === 'MANUAL_ADJUSTMENT'
                  ? 'Enter the actual total quantity counted in the store.'
                  : 'Enter the number of units to add or remove.'}
              </small>
            </div>

            <button type="submit" className="btn btn-primary inventory-adjust-submit">
              Save Stock Update
            </button>
          </form>
          <div className="inventory-products-panel">
            <div className="pos-panel-header inventory-subsection-header">
              <span className="pos-panel-title">All Products & Current Stock</span>
            </div>
            <div className="table-container inventory-products-table-wrap">
              <table className="pos-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th style={{ textAlign: 'center' }}>Current Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAdjustmentProducts.map((product) => (
                    <tr
                      key={product.id}
                      className={`inventory-product-row ${adjustmentData.productId === product.id ? 'is-selected' : ''}`}
                      onClick={() => {
                        setAdjustmentData((previous) => ({ ...previous, productId: product.id }));
                        setProductSearch(product.name);
                        setProductCategory(product.category?.name || 'ALL');
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setAdjustmentData((previous) => ({ ...previous, productId: product.id }));
                          setProductSearch(product.name);
                          setProductCategory(product.category?.name || 'ALL');
                        }
                      }}
                      tabIndex="0"
                      role="button"
                      title="Select this product for stock adjustment"
                    >
                      <td><strong>{product.name}</strong><div style={{ fontSize: '11px', color: 'var(--secondary-text)' }}>{product.category?.name || 'Uncategorized'}</div></td>
                      <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{product.stockQuantity} {product.unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
