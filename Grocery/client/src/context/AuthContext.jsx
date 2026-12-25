import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../services/api';

const DEVICE_ID_KEY = 'mona_device_id';

function getDeviceIdentity() {
  let deviceId = localStorage.getItem(DEVICE_ID_KEY);
  if (!deviceId) {
    deviceId = window.crypto?.randomUUID?.() || `mona-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(DEVICE_ID_KEY, deviceId);
  }

  return {
    deviceId,
    deviceName: `POS ${navigator.platform || 'Browser'} device`,
  };
}

// Keep consumers from crashing during hot reloads or when a standalone page
// is rendered outside the provider. The real provider replaces this value.
const AuthContext = createContext({
  user: null,
  token: null,
  loading: true,
  login: async () => {},
  logout: () => {},
  isAdmin: false,
  isSuperAdmin: false,
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('pos_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('pos_token') || null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function verifyUser() {
      if (!token) {
        setLoading(false);
        return;
      }

      // Render the cached session immediately. The backend still verifies the
      // token in the background and protects every API request.
      if (user) setLoading(false);

      try {
        const res = await api.getMe();
        setUser(res.data.user);
        localStorage.setItem('pos_user', JSON.stringify(res.data.user));
      } catch {
        logout();
      } finally {
        setLoading(false);
      }
    }

    verifyUser();

    const handleAuthChange = () => {
      setToken(null);
      setUser(null);
    };
    window.addEventListener('auth_change', handleAuthChange);
    return () => window.removeEventListener('auth_change', handleAuthChange);
  }, [token]);

  const completeLogin = (session) => {
    const { token: receivedToken, user: receivedUser } = session;
    setToken(receivedToken);
    setUser(receivedUser);
    localStorage.setItem('pos_token', receivedToken);
    localStorage.setItem('pos_user', JSON.stringify(receivedUser));
    return receivedUser;
  };

  const authenticate = async (username, password) => {
    const res = await api.login({ username, password, ...getDeviceIdentity() });
    return res.data;
  };

  const login = async (username, password) => {
    return completeLogin(await authenticate(username, password));
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('pos_token');
    localStorage.removeItem('pos_user');
  };

  const isSuperAdmin = user?.role === 'SUPERADMIN';
  const isAdmin = user?.role === 'ADMIN' || isSuperAdmin;

  return (
    <AuthContext.Provider value={{ user, token, loading, login, authenticate, completeLogin, logout, isAdmin, isSuperAdmin }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
