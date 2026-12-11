import { createContext, useContext, useState } from 'react';

const AuthContext = createContext(null);

function clearLegacySessionStorage() {
  localStorage.removeItem('bip_user_profile');
  localStorage.removeItem('bip_access_token');
  localStorage.removeItem('bip_user_name');
  localStorage.removeItem('bip_user_birth_date');
  localStorage.removeItem('bip_user_profile_photo');
  localStorage.removeItem('user_name');
  localStorage.removeItem('user_birth_date');
  localStorage.removeItem('user_profile_photo');
  delete window.userProfilePhotoUrl;
  delete window.currentUserName;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('bip_user_profile') || 'null');
      if (saved?.email) {
        saved.email = String(saved.email).trim().toLowerCase();
      }
      return saved;
    } catch {
      return null;
    }
  });

  const login = (payload) => {
    const rawUser = payload?.user ?? payload ?? null;
    const token = payload?.access_token ?? payload?.token ?? null;

    if (!rawUser) {
      logout();
      return;
    }

    const normalizedEmail = String(rawUser.email || '').trim().toLowerCase();
    const previousEmail = String(user?.email || '').trim().toLowerCase();

    if (previousEmail && normalizedEmail && previousEmail !== normalizedEmail) {
      clearLegacySessionStorage();
    }

    const resolvedUser = {
      ...rawUser,
      email: normalizedEmail,
      name: rawUser.name || '',
      bip_username: rawUser.bip_username || rawUser.bipUsername || '',
      profile_photo: rawUser.profile_photo || rawUser.profilePhoto || '',
      profilePhoto: rawUser.profile_photo || rawUser.profilePhoto || '',
    };

    setUser(resolvedUser);
    localStorage.setItem('bip_user_profile', JSON.stringify(resolvedUser));

    if (normalizedEmail) {
      localStorage.setItem(`bip_profile_${normalizedEmail}`, JSON.stringify(resolvedUser));
    }

    if (resolvedUser.name) {
      localStorage.setItem('bip_user_name', resolvedUser.name);
      window.currentUserName = resolvedUser.name;
    } else {
      localStorage.removeItem('bip_user_name');
      delete window.currentUserName;
    }

    if (resolvedUser.profile_photo) {
      localStorage.setItem('bip_user_profile_photo', resolvedUser.profile_photo);
      window.userProfilePhotoUrl = resolvedUser.profile_photo;
    } else {
      localStorage.removeItem('bip_user_profile_photo');
      delete window.userProfilePhotoUrl;
    }

    if (token) {
      localStorage.setItem('bip_access_token', token);
    }
  };

  const logout = () => {
    setUser(null);
    clearLegacySessionStorage();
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