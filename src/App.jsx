import React, { useState, useEffect, useRef } from 'react';
import { MapPin, Clock, LogIn, LogOut, DollarSign, LayoutDashboard, Calendar, Clock4, Sun, FileText, CheckCircle, XCircle, Plus, Trash2, UserCircle, KeyRound, Map, RefreshCw } from 'lucide-react';
import formatTimeHelper from './utils/formatjam';
import formatDate from './utils/formattanggal';

const KEDAI_LAT = -5.3824; const KEDAI_LONG = 104.8780; const RADIUS_M = 50;

// GANTI DENGAN URL API BARU ANDA
const API_URL = import.meta.env.VITE_API_URL; 

// --- UTILS ---
const getDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371e3; const p1 = lat1 * Math.PI/180; const p2 = lat2 * Math.PI/180;
  const dp = (lat2-lat1) * Math.PI/180; const dl = (lon2-lon1) * Math.PI/180;
  const a = Math.sin(dp/2) * Math.sin(dp/2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl/2) * Math.sin(dl/2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)));
};

const getIsoDate = (dateObj = new Date()) => `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;

const getPayrollPeriod = () => {
  const today = new Date(); let startYear = today.getFullYear(); let startMonth = today.getMonth(); 
  if (today.getDate() < 26) { startMonth -= 1; if (startMonth < 0) { startMonth = 11; startYear -= 1; } }
  return { start: new Date(startYear, startMonth, 26), end: new Date(startYear, startMonth + 1, 25) };
};

// --- KOMPONEN PETA ---
const LeafletMap = ({ kedaiLat, kedaiLng, userLat, userLng, radius }) => {
  const mapRef = useRef(null); const mapInstance = useRef(null); const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!document.getElementById('leaflet-css')) {
      const link = document.createElement('link'); link.id = 'leaflet-css'; link.rel = 'stylesheet'; link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(link);
      const script = document.createElement('script'); script.id = 'leaflet-js'; script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; script.onload = () => setLoaded(true); document.head.appendChild(script);
    } else { if (window.L) setLoaded(true); }
  }, []);

  useEffect(() => {
    if (loaded && mapRef.current) {
      if (!mapInstance.current) {
        mapInstance.current = window.L.map(mapRef.current).setView([kedaiLat, kedaiLng], 18);
        window.L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png').addTo(mapInstance.current);
        window.L.circle([kedaiLat, kedaiLng], { color: '#f76c4a', fillColor: '#f76c4a', fillOpacity: 0.2, radius: radius }).addTo(mapInstance.current);
      }
      if (mapInstance.current.userMarker) mapInstance.current.removeLayer(mapInstance.current.userMarker);
      if (userLat && userLng) {
        const markerIcon = window.L.divIcon({ className: 'custom-div-icon', html: `<div style="background-color:#251f47; width:15px; height:15px; border-radius:50%; border:3px solid white; box-shadow:0 0 5px rgba(0,0,0,0.5);"></div>`, iconSize: [15, 15], iconAnchor: [7.5, 7.5] });
        mapInstance.current.userMarker = window.L.marker([userLat, userLng], {icon: markerIcon}).addTo(mapInstance.current);
        mapInstance.current.setView([userLat, userLng], 18);
      }
    }
  }, [loaded, kedaiLat, kedaiLng, userLat, userLng, radius]);
  return <div ref={mapRef} className="w-full h-48 rounded-xl z-0 shadow-inner border border-gray-200"></div>;
};

// ==========================================
// KOMPONEN UTAMA
// ==========================================
export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [sessionToken, setSessionToken] = useState(null); // STATE BARU UNTUK TOKEN
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false); 
  
  // State Database
  const [dbUsers, setDbUsers] = useState([]);
  const [attendanceLog, setAttendanceLog] = useState([]);
  const [activeSessions, setActiveSessions] = useState({});
  const [shifts, setShifts] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [shiftAssignments, setShiftAssignments] = useState([]);

  // State UI
  const [loginUser, setLoginUser] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [empTab, setEmpTab] = useState('presensi');
  const [userLoc, setUserLoc] = useState({ lat: KEDAI_LAT, lng: KEDAI_LONG });
  const [leaveStart, setLeaveStart] = useState(''); const [leaveEnd, setLeaveEnd] = useState(''); const [leaveReason, setLeaveReason] = useState('');
  const [adminTab, setAdminTab] = useState('attendance'); 
  const [newShift, setNewShift] = useState({ name: '', start: '', end: '', type: 'Normal' });
  const [newAssignment, setNewAssignment] = useState({ empId: '', date: '', shiftId: '' });
  const [newHoliday, setNewHoliday] = useState({ date: '', name: '' });
  const [payrollAdjustments, setPayrollAdjustments] = useState({});
  const [payrollPeriod, setPayrollPeriod] = useState(getPayrollPeriod());

  // PEMANGGIL API DENGAN INJEKSI TOKEN OTOMATIS
  const callAPI = async (payload) => {
    try {
      // Selalu selipkan token di setiap request jika pengguna sudah login
      const finalPayload = { ...payload };
      if (sessionToken) finalPayload.sessionToken = sessionToken;

      const response = await fetch(API_URL, {
        method: "POST", redirect: "follow", 
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(finalPayload)
      });
      const result = await response.json();
      
      // Jika token ditolak backend (kadaluwarsa / palsu), paksa logout
      if (result.status === 'error' && result.message.toLowerCase().includes('sesi')) {
        handleLogout(true);
        throw new Error(result.message);
      }
      
      if(result.status !== 'success') throw new Error(result.message);
      return result;
    } catch (error) {
      console.error("Fetch Error:", error);
      alert(error.message);
      return null;
    }
  };

  const fetchAllData = async () => {
    setIsSyncing(true);
    const res = await callAPI({ action: 'init' });
    if (res && res.data) {
      // Perhatikan: Data yang diterima dari backend sekarang TIDAK ADA PIN-nya.
      setDbUsers(res.data.users.map(u => ({
        id: u.ID_User, username: u.Username, role: u.Role?.toLowerCase(), name: u.Nama_Lengkap, ratePerHour: Number(u.Tarif_Per_Jam || 0), defaultShift: u.Shift_Default
      })));
      setShifts(res.data.shifts.map(s => ({ id: s.ID_Shift, name: s.Nama_Shift, start: formatTimeHelper(s.Jam_Masuk), end: formatTimeHelper(s.Jam_Keluar), type: s.Tipe })));
      setHolidays(res.data.holidays.map(h => ({ id: h.ID_Libur, date: h.Tanggal_Libur, name: h.Keterangan })));
      setLeaves(res.data.leaves.map(l => ({ id: l.ID_Cuti, empId: l.ID_User, start: l.Tanggal_Mulai, end: l.Tanggal_Selesai, reason: l.Alasan, status: l.Status_Approval })));
      if(res.data.shift_assignments) setShiftAssignments(res.data.shift_assignments.map(sa => ({ id: sa.ID_Assignment, empId: sa.ID_User, date: sa.Tanggal, shiftId: sa.ID_Shift })));

      const parsedLogs = res.data.presensi.map(log => ({ id: log.ID_Presensi, empId: log.ID_User, date: log.Tanggal, timeIn: log.Waktu_Masuk, timeOut: log.Waktu_Keluar || null, durationDec: Number(log.Durasi_Desimal || 0) }));
      setAttendanceLog(parsedLogs);

      const sessions = {};
      res.data.presensi.forEach(log => { if (!log.Waktu_Keluar) sessions[log.ID_User] = { timeIn: log.Waktu_Masuk, logId: log.ID_Presensi }; });
      setActiveSessions(sessions);
    }
    setIsSyncing(false);
  };

  useEffect(() => {
    const savedSession = localStorage.getItem('kedaiUserSession');
    const savedToken = localStorage.getItem('kedaiSessionToken');
    if (savedSession && savedToken) {
      setCurrentUser(JSON.parse(savedSession));
      setSessionToken(savedToken);
    }
    if (API_URL !== "GANTI_DENGAN_URL_WEB_APP_APPS_SCRIPT_ANDA") fetchAllData();
  }, []);

  // SISTEM LOGIN BARU (Divalidasi langsung oleh Server)
  const handleLogin = async (username, pin) => {
    if(!username || !pin) return alert("Isi username dan PIN");
    setIsSyncing(true);
    const res = await callAPI({ action: 'login', username, pin });
    
    if (res && res.token && res.user) {
      setCurrentUser(res.user);
      setSessionToken(res.token);
      localStorage.setItem('kedaiUserSession', JSON.stringify(res.user));
      localStorage.setItem('kedaiSessionToken', res.token);
      setLoginPin('');
    }
    setIsSyncing(false);
  };

  const handleLogout = async (forced = false) => {
    if(!forced && currentUser && activeSessions[currentUser.id]) return alert('Anda belum Check Out!');
    
    // Beritahu backend untuk menghapus token (opsional, tapi baik untuk keamanan)
    if (!forced && sessionToken) {
      setIsSyncing(true);
      await callAPI({ action: 'logout' });
    }
    
    setCurrentUser(null);
    setSessionToken(null);
    localStorage.removeItem('kedaiUserSession');
    localStorage.removeItem('kedaiSessionToken');
    setIsSyncing(false);
  };

  // ==========================================
  // VIEW: LOGIN
  // ==========================================
  const renderLoginView = () => {
    return (
      <div className="flex justify-center items-center min-h-[80vh]">
        <div className="bg-white p-8 rounded-3xl shadow-2xl max-w-sm w-full border border-gray-100 relative overflow-hidden">
          {isSyncing && <div className="absolute inset-0 bg-white/70 z-10 flex items-center justify-center"><RefreshCw className="animate-spin text-[#f76c4a]" size={32}/></div>}
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-[#251f47] text-[#f6d066] rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg"><UserCircle size={40} /></div>
            <h2 className="text-2xl font-bold text-[#251f47]">Login Kedai</h2>
            <p className="text-sm text-gray-500 mt-1">Sistem Presensi Terpadu</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Username</label>
              <input type="text" className="w-full p-3 rounded-xl border border-gray-300 focus:border-[#43355a] outline-none" value={loginUser} onChange={e => setLoginUser(e.target.value)} placeholder="Masukkan username" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">PIN / Password</label>
              <input type="password" className="w-full p-3 rounded-xl border border-gray-300 focus:border-[#43355a] outline-none" value={loginPin} onChange={e => setLoginPin(e.target.value)} placeholder="••••" />
            </div>
            <button onClick={() => handleLogin(loginUser, loginPin)} className={`w-full text-white font-bold py-3 rounded-xl mt-4 shadow-lg transition-all active:scale-95 bg-[#f76c4a] hover:bg-[#e05a3b] shadow-[#f76c4a]/30`}>
              Masuk Server
            </button>
          </div>
        </div>
      </div>
    );
  };

  // ==========================================
  // VIEW: KARYAWAN
  // ==========================================
  const renderEmployeeView = () => {
    const distance = getDistance(userLoc.lat, userLoc.lng, KEDAI_LAT, KEDAI_LONG);
    const inRadius = distance <= RADIUS_M;
    const todayStr = getIsoDate();
    
    // Gunakan dbUsers untuk mencari defaultShift
    const fullUserData = dbUsers.find(u => String(u.id) === String(currentUser.id));
    const userDefaultShift = fullUserData ? fullUserData.defaultShift : null;

    const myAssignment = shiftAssignments.find(sa => String(sa.empId) === String(currentUser.id) && sa.date === todayStr);
    const activeShiftId = myAssignment ? myAssignment.shiftId : userDefaultShift;
    const activeShift = shifts.find(s => String(s.id) === String(activeShiftId));

    const handleCheckIn = async () => {
      if (!inRadius) return alert('Gagal! Anda berada di luar radius kedai.');
      if (activeSessions[currentUser.id]) return alert('Anda masih dalam status Check In!');
      setIsLoading(true); const newLogId = 'ATT-' + Date.now(); const timeStr = new Date().toLocaleTimeString('id-ID');
      const res = await callAPI({ action: 'checkin', idPresensi: newLogId, tanggal: todayStr, waktuMasuk: timeStr, lat: userLoc.lat, lng: userLoc.lng, statusLokasi: 'Dalam Radius' });
      if (res) {
        setActiveSessions(prev => ({ ...prev, [currentUser.id]: { timeIn: timeStr, logId: newLogId } }));
        setAttendanceLog(prev => [{ id: newLogId, empId: currentUser.id, date: todayStr, timeIn: timeStr, timeOut: null, durationDec: 0 }, ...prev]);
        alert(res.message);
      }
      setIsLoading(false);
    };

    const handleCheckOut = async () => {
      if (!activeSessions[currentUser.id]) return alert('Tidak ada sesi aktif!');
      setIsLoading(true); const session = activeSessions[currentUser.id]; const timeStr = new Date().toLocaleTimeString('id-ID');
      const parts = session.timeIn.split(/[:.]/); const masukDate = new Date(); masukDate.setHours(parts[0], parts[1], parts[2]||0);
      const diffMs = new Date() - masukDate; const durasiMenit = Math.floor(diffMs / 60000); const durasiDesimal = parseFloat((durasiMenit / 60).toFixed(2));
      const res = await callAPI({ action: 'checkout', waktuKeluar: timeStr, durasiMenit: durasiMenit, durasiDesimal: durasiDesimal });
      if (res) {
        setAttendanceLog(prevLogs => prevLogs.map(log => String(log.id) === String(session.logId) ? { ...log, timeOut: timeStr, durationDec: durasiDesimal } : log));
        setActiveSessions(prev => { const newState = { ...prev }; delete newState[currentUser.id]; return newState; });
        alert(`Check Out Berhasil. Total: ${durasiDesimal} Jam`);
      }
      setIsLoading(false);
    };

    const handleSubmitCuti = async (e) => {
      e.preventDefault(); if(!leaveStart || !leaveEnd || !leaveReason) return;
      setIsLoading(true); const idCuti = 'CT-' + Date.now();
      const res = await callAPI({ action: 'addCuti', idCuti: idCuti, start: leaveStart, end: leaveEnd, reason: leaveReason });
      if(res) {
        setLeaves([{ id: idCuti, empId: currentUser.id, start: leaveStart, end: leaveEnd, reason: leaveReason, status: 'Pending' }, ...leaves]);
        setLeaveStart(''); setLeaveEnd(''); setLeaveReason(''); alert("Cuti dikirim!");
      }
      setIsLoading(false);
    };

    const myLeaves = leaves.filter(l => String(l.empId) === String(currentUser.id));
    const myAttendanceLogs = attendanceLog.filter(log => String(log.empId) === String(currentUser.id));

    const renderCalendar = () => {
      const today = new Date(); const month = today.getMonth(); const year = today.getFullYear();
      const daysInMonth = new Date(year, month + 1, 0).getDate(); const firstDay = new Date(year, month, 1).getDay();
      const days = []; for (let i = 0; i < firstDay; i++) days.push(<div key={`empty-${i}`} className="p-2"></div>);

      for (let d = 1; d <= daysInMonth; d++) {
        const dateStrYYYYMMDD = `${year}-${String(month+1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const dayHoliday = holidays.find(h => h.date === dateStrYYYYMMDD);
        const dayLeave = myLeaves.find(l => dateStrYYYYMMDD >= l.start && dateStrYYYYMMDD <= l.end && l.status === 'Approved');
        const dayLogs = myAttendanceLogs.filter(log => log.date === dateStrYYYYMMDD);
        const totalHours = dayLogs.reduce((acc, curr) => acc + curr.durationDec, 0);

        let cellClass = "p-1 sm:p-2 border border-gray-100 rounded-lg flex flex-col items-center justify-center min-h-[65px] text-xs relative transition-all ";
        let content = <span className="font-semibold text-gray-700 text-sm">{d}</span>; let badge = null;

        if (dayHoliday) { cellClass += "bg-teal-50 border-teal-200"; badge = <div className="text-[8px] text-teal-700 leading-tight mt-1 text-center font-bold">{dayHoliday.name}</div>; content = <span className="font-bold text-teal-700 text-sm">{d}</span>; }
        else if (dayLeave) { cellClass += "bg-yellow-50 border-yellow-200"; badge = <div className="text-[9px] text-yellow-700 font-bold mt-1">Cuti</div>; content = <span className="font-bold text-yellow-700 text-sm">{d}</span>; }
        else if (totalHours > 0) { cellClass += "bg-green-50 border-green-200"; badge = <div className="text-[10px] text-green-700 font-bold mt-1 bg-white px-1 rounded-sm">{totalHours} J</div>; content = <span className="font-bold text-green-700 text-sm">{d}</span>; }
        else cellClass += "bg-white";

        if(d === today.getDate()) cellClass += " ring-2 ring-[#f76c4a] ring-inset";
        days.push(<div key={`day-${d}`} className={cellClass}>{content}{badge}</div>);
      }
      return (
        <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200">
            <h3 className="font-bold text-[#251f47] capitalize flex items-center gap-2 mb-4"><Calendar size={18}/> {today.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</h3>
            <div className="grid grid-cols-7 gap-1 text-center mb-2">{['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map(day => <div key={day} className="text-[10px] uppercase font-extrabold text-gray-400">{day}</div>)}</div>
            <div className="grid grid-cols-7 gap-1 sm:gap-2">{days}</div>
        </div>
      );
    };

    return (
      <div className="max-w-md mx-auto bg-white min-h-[600px] shadow-2xl sm:rounded-3xl overflow-hidden border border-gray-100 relative pb-20">
        <div className="bg-[#251f47] text-white p-6 pb-8 border-b-4 border-[#43355a]">
          <h1 className="text-2xl font-bold tracking-wide">Hai, {currentUser.name.split(' ')[0]}</h1>
          <p className="text-sm opacity-80 mt-1">Sistem Presensi Kedai Mie</p>
        </div>
        <div className="flex bg-gray-100 p-1 mx-4 -mt-5 rounded-xl shadow-sm relative z-10">
          <button onClick={() => setEmpTab('presensi')} className={`flex-1 py-2 rounded-lg text-xs font-semibold ${empTab === 'presensi' ? 'bg-white text-[#251f47] shadow-sm' : 'text-gray-500'}`}>Presensi</button>
          <button onClick={() => setEmpTab('riwayat')} className={`flex-1 py-2 rounded-lg text-xs font-semibold ${empTab === 'riwayat' ? 'bg-white text-[#251f47] shadow-sm' : 'text-gray-500'}`}>Riwayat & Libur</button>
          <button onClick={() => setEmpTab('cuti')} className={`flex-1 py-2 rounded-lg text-xs font-semibold ${empTab === 'cuti' ? 'bg-white text-[#251f47] shadow-sm' : 'text-gray-500'}`}>Cuti & Izin</button>
        </div>

        <div className="p-6 relative">
          {isLoading && <div className="absolute inset-0 bg-white/80 z-50 flex flex-col items-center justify-center rounded-xl"><RefreshCw className="animate-spin text-[#f76c4a] mb-2" size={30}/> <span className="font-bold text-[#251f47]">Memproses Data...</span></div>}

          {empTab === 'presensi' && (
            <div className="animate-fade-in">
              <div className="mb-4"><LeafletMap kedaiLat={KEDAI_LAT} kedaiLng={KEDAI_LONG} userLat={userLoc.lat} userLng={userLoc.lng} radius={RADIUS_M} /></div>
              <div className="flex gap-2 mb-4 justify-center bg-gray-50 p-2 rounded-lg border border-dashed">
                <button onClick={() => setUserLoc({lat: KEDAI_LAT, lng: KEDAI_LONG})} className="text-[10px] bg-white border px-2 py-1 rounded">📍 Di Kedai</button>
                <button onClick={() => setUserLoc({lat: KEDAI_LAT + 0.001, lng: KEDAI_LONG + 0.001})} className="text-[10px] bg-white border px-2 py-1 rounded">📍 Jauh</button>
              </div>

              {activeShift && (
                <div className="mb-4 p-3 bg-indigo-50 border border-indigo-100 rounded-xl text-center">
                  <span className="text-xs text-indigo-500 font-bold uppercase block mb-1">Jadwal Shift Anda Hari Ini</span>
                  <span className="text-sm font-bold text-indigo-800">{activeShift.name} ({activeShift.start} - {activeShift.end})</span>
                </div>
              )}

              <div className={`p-3 rounded-xl flex items-center gap-2 mb-6 border-l-4 ${inRadius ? 'bg-green-50 border-green-500' : 'bg-red-50 border-red-500'}`}>
                <MapPin size={18} className={inRadius ? 'text-green-600' : 'text-red-600'} />
                <span className={`text-sm font-bold ${inRadius ? 'text-green-700' : 'text-red-700'}`}>{inRadius ? `Di Dalam Kedai` : `Di Luar Area Kedai`}</span>
              </div>

              {activeSessions[currentUser.id] && (
                <div className="mb-6 p-4 bg-blue-50 rounded-xl border border-blue-100 flex items-center justify-between">
                  <span className="text-sm font-semibold text-blue-800 flex items-center gap-2"><Clock size={18} /> Sedang Bekerja</span>
                  <span className="text-xs font-bold bg-blue-200 text-blue-800 px-2 py-1 rounded">{activeSessions[currentUser.id].timeIn}</span>
                </div>
              )}

              <div className="flex gap-4">
                <button onClick={handleCheckIn} disabled={activeSessions[currentUser.id] || !inRadius || isLoading} className={`flex-1 py-4 rounded-2xl font-bold flex flex-col items-center gap-2 shadow-lg ${activeSessions[currentUser.id] || !inRadius ? 'bg-gray-200 text-gray-400' : 'bg-[#f76c4a] text-white hover:bg-[#e05a3b]'}`}> <LogIn size={24} /> CHECK IN </button>
                <button onClick={handleCheckOut} disabled={!activeSessions[currentUser.id] || isLoading} className={`flex-1 py-4 rounded-2xl font-bold flex flex-col items-center gap-2 shadow-lg ${!activeSessions[currentUser.id] ? 'bg-gray-200 text-gray-400' : 'bg-[#43355a] text-white hover:bg-[#322744]'}`}> <LogOut size={24} /> CHECK OUT </button>
              </div>
            </div>
          )}

          {empTab === 'riwayat' && (<div className="animate-fade-in space-y-6">{renderCalendar()}</div>)}
          {empTab === 'cuti' && (
            <div className="animate-fade-in space-y-6">
              <form onSubmit={handleSubmitCuti} className="bg-gray-50 p-4 rounded-xl border border-gray-200 space-y-3">
                <h3 className="font-bold text-[#251f47] mb-2">Formulir Cuti</h3>
                <div className="flex gap-2"><div className="flex-1"><label className="text-xs font-semibold text-gray-600">Mulai</label><input type="date" required value={leaveStart} onChange={e=>setLeaveStart(e.target.value)} className="w-full mt-1 p-2 text-sm rounded border" /></div><div className="flex-1"><label className="text-xs font-semibold text-gray-600">Selesai</label><input type="date" required value={leaveEnd} onChange={e=>setLeaveEnd(e.target.value)} className="w-full mt-1 p-2 text-sm rounded border" /></div></div>
                <div><label className="text-xs font-semibold text-gray-600">Alasan</label><textarea required value={leaveReason} onChange={e=>setLeaveReason(e.target.value)} className="w-full mt-1 p-2 text-sm rounded border" rows="2"></textarea></div>
                <button type="submit" disabled={isLoading} className="w-full bg-[#251f47] text-white font-bold py-2 rounded-lg text-sm">Ajukan</button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ==========================================
  // VIEW: ADMIN
  // ==========================================
  const renderAdminView = () => {
    // Karena token diinject otomatis, kita tidak perlu menambahkan requesterId secara manual lagi!
    const handleLeaveStatus = async (id, stat) => { setIsSyncing(true); const res = await callAPI({ action:'updateCuti', idCuti:id, statusApproval:stat }); if(res) setLeaves(prev => prev.map(l => String(l.id) === String(id) ? { ...l, status: stat } : l)); setIsSyncing(false); };
    const addShift = async () => { if(!newShift.name) return; setIsSyncing(true); const id = 'SH-'+Date.now(); const res = await callAPI({ action:'addShift', idShift:id, ...newShift }); if(res) { setShifts([...shifts, { id, ...newShift }]); setNewShift({ name:'', start:'', end:'', type:'Normal' }); } setIsSyncing(false); };
    const delShift = async (id) => { if(!confirm("Hapus?")) return; setIsSyncing(true); if(await callAPI({ action:'deleteShift', idShift:id })) setShifts(shifts.filter(s => String(s.id) !== String(id))); setIsSyncing(false); };
    const addHol = async () => { if(!newHoliday.date) return; setIsSyncing(true); const id = 'HL-'+Date.now(); const res = await callAPI({ action:'addHoliday', idLibur:id, ...newHoliday }); if(res) { setHolidays([...holidays, { id, ...newHoliday }]); setNewHoliday({ date:'', name:'' }); } setIsSyncing(false); };
    const delHol = async (id) => { if(!confirm("Hapus?")) return; setIsSyncing(true); if(await callAPI({ action:'deleteHoliday', idLibur:id })) setHolidays(holidays.filter(h => String(h.id) !== String(id))); setIsSyncing(false); };
    const addAssign = async () => { if(!newAssignment.empId || !newAssignment.date || !newAssignment.shiftId) return alert("Lengkapi data penugasan"); setIsSyncing(true); const id = 'ASG-'+Date.now(); const res = await callAPI({ action: 'addShiftAssignment', idAssignment: id, idUser: newAssignment.empId, tanggal: newAssignment.date, idShift: newAssignment.shiftId }); if(res) { setShiftAssignments([...shiftAssignments, { id, empId: newAssignment.empId, date: newAssignment.date, shiftId: newAssignment.shiftId }]); setNewAssignment({ empId:'', date:'', shiftId:'' }); } setIsSyncing(false); };
    const delAssign = async (id) => { if(!confirm("Hapus assignment ini?")) return; setIsSyncing(true); if(await callAPI({ action: 'deleteShiftAssignment', idAssignment: id })) setShiftAssignments(shiftAssignments.filter(s => String(s.id) !== String(id))); setIsSyncing(false); };

    const handlePayInput = (empId, fld, val) => setPayrollAdjustments(prev => ({ ...prev, [empId]: { ...(prev[empId] || { bonus: 0, deduction: 0, status: 'Belum Dibayar' }), [fld]: val } }));
    const handlePaySal = (empId) => { setPayrollAdjustments(prev => ({ ...prev, [empId]: { ...(prev[empId] || {}), status: 'Lunas' } })); alert('Lunas!'); };

    const getPayrollData = () => {
      const employees = dbUsers.filter(u => u.role === 'employee');
      return employees.map(emp => {
        const empLogs = attendanceLog.filter(log => {
          if (String(log.empId) !== String(emp.id) || !log.timeOut) return false;
          const logDate = new Date(log.date); logDate.setHours(0,0,0,0);
          const pStart = new Date(payrollPeriod.start); pStart.setHours(0,0,0,0);
          const pEnd = new Date(payrollPeriod.end); pEnd.setHours(23,59,59,999);
          return logDate >= pStart && logDate <= pEnd;
        });

        const totalDecHours = empLogs.reduce((sum, log) => sum + log.durationDec, 0);
        const grossSalary = totalDecHours * emp.ratePerHour;
        const adj = payrollAdjustments[emp.id] || { bonus: 0, deduction: 0, status: 'Belum Dibayar' };
        const netSalary = grossSalary + Number(adj.bonus) - Number(adj.deduction);
        return { ...emp, totalHours: parseFloat(totalDecHours.toFixed(2)), grossSalary, bonus: adj.bonus, deduction: adj.deduction, netSalary: netSalary > 0 ? netSalary : 0, status: adj.status || 'Belum Dibayar' };
      });
    };

    const employees = dbUsers.filter(u => u.role === 'employee');

    return (
      <div className="max-w-6xl mx-auto bg-gray-50 min-h-screen pb-10">
        <div className="bg-white p-6 rounded-b-2xl shadow-sm border-b border-gray-100 mb-6 flex justify-between items-start">
          <div>
            <h1 className="text-2xl font-bold text-[#251f47] flex items-center gap-2">Dashboard Manager {isSyncing && <RefreshCw size={18} className="animate-spin text-[#f76c4a]" />}</h1>
            <p className="text-gray-500 text-sm mt-1">Sistem Terpadu Pengelolaan Kedai</p>
          </div>
          <button onClick={fetchAllData} className="text-xs bg-[#f4f4f7] px-3 py-2 rounded-lg font-bold text-[#251f47] hover:bg-gray-200 flex items-center gap-1"><RefreshCw size={12}/> Sync DB</button>
        </div>

        <div className="flex flex-wrap gap-2 px-6 mb-6">
            {[ { id: 'attendance', icon: Calendar, label: 'Presensi' }, { id: 'karyawan', icon: UserCircle, label: 'Karyawan' }, { id: 'shift', icon: Clock4, label: 'Shift & Assign' }, { id: 'libur', icon: Sun, label: 'Libur' }, { id: 'cuti', icon: FileText, label: 'Cuti' }, { id: 'payroll', icon: DollarSign, label: 'Payroll' } ].map(tab => (
              <button key={tab.id} onClick={() => setAdminTab(tab.id)} className={`px-4 py-2 rounded-lg font-medium flex items-center gap-2 text-sm transition-all ${adminTab === tab.id ? 'bg-[#251f47] text-white shadow-md' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                <tab.icon size={16} /> {tab.label}
              </button>
            ))}
        </div>

        <div className="px-6 relative">
          {isSyncing && <div className="absolute inset-0 bg-white/50 z-50 rounded-xl"></div>}

          {/* TAB KARYAWAN (TIDAK ADA LAGI PIN YANG DITAMPILKAN SECARA RAHASIA) */}
          {adminTab === 'karyawan' && (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="p-4 bg-[#251f47] text-white flex justify-between items-center"><h2 className="font-semibold">Master Data Karyawan</h2></div>
              <div className="p-4 bg-blue-50 border-b border-blue-100 text-sm text-blue-800">ℹ️ <strong>Catatan:</strong> PIN dienkripsi dan disembunyikan oleh sistem keamanan server.</div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead><tr className="bg-gray-50 border-b"><th className="p-4">ID User</th><th className="p-4">Nama Lengkap</th><th className="p-4">Username</th><th className="p-4">Role</th><th className="p-4">Tarif/Jam</th></tr></thead>
                  <tbody>
                    {dbUsers.map(user => (
                      <tr key={user.id} className="border-b hover:bg-gray-50">
                        <td className="p-4 font-mono text-gray-500">{user.id}</td><td className="p-4 font-bold text-[#251f47]">{user.name}</td><td className="p-4">{user.username}</td>
                        <td className="p-4"><span className={`px-2 py-1 rounded text-xs font-bold ${user.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>{user.role}</span></td>
                        <td className="p-4 text-green-600 font-bold">Rp {user.ratePerHour.toLocaleString('id-ID')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adminTab === 'payroll' && (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="p-4 bg-[#251f47] text-white flex justify-between items-center">
                <h2 className="font-semibold">Rekap Penggajian (Cut-Off Tgl 26)</h2>
                <div className="bg-white/20 px-3 py-1 rounded text-xs font-bold text-white">Periode: {payrollPeriod.start.toLocaleDateString('id-ID')} - {payrollPeriod.end.toLocaleDateString('id-ID')}</div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead><tr className="bg-gray-50 border-b"><th className="p-4 font-semibold">Karyawan</th><th className="p-4 font-semibold text-center">Total Jam</th><th className="p-4 font-semibold text-right">Gaji Kotor</th><th className="p-4 font-semibold text-center">Bonus (Rp)</th><th className="p-4 font-semibold text-center">Potongan (Rp)</th><th className="p-4 font-semibold text-right text-[#f76c4a]">Gaji Bersih</th><th className="p-4 font-semibold text-center">Status</th><th className="p-4 font-semibold text-center">Aksi</th></tr></thead>
                  <tbody>
                    {getPayrollData().map(data => (
                      <tr key={data.id} className="border-b hover:bg-gray-50">
                        <td className="p-4 font-medium text-[#251f47]"><div className="text-sm">{data.name}</div><div className="text-xs text-gray-500">Tarif: Rp {data.ratePerHour.toLocaleString('id-ID')}/jam</div></td>
                        <td className="p-4 text-center font-bold bg-gray-50">{data.totalHours}</td><td className="p-4 text-right text-gray-600">Rp {data.grossSalary.toLocaleString('id-ID')}</td>
                        <td className="p-4 text-center"><input type="number" placeholder="0" disabled={data.status === 'Lunas'} className="w-24 p-1 border rounded text-right outline-none focus:border-green-500 text-green-700 bg-green-50" value={data.bonus || ''} onChange={(e) => handlePayInput(data.id, 'bonus', e.target.value)} /></td>
                        <td className="p-4 text-center"><input type="number" placeholder="0" disabled={data.status === 'Lunas'} className="w-24 p-1 border rounded text-right outline-none focus:border-red-500 text-red-700 bg-red-50" value={data.deduction || ''} onChange={(e) => handlePayInput(data.id, 'deduction', e.target.value)} /></td>
                        <td className="p-4 text-right font-bold text-[#f76c4a] bg-orange-50/30 text-base">Rp {data.netSalary.toLocaleString('id-ID')}</td>
                        <td className="p-4 text-center"><span className={`px-2 py-1 rounded text-xs font-bold border ${data.status === 'Lunas' ? 'bg-green-50 text-green-600 border-green-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`}>{data.status}</span></td>
                        <td className="p-4 text-center"><button onClick={() => handlePaySal(data.id)} disabled={data.status === 'Lunas'} className={`px-3 py-1 rounded text-xs font-bold text-white transition ${data.status === 'Lunas' ? 'bg-gray-300 cursor-not-allowed' : 'bg-[#251f47] hover:bg-[#43355a]'}`}>Bayar</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adminTab === 'shift' && (
             <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
                  <h3 className="font-bold text-[#251f47] mb-4 flex items-center gap-2"><Clock4 size={18}/> Master Shift</h3>
                  <div className="space-y-3 text-sm mb-6 pb-6 border-b border-gray-200">
                    <div><label className="font-semibold block">Nama Shift</label><input type="text" value={newShift.name} onChange={e=>setNewShift({...newShift, name:e.target.value})} className="w-full border rounded p-2" /></div>
                    <div className="flex gap-2"><div className="flex-1"><label className="font-semibold block">Mulai</label><input type="time" value={newShift.start} onChange={e=>setNewShift({...newShift, start:e.target.value})} className="w-full border rounded p-2" /></div><div className="flex-1"><label className="font-semibold block">Selesai</label><input type="time" value={newShift.end} onChange={e=>setNewShift({...newShift, end:e.target.value})} className="w-full border rounded p-2" /></div></div>
                    <div><label className="font-semibold block">Tipe</label><select value={newShift.type} onChange={e=>setNewShift({...newShift, type:e.target.value})} className="w-full border rounded p-2 bg-white"><option value="Normal">Normal</option><option value="Override">Override</option></select></div>
                    <button onClick={addShift} className="w-full bg-[#251f47] text-white font-bold py-2 rounded">Simpan Shift</button>
                  </div>
                  <div className="overflow-x-auto max-h-48">
                    <table className="w-full text-left text-sm"><thead><tr className="bg-gray-100"><th className="p-2">Nama</th><th className="p-2">Waktu</th><th className="p-2">Aksi</th></tr></thead><tbody>{shifts.map(s => <tr key={s.id} className="border-b"><td className="p-2">{s.name}</td><td className="p-2">{s.start}-{s.end}</td><td className="p-2"><button onClick={() => delShift(s.id)} className="text-red-500"><Trash2 size={16}/></button></td></tr>)}</tbody></table>
                  </div>
                </div>

                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
                  <h3 className="font-bold text-[#f76c4a] mb-4 flex items-center gap-2"><Plus size={18}/> Penugasan (Assignment) Shift</h3>
                  <div className="space-y-3 text-sm mb-6 pb-6 border-b border-gray-200">
                    <div><label className="font-semibold block">Karyawan</label><select value={newAssignment.empId} onChange={e=>setNewAssignment({...newAssignment, empId:e.target.value})} className="w-full border rounded p-2 bg-white"><option value="">Pilih Karyawan</option>{employees.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
                    <div><label className="font-semibold block">Tanggal</label><input type="date" value={newAssignment.date} onChange={e=>setNewAssignment({...newAssignment, date:e.target.value})} className="w-full border rounded p-2" /></div>
                    <div><label className="font-semibold block">Shift</label><select value={newAssignment.shiftId} onChange={e=>setNewAssignment({...newAssignment, shiftId:e.target.value})} className="w-full border rounded p-2 bg-white"><option value="">Pilih Shift</option>{shifts.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                    <button onClick={addAssign} className="w-full bg-[#f76c4a] text-white font-bold py-2 rounded">Assign Shift Karyawan</button>
                  </div>
                  <div className="overflow-x-auto max-h-48">
                    <table className="w-full text-left text-sm"><thead><tr className="bg-gray-100"><th className="p-2">Karyawan</th><th className="p-2">Tanggal</th><th className="p-2">Shift</th><th className="p-2">Aksi</th></tr></thead><tbody>{shiftAssignments.map(a => { const eName = dbUsers.find(e => String(e.id) === String(a.empId))?.name || a.empId; const sName = shifts.find(s => String(s.id) === String(a.shiftId))?.name || a.shiftId; return <tr key={a.id} className="border-b"><td className="p-2">{eName}</td><td className="p-2">{a.date}</td><td className="p-2">{sName}</td><td className="p-2"><button onClick={() => delAssign(a.id)} className="text-red-500"><Trash2 size={16}/></button></td></tr>})}</tbody></table>
                  </div>
                </div>
             </div>
          )}

          {adminTab === 'attendance' && (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="p-4 bg-[#43355a] text-white"><h2 className="font-semibold">Rekap Riwayat Presensi</h2></div>
              <table className="w-full text-left text-sm"><thead><tr className="bg-gray-50 border-b"><th className="p-4">Karyawan</th><th className="p-4">Tanggal (YYYY-MM-DD)</th><th className="p-4">Masuk</th><th className="p-4">Keluar</th><th className="p-4 text-[#f76c4a]">Durasi</th></tr></thead><tbody>{attendanceLog.map((log, i) => <tr key={i} className="border-b"><td className="p-4 font-medium text-[#251f47]">{dbUsers.find(e => String(e.id) === String(log.empId))?.name || log.empId}</td><td className="p-4">{log.date}</td><td className="p-4 text-green-600 font-bold">{log.timeIn}</td><td className="p-4 text-red-600 font-bold">{log.timeOut || 'Sedang Bekerja...'}</td><td className="p-4 font-bold text-[#f76c4a]">{log.timeOut ? `${log.durationDec} Jam` : '-'}</td></tr>)}</tbody></table>
            </div>
          )}

          {adminTab === 'libur' && (
             <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-1 bg-white rounded-2xl shadow-sm p-5 h-fit"><h3 className="font-bold text-teal-700 mb-4"><Plus size={18} className="inline"/> Tambah Libur</h3><div className="space-y-3 text-sm"><div><label className="font-semibold block">Tanggal</label><input type="date" value={newHoliday.date} onChange={e=>setNewHoliday({...newHoliday, date:e.target.value})} className="w-full border rounded p-2" /></div><div><label className="font-semibold block">Keterangan</label><input type="text" value={newHoliday.name} onChange={e=>setNewHoliday({...newHoliday, name:e.target.value})} className="w-full border rounded p-2" /></div><button onClick={addHol} className="w-full bg-teal-700 text-white font-bold py-2 rounded">Simpan</button></div></div>
                <div className="md:col-span-2 bg-white rounded-2xl shadow-sm overflow-hidden"><table className="w-full text-left text-sm"><thead><tr className="bg-teal-700 text-white"><th className="p-4">Tanggal</th><th className="p-4">Keterangan</th><th className="p-4">Aksi</th></tr></thead><tbody>{holidays.map(h => <tr key={h.id} className="border-b"><td className="p-4 font-bold">{formatDate(h.date)}</td><td className="p-4">{h.name}</td><td className="p-4"><button onClick={() => delHol(h.id)} className="text-red-500 p-1"><Trash2 size={16}/></button></td></tr>)}</tbody></table></div>
             </div>
          )}

          {adminTab === 'cuti' && (
            <div className="bg-white rounded-2xl shadow-sm overflow-hidden"><table className="w-full text-left text-sm"><thead><tr className="bg-[#f6d066] text-[#251f47]"><th className="p-4">Karyawan</th><th className="p-4">Tgl Cuti</th><th className="p-4">Alasan</th><th className="p-4">Status</th><th className="p-4">Aksi</th></tr></thead><tbody>{leaves.map(l => <tr key={l.id} className="border-b"><td className="p-4 font-bold">{dbUsers.find(e => String(e.id) === String(l.empId))?.name || l.empId}</td><td className="p-4">{formatDate(l.start)} - {formatDate(l.end)}</td><td className="p-4">{l.reason}</td><td className="p-4"><span className={`px-2 py-1 rounded text-xs font-bold ${l.status === 'Approved' ? 'bg-green-100 text-green-700' : l.status === 'Rejected' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>{l.status}</span></td><td className="p-4">{l.status === 'Pending' && <div className="flex gap-2"><button onClick={() => handleLeaveStatus(l.id, 'Approved')} className="text-green-600"><CheckCircle size={20}/></button><button onClick={() => handleLeaveStatus(l.id, 'Rejected')} className="text-red-600"><XCircle size={20}/></button></div>}</td></tr>)}</tbody></table></div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#f4f4f7] font-sans selection:bg-[#f6d066] selection:text-[#251f47]">
      <div className="bg-white border-b border-gray-200 px-4 py-3 flex justify-between items-center sticky top-0 z-50 shadow-sm">
        <div className="flex items-center gap-3"><div className="w-8 h-8 bg-[#251f47] rounded-lg flex items-center justify-center text-[#f6d066] font-bold">M</div><span className="font-bold text-[#251f47] hidden sm:block">MieKedai Sys</span></div>
        {currentUser && (
          <div className="flex items-center gap-4">
            <div className="text-sm text-right hidden sm:block"><div className="font-bold text-[#251f47]">{currentUser.name}</div><div className="text-xs text-gray-500 capitalize">{currentUser.role}</div></div>
            <button onClick={() => handleLogout(false)} className="flex items-center gap-2 bg-red-50 text-red-600 px-3 py-2 rounded-lg text-sm font-bold hover:bg-red-100"><LogOut size={16}/> Keluar</button>
          </div>
        )}
      </div>
      <div className="p-4 sm:p-8">
        {!currentUser ? renderLoginView() : (currentUser.role === 'admin' ? renderAdminView() : renderEmployeeView())}
      </div>
    </div>
  );
}