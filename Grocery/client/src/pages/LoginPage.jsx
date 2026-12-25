import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import AlertToast from '../components/AlertToast';

export default function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage('');

    try {
      await login(username.trim(), password);
    } catch (err) {
      setErrorMessage(err.code === 'DEVICE_NOT_AUTHORIZED'
        ? 'This device is not authorized. Ask an administrator to approve it.'
        : (err.message || 'Invalid username or password.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="login-page"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'var(--soft-blue-bg)',
        padding: '20px',
      }}
    >
      <div
        className="pos-panel"
        style={{
          width: '100%',
          maxWidth: '420px',
          padding: '24px',
          boxShadow: 'var(--shadow-lg)',
          borderRadius: 'var(--radius-lg)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '20px' }}>
          <img
            src="/JAT POS LOGO.jpg"
            alt="JAT POS logo"
            style={{
              width: '220px',
              height: '92px',
              objectFit: 'contain',
              display: 'block',
              margin: '0 auto 10px',
            }}
          />
          <h1
            style={{
              fontSize: '22px',
              fontWeight: '800',
              color: 'var(--navy)',
              marginBottom: '4px',
            }}
          >
            JAT MARKETING
          </h1>
          <p style={{ color: 'var(--secondary-text)', fontSize: '13px' }}>
            Point of Sale System
          </p>
        </div>

        {errorMessage && <AlertToast type="error" message={errorMessage} onClose={() => setErrorMessage('')} />}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="field-label" htmlFor="username">
              Username
            </label>
            <input
              id="username"
              type="text"
              required
              className="form-control login-input"
              placeholder="Enter your cashier username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus
            />
          </div>

          <div className="form-group">
            <label className="field-label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              className="form-control login-input"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button
            id="btn-login"
            type="submit"
            className={`btn login-submit ${isLoading ? 'is-loading' : ''}`}
            style={{ width: '100%', marginTop: '12px', padding: '12px', fontSize: '15px' }}
            disabled={isLoading}
          >
            {isLoading ? <><span className="login-button-spinner" aria-hidden="true" /> Signing in...</> : 'Sign In'}
          </button>
        </form>

      </div>
    </div>
  );
}
