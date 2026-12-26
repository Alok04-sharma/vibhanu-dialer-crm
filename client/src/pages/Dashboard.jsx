import { useCallback, useEffect, useState } from 'react';
import {
  PhoneCall,
  Users,
  History,
  LogOut,
  Plus,
  QrCode,
  Sparkles,
  Mic,
  Phone,
  Building2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useWebRTCDialer } from '../hooks/useWebRTCDialer';
import DialerPanel from '../components/DialerPanel';
import CallHistoryTable from '../components/CallHistoryTable';
import ReceiverQRModal from '../components/ReceiverQRModal';

const LEAD_STATUSES = ['New', 'Contacted', 'Interested', 'Follow-Up', 'Closed'];

export default function Dashboard() {
  const { user, telephony, token, logout } = useAuth();

  const [activeTab, setActiveTab] = useState('leads');
  const [leads, setLeads] = useState([]);
  const [callLogs, setCallLogs] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [aiLoadingId, setAiLoadingId] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);

  const [showAddLead, setShowAddLead] = useState(false);
  const [newLead, setNewLead] = useState({ name: '', phone: '', company: '', notes: '' });
  const [addingLead, setAddingLead] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const [leadsRes, callsRes] = await Promise.all([
        api.get('/leads'),
        api.get('/calls'),
      ]);
      setLeads(leadsRes.data);
      setCallLogs(callsRes.data);
    } catch {
      toast.error('Failed to load CRM data');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleCallSaved = useCallback((savedLog) => {
    setCallLogs((prev) => [savedLog, ...prev]);
    setActiveTab('history');
    api.get('/leads').then(({ data }) => setLeads(data)).catch(() => {});
  }, []);

  const dialer = useWebRTCDialer({
    token,
    user,
    onCallSaved: handleCallSaved,
  });

  const handleAddLead = async (e) => {
    e.preventDefault();
    setAddingLead(true);
    try {
      const { data } = await api.post('/leads', newLead);
      setLeads((prev) => [data, ...prev]);
      setNewLead({ name: '', phone: '', company: '', notes: '' });
      setShowAddLead(false);
      toast.success('Lead added to CRM');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not add lead');
    } finally {
      setAddingLead(false);
    }
  };

  const handleStatusChange = async (leadId, status) => {
    try {
      const { data } = await api.patch(`/leads/${leadId}`, { status });
      setLeads((prev) => prev.map((item) => (item._id === leadId ? data : item)));
      toast.success(`Status updated to ${status}`);
    } catch {
      toast.error('Status update failed');
    }
  };

  const handleGenerateAI = async (callId) => {
    setAiLoadingId(callId);
    try {
      const { data } = await api.post(`/calls/${callId}/ai-summary`);
      setCallLogs((prev) => prev.map((log) => (log._id === callId ? data : log)));
      toast.success('AI Call Summary generated');
    } catch (error) {
      toast.error(error.response?.data?.message || 'AI summary failed');
    } finally {
      setAiLoadingId(null);
    }
  };

  const onlinePhonesSet = new Set(dialer.onlineReceivers.map((r) => r.phone));
  const recordedCount = callLogs.filter((c) => Boolean(c.recordingUrl)).length;
  const aiCount = callLogs.filter((c) => Boolean(c.aiSummary?.summary)).length;

  return (
    <div className="min-h-screen bg-[#faf7f2]">
      {/* Hidden WebRTC Remote Audio Output */}
      <audio ref={dialer.remoteAudioRef} autoPlay playsInline />

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-[#ece2d6]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#d95d24] text-white flex items-center justify-center">
              <PhoneCall className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-bold text-[#261c15] leading-tight">
                Vibh-Anu CRM
              </h1>
              <p className="text-[11px] text-[#7c5c46]">
                Dialer + Auto Recording + AI Summary
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="px-3 py-2 rounded-xl border border-[#e5d8c8] bg-[#faf7f2] hover:border-[#d95d24] text-xs font-semibold text-[#261c15] flex items-center gap-1.5 transition cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 text-[#d95d24]" />
              <span className="hidden sm:inline">Customer Phone QR</span>
            </button>

            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#faf7f2] border border-[#ece2d6]">
              <div className="text-right">
                <div className="text-xs font-bold text-[#261c15] leading-tight">
                  {user?.name}
                </div>
                <div className="text-[10px] text-[#7c5c46] font-mono">
                  {user?.agentCode}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={logout}
              className="p-2 rounded-xl border border-[#e5d8c8] hover:bg-red-50 hover:border-red-200 hover:text-red-600 text-[#7c5c46] transition cursor-pointer"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          <div className="bg-white border border-[#ece2d6] rounded-2xl p-4">
            <div className="text-xs text-[#7c5c46] font-medium">Total CRM Leads</div>
            <div className="text-2xl font-bold text-[#261c15] mt-1">{leads.length}</div>
          </div>
          <div className="bg-white border border-[#ece2d6] rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#7c5c46] font-medium">Auto Recordings</span>
              <Mic className="w-4 h-4 text-[#d95d24]" />
            </div>
            <div className="text-2xl font-bold text-[#261c15] mt-1">{recordedCount}</div>
          </div>
          <div className="bg-white border border-[#ece2d6] rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#7c5c46] font-medium">AI Summaries</span>
              <Sparkles className="w-4 h-4 text-[#d95d24]" />
            </div>
            <div className="text-2xl font-bold text-[#261c15] mt-1">{aiCount}</div>
          </div>
          <div className="bg-white border border-[#ece2d6] rounded-2xl p-4">
            <div className="text-xs text-[#7c5c46] font-medium">Online Receivers</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">
              {dialer.onlineReceivers.length}
            </div>
          </div>
        </div>

        {/* Workspace Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Leads & Call History */}
          <div className="lg:col-span-8 bg-white border border-[#ece2d6] rounded-2xl shadow-sm overflow-hidden">
            {/* Tabs Header */}
            <div className="px-4 py-3 border-b border-[#f0e7dc] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 bg-[#faf7f2] p-1 rounded-xl border border-[#ece2d6]">
                <button
                  type="button"
                  onClick={() => setActiveTab('leads')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    activeTab === 'leads'
                      ? 'bg-white text-[#261c15] shadow-xs'
                      : 'text-[#7c5c46] hover:text-[#261c15]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  CRM Leads ({leads.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    activeTab === 'history'
                      ? 'bg-white text-[#261c15] shadow-xs'
                      : 'text-[#7c5c46] hover:text-[#261c15]'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  Call Recordings ({callLogs.length})
                </button>
              </div>

              {activeTab === 'leads' && (
                <button
                  type="button"
                  onClick={() => setShowAddLead((prev) => !prev)}
                  className="px-3 py-1.5 rounded-xl bg-[#d95d24] hover:bg-[#c24d18] text-white text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Lead
                </button>
              )}
            </div>

            {/* Inline Add Lead Form */}
            {activeTab === 'leads' && showAddLead && (
              <form
                onSubmit={handleAddLead}
                className="p-4 bg-[#fdfbf8] border-b border-[#f0e7dc] grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                <input
                  type="text"
                  required
                  placeholder="Lead Name *"
                  value={newLead.name}
                  onChange={(e) => setNewLead({ ...newLead, name: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#e5d8c8] bg-white text-xs focus:outline-none focus:border-[#d95d24]"
                />
                <input
                  type="tel"
                  required
                  placeholder="10-digit Phone *"
                  value={newLead.phone}
                  onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#e5d8c8] bg-white text-xs focus:outline-none focus:border-[#d95d24]"
                />
                <input
                  type="text"
                  placeholder="Company"
                  value={newLead.company}
                  onChange={(e) => setNewLead({ ...newLead, company: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#e5d8c8] bg-white text-xs focus:outline-none focus:border-[#d95d24]"
                />
                <input
                  type="text"
                  placeholder="Short note"
                  value={newLead.notes}
                  onChange={(e) => setNewLead({ ...newLead, notes: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#e5d8c8] bg-white text-xs focus:outline-none focus:border-[#d95d24]"
                />
                <div className="sm:col-span-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddLead(false)}
                    className="px-3 py-1.5 rounded-xl border border-[#e5d8c8] text-xs font-medium text-[#7c5c46] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={addingLead}
                    className="px-4 py-1.5 rounded-xl bg-[#261c15] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {addingLead ? 'Saving...' : 'Save Lead'}
                  </button>
                </div>
              </form>
            )}

            {/* Tab Content */}
            {activeTab === 'leads' ? (
              loadingData ? (
                <div className="p-10 text-center text-sm text-[#7c5c46]">
                  Loading leads...
                </div>
              ) : (
                <div className="divide-y divide-[#f0e7dc]">
                  {leads.map((lead) => {
                    const isOnline = onlinePhonesSet.has(lead.phone);
                    return (
                      <div
                        key={lead._id}
                        className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#fdfbf8] transition"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[#261c15]">
                              {lead.name}
                            </span>
                            {isOnline && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Online
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 mt-0.5 text-xs text-[#7c5c46]">
                            <span className="font-mono font-medium text-[#5c4333]">
                              {lead.phone}
                            </span>
                            {lead.company && (
                              <span className="inline-flex items-center gap-1">
                                <Building2 className="w-3 h-3" /> {lead.company}
                              </span>
                            )}
                          </div>
                          {lead.notes && (
                            <p className="text-[11px] text-[#9a7b66] mt-1">{lead.notes}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={lead.status}
                            onChange={(e) => handleStatusChange(lead._id, e.target.value)}
                            className="px-2.5 py-1.5 rounded-xl border border-[#e5d8c8] bg-[#faf7f2] text-xs font-medium text-[#261c15] focus:outline-none focus:border-[#d95d24]"
                          >
                            {LEAD_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={dialer.callState !== 'idle'}
                            onClick={() => dialer.startCall(lead.phone, lead.name)}
                            className="px-3.5 py-1.5 rounded-xl bg-[#d95d24] hover:bg-[#c24d18] text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-40 cursor-pointer"
                          >
                            <Phone className="w-3.5 h-3.5" /> Call
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <CallHistoryTable
                logs={callLogs}
                loading={loadingData}
                aiLoadingId={aiLoadingId}
                onGenerateAI={handleGenerateAI}
                onDialAgain={(phone, name) => dialer.startCall(phone, name)}
              />
            )}
          </div>

          {/* Right Column: Sticky Dialer */}
          <div className="lg:col-span-4 lg:sticky lg:top-22">
            <DialerPanel
              socketConnected={dialer.socketConnected}
              onlineReceivers={dialer.onlineReceivers}
              callState={dialer.callState}
              mediaState={dialer.mediaState}
              audioBlocked={dialer.audioBlocked}
              activeCall={dialer.activeCall}
              duration={dialer.duration}
              isMuted={dialer.isMuted}
              isRecording={dialer.isRecording}
              telephony={telephony}
              onStartCall={dialer.startCall}
              onEndCall={dialer.endCall}
              onToggleMute={dialer.toggleMute}
              onUnlockAudio={dialer.unlockSpeakerAudio}
              onOpenQR={() => setQrOpen(true)}
            />
          </div>
        </div>
      </main>

      <ReceiverQRModal isOpen={qrOpen} onClose={() => setQrOpen(false)} />
    </div>
  );
}
