import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import AlertToast from '../components/AlertToast';
import { formatCurrency } from '../utils/formatters';
import { downloadCsv } from '../utils/reportExport';
import { useAuth } from '../context/AuthContext';
import AnimatedNumber from '../components/AnimatedNumber';

const PRODUCTS_PER_PAGE = 10;

const eanParity = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];
const eanLeft = {
  L: ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'],
  G: ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'],
};
const eanRight = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];

function barcodePattern(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 13) return null;
  const parity = eanParity[Number(digits[0])];
  let pattern = '101';
  for (let index = 1; index <= 6; index += 1) pattern += eanLeft[parity[index - 1]][Number(digits[index])];
  pattern += '01010';
  for (let index = 7; index <= 12; index += 1) pattern += eanRight[Number(digits[index])];
  return `${pattern}101`;
}

function barcodeForCsv(value) {
  // Barcodes are identifiers, not decimal values. Normalize legacy numeric
  // values such as 4800010075012.0 before writing the CSV cell. Remove a
  // leading apostrophe if it came from an Excel-exported/imported file.
  return String(value ?? '').replace(/^'+/, '').replace(/\.0+$/, '');
}

function barcodeSvg(value) {
  const pattern = barcodePattern(value);
  if (!pattern) return `<div class="barcode-fallback">${String(value || '')}</div>`;
  const bars = [...pattern].map((bit, index) => bit === '1' ? `<rect x="${index * 2}" y="0" width="2" height="82" />` : '').join('');
  return `<svg class="barcode-svg" viewBox="0 0 ${pattern.length * 2} 100" role="img" aria-label="Barcode ${value}"><g fill="#111">${bars}</g><text x="${pattern.length}" y="98" text-anchor="middle">${value}</text></svg>`;
}

function printBarcode(product) {
  const printWindow = window.open('', '_blank', 'width=520,height=420');
  if (!printWindow) return;
  const safe = (value) => String(value || '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  printWindow.document.write(`<!doctype html><html><head><title>Barcode - ${safe(product.name)}</title><style>body{font-family:Arial,sans-serif;margin:24px;text-align:center;color:#111}.label{width:360px;margin:auto;padding:18px;border:1px dashed #999}.name{font-size:18px;font-weight:700;margin-bottom:6px}.meta{font-size:12px;color:#555;margin:3px}.price{font-size:16px;font-weight:700;margin-top:8px}.barcode-svg{display:block;width:100%;height:115px;margin:14px auto 0}.barcode-svg text{font:12px Arial}.barcode-fallback{font:24px monospace;margin:24px 0}@media print{body{margin:0}.label{border:0}}</style></head><body><div class="label"><div class="name">${safe(product.name)}</div><div class="meta">SKU: ${safe(product.sku)}</div>${barcodeSvg(product.barcode)}<div class="price">${safe(formatCurrency(product.sellingPrice))}</div></div><script>window.onload=()=>{window.print();window.onafterprint=()=>window.close()}</script></body></html>`);
  printWindow.document.close();
}

export default function ProductsPage() {
  const { isAdmin } = useAuth();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState(() => (isAdmin ? 'all' : 'active'));
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isGeneratingBarcode, setIsGeneratingBarcode] = useState(false);
  const [isGeneratingSku, setIsGeneratingSku] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [categoryDescription, setCategoryDescription] = useState('');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [isImportingProducts, setIsImportingProducts] = useState(false);
  const [isExportingProducts, setIsExportingProducts] = useState(false);
  const [isProductActionsOpen, setIsProductActionsOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);

  // Modal / Form state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    sku: '',
    barcode: '',
    categoryId: '',
    costPrice: '',
    sellingPrice: '',
    stockQuantity: '',
    minStockLevel: '5',
    unit: 'pcs',
    buyOneTakeOne: false,
    description: '',
    isActive: true,
  });

  useEffect(() => {
    loadCategories();
  }, []);

  // Search automatically while typing, with a short debounce to avoid excess requests.
  useEffect(() => {
    const timer = setTimeout(() => {
      loadProducts();
    }, 250);

    return () => clearTimeout(timer);
  }, [search, categoryFilter, statusFilter, isAdmin]);

  const totalPages = Math.max(1, Math.ceil(products.length / PRODUCTS_PER_PAGE));
  const visiblePage = Math.min(currentPage, totalPages);
  const paginatedProducts = products.slice(
    (visiblePage - 1) * PRODUCTS_PER_PAGE,
    visiblePage * PRODUCTS_PER_PAGE,
  );

  const loadProducts = async () => {
    setIsLoading(true);
    try {
      const res = await api.getProducts({
        search,
        categoryId: categoryFilter,
        ...(!isAdmin || statusFilter === 'active' ? { activeOnly: true } : {}),
        ...(isAdmin && statusFilter === 'inactive' ? { inactiveOnly: true } : {}),
      });
      setProducts(res.data || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load products');
    } finally {
      setIsLoading(false);
    }
  };

  const loadCategories = async () => {
    try {
      const res = await api.getCategories();
      setCategories(res.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const handleEditCategory = (category) => {
    setEditingCategory(category);
    setCategoryName(category.name);
    setCategoryDescription(category.description || '');
  };

  const handleSaveCategory = async (event) => {
    event.preventDefault();
    const name = categoryName.trim();
    if (!name) return;

    setErrorMessage('');
    setSuccessMessage('');
    setIsCreatingCategory(true);

    try {
      if (editingCategory) {
        await api.updateCategory(editingCategory.id, {
          name,
          description: categoryDescription.trim(),
          isActive: editingCategory.isActive,
        });
        setSuccessMessage(`Category "${name}" updated successfully.`);
      } else {
        await api.createCategory({ name, description: categoryDescription.trim() });
        setSuccessMessage(`Category "${name}" created successfully.`);
      }
      setCategoryName('');
      setCategoryDescription('');
      setEditingCategory(null);
      await loadCategories();
    } catch (err) {
      setErrorMessage(err.message || 'Error saving category');
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleToggleCategory = async (category) => {
    try {
      await api.updateCategory(category.id, { isActive: !category.isActive });
      await loadCategories();
      setSuccessMessage(`Category "${category.name}" ${category.isActive ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      setErrorMessage(err.message || 'Error updating category');
    }
  };

  const resetCategoryForm = () => {
    setEditingCategory(null);
    setCategoryName('');
    setCategoryDescription('');
  };

  const parseCsv = (text) => {
    const rows = [];
    let row = [];
    let value = '';
    let quoted = false;

    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      const nextCharacter = text[index + 1];
      if (character === '"' && quoted && nextCharacter === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = !quoted;
      } else if (character === ',' && !quoted) {
        row.push(value.trim());
        value = '';
      } else if ((character === '\n' || character === '\r') && !quoted) {
        if (character === '\r' && nextCharacter === '\n') index += 1;
        row.push(value.trim());
        if (row.some((cell) => cell !== '')) rows.push(row);
        row = [];
        value = '';
      } else {
        value += character;
      }
    }

    row.push(value.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
    return rows;
  };

  const handleImportProducts = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMessage('');
    setSuccessMessage('');
    setIsImportingProducts(true);

    try {
      const rows = parseCsv(await file.text());
      if (rows.length < 2) throw new Error('The CSV must contain a header row and at least one product row.');

      const headers = rows[0].map((header) => header.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const requiredHeaders = ['name', 'sku', 'barcode', 'costprice', 'sellingprice'];
      const missingHeaders = requiredHeaders.filter((header) => !headers.includes(header));
      if (missingHeaders.length) {
        throw new Error(`Missing required CSV columns: ${missingHeaders.join(', ')}`);
      }

      const categoryByName = new Map(categories.map((category) => [category.name.trim().toLowerCase(), category]));
      const importedProducts = [];
      const errors = [];

      rows.slice(1).forEach((cells, rowIndex) => {
        const rowNumber = rowIndex + 2;
        const record = Object.fromEntries(headers.map((header, index) => [header, cells[index] || '']));
        const requiredValues = requiredHeaders.filter((header) => !record[header]);
        const costPrice = Number(record.costprice);
        const sellingPrice = Number(record.sellingprice);

        if (requiredValues.length) {
          errors.push(`Row ${rowNumber}: missing ${requiredValues.join(', ')}`);
          return;
        }
        if (!Number.isFinite(costPrice) || costPrice < 0 || !Number.isFinite(sellingPrice) || sellingPrice < 0) {
          errors.push(`Row ${rowNumber}: costPrice and sellingPrice must be non-negative numbers`);
          return;
        }

        const categoryNameValue = record.category || record.categoryname;
        const category = categoryNameValue ? categoryByName.get(categoryNameValue.toLowerCase()) : null;
        if (categoryNameValue && !category) {
          errors.push(`Row ${rowNumber}: category "${categoryNameValue}" was not found`);
          return;
        }

        importedProducts.push({
          name: record.name,
          sku: record.sku,
          barcode: record.barcode.replace(/^'+/, ''),
          categoryId: category?.id || '',
          description: record.description || '',
          costPrice,
          sellingPrice,
          stockQuantity: record.stockquantity || 0,
          minStockLevel: record.minstocklevel || 5,
          unit: record.unit || 'pcs',
          taxRate: record.taxrate || 0,
          buyOneTakeOne: ['true', '1', 'yes'].includes((record.buyonetakeone || '').toLowerCase()),
          isActive: !['false', '0', 'no'].includes((record.isactive || '').toLowerCase()),
        });
      });

      let createdCount = 0;
      for (const product of importedProducts) {
        try {
          await api.createProduct(product);
          createdCount += 1;
        } catch (error) {
          errors.push(`SKU ${product.sku}: ${error.message || 'could not be created'}`);
        }
      }

      await loadProducts();
      if (errors.length) {
        setErrorMessage(`Imported ${createdCount} product${createdCount === 1 ? '' : 's'} with ${errors.length} issue${errors.length === 1 ? '' : 's'}: ${errors.join('; ')}`);
      } else {
        setSuccessMessage(`Successfully imported ${createdCount} product${createdCount === 1 ? '' : 's'}.`);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Unable to import products.');
    } finally {
      setIsImportingProducts(false);
    }
  };

  const downloadImportTemplate = () => {
    const template = 'name,sku,barcode,category,description,costPrice,sellingPrice,stockQuantity,minStockLevel,unit,taxRate,buyOneTakeOne,isActive\nSample Product,SAMPLE-001,2000000000015,Beverages,Example item,10,15,20,5,pcs,0,false,true\n';
    const url = URL.createObjectURL(new Blob([template], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'products-import-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportProductsCsv = async () => {
    setErrorMessage('');
    setSuccessMessage('');
    setIsExportingProducts(true);

    try {
      // Export the complete catalog, regardless of the current search/status filters.
      const res = await api.getProducts({});
      const allProducts = res.data || [];
      const date = new Date().toISOString().slice(0, 10);

      downloadCsv(`products-${date}.csv`, [{
        headers: [
          'name',
          'sku',
          'barcode',
          'category',
          'description',
          'costPrice',
          'sellingPrice',
          'stockQuantity',
          'minStockLevel',
          'unit',
          'taxRate',
          'buyOneTakeOne',
          'isActive',
          'createdAt',
          'updatedAt',
        ],
        rows: allProducts.map((product) => [
          product.name,
          product.sku,
          barcodeForCsv(product.barcode),
          product.category?.name || '',
          product.description || '',
          product.costPrice,
          product.sellingPrice,
          product.stockQuantity,
          product.minStockLevel,
          product.unit,
          product.taxRate,
          product.buyOneTakeOne,
          product.isActive,
          product.createdAt,
          product.updatedAt,
        ]),
      }]);

      setSuccessMessage(`Exported ${allProducts.length} product${allProducts.length === 1 ? '' : 's'} to CSV.`);
    } catch (err) {
      setErrorMessage(err.message || 'Unable to export products.');
    } finally {
      setIsExportingProducts(false);
    }
  };

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setFormData({
      name: '',
      sku: '',
      barcode: '',
      categoryId: categories[0]?.id || '',
      costPrice: '',
      sellingPrice: '',
      stockQuantity: '0',
      minStockLevel: '5',
      unit: 'pcs',
      buyOneTakeOne: false,
      description: '',
      isActive: true,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (p) => {
    setEditingProduct(p);
    setFormData({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      categoryId: p.categoryId || '',
      costPrice: p.costPrice.toString(),
      sellingPrice: p.sellingPrice.toString(),
      stockQuantity: p.stockQuantity.toString(),
      minStockLevel: p.minStockLevel.toString(),
      unit: p.unit || 'pcs',
      buyOneTakeOne: Boolean(p.buyOneTakeOne),
      description: p.description || '',
      isActive: p.isActive,
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    try {
      if (editingProduct) {
        await api.updateProduct(editingProduct.id, formData);
        setSuccessMessage(`Product "${formData.name}" updated successfully.`);
      } else {
        await api.createProduct(formData);
        setSuccessMessage(`Product "${formData.name}" created successfully.`);
      }
      setIsModalOpen(false);
      loadProducts();
    } catch (err) {
      setErrorMessage(err.message || 'Error saving product');
    }
  };

  const handleGenerateBarcode = async () => {
    setIsGeneratingBarcode(true);
    setErrorMessage('');
    try {
      const res = await api.generateBarcode();
      setFormData((current) => ({ ...current, barcode: res.data.barcode }));
    } catch (err) {
      setErrorMessage(err.message || 'Unable to generate barcode.');
    } finally {
      setIsGeneratingBarcode(false);
    }
  };

  const handleScanBarcode = () => {
    window.dispatchEvent(new CustomEvent('open-product-barcode-scanner', {
      detail: {
        onScanSuccess: (code) => setFormData((current) => ({ ...current, barcode: code })),
      },
    }));
  };

  const handleGenerateSku = async () => {
    const words = formData.name.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      setErrorMessage('Enter a product name before generating a SKU.');
      return;
    }

    setIsGeneratingSku(true);
    setErrorMessage('');
    try {
      const res = await api.getProducts({});
      const existingProducts = res.data || [];
      const sourceWord = words.length > 1 ? words[1] : words[0];
      const prefix = sourceWord.replace(/[^a-z0-9]/gi, '').slice(0, 5).toUpperCase() || 'PROD';
      const skuPattern = new RegExp(`^${prefix}-(\\d+)$`, 'i');
      const usedNumbers = existingProducts
        .filter((product) => product.id !== editingProduct?.id)
        .map((product) => product.sku?.match(skuPattern)?.[1])
        .filter(Boolean)
        .map(Number);

      let nextNumber = 1;
      while (usedNumbers.includes(nextNumber)) nextNumber += 1;
      setFormData((current) => ({ ...current, sku: `${prefix}-${String(nextNumber).padStart(3, '0')}` }));
    } catch (err) {
      setErrorMessage(err.message || 'Unable to generate SKU.');
    } finally {
      setIsGeneratingSku(false);
    }
  };

  const handleDelete = (id, name) => {
    setProductToDelete({ id, name });
  };

  const confirmDelete = async () => {
    if (!productToDelete) return;

    setIsDeletingProduct(true);
    try {
      await api.deleteProduct(productToDelete.id);
      setSuccessMessage(`Product "${productToDelete.name}" handled successfully.`);
      setProductToDelete(null);
      loadProducts();
    } catch (err) {
      setErrorMessage(err.message || 'Error deleting product');
    } finally {
      setIsDeletingProduct(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="pos-panel-header" style={{ borderRadius: 'var(--radius-sm)' }}>
        <h1 className="pos-panel-title" style={{ fontSize: '18px' }}>{isAdmin ? 'Product Catalog Management' : 'Product Catalog'}</h1>
        <div className="product-header-actions">
          {isAdmin && <button id="btn-add-product" className="btn btn-primary" onClick={handleOpenAdd}>+ Add Product</button>}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={exportProductsCsv}
            disabled={isExportingProducts}
          >
            {isExportingProducts ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>
      </div>

      {isAdmin && <div className="pos-panel bulk-import-card">
        <div className="bulk-import-info">
          <h2 className="pos-panel-title" style={{ fontSize: '15px' }}>Bulk Import Products</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--secondary-text)', fontSize: '12px' }}>
            Upload a CSV file. Required columns: name, sku, barcode, costPrice, sellingPrice. Category values must match an existing category name.
          </p>
        </div>
        <div className="bulk-import-actions">
          <label className="btn btn-primary" htmlFor="products-csv-import">
            {isImportingProducts ? 'Importing...' : 'Choose CSV File'}
          </label>
          <input
            id="products-csv-import"
            type="file"
            accept=".csv,text/csv"
            onChange={handleImportProducts}
            disabled={isImportingProducts}
            style={{ display: 'none' }}
          />
          <button type="button" className="btn btn-secondary" onClick={downloadImportTemplate} disabled={isImportingProducts}>
            Download CSV Template
          </button>
        </div>
      </div>}

      <div className={`product-mobile-actions ${isProductActionsOpen ? 'is-open' : ''}`}>
        {isProductActionsOpen && (
          <div className="product-mobile-actions-list" role="menu" aria-label="Product actions">
            {isAdmin && <button type="button" role="menuitem" onClick={() => { handleOpenAdd(); setIsProductActionsOpen(false); }}>+ Add Product</button>}
            {isAdmin && <label className="product-mobile-action-label" htmlFor="products-csv-import" role="menuitem" onClick={() => setIsProductActionsOpen(false)}>
              {isImportingProducts ? 'Importing...' : 'Import CSV'}
            </label>}
            <button type="button" role="menuitem" onClick={() => { exportProductsCsv(); setIsProductActionsOpen(false); }} disabled={isExportingProducts}>
              {isExportingProducts ? 'Exporting...' : 'Export CSV'}
            </button>
            {isAdmin && <button type="button" role="menuitem" onClick={() => { downloadImportTemplate(); setIsProductActionsOpen(false); }} disabled={isImportingProducts}>
              Download Template
            </button>}
          </div>
        )}
        <button
          type="button"
          className="product-mobile-actions-toggle"
          aria-label={isProductActionsOpen ? 'Close product actions' : 'Open product actions'}
          aria-expanded={isProductActionsOpen}
          onClick={() => setIsProductActionsOpen((open) => !open)}
        >
          {isProductActionsOpen ? '×' : '+'}
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="pos-panel product-filters">
        <input
          type="text"
          className="search-input"
          placeholder="Search by product name, SKU, or barcode..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
        />
        {isAdmin && <>
          <select
            className="form-control"
            value={categoryFilter}
            onChange={(e) => { setCategoryFilter(e.target.value); setCurrentPage(1); }}
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            className="form-control"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
            aria-label="Product status"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
          </select>
        </>}
        {isAdmin && <button type="button" className="btn btn-secondary" onClick={() => setIsCategoryModalOpen(true)}>Manage Categories</button>}
      </div>

      {errorMessage && <AlertToast type="error" message={errorMessage} onClose={() => setErrorMessage('')} />}
      {successMessage && <AlertToast message={successMessage} onClose={() => setSuccessMessage('')} />}

      {/* Products Table */}
      <div className="pos-panel">
        <div className="mobile-products-list" aria-label="Products list">
          {products.length === 0 ? (
            <div className="mobile-product-empty">{isLoading ? 'Loading products...' : 'No products found.'}</div>
          ) : paginatedProducts.map((p) => (
            <article className="mobile-product-card" key={`mobile-${p.id}`}>
              <div className="mobile-product-card-top">
                <div>
                  <strong>{p.name}</strong>
                  <small>{p.category?.name || 'Unassigned'} · {p.sku || 'No SKU'}</small>
                </div>
                <AnimatedNumber as="b" value={p.sellingPrice} pageKey="products" format={formatCurrency} />
              </div>
              <div className="mobile-product-card-details">
                <span><small>Barcode</small><b>{p.barcode || '—'}</b></span>
                <span><small>Cost</small><AnimatedNumber as="b" value={p.costPrice} pageKey="products" format={formatCurrency} /></span>
                <span><small>Stock</small><AnimatedNumber as="b" value={p.stockQuantity} pageKey="products" integer format={(value) => `${value} ${p.unit}`} /></span>
              </div>
              <div className="mobile-product-card-footer">
                <span className={`mobile-product-status ${p.isActive ? 'is-active' : ''}`}>{p.isActive ? 'Active' : 'Inactive'}</span>
                <button className="btn btn-secondary btn-sm" type="button" onClick={() => printBarcode(p)}>Print label</button>
                {isAdmin && <button className="btn btn-secondary btn-sm" type="button" onClick={() => handleOpenEdit(p)}>Edit</button>}
                {isAdmin && <button className="btn btn-secondary btn-sm mobile-product-danger" type="button" onClick={() => handleDelete(p.id, p.name)}>{p.isActive ? 'Deactivate' : 'Delete'}</button>}
              </div>
            </article>
          ))}
        </div>
        <div className="table-container">
          <table className="pos-table" id="products-table">
            <thead>
              <tr>
                <th>Product Name</th>
                <th>Category</th>
                <th>SKU</th>
                <th>Barcode</th>
                <th style={{ textAlign: 'right' }}>Cost</th>
                <th style={{ textAlign: 'right' }}>Selling Price incl. VAT</th>
                <th style={{ textAlign: 'center' }}>Stock</th>
                <th style={{ textAlign: 'center' }}>Status</th>
                {isAdmin && <th style={{ textAlign: 'center' }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {products.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 9 : 8} style={{ textAlign: 'center', padding: '30px' }}>
                    {isLoading ? 'Loading products...' : 'No products found.'}
                  </td>
                </tr>
              ) : (
                paginatedProducts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.name}</strong>
                      {p.description && (
                        <div style={{ fontSize: '11px', color: 'var(--secondary-text)' }}>{p.description}</div>
                      )}
                    </td>
                    <td>{p.category?.name || 'Unassigned'}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{p.sku}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>
                      <div>{p.barcode}</div>
                      <button className="btn btn-secondary btn-sm" type="button" onClick={() => printBarcode(p)} style={{ marginTop: '5px' }}>
                        Print label
                      </button>
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{formatCurrency(p.costPrice)}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 'bold' }}>
                      {formatCurrency(p.sellingPrice)}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span
                        className="badge-tag"
                        style={{
                          backgroundColor:
                            p.stockQuantity <= 0
                              ? 'var(--error-bg)'
                              : p.stockQuantity <= p.minStockLevel
                              ? 'var(--warning-bg)'
                              : 'var(--light-pink)',
                          color:
                            p.stockQuantity <= 0
                              ? 'var(--error)'
                              : p.stockQuantity <= p.minStockLevel
                              ? 'var(--warning)'
                              : 'var(--dark-pink)',
                        }}
                      >
                        {p.stockQuantity} {p.unit}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span className={`badge-tag ${p.isActive ? '' : 'btn-secondary'}`}>
                        {p.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {isAdmin && <td style={{ textAlign: 'center' }}>
                      <button
                        className="btn btn-secondary btn-sm"
                        style={{ marginRight: '6px' }}
                        onClick={() => handleOpenEdit(p)}
                      >
                        Edit
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        style={{ color: 'var(--error)' }}
                        onClick={() => handleDelete(p.id, p.name)}
                      >
                        {p.isActive ? 'Deactivate' : 'Delete'}
                      </button>
                    </td>}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {products.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '14px 16px', borderTop: '1px solid var(--border-color)', flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--secondary-text)', fontSize: '13px' }}>
              Showing {(visiblePage - 1) * PRODUCTS_PER_PAGE + 1}-{Math.min(visiblePage * PRODUCTS_PER_PAGE, products.length)} of {products.length} products
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                disabled={visiblePage === 1}
              >
                Previous
              </button>
              <span aria-live="polite" style={{ fontSize: '13px', minWidth: '76px', textAlign: 'center' }}>
                Page {visiblePage} of {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                disabled={visiblePage === totalPages}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {isCategoryModalOpen && (
        <div className="modal-overlay" onMouseDown={() => { resetCategoryForm(); setIsCategoryModalOpen(false); }}>
          <div className="modal-dialog" style={{ maxWidth: '620px' }} onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Manage Categories</h2>
              <button
                className="modal-close-btn"
                type="button"
                onClick={() => { resetCategoryForm(); setIsCategoryModalOpen(false); }}
                aria-label="Close category management"
              >
                &times;
              </button>
            </div>
            <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              <form onSubmit={handleSaveCategory} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'end', marginBottom: '18px' }}>
                <div className="form-group" style={{ flex: '1 1 200px', marginBottom: 0 }}>
                  <label className="field-label" htmlFor="category-name">Category Name *</label>
                  <input
                    id="category-name"
                    type="text"
                    required
                    className="form-control"
                    placeholder="e.g. Frozen Foods"
                    value={categoryName}
                    onChange={(event) => setCategoryName(event.target.value)}
                  />
                </div>
                <div className="form-group" style={{ flex: '1 1 240px', marginBottom: 0 }}>
                  <label className="field-label" htmlFor="category-description">Description (Optional)</label>
                  <input
                    id="category-description"
                    type="text"
                    className="form-control"
                    placeholder="Short description"
                    value={categoryDescription}
                    onChange={(event) => setCategoryDescription(event.target.value)}
                  />
                </div>
                <button id="btn-add-category" type="submit" className="btn btn-primary" disabled={isCreatingCategory}>
                  {isCreatingCategory ? 'Saving...' : editingCategory ? 'Update' : 'Add Category'}
                </button>
                {editingCategory && (
                  <button type="button" className="btn btn-secondary" onClick={resetCategoryForm}>
                    Cancel edit
                  </button>
                )}
              </form>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {categories.length === 0 ? (
                  <div className="page-state">No categories found.</div>
                ) : categories.map((category) => (
                  <div key={category.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '10px 0', borderTop: '1px solid var(--border-color)' }}>
                    <div>
                      <strong>{category.name}</strong>
                      <div style={{ fontSize: '12px', color: 'var(--secondary-text)' }}>
                        {category.description || 'No description'} · {category._count?.products || 0} product{category._count?.products === 1 ? '' : 's'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleEditCategory(category)}>
                        Edit
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleToggleCategory(category)}>
                        {category.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => { resetCategoryForm(); setIsCategoryModalOpen(false); }}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {isModalOpen && (
        <div className="modal-overlay product-form-overlay">
          <div className="modal-dialog product-form-modal" style={{ maxWidth: '580px' }}>
            <div className="modal-header">
              <h2 className="modal-title">{editingProduct ? 'Edit Product' : 'Add New Product'}</h2>
              <button className="modal-close-btn" onClick={() => setIsModalOpen(false)}>
                &times;
              </button>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
                <div className="form-group">
                  <label className="field-label">Product Name *</label>
                  <input
                    type="text"
                    required
                    className="form-control"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>

                <div className="product-field-grid">
                  <div className="form-group">
                    <label className="field-label">SKU (Stock Keeping Unit) *</label>
                    <div className="product-control-row">
                      <input
                        type="text"
                        required
                        className="form-control"
                        value={formData.sku}
                        onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                      />
                      <button type="button" className="btn btn-secondary" onClick={handleGenerateSku} disabled={isGeneratingSku}>
                        {isGeneratingSku ? 'Generating...' : 'Generate'}
                      </button>
                    </div>
                    <small style={{ color: 'var(--secondary-text)' }}>Example: Bayani chicken siomai → CHICK-003</small>
                  </div>
                  <div className="form-group">
                    <label className="field-label">Barcode (EAN/UPC) *</label>
                    <div className="product-control-row product-barcode-actions">
                      <input
                        type="text"
                        required
                        className="form-control"
                        value={formData.barcode}
                        onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                      />
                      <button type="button" className="btn btn-secondary" onClick={handleGenerateBarcode} disabled={isGeneratingBarcode}>
                        {isGeneratingBarcode ? 'Generating...' : 'Generate barcode'}
                      </button>
                      <button type="button" className="btn btn-primary product-scan-button" onClick={handleScanBarcode}>
                        Scan barcode
                      </button>
                    </div>
                    <small style={{ color: 'var(--secondary-text)' }}>Generate an internal EAN-13 or enter a supplier barcode.</small>
                  </div>
                </div>

                <div className="product-field-grid">
                  <div className="form-group">
                    <label className="field-label">Category</label>
                    <select
                      className="form-control"
                      value={formData.categoryId}
                      onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                    >
                      <option value="">Select Category</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="field-label">Unit of Measure</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="pcs, bottle, kg, can"
                      value={formData.unit}
                      onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    />
                  </div>
                </div>

                <div className="product-field-grid">
                  <div className="form-group">
                    <label className="field-label">Cost Price (₱) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      className="form-control"
                      value={formData.costPrice}
                      onChange={(e) => setFormData({ ...formData, costPrice: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="field-label">Selling Price incl. VAT (₱) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      className="form-control"
                      value={formData.sellingPrice}
                      onChange={(e) => setFormData({ ...formData, sellingPrice: e.target.value })}
                    />
                  </div>
                </div>

                <div className="product-field-grid">
                  {!editingProduct && (
                    <div className="form-group">
                      <label className="field-label">Initial Stock Quantity</label>
                      <input
                        type="number"
                        min="0"
                        className="form-control"
                        value={formData.stockQuantity}
                        onChange={(e) => setFormData({ ...formData, stockQuantity: e.target.value })}
                      />
                    </div>
                  )}
                  <div className="form-group">
                    <label className="field-label">Min Stock Alert Level</label>
                    <input
                      type="number"
                      min="0"
                      className="form-control"
                      value={formData.minStockLevel}
                      onChange={(e) => setFormData({ ...formData, minStockLevel: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="field-label">Description (Optional)</label>
                  <textarea
                    rows="2"
                    className="form-control"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  />
                </div>

                <div className="form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="checkbox"
                    id="isActiveCheckbox"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  />
                  <label htmlFor="isActiveCheckbox" className="field-label" style={{ marginBottom: 0 }}>
                    Active Product (Available for Cashier Scanning)
                  </label>
                </div>

                <div className="form-group promotion-toggle">
                  <input
                    type="checkbox"
                    id="buyOneTakeOneCheckbox"
                    checked={formData.buyOneTakeOne}
                    onChange={(e) => setFormData({ ...formData, buyOneTakeOne: e.target.checked })}
                  />
                  <label htmlFor="buyOneTakeOneCheckbox" className="field-label" style={{ marginBottom: 0 }}>
                    Buy 1 Take 1 promotion (deducts 2 units of stock for every 1 paid)
                  </label>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingProduct ? 'Update Product' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {productToDelete && (
        <div
          className="modal-overlay product-confirm-overlay"
          onMouseDown={() => !isDeletingProduct && setProductToDelete(null)}
        >
          <div
            className="product-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="product-confirm-title"
            aria-describedby="product-confirm-description"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="product-confirm-icon" aria-hidden="true">!</div>
            <div className="product-confirm-content">
              <h2 id="product-confirm-title">Remove product?</h2>
              <p id="product-confirm-description">
                Are you sure you want to deactivate or remove <strong>“{productToDelete.name}”</strong>?
              </p>
              <div className="product-confirm-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setProductToDelete(null)}
                  disabled={isDeletingProduct}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={confirmDelete}
                  disabled={isDeletingProduct}
                >
                  {isDeletingProduct ? 'Removing...' : 'Remove product'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
