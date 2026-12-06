import React, { useState, useEffect, useContext, createContext, useCallback } from 'react';
import { api, getToken, setToken } from '../lib/api';

const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [apiBase, setApiBase] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const loadConfig = useCallback(async () => {
    try {
      const config = await api.config();
      setApiBase(config?.apibase || null);
    } catch (e) {
      console.error('Failed to load config:', e);
      setApiBase(null);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setCurrentUser(null);
      setApiBase(null);
      setAuthLoading(false);
      return null;
    }
    try {
      const { user, profile } = await api.me();
      const mapped = {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName || profile?.username || '',
        photoURL: user.photoURL || profile?.avatar || null,
      };
      setCurrentUser(mapped);
      await loadConfig();
      return mapped;
    } catch {
      setToken(null);
      setCurrentUser(null);
      setApiBase(null);
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, [loadConfig]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = async (email, password) => {
    const data = await api.login({ email, password });
    setToken(data.token);
    const mapped = {
      uid: data.user.uid,
      email: data.user.email,
      displayName: data.user.displayName || data.profile?.username || '',
      photoURL: data.user.photoURL || data.profile?.avatar || null,
    };
    setCurrentUser(mapped);
    await loadConfig();
    return mapped;
  };

  const register = async ({ email, password, nickname }) => {
    const data = await api.register({ email, password, nickname });
    setToken(data.token);
    const mapped = {
      uid: data.user.uid,
      email: data.user.email,
      displayName: data.user.displayName || nickname,
      photoURL: data.user.photoURL || data.profile?.avatar || null,
    };
    setCurrentUser(mapped);
    await loadConfig();
    return mapped;
  };

  const logout = () => {
    setToken(null);
    setCurrentUser(null);
    setApiBase(null);
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        authLoading,
        apiBase,
        login,
        register,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
