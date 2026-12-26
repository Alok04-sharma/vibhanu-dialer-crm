import { createContext, useContext, useEffect, useState } from 'react';
import api from '../api/axios';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [telephony, setTelephony] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('vibhanu_token'));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const verifySession = async () => {
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const { data } = await api.get('/auth/me');
        setUser(data.user);
        setTelephony(data.telephony);
      } catch {
        localStorage.removeItem('vibhanu_token');
        setToken(null);
        setUser(null);
        setTelephony(null);
      } finally {
        setLoading(false);
      }
    };

    verifySession();
  }, [token]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('vibhanu_token', data.token);
    setToken(data.token);
    setUser(data.user);
    setTelephony(data.telephony);
    return data;
  };

  const logout = () => {
    localStorage.removeItem('vibhanu_token');
    setToken(null);
    setUser(null);
    setTelephony(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, telephony, token, loading, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
