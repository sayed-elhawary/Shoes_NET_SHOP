// frontend/src/App.js
import { Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import VendorDashboard from './pages/VendorDashboard';
import AdminDashboard from './pages/AdminDashboard';
import Orders from './pages/Orders';
import CreateVendor from './pages/CreateVendor';
import CreateCustomer from './pages/CreateCustomer';
import BlockCustomer from './pages/BlockCustomer';
import Login from './pages/Login';
import VendorProducts from './pages/VendorProducts';
import Vendors from './pages/Vendors';
import Navbar from './components/Navbar';
import PendingCustomers from './pages/PendingCustomers';
import { useState, useEffect } from 'react';
// استيراد Capacitor Preferences و Platform
import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';
// استيراد plugin التحديث
import { AppUpdate } from '@capawesome/capacitor-app-update';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState(null);

  // دالة محسنة للتحقق من حالة التوثيق (Preferences أولاً → localStorage ثانياً + retry)
  const checkAuth = async () => {
    let token = null;
    let role = null;

    // على الموبايل: جرب Preferences أولاً (الأساسي والأقوى في Capacitor)
    if (Capacitor.isNativePlatform()) {
      try {
        const tokenRes = await Preferences.get({ key: 'token' });
        token = tokenRes.value;

        if (token) {
          const roleRes = await Preferences.get({ key: 'role' });
          role = roleRes.value || null;
          
          // جلب userId كمان
          const userIdRes = await Preferences.get({ key: 'userId' });
          
          // مزامنة فورية مع localStorage عشان كل الكود يشتغل مع بعضه
          localStorage.setItem('token', token);
          localStorage.setItem('role', role || '');
          localStorage.setItem('userId', userIdRes.value || '');
          
          console.log('✅ Auth restored from Preferences:', { token: token ? 'exists' : 'null', role });
        }
      } catch (e) {
        console.warn('Preferences read error:', e);
      }
    }

    // لو مفيش token في Preferences، جرب localStorage (احتياطي أو ويب)
    if (!token) {
      token = localStorage.getItem('token');
      role = localStorage.getItem('role');
      console.log('🔄 Auth fallback to localStorage:', { token: token ? 'exists' : 'null', role });
    }

    // تحديث الحالة النهائية
    const hasToken = !!token;
    setIsAuthenticated(hasToken);
    setUserRole(role);
    
    return hasToken;
  };

  // تحسين useEffect للتوثيق مع retry mechanism
  useEffect(() => {
    // فحص فوري
    checkAuth();

    // Retry بعد 1 ثانية (مهم لـ Capacitor بعد restart app)
    const retryTimer = setTimeout(async () => {
      console.log('🔄 Auth retry after app restart...');
      await checkAuth();
    }, 1000);

    // استمع للتغييرات في التوثيق (لوجين/لوج أوت)
    const handleAuthChange = async () => {
      console.log('🔄 Auth change detected, rechecking...');
      await checkAuth();
    };

    // استمع لأحداث متعددة
    window.addEventListener('storage', handleAuthChange);
    window.addEventListener('authChange', handleAuthChange);
    window.addEventListener('focus', checkAuth); // مهم لما ترجع للتطبيق

    return () => {
      clearTimeout(retryTimer);
      window.removeEventListener('storage', handleAuthChange);
      window.removeEventListener('authChange', handleAuthChange);
      window.removeEventListener('focus', checkAuth);
    };
  }, []);

  // فحص وفرض التحديث على Android فقط
  useEffect(() => {
    const checkAndPerformUpdate = async () => {
      if (Capacitor.getPlatform() !== 'android') return;
      try {
        const info = await AppUpdate.getAppUpdateInfo();
        // تحديث فوري (Immediate) - يمنع استخدام التطبيق لحد ما يتحدث
        if (
          info.updateAvailability === 'UPDATE_AVAILABLE' &&
          info.immediateUpdateAllowed
        ) {
          await AppUpdate.performImmediateUpdate();
        }
        // تحديث مرن (Flexible) - يحمل في الخلفية
        else if (info.updateAvailability === 'UPDATE_AVAILABLE') {
          await AppUpdate.startFlexibleUpdate();
          // يمكنك إضافة completeFlexibleUpdate بعد تحميل كامل إذا أردت
        }
      } catch (error) {
        console.log('فشل فحص التحديث:', error);
      }
    };
    checkAndPerformUpdate();
  }, []);

  return (
    <>
      {/* شرط محسن: Navbar تظهر لو فيه token في أي مكان + state */}
      {(isAuthenticated || localStorage.getItem('token')) && <Navbar />}
      
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/vendor" element={<VendorDashboard />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/create-vendor" element={<CreateVendor />} />
        <Route path="/create-customer" element={<CreateCustomer />} />
        <Route path="/block-customer" element={<BlockCustomer />} />
        <Route path="/vendors" element={<Vendors />} />
        <Route path="/vendors/:vendorId/products" element={<VendorProducts />} />
        {/* صفحة طلبات التسجيل المعلقة - للأدمن فقط */}
        <Route path="/admin/pending-customers" element={<PendingCustomers />} />
      </Routes>
    </>
  );
}

export default App;
