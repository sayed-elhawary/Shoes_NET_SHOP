// frontend/src/pages/PendingCustomers.js (الآن بقت Pending Registrations - عملاء + تجار)
import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

const PendingCustomers = () => {
  const [pendingCustomers, setPendingCustomers] = useState([]);
  const [pendingVendors, setPendingVendors] = useState([]);
  const [filter, setFilter] = useState('all'); // all | customers | vendors
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const navigate = useNavigate();

  useEffect(() => {
    const token = localStorage.getItem('token');
    const role = localStorage.getItem('role');
    if (!token || role !== 'admin') {
      navigate('/login');
      return;
    }
    fetchPending();
  }, [navigate]);

  const fetchPending = async () => {
    try {
      const token = localStorage.getItem('token');

      // جلب العملاء المعلقين
      const customersRes = await axios.get(`${process.env.REACT_APP_API_URL}/api/auth/pending-customers`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPendingCustomers(customersRes.data);

      // جلب التجار المعلقين
      const vendorsRes = await axios.get(`${process.env.REACT_APP_API_URL}/api/vendors/pending`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPendingVendors(vendorsRes.data);
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل في جلب الطلبات المعلقة', 'error');
    } finally {
      setLoading(false);
    }
  };

  const approveCustomer = async (phone) => {
    try {
      await axios.post(`${process.env.REACT_APP_API_URL}/api/auth/approve-customer`, { phone }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setPendingCustomers(prev => prev.filter(c => c.phone !== phone));
      showToast('تمت الموافقة على العميل بنجاح', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل في الموافقة', 'error');
    }
  };

  const rejectCustomer = async (phone) => {
    if (!window.confirm('هل تريد رفض طلب هذا العميل؟')) return;
    try {
      await axios.post(`${process.env.REACT_APP_API_URL}/api/auth/reject-customer`, { phone }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setPendingCustomers(prev => prev.filter(c => c.phone !== phone));
      showToast('تم رفض طلب العميل بنجاح', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل في الرفض', 'error');
    }
  };

  const approveVendor = async (phone) => {
    try {
      await axios.post(`${process.env.REACT_APP_API_URL}/api/vendors/approve`, { phone }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setPendingVendors(prev => prev.filter(v => v.phone !== phone));
      showToast('تمت الموافقة على التاجر بنجاح', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل في الموافقة على التاجر', 'error');
    }
  };

  const rejectVendor = async (phone) => {
    if (!window.confirm('هل تريد رفض طلب هذا التاجر؟')) return;
    try {
      await axios.post(`${process.env.REACT_APP_API_URL}/api/vendors/reject`, { phone }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setPendingVendors(prev => prev.filter(v => v.phone !== phone));
      showToast('تم رفض طلب التاجر بنجاح', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل في الرفض', 'error');
    }
  };

  // دالة فتح واتساب
  const openWhatsApp = (phone) => {
    let cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.startsWith('0')) {
      cleanPhone = '20' + cleanPhone.substring(1);
    } else if (!cleanPhone.startsWith('20') && cleanPhone.length === 11) {
      cleanPhone = '20' + cleanPhone;
    }
    const whatsappUrl = `https://wa.me/${cleanPhone}`;
    window.open(whatsappUrl, '_blank');
  };

  const showToast = (message, type) => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: '' }), 3000);
  };

  // دمج الكل + فلتر
  const allPending = [
    ...pendingCustomers.map(c => ({ ...c, type: 'customer' })),
    ...pendingVendors.map(v => ({ ...v, type: 'vendor' }))
  ];

  const filteredPending = filter === 'all'
    ? allPending
    : filter === 'customers'
    ? allPending.filter(item => item.type === 'customer')
    : allPending.filter(item => item.type === 'vendor');

  return (
    <div className="min-h-screen bg-[#18191a] text-white p-6 relative overflow-hidden">
      {/* خلفية أحمر ناعمة */}
      <div className="absolute inset-0 opacity-10">
        <div className="absolute top-0 left-0 w-96 h-96 bg-red-900 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-red-800 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 max-w-5xl mx-auto">
        {/* العنوان */}
        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
            طلبات التسجيل المعلقة
          </h1>
          <p className="text-red-300 mt-2 text-lg">مراجعة طلبات العملاء والتجار الجدد</p>
        </div>

        {/* الفلتر */}
        <div className="flex justify-center gap-4 mb-8">
          <button
            onClick={() => setFilter('all')}
            className={`px-6 py-2 rounded-xl font-medium transition-all ${filter === 'all' ? 'bg-red-600 text-white shadow-lg' : 'bg-gray-700 text-gray-300'}`}
          >
            الكل ({allPending.length})
          </button>
          <button
            onClick={() => setFilter('customers')}
            className={`px-6 py-2 rounded-xl font-medium transition-all ${filter === 'customers' ? 'bg-green-600 text-white shadow-lg' : 'bg-gray-700 text-gray-300'}`}
          >
            العملاء ({pendingCustomers.length})
          </button>
          <button
            onClick={() => setFilter('vendors')}
            className={`px-6 py-2 rounded-xl font-medium transition-all ${filter === 'vendors' ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-700 text-gray-300'}`}
          >
            التجار ({pendingVendors.length})
          </button>
        </div>

        {/* حالة التحميل */}
        {loading ? (
          <div className="flex justify-center items-center py-20">
            <div className="w-16 h-16 border-4 border-red-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : filteredPending.length === 0 ? (
          <p className="text-center text-slate-400 text-xl py-10">
            لا توجد طلبات معلقة حاليًا
          </p>
        ) : (
          <div className="grid gap-5">
            {filteredPending.map((item) => (
              <div
                key={item._id}
                className={`bg-[#242526]/80 backdrop-blur-xl rounded-2xl shadow-xl border p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:shadow-2xl transition-all duration-300 ${
                  item.type === 'vendor'
                    ? 'border-blue-600 hover:border-blue-500 bg-blue-900/20'
                    : 'border-gray-700 hover:border-red-600/30'
                }`}
              >
                <div className="text-right flex-1">
                  <p className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
                    {item.name}
                  </p>
                  <p className="text-sm mt-1">
                    {item.type === 'vendor' ? (
                      <span className="text-blue-400 font-medium">تاجر</span>
                    ) : (
                      <span className="text-green-400 font-medium">عميل</span>
                    )}
                  </p>

                  {/* رقم الهاتف → يفتح واتساب */}
                  <p
                    className="text-sm text-blue-400 mt-1 cursor-pointer hover:text-blue-300 hover:underline inline-block"
                    onClick={() => openWhatsApp(item.phone)}
                  >
                    رقم الهاتف: {item.phone}
                  </p>

                  {/* إيميل لو موجود (للتاجر) */}
                  {item.type === 'vendor' && item.email && (
                    <p className="text-sm text-gray-300 mt-1">
                      الإيميل: {item.email}
                    </p>
                  )}

                  <p className="text-xs text-slate-500 mt-2">
                    تاريخ الطلب: {new Date(item.createdAt).toLocaleString('ar-EG')}
                  </p>

                  {/* صورة البروفايل لو تاجر */}
                  {item.type === 'vendor' && item.profilePicture && (
                    <div className="mt-3">
                      <img
                        src={`${process.env.REACT_APP_API_URL}/Uploads/${item.profilePicture}`}
                        alt="صورة التاجر"
                        className="w-20 h-20 object-cover rounded-full border-2 border-blue-500 mx-auto"
                        onError={(e) => { e.target.src = '/placeholder.jpg'; }}
                      />
                    </div>
                  )}
                </div>

                <div className="flex gap-3 w-full sm:w-auto">
                  <button
                    onClick={() => (item.type === 'vendor' ? approveVendor(item.phone) : approveCustomer(item.phone))}
                    className="flex-1 sm:flex-initial px-6 py-3 rounded-xl bg-gradient-to-r from-green-600 to-green-700 text-white font-bold shadow-lg hover:from-green-700 hover:to-green-800 transition-all duration-300"
                  >
                    موافقة
                  </button>
                  <button
                    onClick={() => (item.type === 'vendor' ? rejectVendor(item.phone) : rejectCustomer(item.phone))}
                    className="flex-1 sm:flex-initial px-6 py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-700 text-white font-bold shadow-lg hover:from-red-700 hover:to-red-800 transition-all duration-300"
                  >
                    رفض
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Toast Notification */}
      {toast.show && (
        <div
          className={`fixed top-6 right-6 px-6 py-4 rounded-full shadow-2xl flex items-center gap-3 z-50 text-white font-bold transition-all duration-500 ${
            toast.type === 'success' ? 'bg-green-600' : 'bg-red-600'
          }`}
        >
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default PendingCustomers;
