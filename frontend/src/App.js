// frontend/src/App.js
import { Routes, Route, useNavigate } from 'react-router-dom';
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
import Chats from './pages/Chats';           // ← تمت الإضافة
import ProfileEdit from './pages/ProfileEdit'; // ← تمت الإضافة

import { useState, useEffect } from 'react';

// استيراد Capacitor Preferences و Platform
import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';
// استيراد plugin التحديث
import { AppUpdate } from '@capawesome/capacitor-app-update';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [userId, setUserId] = useState(null);

  const navigate = useNavigate();

  // دالة محسنة للتحقق من حالة التوثيق
  const checkAuth = async () => {
    let token = null;
    let role = null;
    let currentUserId = null;

    if (Capacitor.isNativePlatform()) {
      try {
        const tokenRes = await Preferences.get({ key: 'token' });
        token = tokenRes.value;
        if (token) {
          const roleRes = await Preferences.get({ key: 'role' });
          role = roleRes.value || null;

          const userIdRes = await Preferences.get({ key: 'userId' });
          currentUserId = userIdRes.value || null;

          localStorage.setItem('token', token);
          localStorage.setItem('role', role || '');
          localStorage.setItem('userId', currentUserId || '');

          console.log('✅ Auth restored from Preferences:', {
            token: token ? 'exists' : 'null',
            role,
          });
        }
      } catch (e) {
        console.warn('Preferences read error:', e);
      }
    }

    if (!token) {
      token = localStorage.getItem('token');
      role = localStorage.getItem('role');
      currentUserId = localStorage.getItem('userId');

      console.log('🔄 Auth fallback to localStorage:', {
        token: token ? 'exists' : 'null',
        role,
      });
    }

    const hasToken = !!token;
    setIsAuthenticated(hasToken);
    setUserRole(role);
    setUserId(currentUserId);

    return hasToken;
  };

  // تحسين useEffect للتوثيق مع retry mechanism
  useEffect(() => {
    // فحص فوري
    checkAuth();

    // Retry بعد 1 ثانية (مهم لـ Capacitor بعد إعادة التشغيل)
    const retryTimer = setTimeout(async () => {
      console.log('🔄 Auth retry after app restart...');
      await checkAuth();
    }, 1000);

    // استمع للتغييرات في التوثيق (login/logout)
    const handleAuthChange = async () => {
      console.log('🔄 Auth change detected, rechecking...');
      await checkAuth();
    };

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
        if (
          info.updateAvailability === 'UPDATE_AVAILABLE' &&
          info.immediateUpdateAllowed
        ) {
          await AppUpdate.performImmediateUpdate();
        } else if (info.updateAvailability === 'UPDATE_AVAILABLE') {
          await AppUpdate.startFlexibleUpdate();
        }
      } catch (error) {
        console.log('فشل فحص التحديث:', error);
      }
    };
    checkAndPerformUpdate();
  }, []);

  return (
    <>
      {/* Navbar تظهر إذا كان فيه توكن (سواء في الـ state أو localStorage مباشرة) */}
      {(isAuthenticated || localStorage.getItem('token')) && <Navbar />}

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />

        {/* الصفحات الرئيسية */}
        <Route path="/vendor" element={<VendorDashboard />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/orders" element={<Orders />} />

        {/* صفحات الإدارة */}
        <Route path="/create-vendor" element={<CreateVendor />} />
        <Route path="/create-customer" element={<CreateCustomer />} />
        <Route path="/block-customer" element={<BlockCustomer />} />
        <Route path="/admin/pending-customers" element={<PendingCustomers />} />

        {/* صفحات المنتجات والموردين */}
        <Route path="/vendors" element={<Vendors />} />
        <Route path="/vendors/:vendorId/products" element={<VendorProducts />} />

        {/* الصفحات الناقصة - تمت إضافتها */}
        <Route path="/chats" element={<Chats />} />
        <Route path="/profile/edit" element={<ProfileEdit />} />
      </Routes>
    </>
  );
}

export default App;
