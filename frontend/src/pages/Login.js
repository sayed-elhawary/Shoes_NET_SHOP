// frontend/src/pages/Login.jsx
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';
const CustomLoadingSpinner = () => (
  <div className="flex items-center justify-center gap-2.5">
    <svg className="animate-spin h-5 w-5 text-white" viewBox="0 0 24 24">
      <circle className="opacity-30" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
      <path className="opacity-80" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
    </svg>
    <span className="text-sm font-medium">جاري المعالجة...</span>
  </div>
);
const WelcomeMessage = () => {
  const line1 = "أهلاً بك في";
  const line2 = "Shoes Net";
  const line3 = "شوز نت";
  const line4 = "التطبيق خاص بتجار الجملة وتجار القطاعي وأصحاب المصانع";
  const containerVariants = {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { staggerChildren: 0.4 } },
    exit: { opacity: 0, transition: { duration: 0.6 } },
  };
  const lineVariants = {
    hidden: { opacity: 0, y: 50, scale: 0.95 },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: { type: 'spring', stiffness: 140, damping: 16 },
    },
  };
  return (
    <motion.div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-br from-gray-950 via-gray-900 to-black pointer-events-none px-5"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
    >
      <motion.h1
        className="text-4xl sm:text-5xl font-black tracking-tight text-center mb-4"
        variants={lineVariants}
      >
        <span className="bg-gradient-to-r from-gray-100 via-gray-300 to-gray-100 bg-clip-text text-transparent">
          {line1}
        </span>
      </motion.h1>
      <motion.h1
        className="text-5xl sm:text-6xl font-extrabold tracking-tight text-center mb-4"
        variants={lineVariants}
      >
        <span className="bg-gradient-to-r from-red-500 via-red-400 to-red-600 bg-clip-text text-transparent">
          {line2}
        </span>
      </motion.h1>
      <motion.h1
        className="text-4xl sm:text-5xl font-black tracking-tight text-center mb-5"
        variants={lineVariants}
      >
        <span className="bg-gradient-to-r from-gray-200 via-gray-400 to-gray-200 bg-clip-text text-transparent opacity-90">
          {line3}
        </span>
      </motion.h1>
      <motion.p
        className="text-lg sm:text-xl md:text-2xl font-medium text-center max-w-xl mt-6 px-4 leading-relaxed"
        variants={lineVariants}
      >
        <span className="bg-gradient-to-r from-gray-300 via-gray-100 to-gray-300 bg-clip-text text-transparent opacity-85">
          {line4}
        </span>
      </motion.p>
      <motion.div
        className="mt-10 h-1.5 w-64 sm:w-80 bg-gradient-to-r from-red-600 via-red-500 to-red-400 rounded-full"
        initial={{ width: 0, opacity: 0 }}
        animate={{ width: "20rem", opacity: 1 }}
        transition={{ duration: 1.6, delay: 2.0 }}
      />
    </motion.div>
  );
};
const Login = ({ onLoginSuccess }) => {
  const [form, setForm] = useState({ emailOrPhone: '', password: '' });
  const [registerForm, setRegisterForm] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    accountType: 'customer',
    profilePicture: null,
    profilePicturePreview: null,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showWelcome, setShowWelcome] = useState(true);
  const [showIntro, setShowIntro] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const navigate = useNavigate();
  const dropdownRef = useRef(null);
  // ─── Storage Helpers ───────────────────────────────────────
  const getStorageItem = async (key) => {
    try {
      if (Capacitor.isNativePlatform()) {
        const { value } = await Preferences.get({ key });
        if (value !== null) return value;
      }
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const setStorageItem = async (key, value) => {
    try {
      localStorage.setItem(key, value);
      if (Capacitor.isNativePlatform()) {
        await Preferences.set({ key, value });
      }
    } catch (e) {
      console.warn('Storage write failed:', e);
    }
  };
  const removeStorageItem = async (key) => {
    try {
      localStorage.removeItem(key);
      if (Capacitor.isNativePlatform()) {
        await Preferences.remove({ key });
      }
    } catch (e) {
      console.warn('Storage remove failed:', e);
    }
  };
  // ─── Load saved accounts ───────────────────────────────────
  useEffect(() => {
    const loadSavedData = async () => {
      const data = await getStorageItem('savedAccounts');
      if (data) {
        try {
          const parsed = JSON.parse(data).slice(0, 8);
          setSavedAccounts(parsed);
          const last = await getStorageItem('lastLoginEmailOrPhone');
          if (last) {
            const found = parsed.find((acc) => acc.emailOrPhone === last);
            if (found) setForm({ emailOrPhone: found.emailOrPhone, password: found.password || '' });
          }
        } catch {}
      }
    };
    const tid = window.requestIdleCallback
      ? window.requestIdleCallback(loadSavedData)
      : setTimeout(loadSavedData, 100);
    return () => {
      if (tid && !window.requestIdleCallback) clearTimeout(tid);
    };
  }, []);
  const saveAccount = useCallback(async (emailOrPhone, password) => {
    if (!emailOrPhone?.trim() || !password?.trim()) return;
    const cleaned = emailOrPhone.trim();
    const cleanedPassword = password.trim();
    const prevData = await getStorageItem('savedAccounts');
    const prev = prevData ? JSON.parse(prevData) : [];
    const updated = [{ emailOrPhone: cleaned, password: cleanedPassword }, ...prev.filter((x) => x.emailOrPhone !== cleaned)].slice(0, 8);
    await setStorageItem('savedAccounts', JSON.stringify(updated));
    await setStorageItem('lastLoginEmailOrPhone', cleaned);
    setSavedAccounts(updated);
  }, []);
  const selectSaved = async (account) => {
    setForm({ emailOrPhone: account.emailOrPhone, password: account.password });
    setShowDropdown(false);
    await setStorageItem('lastLoginEmailOrPhone', account.emailOrPhone);
  };
  const deleteSaved = async (e, emailOrPhone) => {
    e.stopPropagation();
    const prevData = await getStorageItem('savedAccounts');
    const prev = prevData ? JSON.parse(prevData) : [];
    const filtered = prev.filter((x) => x.emailOrPhone !== emailOrPhone);
    await setStorageItem('savedAccounts', JSON.stringify(filtered));
    setSavedAccounts(filtered);
    const last = await getStorageItem('lastLoginEmailOrPhone');
    if (last === emailOrPhone) {
      await removeStorageItem('lastLoginEmailOrPhone');
      setForm({ emailOrPhone: '', password: '' });
    }
  };
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  // تسلسل الظهور
  useEffect(() => {
    const t1 = setTimeout(() => setShowWelcome(false), 5800);
    const t2 = setTimeout(() => setShowIntro(true), 6000);
    const t3 = setTimeout(() => setShowForm(true), 7200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, []);
  // ─── Login Handler ─────────────────────────────────────────
  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const input = form.emailOrPhone.trim();
      const isPhone = /^0[1-9]\d{9}$/.test(input);
      const payload = isPhone
        ? { phone: input, password: form.password }
        : { email: input.toLowerCase(), password: form.password };
      const res = await axios.post(`${API_URL}/api/auth/login`, payload, { timeout: 10000 });
      const { token, role, userId } = res.data;
      const authData = { token, role, userId: String(userId) };
      for (const [k, v] of Object.entries(authData)) {
        localStorage.setItem(k, v);
        if (Capacitor.isNativePlatform()) {
          await Preferences.set({ key: k, value: v }).catch(() => {});
        }
      }
      if (onLoginSuccess) onLoginSuccess(token, role, userId);
      await saveAccount(input, form.password);
      const routes = { admin: '/admin', vendor: '/vendor', customer: '/' };
      setTimeout(() => navigate(routes[role] || '/'), 300);
    } catch (err) {
      setError(err.response?.data?.message || 'بيانات الدخول غير صحيحة');
    } finally {
      setLoading(false);
    }
  };
  // ─── Register Handler ──────────────────────────────────────
  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const { name, phone, email, password, accountType, profilePicture } = registerForm;
      const cleanedName = name.trim();
      const cleanedPhone = phone.trim();
      const cleanedEmail = email?.trim();
      const cleanedPassword = password.trim();
      if (!cleanedName) throw new Error('الاسم مطلوب');
      if (!cleanedPhone || !/^0[1-9]\d{9}$/.test(cleanedPhone)) {
        throw new Error('رقم الهاتف يجب أن يكون 11 رقمًا ويبدأ بـ 0');
      }
      if (cleanedPassword.length < 8) throw new Error('كلمة المرور 8 أحرف على الأقل');
      if (accountType === 'vendor' && cleanedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
        throw new Error('البريد الإلكتروني غير صالح');
      }
      if (accountType === 'vendor' && profilePicture) {
        if (profilePicture.size > 5 * 1024 * 1024) throw new Error('حجم الصورة يجب ألا يتجاوز 5 ميجابايت');
        if (!['image/jpeg', 'image/png', 'image/jpg'].includes(profilePicture.type)) {
          throw new Error('الصورة يجب أن تكون jpg أو png فقط');
        }
      }
      const formData = new FormData();
      formData.append('name', cleanedName);
      formData.append('phone', cleanedPhone);
      if (cleanedEmail) formData.append('email', cleanedEmail.toLowerCase());
      formData.append('password', cleanedPassword);
      formData.append('role', accountType);
      if (accountType === 'vendor' && profilePicture) {
        formData.append('profilePicture', profilePicture);
      }
      const res = await axios.post(`${API_URL}/api/auth/register-public`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 20000,
      });
      setSuccess(
        accountType === 'customer'
          ? 'تم إرسال طلب التسجيل بنجاح! سيتم مراجعته قريبًا'
          : 'تم إنشاء حساب التاجر بنجاح! يمكنك تسجيل الدخول الآن'
      );
      setTimeout(() => {
        setRegisterForm({
          name: '',
          phone: '',
          email: '',
          password: '',
          accountType: 'customer',
          profilePicture: null,
          profilePicturePreview: null,
        });
        setIsRegistering(false);
        setSuccess('');
      }, 4000);
    } catch (err) {
      let msg = 'حدث خطأ أثناء التسجيل';
      if (err.response?.data?.message) {
        const backendMsg = err.response.data.message;
        if (backendMsg.includes('phone') || backendMsg.includes('رقم الهاتف')) {
          msg = 'رقم الهاتف مستخدم من قبل';
        } else if (backendMsg.includes('email') || backendMsg.includes('البريد')) {
          msg = 'البريد الإلكتروني مستخدم من قبل';
        } else {
          msg = backendMsg;
        }
      } else if (err.message) {
        msg = err.message;
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };
  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setRegisterForm((prev) => ({
        ...prev,
        profilePicture: file,
        profilePicturePreview: reader.result,
      }));
    };
    reader.readAsDataURL(file);
  };
  const openWhatsApp = (text = '') => {
    const msg = text ? `?text=${encodeURIComponent(text)}` : '';
    window.open(`https://wa.me/201117111050${msg}`, '_blank', 'noopener,noreferrer');
  };
  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-gray-950 via-gray-900 to-black text-white relative overflow-x-hidden">
      {/* Background decorative blobs - reduced on mobile */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-20 -left-20 w-64 h-64 sm:w-96 sm:h-96 bg-red-900/10 rounded-full blur-3xl animate-pulse-slow" />
        <div className="absolute -bottom-20 -right-20 w-64 h-64 sm:w-96 sm:h-96 bg-red-800/10 rounded-full blur-3xl animate-pulse-slow delay-1000" />
      </div>
      <AnimatePresence>{showWelcome && <WelcomeMessage />}</AnimatePresence>
      <div className="relative z-10 w-full max-w-md sm:max-w-lg md:max-w-xl">
        {/* Logo Intro */}
        <AnimatePresence>
          {showIntro && (
            <motion.div
              className="flex flex-col items-center mb-8 sm:mb-12"
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.6 }}
            >
              <div className="relative mb-5">
                <div className="absolute inset-0 rounded-full bg-gradient-to-br from-red-600/15 to-transparent animate-pulse-slow" />
                <img
                  src="/icon.png"
                  alt="Shoes Net"
                  className="w-20 h-20 sm:w-28 sm:h-28 object-contain relative z-10 drop-shadow-xl"
                  loading="lazy"
                />
              </div>
              <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight bg-gradient-to-r from-red-500 via-red-400 to-red-600 bg-clip-text text-transparent">
                Shoes Net
              </h1>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Main Form Card */}
        <AnimatePresence>
          {showForm && (
            <motion.div
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.15 }}
              className="bg-gray-900/75 backdrop-blur-lg rounded-2xl sm:rounded-3xl border border-gray-800/50 shadow-2xl p-5 sm:p-8 md:p-10"
            >
              {/* Tabs - better touch target on mobile */}
              <div className="flex justify-center mb-6 sm:mb-8">
                <div className="inline-flex bg-gray-800/70 rounded-xl sm:rounded-2xl p-1.5 shadow-inner">
                  <button
                    type="button"
                    onClick={() => setIsRegistering(false)}
                    className={`px-5 sm:px-8 py-3 text-sm sm:text-base font-semibold rounded-lg sm:rounded-xl transition-all duration-300 flex-1 min-w-[120px] touch-manipulation ${
                      !isRegistering
                        ? 'bg-red-600 text-white shadow-lg'
                        : 'text-gray-300 hover:text-white hover:bg-gray-700/50'
                    }`}
                  >
                    تسجيل الدخول
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRegistering(true)}
                    className={`px-5 sm:px-8 py-3 text-sm sm:text-base font-semibold rounded-lg sm:rounded-xl transition-all duration-300 flex-1 min-w-[120px] touch-manipulation ${
                      isRegistering
                        ? 'bg-red-600 text-white shadow-lg'
                        : 'text-gray-300 hover:text-white hover:bg-gray-700/50'
                    }`}
                  >
                    إنشاء حساب
                  </button>
                </div>
              </div>
              {/* Messages */}
              <AnimatePresence mode="wait">
                {error && (
                  <motion.div
                    key="error"
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="mb-5 p-3.5 bg-red-950/50 border border-red-800/60 text-red-100 rounded-xl text-center text-sm"
                  >
                    {error}
                  </motion.div>
                )}
                {success && (
                  <motion.div
                    key="success"
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="mb-5 p-3.5 bg-green-950/50 border border-green-800/60 text-green-100 rounded-xl text-center text-sm"
                  >
                    {success}
                  </motion.div>
                )}
              </AnimatePresence>
              {/* ─── Login Form ──────────────────────────────────────── */}
              {!isRegistering ? (
                <form onSubmit={handleLogin} className="space-y-5">
                  <div className="relative" ref={dropdownRef}>
                    <label className="block text-sm text-gray-300 mb-1.5 font-medium text-right">
                      البريد أو رقم الهاتف
                    </label>
                    <input
                      type="text"
                      value={form.emailOrPhone}
                      onChange={(e) => setForm((p) => ({ ...p, emailOrPhone: e.target.value }))}
                      onFocus={() => savedAccounts.length > 0 && setShowDropdown(true)}
                      className="w-full px-4 py-3.5 bg-gray-800/60 border border-gray-700 rounded-xl text-white placeholder-gray-500 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 outline-none transition"
                      placeholder="example@email.com أو 01xxxxxxxxx"
                      required
                      autoComplete="username"
                    />
                    <AnimatePresence>
                      {showDropdown && savedAccounts.length > 0 && (
                        <motion.ul
                          initial={{ opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          className="absolute w-full mt-2 bg-gray-900 border border-gray-700 rounded-xl shadow-2xl overflow-hidden z-50 max-h-64 overflow-y-auto divide-y divide-gray-800 text-right"
                        >
                          {savedAccounts.map((acc) => (
                            <li
                              key={acc.emailOrPhone}
                              onClick={() => selectSaved(acc)}
                              className="px-4 py-3.5 flex items-center justify-between hover:bg-red-950/40 cursor-pointer transition-colors"
                            >
                              <div className="font-medium">{acc.emailOrPhone}</div>
                              <button
                                type="button"
                                onClick={(e) => deleteSaved(e, acc.emailOrPhone)}
                                className="text-red-400 hover:text-red-300 text-sm px-3 py-1 rounded hover:bg-red-950/60 transition"
                              >
                                حذف
                              </button>
                            </li>
                          ))}
                        </motion.ul>
                      )}
                    </AnimatePresence>
                  </div>
                  <div>
                    <label className="block text-sm text-gray-300 mb-1.5 font-medium text-right">
                      كلمة المرور
                    </label>
                    <input
                      type="password"
                      value={form.password}
                      onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                      className="w-full px-4 py-3.5 bg-gray-800/60 border border-gray-700 rounded-xl text-white placeholder-gray-500 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 outline-none transition"
                      placeholder="••••••••••••"
                      required
                      autoComplete="current-password"
                    />
                  </div>
                  <div className="text-right text-sm">
                    <button
                      type="button"
                      onClick={() => openWhatsApp('مرحبا، نسيت كلمة المرور الخاصة بي في Shoes Net')}
                      className="text-red-400 hover:text-red-300 transition"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold rounded-xl shadow-lg disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-300 text-base"
                  >
                    {loading ? <CustomLoadingSpinner /> : 'تسجيل الدخول'}
                  </button>
                </form>
              ) : (
                /* ─── Register Form ───────────────────────────────────── */
                <form onSubmit={handleRegister} className="space-y-5">
                  <div>
                    <label className="block text-sm text-gray-300 mb-2 font-medium text-right">
                      نوع الحساب
                    </label>
                    <div className="grid grid-cols-2 gap-4">
                      {['customer', 'vendor'].map((type) => (
                        <label
                          key={type}
                          className={`flex flex-col items-center gap-2 p-4 border rounded-xl cursor-pointer transition-all text-center touch-manipulation ${
                            registerForm.accountType === type
                              ? 'border-red-600 bg-red-950/25 shadow-red-900/20'
                              : 'border-gray-700 hover:border-gray-500 bg-gray-800/30'
                          }`}
                        >
                          <input
                            type="radio"
                            name="accountType"
                            value={type}
                            checked={registerForm.accountType === type}
                            onChange={() =>
                              setRegisterForm((p) => ({
                                ...p,
                                accountType: type,
                                ...(type === 'customer'
                                  ? { email: '', profilePicture: null, profilePicturePreview: null }
                                  : {}),
                              }))
                            }
                            className="w-5 h-5 accent-red-600"
                          />
                          <span className="font-semibold">{type === 'customer' ? 'عميل' : 'تاجر'}</span>
                          <span className="text-xs text-gray-400">
                            {type === 'customer' ? 'أشتري المنتجات' : 'أبيع وأدير المتجر'}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm text-gray-300 mb-1.5 font-medium text-right">
                      الاسم الكامل
                    </label>
                    <input
                      type="text"
                      value={registerForm.name}
                      onChange={(e) => setRegisterForm((p) => ({ ...p, name: e.target.value }))}
                      className="w-full px-4 py-3.5 bg-gray-800/60 border border-gray-700 rounded-xl text-white placeholder-gray-500 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 outline-none transition"
                      placeholder="محمد أحمد علي"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-300 mb-1.5 font-medium text-right">
                      رقم الهاتف (11 رقم)
                    </label>
                    <input
                      type="tel"
                      value={registerForm.phone}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '');
                        if (val.length <= 11) setRegisterForm((p) => ({ ...p, phone: val }));
                      }}
                      className="w-full px-4 py-3.5 bg-gray-800/60 border border-gray-700 rounded-xl text-white placeholder-gray-500 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 outline-none transition"
                      placeholder="01xxxxxxxxx"
                      required
                      maxLength={11}
                      pattern="0[1-9][0-9]{9}"
                      inputMode="tel"
                    />
                  </div>
                  {registerForm.accountType === 'vendor' && (
                    <>
                      <div>
                        <label className="block text-sm text-gray-300 mb-1.5 font-medium text-right">
                          البريد الإلكتروني (اختياري)
                        </label>
                        <input
                          type="email"
                          value={registerForm.email}
                          onChange={(e) => setRegisterForm((p) => ({ ...p, email: e.target.value }))}
                          className="w-full px-4 py-3.5 bg-gray-800/60 border border-gray-700 rounded-xl text-white placeholder-gray-500 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 outline-none transition"
                          placeholder="name@company.com"
                        />
                      </div>
                      <div>
                        <label className="block text-sm text-gray-300 mb-2 font-medium text-right">
                          صورة شخصية / صورة المحل (اختياري)
                        </label>
                        <div className="flex flex-col items-center gap-4">
                          <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-gray-700 bg-gray-800 flex items-center justify-center shadow-inner">
                            {registerForm.profilePicturePreview ? (
                              <img
                                src={registerForm.profilePicturePreview}
                                alt="معاينة"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-gray-500 text-xs text-center px-3">لا توجد صورة</span>
                            )}
                          </div>
                          <div className="flex flex-wrap justify-center gap-3">
                            <input
                              type="file"
                              accept="image/jpeg,image/png"
                              onChange={handleImageChange}
                              className="hidden"
                              id="vendorProfilePic"
                            />
                            <label
                              htmlFor="vendorProfilePic"
                              className="cursor-pointer bg-gray-800 hover:bg-gray-700 text-white px-5 py-2.5 rounded-xl transition font-medium border border-gray-600 shadow-sm hover:shadow"
                            >
                              اختيار صورة
                            </label>
                            {registerForm.profilePicture && (
                              <span className="text-green-400 text-sm self-center truncate max-w-[180px]">
                                {registerForm.profilePicture.name}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="mt-2 text-xs text-gray-500 text-right">
                          jpg أو png • بحد أقصى 5 ميجا
                        </p>
                      </div>
                    </>
                  )}
                  <div>
                    <label className="block text-sm text-gray-300 mb-1.5 font-medium text-right">
                      كلمة المرور (8+ أحرف)
                    </label>
                    <input
                      type="password"
                      value={registerForm.password}
                      onChange={(e) => setRegisterForm((p) => ({ ...p, password: e.target.value }))}
                      className="w-full px-4 py-3.5 bg-gray-800/60 border border-gray-700 rounded-xl text-white placeholder-gray-500 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 outline-none transition"
                      placeholder="••••••••••••"
                      required
                      minLength={8}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 mt-2 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold rounded-xl shadow-lg disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-300 text-base"
                  >
                    {loading ? <CustomLoadingSpinner /> : 'إنشاء الحساب'}
                  </button>
                </form>
              )}
              <div className="mt-6 text-center text-xs text-gray-500">
                للأدمن: <span className="font-mono select-all">admin@test.com / 123456</span>
                <br className="sm:hidden" />
                باقي الحسابات تحتاج موافقة إدارية
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {/* WhatsApp Floating Button - larger touch target */}
      <motion.button
        onClick={() => openWhatsApp()}
        className="fixed bottom-5 left-4 sm:bottom-8 sm:left-8 z-50 bg-white p-3.5 sm:p-4 rounded-full shadow-2xl border-4 border-green-500 hover:scale-110 active:scale-95 transition-transform duration-200"
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', delay: 2.5, stiffness: 200, damping: 14 }}
        title="الدعم الفني عبر واتساب"
      >
        <svg className="w-7 h-7 sm:w-9 sm:h-9 text-green-600" viewBox="0 0 32 32" fill="currentColor">
          <path d="M16 3C9.37 3 4 8.37 4 15c0 2.42.72 4.68 1.96 6.58L4 29l7.72-1.96A11.88 11.88 0 0 0 16 27c6.63 0 12-5.37 12-12S22.63 3 16 3zm0 22c-1.86 0-3.59-.51-5.08-1.41l-.36-.21-4.46 1.13 1.18-4.33-.24-.38A9.02 9.02 0 0 1 7 15c0-4.97 4.03-9 9-9s9 4.03 9 9-4.03 10-9 10zm5.16-6.57c-.28-.14-1.65-.82-1.9-.92-.25-.09-.43-.14-.61.14-.18.28-.71.92-.87 1.11-.16.18-.32.2-.6.07-.28-.14-1.18-.43-2.24-1.41-.82-.73-1.38-1.63-1.54-1.9-.16-.28-.02-.43.12-.57.12-.13.28-.32.41-.48.13-.16.18-.28.27-.47.09-.19.05-.35-.02-.49-.07-.14-.62-1.48-.85-2.04-.22-.55-.45-.47-.62-.48-.16-.02-.35-.02-.54-.02-.19 0-.49.07-.75.35-.26.28-.98.96-.98 2.33 0 1.37 1 2.7 1.14 2.89.14.19 1.93 2.95 4.9 4.15.69.3 1.23.47 1.64.59.69.22 1.31.2 1.8.11.55-.09 1.65-.67 1.88-1.31.23-.65.23-1.2.17-1.31-.07-.11-.25-.18-.53-.32z" />
        </svg>
      </motion.button>
      <style jsx global>{`
        @keyframes pulse-slow {
          0%, 100% { opacity: 0.3; transform: scale(1); }
          50% { opacity: 0.65; transform: scale(1.1); }
        }
        .animate-pulse-slow {
          animation: pulse-slow 14s ease-in-out infinite;
        }
        .delay-1000 {
          animation-delay: 1.4s;
        }
        @media (max-width: 640px) {
          input, button, label, select, textarea {
            font-size: 1rem !important;
          }
        }
      `}</style>
    </div>
  );
};
export default Login;
