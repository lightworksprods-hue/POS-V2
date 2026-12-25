import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import AlertToast from '../components/AlertToast';
import { api } from '../services/api';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';

export default function LoginPage() {
  const { login, authenticate, completeLogin } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [enableFingerprint, setEnableFingerprint] = useState(false);
  const [isFingerprintLoading, setIsFingerprintLoading] = useState(false);

  const getDeviceId = () => localStorage.getItem('mona_device_id');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage('');

    let temporarySession = null;
    try {
      if (!enableFingerprint) {
        await login(username.trim(), password);
      } else {
        temporarySession = await authenticate(username.trim(), password);
        localStorage.setItem('pos_token', temporarySession.token);
        const optionsResponse = await api.getFingerprintRegistrationOptions();
        const registrationResponse = await startRegistration({ optionsJSON: optionsResponse.data });
        await api.verifyFingerprintRegistration({
          response: registrationResponse,
          challenge: optionsResponse.data.challenge,
        });
        completeLogin(temporarySession);
      }
    } catch (err) {
      if (temporarySession) localStorage.removeItem('pos_token');
      setErrorMessage(err.code === 'DEVICE_NOT_AUTHORIZED'
        ? 'This device is not authorized. Ask an administrator to approve it.'
        : (err.message || 'Invalid username or password.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleFingerprintLogin = async () => {
    setIsFingerprintLoading(true);
    setErrorMessage('');
    try {
      if (!username.trim()) throw new Error('Enter your username first.');
      if (!window.PublicKeyCredential) throw new Error('Fingerprint login is not supported by this browser.');
      const optionsResponse = await api.getFingerprintAuthenticationOptions(username.trim());
      const authenticationResponse = await startAuthentication({ optionsJSON: optionsResponse.data });
      const response = await api.verifyFingerprintAuthentication({
        username: username.trim(),
        deviceId: getDeviceId(),
        response: authenticationResponse,
        challenge: optionsResponse.data.challenge,
      });
      completeLogin(response.data);
    } catch (err) {
      setErrorMessage(err.message || 'Fingerprint login failed.');
    } finally {
      setIsFingerprintLoading(false);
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
          <button
            type="button"
            className="btn btn-secondary login-fingerprint-button"
            onClick={handleFingerprintLogin}
            disabled={isLoading || isFingerprintLoading}
          >
            <span className="login-fingerprint-icon" aria-hidden="true">
              <img src="/finger.jpg" alt="" />
            </span>
            <span>{isFingerprintLoading ? 'Checking fingerprint…' : 'Sign in with fingerprint'}</span>
          </button>
          <label className="login-fingerprint-enroll">
            <input type="checkbox" checked={enableFingerprint} onChange={(event) => setEnableFingerprint(event.target.checked)} />
            Enable fingerprint login on this device
          </label>
        </form>

      </div>
    </div>
  );
}
