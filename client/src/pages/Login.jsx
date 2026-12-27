import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PhoneCall, Lock, Mail, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);

  useEffect(() => {
    if (!submitting) {
      setSlowNotice(false);
      return;
    }
    const timer = setTimeout(() => setSlowNotice(true), 3500);
    return () => clearTimeout(timer);
  }, [submitting]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(email, password);
      toast.success('CRM & Dialer session active');
      navigate('/');
    } catch (error) {
      const serverMessage = error.response?.data?.message;
      if (serverMessage) {
        toast.error(serverMessage);
      } else if (error.code === 'ERR_NETWORK' || !error.response) {
        toast.error(
          'Cannot reach server (CORS blocked, offline, or still waking up). Check backend terminal.'
        );
      } else {
        toast.error('Login failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#faf7f2] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#ece2d6] rounded-2xl shadow-sm p-8">
        <div className="flex items-center gap-3 mb-7">
          <div className="w-11 h-11 rounded-xl bg-[#d95d24] text-white flex items-center justify-center">
            <PhoneCall className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#261c15] leading-tight">
              Vibh-Anu CRM
            </h1>
            <p className="text-xs text-[#7c5c46]">
              Integrated Dialer & Auto Call Recording
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-[#7c5c46] mb-1.5">
              Work Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#9a7b66] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                name="crm_email"
                autoComplete="off"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your work email"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#e5d8c8] bg-[#fdfbf8] text-sm text-[#261c15] focus:outline-none focus:border-[#d95d24]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-[#7c5c46] mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#9a7b66] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                name="crm_password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#e5d8c8] bg-[#fdfbf8] text-sm text-[#261c15] focus:outline-none focus:border-[#d95d24]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-[#d95d24] hover:bg-[#c24d18] text-white font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Connecting Dialer...' : 'Sign In to CRM & Dialer'}
            <ArrowRight className="w-4 h-4" />
          </button>

          {slowNotice && (
            <p className="text-center text-xs text-[#7c5c46] pt-1">
              Waking up server (free-tier hosting can take ~30–60 seconds on first load)...
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
