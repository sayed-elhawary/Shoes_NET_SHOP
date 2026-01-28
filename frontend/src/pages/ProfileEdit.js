// frontend/src/pages/ProfileEdit.jsx
import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'https://shoesnet.online';
const IMAGE_BASE_URL = process.env.REACT_APP_IMAGE_URL || 'http://localhost:5000';

const ProfileEdit = () => {
  const [user, setUser] = useState(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [secondaryPhones, setSecondaryPhones] = useState([]);
  const [newPhone, setNewPhone] = useState('');
  const [profilePicture, setProfilePicture] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const navigate = useNavigate();

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          navigate('/login');
          return;
        }

        const res = await axios.get(`${API_BASE_URL}/api/profile`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        setUser(res.data);
        setName(res.data.name || '');
        setSecondaryPhones(res.data.secondaryPhones || []);
        setPreview(
          res.data.profilePicture
            ? `${IMAGE_BASE_URL}${res.data.profilePicture}`
            : null
        );
      } catch (err) {
        setError('فشل جلب بيانات الملف الشخصي');
      } finally {
        setLoading(false);
      }
    };

    fetchUser();
  }, [navigate]);

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setError('حجم الصورة يجب ألا يتجاوز 5 ميجابايت');
        return;
      }
      if (!['image/jpeg', 'image/png', 'image/jpg'].includes(file.type)) {
        setError('الصورة يجب أن تكون jpg أو png فقط');
        return;
      }

      setProfilePicture(file);
      setPreview(URL.createObjectURL(file));
      setError(null);
    }
  };

  const addPhone = () => {
    if (!newPhone.trim()) return;

    const cleaned = newPhone.trim();
    if (!/^01[0125][0-9]{8}$/.test(cleaned)) {
      setError('رقم الهاتف غير صحيح (11 رقم يبدأ بـ 01)');
      return;
    }
    if (secondaryPhones.includes(cleaned)) {
      setError('الرقم مضاف مسبقاً');
      return;
    }
    if (secondaryPhones.length >= 5) {
      setError('لا يمكن إضافة أكثر من 5 أرقام إضافية');
      return;
    }

    setSecondaryPhones([...secondaryPhones, cleaned]);
    setNewPhone('');
    setError(null);
  };

  const removePhone = (phone) => {
    setSecondaryPhones(secondaryPhones.filter((p) => p !== phone));
  };

  const openWhatsApp = (phone) => {
    const url = `https://wa.me/${phone.startsWith('0') ? '20' + phone.slice(1) : phone}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (password && password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين');
      return;
    }

    const formData = new FormData();
    if (name.trim()) formData.append('name', name.trim());
    if (password) formData.append('password', password);
    formData.append('secondaryPhones', JSON.stringify(secondaryPhones));
    if (profilePicture) formData.append('profilePicture', profilePicture);

    try {
      const token = localStorage.getItem('token');
      const res = await axios.patch(`${API_BASE_URL}/api/profile`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data',
        },
        timeout: 15000,
      });

      setSuccess('تم تحديث الملف الشخصي بنجاح');
      const updated = res.data.user || res.data;
      setUser(updated);
      setName(updated.name || '');
      setSecondaryPhones(updated.secondaryPhones || []);
      setPreview(
        updated.profilePicture ? `${IMAGE_BASE_URL}${updated.profilePicture}` : null
      );
      setPassword('');
      setConfirmPassword('');
      setProfilePicture(null);
    } catch (err) {
      setError(err.response?.data?.message || 'حدث خطأ أثناء التحديث');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-white bg-gradient-to-br from-[#0f0f11] to-[#111214]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-red-600 mx-auto mb-4"></div>
          <p>جاري التحميل...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 lg:p-8 bg-gradient-to-br from-[#0f0f11] via-[#18191a] to-[#111214] text-white">
      <div className="w-full max-w-lg sm:max-w-xl md:max-w-2xl lg:max-w-3xl">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="bg-[#1e1f21]/90 backdrop-blur-xl rounded-2xl sm:rounded-3xl border border-gray-800/60 shadow-xl sm:shadow-2xl p-6 sm:p-8 md:p-10"
        >
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-6 sm:mb-8 text-center bg-gradient-to-r from-red-500 to-red-600 bg-clip-text text-transparent">
            تعديل الملف الشخصي
          </h1>

          {(error || success) && (
            <div className={`mb-6 p-3 sm:p-4 rounded-2xl text-center text-sm sm:text-base ${
              error 
                ? 'bg-red-900/30 border border-red-700/50 text-red-200' 
                : 'bg-green-900/30 border border-green-700/50 text-green-200'
            }`}>
              {error || success}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6 sm:space-y-7">
            {/* صورة الملف الشخصي */}
            <div className="flex flex-col items-center gap-4">
              <div className="relative">
                {preview ? (
                  <img
                    src={preview}
                    alt="Profile Preview"
                    className="w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-full object-cover border-4 border-red-600/70 shadow-lg"
                  />
                ) : (
                  <div className="w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-full bg-gradient-to-br from-gray-700 to-gray-800 flex items-center justify-center text-5xl sm:text-6xl font-bold text-gray-400 shadow-lg">
                    {name?.[0]?.toUpperCase() || '?'}
                  </div>
                )}
              </div>

              <label className="cursor-pointer bg-gray-800 hover:bg-gray-700 text-white px-5 sm:px-6 py-2.5 sm:py-3 rounded-2xl transition font-medium border border-gray-600 text-sm sm:text-base">
                تغيير الصورة
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={handleImageChange}
                  className="hidden"
                />
              </label>
            </div>

            {/* الاسم */}
            <div>
              <label className="block text-sm sm:text-base text-gray-300 mb-2 font-medium text-right">
                الاسم الكامل
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 sm:px-5 py-3 sm:py-4 bg-[#2a2b2d] border border-gray-700 rounded-2xl text-white placeholder-gray-500 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 outline-none transition-all text-base"
                placeholder="أدخل اسمك..."
              />
            </div>

            {/* كلمة المرور */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
              <div>
                <label className="block text-sm sm:text-base text-gray-300 mb-2 font-medium text-right">
                  كلمة المرور الجديدة (اختياري)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-4 sm:px-5 py-3 sm:py-4 bg-[#2a2b2d] border border-gray-700 rounded-2xl text-white placeholder-gray-500 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 outline-none transition-all text-base"
                  placeholder="••••••••••••"
                />
              </div>

              <div>
                <label className="block text-sm sm:text-base text-gray-300 mb-2 font-medium text-right">
                  تأكيد كلمة المرور
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-4 sm:px-5 py-3 sm:py-4 bg-[#2a2b2d] border border-gray-700 rounded-2xl text-white placeholder-gray-500 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 outline-none transition-all text-base"
                  placeholder="••••••••••••"
                />
              </div>
            </div>

            {/* الأرقام الإضافية */}
            <div>
              <label className="block text-sm sm:text-base text-gray-300 mb-3 font-medium text-right">
                أرقام الهاتف الإضافية (حد أقصى 5)
              </label>

              <div className="flex flex-col sm:flex-row gap-3 mb-4">
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                  placeholder="01xxxxxxxxx"
                  maxLength={11}
                  className="w-full sm:flex-1 px-4 sm:px-5 py-3 sm:py-4 bg-[#2a2b2d] border border-gray-700 rounded-2xl text-white placeholder-gray-500 focus:border-red-600 focus:ring-2 focus:ring-red-600/30 outline-none transition-all text-base"
                  inputMode="tel"
                />
                <button
                  type="button"
                  onClick={addPhone}
                  className="bg-gradient-to-r from-green-600 to-green-700 hover:from-green-700 hover:to-green-800 text-white px-6 py-3 rounded-2xl font-medium transition shadow-md text-base whitespace-nowrap"
                >
                  إضافة
                </button>
              </div>

              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {secondaryPhones.map((phone, index) => (
                  <div
                    key={index}
                    className="flex flex-col sm:flex-row sm:items-center justify-between bg-[#2a2b2d] px-4 sm:px-5 py-3 sm:py-3.5 rounded-2xl border border-gray-700 hover:border-gray-600 transition-all group gap-3"
                  >
                    <div className="flex items-center gap-3 justify-between sm:justify-start w-full sm:w-auto">
                      <div className="flex items-center gap-3">
                        <span className="text-white font-medium">{phone}</span>
                        <button
                          type="button"
                          onClick={() => openWhatsApp(phone)}
                          className="text-green-500 hover:text-green-400 transition-transform hover:scale-110 p-1"
                          title="ابدأ محادثة واتساب"
                        >
                          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zM6.45 12.366c.001-3.066 2.492-5.558 5.549-5.558 3.057 0 5.547 2.492 5.546 5.549-.001 3.066-2.492 5.557-5.549 5.558-1.005-.001-1.945-.48-2.686-.956l-3.08.81.824-3.014c-.478-.758-.96-1.697-.961-2.689z" />
                            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removePhone(phone)}
                        className="text-red-400 hover:text-red-300 text-sm px-3 py-1.5 rounded-lg hover:bg-red-950/50 transition sm:ml-4"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* زر الحفظ */}
            <button
              type="submit"
              className="w-full py-3.5 sm:py-4 px-6 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold rounded-2xl shadow-lg transition-all text-base sm:text-lg tracking-wide mt-6 sm:mt-8 disabled:opacity-60 disabled:cursor-not-allowed"
              disabled={loading}
            >
              {loading ? 'جاري الحفظ...' : 'حفظ التغييرات'}
            </button>
          </form>
        </motion.div>
      </div>
    </div>
  );
};

export default ProfileEdit;
