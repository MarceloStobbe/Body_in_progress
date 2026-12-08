import { createContext, useContext, useState } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('bip_user_profile') || 'null');
    } catch {
      return null;
    }
  });

  const login = (payload) => {
    const resolvedUser = payload?.user ?? payload ?? null;
    const token = payload?.access_token ?? payload?.token ?? null;

    setUser(resolvedUser);
    if (resolvedUser) {
      localStorage.setItem('bip_user_profile', JSON.stringify(resolvedUser));
    } else {
      localStorage.removeItem('bip_user_profile');
    }

    if (token) {
      localStorage.setItem('bip_access_token', token);
    }
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('bip_user_profile');
    localStorage.removeItem('bip_access_token');
  };

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: Boolean(user), login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export default AuthContext;