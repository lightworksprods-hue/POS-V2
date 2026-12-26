import React, { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { formatCurrency } from '../utils/formatters';
import AnimatedNumber from '../components/AnimatedNumber';

export default function PriceScannerPage() {
  const [barcode, setBarcode] = useState('');
  const [product, setProduct] = useState(null);
  const [searchResults, setSearchResults] = useState([]);
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [message, setMessage] = useState('Scan a barcode to check the price');
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.getProducts({ activeOnly: true })
      .then((response) => {
        if (!cancelled) setCatalogProducts(response.data || []);
      })
      .catch(() => {
        if (!cancelled) setCatalogProducts([]);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const query = barcode.trim();
    if (query.length < 1 || product) {
      if (!query) setSearchResults([]);
      return undefined;
    }

    const normalizedQuery = query.toLowerCase();
    const matches = catalogProducts.filter((candidate) => [candidate.name, candidate.sku, candidate.barcode]
      .some((value) => String(value || '').toLowerCase().startsWith(normalizedQuery)));
    setSearchResults(matches);
    setMessage(matches.length ? `${matches.length} product${matches.length === 1 ? '' : 's'} found` : 'No matching products');
    return undefined;
  }, [barcode, catalogProducts, product]);

  const lookupProduct = async (event, scannedCode = barcode.trim()) => {
    event?.preventDefault();
    const code = scannedCode;
    if (!code) return;

    setIsLoading(true);
    setMessage('Looking up product…');
    try {
      const response = await api.lookupBarcode(code);
      setProduct(response.data);
      setSearchResults([]);
      setMessage('Product found');
      setBarcode('');
    } catch (error) {
      try {
        const response = await api.getProducts({ activeOnly: true, search: code });
        const matches = response.data || [];
        setProduct(null);
        setSearchResults(matches);
        setMessage(matches.length ? `${matches.length} product${matches.length === 1 ? '' : 's'} found` : 'Product not found');
      } catch (searchError) {
        setProduct(null);
        setSearchResults([]);
        setMessage(searchError.message || error.message || 'Product not found');
      }
    } finally {
      setIsLoading(false);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const scanWithCamera = () => {
    window.dispatchEvent(new CustomEvent('open-price-checker-scanner', {
      detail: {
        onScanSuccess: (code) => {
          setBarcode(code);
          lookupProduct(null, code);
        },
      },
    }));
  };

  return (
    <main className="price-scanner-page">
      <div className="price-scanner-shell">
        <header className="price-scanner-header">
          <div>
            <h1>Product Price Checker</h1>
          </div>
        </header>

        <form className="price-scanner-input-row" onSubmit={lookupProduct}>
          <div className="price-scanner-input-wrap">
            <input
              ref={inputRef}
              value={barcode}
              onChange={(event) => {
                setBarcode(event.target.value);
                setProduct(null);
                setSearchResults([]);
              }}
              placeholder="Scan barcode or search product name / SKU"
              autoComplete="off"
              inputMode="numeric"
              aria-label="Product barcode"
            />
            <button
              type="button"
              className="price-scanner-clear-button"
              onClick={() => {
                setBarcode('');
                setProduct(null);
                setSearchResults([]);
                setMessage('Scan a barcode to check the price');
                inputRef.current?.focus();
              }}
              aria-label="Clear price checker input"
              title="Clear"
            >
              ×
            </button>
          </div>
          <button type="button" className="price-scanner-camera-button" onClick={scanWithCamera}>Scan barcode</button>
        </form>

        {searchResults.length > 0 && (
          <div className="price-scanner-results" aria-label="Product search results">
            {searchResults.map((match) => (
              <button
                type="button"
                key={match.id}
                onClick={() => {
                  setProduct(match);
                  setSearchResults([]);
                  setBarcode('');
                  setMessage('Product found');
                  inputRef.current?.focus();
                }}
              >
                <span><strong>{match.name}</strong><small>{match.sku} · {match.barcode}</small></span>
              </button>
            ))}
          </div>
        )}

        <section className={`price-scanner-result ${product ? 'has-product' : ''}`} aria-live="polite">
          {product ? (
            <>
              <h2>{product.name}</h2>
              <AnimatedNumber as="div" className="price-scanner-price" value={product.sellingPrice} pageKey="price-scanner" format={formatCurrency} />
            </>
          ) : (
            <div className="price-scanner-empty">
              <span className="price-scanner-scan-mark">⌕</span>
              <h2>{message}</h2>
              <p>Use the barcode scanner or type a barcode above.</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
