// frontend/src/pages/VendorDashboard.js (النسخة المعدلة الكاملة - مع إضافة صوت التنبيه للإشعارات والرسائل الجديدة)
import { useState, useEffect, useRef } from 'react';
import { X, Upload, Image as ImageIcon, Video, FileVideo, Bell, MessageSquare } from 'lucide-react';
import { Link } from 'react-router-dom';
const VendorDashboard = () => {
  const [products, setProducts] = useState([]);
  const [searchQuery, setSearchQuery] = useState(''); // حالة جديدة للبحث
  const [form, setForm] = useState({
    name: '',
    type: '',
    pairPrice: '', // تغيير: سعر الجوز بدلاً من سعر الكرتونة
    quantityPerCarton: '',
    manufacturer: '',
    description: ''
  });
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [previewFiles, setPreviewFiles] = useState([]);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState('');
  const [editingProduct, setEditingProduct] = useState(null);
  const fileInputRef = useRef(null);
  // ────────────────────────────────────────────────
  // حالات الإشعارات والرسائل الجديدة + الصوت
  // ────────────────────────────────────────────────
  const [orders, setOrders] = useState([]);
  const [showNotificationButton, setShowNotificationButton] = useState(false); // طلبات جديدة
  const [showMessagesButton, setShowMessagesButton] = useState(false); // رسائل جديدة
  const [showChatList, setShowChatList] = useState(false);
  const [selectedOrderForMessages, setSelectedOrderForMessages] = useState(null);
  const [isChatManuallyOpened, setIsChatManuallyOpened] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [newImage, setNewImage] = useState(null);
  const [newImagePreview, setNewImagePreview] = useState(null);
  const [showNewMessageBanner, setShowNewMessageBanner] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const chatContainerRef = useRef(null);
  const messageInputRef = useRef(null);
  const isFirstOpenRef = useRef(true);
  const pollingIntervalRef = useRef(null);
  // صوت التنبيه (نفس الصوت المستخدم في Home.js)
  const notificationSoundRef = useRef(null);
  const previousUnreadRef = useRef({ orders: 0, messages: 0 });
  useEffect(() => {
    notificationSoundRef.current = new Audio('/messenger.mp3');
    notificationSoundRef.current.preload = 'auto';
  }, []);
  const playNotificationSound = () => {
    if (notificationSoundRef.current) {
      notificationSoundRef.current.currentTime = 0;
      notificationSoundRef.current.play().catch(e => {
        console.log('تم منع تشغيل الصوت (يتطلب تفاعل المستخدم)', e);
      });
    }
  };
  // جلب المنتجات
  const fetchProducts = () => {
    const token = localStorage.getItem('token');
    const userId = localStorage.getItem('userId');
    if (!token || !userId) {
      showToast('يرجى تسجيل الدخول', 'error');
      return;
    }
    setLoading(true);
    fetch(`${process.env.REACT_APP_API_URL}/api/products/my-products`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        const filtered = data.filter(p => {
          if (p.vendor) {
            return typeof p.vendor === 'object' ? p.vendor._id === userId : p.vendor === userId;
          }
          return false;
        });
        const sorted = filtered.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        setProducts(sorted);
      })
      .catch(err => {
        console.error('خطأ في جلب المنتجات:', err);
        showToast('فشل جلب المنتجات', 'error');
      })
      .finally(() => setLoading(false));
  };
  // جلب الطلبات غير المقروءة + تشغيل الصوت عند زيادة عدد
  const fetchUnreadOrders = () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    fetch(`${process.env.REACT_APP_API_URL}/api/orders?unreadOnly=true`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        const newOrders = data.orders || [];
        setOrders(newOrders);
        // عدد الطلبات الجديدة (أول رسالة نظامية غير مقروءة)
        const newOrdersCount = newOrders.filter(o => {
          const msgs = o.messages || [];
          return msgs.length > 0 &&
                 msgs[0].from === 'customer' &&
                 !msgs[0].isRead &&
                 msgs[0].text === 'تم إنشاء طلب جديد.';
        }).length;
        // عدد الرسائل الجديدة (غير الرسالة النظامية)
        const newMessagesCount = newOrders.reduce((acc, o) => {
          const msgs = o.messages || [];
          return acc + msgs.filter(m => !m.isRead && !(m.from === 'customer' && m.text === 'تم إنشاء طلب جديد.')).length;
        }, 0);
        // تشغيل الصوت إذا زاد أي من العددين
        const prev = previousUnreadRef.current;
        if (newOrdersCount > prev.orders || newMessagesCount > prev.messages) {
          playNotificationSound();
        }
        // حفظ القيم الحالية للمقارنة في المرة القادمة
        previousUnreadRef.current = { orders: newOrdersCount, messages: newMessagesCount };
        setShowNotificationButton(newOrdersCount > 0);
        setShowMessagesButton(newMessagesCount > 0);
      })
      .catch(err => console.error('Error fetching unread orders:', err));
  };
  useEffect(() => {
    fetchProducts();
    fetchUnreadOrders();
    // بولينج كل 5 ثواني لتحديث الإشعارات والرسائل + الصوت
    pollingIntervalRef.current = setInterval(() => {
      fetchUnreadOrders();
    }, 5000);
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, []);
  // ────────────────────────────────────────────────
  // باقي الدوال بدون تغيير
  // ────────────────────────────────────────────────
  const handleAddProduct = async () => {
    if (!form.name || !form.type || !form.pairPrice || !form.quantityPerCarton || !form.manufacturer) {
      showToast('يرجى ملء جميع الحقول المطلوبة', 'error');
      return;
    }
    if (selectedFiles.length === 0) {
      showToast('يجب رفع صورة واحدة على الأقل', 'error');
      return;
    }
    const hasImage = selectedFiles.some(f => f.type.startsWith('image/'));
    const hasVideo = selectedFiles.some(f => f.type.startsWith('video/'));
    if (hasVideo && !hasImage) {
      showToast('يجب رفع صورة واحدة على الأقل عند رفع فيديو', 'error');
      return;
    }
    const formData = new FormData();
    const calculatedPrice = Number(form.pairPrice) * Number(form.quantityPerCarton); // حساب سعر الكرتونة
    formData.append('name', form.name);
    formData.append('type', form.type);
    formData.append('price', calculatedPrice); // إرسال السعر المحسوب (سعر الكرتونة)
    formData.append('quantityPerCarton', form.quantityPerCarton);
    formData.append('manufacturer', form.manufacturer);
    formData.append('description', form.description);
    selectedFiles.forEach(file => formData.append('files', file));
    const token = localStorage.getItem('token');
    setLoading(true);
    setUploadProgress(0);
    setUploadStatus('جاري رفع الملفات...');
    const totalSize = selectedFiles.reduce((acc, f) => acc + f.size, 0);
    let simulatedUploaded = 0;
    const progressInterval = setInterval(() => {
      simulatedUploaded += totalSize * 0.018;
      const percent = Math.min(94, Math.round((simulatedUploaded * 100) / totalSize));
      setUploadProgress(percent);
      if (percent < 70) {
        setUploadStatus('جاري رفع الملفات...');
      } else {
        setUploadStatus('جاري المعالجة في السيرفر...');
      }
    }, 1000);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30 * 60 * 1000);
      const response = await fetch(`${process.env.REACT_APP_API_URL}/api/products`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: formData,
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      clearInterval(progressInterval);
      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'فشل الرفع' }));
        throw new Error(error.message || 'فشل رفع المنتج');
      }
      await response.json();
      setUploadProgress(100);
      setUploadStatus('تم الرفع بنجاح!');
      showToast('تم إضافة المنتج بنجاح!', 'success');
      setTimeout(() => {
        resetForm();
        fetchProducts();
        setUploadProgress(0);
        setUploadStatus('');
      }, 2000);
    } catch (err) {
      clearInterval(progressInterval);
      console.error('Upload error:', err);
      showToast(err.message || 'فشل الرفع، حاول مرة أخرى', 'error');
      setUploadProgress(0);
      setUploadStatus('');
    } finally {
      setLoading(false);
    }
  };
  const resetForm = () => {
    setForm({ name: '', type: '', pairPrice: '', quantityPerCarton: '', manufacturer: '', description: '' });
    setSelectedFiles([]);
    setPreviewFiles([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };
  const handleFileChange = (e) => {
    const files = Array.from(e.target.files);
    const maxSize = 500 * 1024 * 1024; // 500 MB
    const validFiles = files.filter(f => {
      if (f.size > maxSize) {
        showToast(`الملف ${f.name} كبير جدًا! الحد الأقصى 500 ميجابايت`, 'error');
        return false;
      }
      return true;
    });
    if (validFiles.length + selectedFiles.length > 10) {
      showToast('حد أقصى 10 ملفات فقط', 'error');
      return;
    }
    setSelectedFiles(prev => [...prev, ...validFiles]);
    const previews = validFiles.map(file => ({
      url: URL.createObjectURL(file),
      name: file.name,
      type: file.type.startsWith('image/') ? 'image' : 'video'
    }));
    setPreviewFiles(prev => [...prev, ...previews]);
  };
  const removeFile = (index) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    setPreviewFiles(prev => prev.filter((_, i) => i !== index));
  };
  const handleDelete = async (id) => {
    if (!window.confirm('هل تريد حذف هذا المنتج؟')) return;
    const token = localStorage.getItem('token');
    setLoading(true);
    try {
      await fetch(`${process.env.REACT_APP_API_URL}/api/products/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      showToast('تم حذف المنتج بنجاح', 'success');
      fetchProducts();
    } catch (err) {
      showToast('خطأ في الحذف', 'error');
    } finally {
      setLoading(false);
    }
  };
  const handleUpdateProduct = async () => {
    if (!editingProduct.name || !editingProduct.type || !editingProduct.pairPrice || !editingProduct.quantityPerCarton || !editingProduct.manufacturer) {
      showToast('يرجى ملء جميع الحقول المطلوبة', 'error');
      return;
    }
    const token = localStorage.getItem('token');
    const calculatedPrice = Number(editingProduct.pairPrice) * Number(editingProduct.quantityPerCarton); // حساب سعر الكرتونة
    setLoading(true);
    try {
      const response = await fetch(`${process.env.REACT_APP_API_URL}/api/products/${editingProduct._id}/text-update`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: editingProduct.name,
          type: editingProduct.type,
          price: calculatedPrice, // إرسال السعر المحسوب
          quantityPerCarton: editingProduct.quantityPerCarton,
          manufacturer: editingProduct.manufacturer,
          description: editingProduct.description || ''
        })
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'فشل التحديث');
      }
      await response.json();
      showToast('تم تحديث المنتج بنجاح', 'success');
      setEditingProduct(null);
      fetchProducts();
    } catch (err) {
      showToast(err.message || 'فشل التحديث', 'error');
    } finally {
      setLoading(false);
    }
  };
  const openMedia = (media, type) => setSelectedMedia({ url: `${process.env.REACT_APP_API_URL}/Uploads/${media}`, type });
  const closeMedia = () => setSelectedMedia(null);
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: '' }), 4000);
  };
  // ────────────────────────────────────────────────
  // دوال الشات (مثل Home.js)
  // ────────────────────────────────────────────────
  const openChatList = () => setShowChatList(true);
  const openMessages = (order) => {
    if (order.isGrouped) {
      showToast('الشات للطلبات الفردية فقط', 'error');
      return;
    }
    setSelectedOrderForMessages(order);
    setShowChatList(false);
    setIsChatManuallyOpened(true);
    setShowNewMessageBanner(false);
    isFirstOpenRef.current = true;
    setTimeout(() => messageInputRef.current?.focus(), 300);
  };
  const closeMessages = () => {
    setSelectedOrderForMessages(null);
    setNewMessage('');
    setNewImage(null);
    setNewImagePreview(null);
    setIsChatManuallyOpened(false);
    setShowNewMessageBanner(false);
    setShowEmojiPicker(false);
  };
  const handleSendMessage = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    if (!token || (!newMessage.trim() && !newImage)) return;
    const formData = new FormData();
    if (newMessage.trim()) formData.append('text', newMessage.trim());
    if (newImage) formData.append('image', newImage);
    try {
      await fetch(
        `${process.env.REACT_APP_API_URL}/api/orders/${selectedOrderForMessages._id}/message`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData
        }
      );
      setNewMessage('');
      setNewImage(null);
      setNewImagePreview(null);
      setShowEmojiPicker(false);
    } catch (err) {
      showToast('فشل إرسال الرسالة', 'error');
    }
  };
  // ────────────────────────────────────────────────
  // تصفية المنتجات بناءً على الاسم أو السعر (البحث المحلي)
  // ────────────────────────────────────────────────
  const filteredProducts = products.filter(product => {
    const pairPrice = (product.price / product.quantityPerCarton).toFixed(2);
    const cartonPrice = product.price.toString();
    const searchLower = searchQuery.toLowerCase();
    return (
      product.name.toLowerCase().includes(searchLower) ||
      pairPrice.includes(searchLower) ||
      cartonPrice.includes(searchLower)
    );
  });
  return (
    <div className="min-h-screen bg-[#18191a] text-white p-4 relative overflow-hidden">
      <div className="absolute inset-0 opacity-10">
        <div className="absolute top-0 left-0 w-96 h-96 bg-red-900 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-red-800 rounded-full blur-3xl" />
      </div>
      <div className="relative z-10 w-full max-w-7xl mx-auto">
        {/* شريط الإشعارات والرسائل في الأعلى */}
        <div className="flex justify-end items-center gap-4 mb-8">
          {/* أيقونة الإشعارات (الطلبات الجديدة) */}
          {showNotificationButton && (
            <button
              onClick={openChatList}
              className="relative p-3 bg-red-700 rounded-full hover:bg-red-600 transition shadow-lg"
              title="طلبات جديدة"
            >
              <Bell className="w-7 h-7 text-white" />
              <span className="absolute -top-1 -right-1 bg-red-600 text-white text-xs font-bold rounded-full w-6 h-6 flex items-center justify-center">
                {orders.filter(o => {
                  const msgs = o.messages || [];
                  return msgs.length > 0 && msgs[0].from === 'customer' && !msgs[0].isRead && msgs[0].text === 'تم إنشاء طلب جديد.';
                }).length}
              </span>
            </button>
          )}
          {/* أيقونة الرسائل */}
          {showMessagesButton && (
            <button
              onClick={openChatList}
              className="relative p-3 bg-red-600 rounded-full hover:bg-red-500 transition shadow-lg"
              title="رسائل جديدة"
            >
              <MessageSquare className="w-7 h-7 text-white" />
              <span className="absolute -top-1 -right-1 bg-red-600 text-white text-xs font-bold rounded-full w-6 h-6 flex items-center justify-center">
                {orders.reduce((acc, o) => {
                  const msgs = o.messages || [];
                  return acc + msgs.filter(m => !m.isRead && !(m.from === 'customer' && m.text === 'تم إنشاء طلب جديد.')).length;
                }, 0)}
              </span>
            </button>
          )}
        </div>
        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
            لوحة تحكم التاجر
          </h1>
          <p className="text-red-300 mt-2 text-lg">إدارة منتجاتك بسهولة وسرعة فائقة</p>
        </div>
        {/* Toast */}
        {toast.show && (
          <div className={`fixed top-6 right-6 px-6 py-4 rounded-full shadow-2xl flex items-center gap-3 z-50 ${toast.type === 'success' ? 'bg-green-600' : 'bg-red-600'} text-white animate-pulse`}>
            <span className="font-bold">{toast.message}</span>
          </div>
        )}
        {/* نموذج إضافة منتج */}
        <div className="bg-[#242526]/80 backdrop-blur-xl p-6 md:p-8 rounded-2xl shadow-2xl border border-gray-700/50 mb-10">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { key: 'name', placeholder: 'اسم المنتج', type: 'text' },
              { key: 'pairPrice', placeholder: 'سعر الجوز', type: 'number' }, // تغيير: سعر الجوز
              { key: 'quantityPerCarton', placeholder: 'عدد الأجواز في الكرتونة', type: 'number' }, // تغيير: عدد الأجواز
              { key: 'manufacturer', placeholder: 'المصنع', type: 'text' },
              { key: 'description', placeholder: 'الوصف (اختياري)', type: 'text' },
            ].map(field => (
              <input
                key={field.key}
                type={field.type}
                placeholder={field.placeholder}
                value={form[field.key]}
                onChange={e => setForm({ ...form, [field.key]: e.target.value })}
                className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white placeholder-gray-400 text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30 transition"
              />
            ))}
            <select
              value={form.type}
              onChange={e => setForm({ ...form, type: e.target.value })}
              className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30 transition"
            >
              <option value="" disabled>اختر النوع</option>
              <option value="رجالي">رجالي</option>
              <option value="حريمي">حريمي</option>
              <option value="أطفال">أطفال</option>
            </select>
          </div>
          <div className="mt-6">
            <label className="block text-sm font-medium text-gray-300 mb-3">
              <Upload className="inline w-5 h-5 ml-2" />
              رفع صور وفيديوهات (حد أقصى 10 ملفات - صورة واحدة على الأقل)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,video/*"
              onChange={handleFileChange}
              className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white text-sm file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-red-600 file:text-white hover:file:bg-red-700 transition"
            />
          </div>
          {previewFiles.length > 0 && (
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {previewFiles.map((file, index) => (
                <div key={index} className="relative group">
                  {file.type === 'image' ? (
                    <img src={file.url} alt="" className="w-full h-32 object-cover rounded-lg border border-red-500" />
                  ) : (
                    <video src={file.url} className="w-full h-32 object-cover rounded-lg border border-red-500" />
                  )}
                  <button
                    onClick={() => removeFile(index)}
                    className="absolute top-2 right-2 bg-red-600 p-1 rounded-full opacity-0 group-hover:opacity-100 transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-2 left-2 bg-black/70 px-2 py-1 rounded text-xs">
                    {file.type === 'image' ? <ImageIcon className="w-4 h-4 inline" /> : <FileVideo className="w-4 h-4 inline" />}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-3 mt-6">
            <button
              onClick={handleAddProduct}
              disabled={loading}
              className="flex-1 py-3 rounded-xl text-white font-bold bg-gradient-to-r from-green-600 to-green-700 shadow-lg disabled:opacity-70 transition relative overflow-hidden"
            >
              {loading ? 'جاري الرفع...' : 'إضافة منتج'}
            </button>
            <button onClick={resetForm} className="flex-1 py-3 rounded-xl text-white font-bold bg-gradient-to-r from-gray-600 to-gray-700 shadow-lg transition">
              مسح النموذج
            </button>
          </div>
          {uploadProgress > 0 && (
            <div className="mt-6 bg-[#242526] rounded-2xl p-6 shadow-2xl border border-red-500/50">
              <div className="flex justify-between items-center mb-3">
                <p className="text-lg font-bold text-red-400">{uploadStatus}</p>
                <p className="text-2xl font-bold">{uploadProgress}%</p>
              </div>
              <div className="w-full bg-gray-800 rounded-full h-6 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-red-600 to-red-400 transition-all duration-500 ease-out flex items-center justify-end pr-4"
                  style={{ width: `${uploadProgress}%` }}
                >
                  {uploadProgress === 100 && <span className="text-white text-sm font-bold">تم!</span>}
                </div>
              </div>
            </div>
          )}
        </div>
        {/* حقل البحث */}
        <div className="mb-6">
          <input
            type="text"
            placeholder="ابحث عن منتج بالاسم أو السعر (سعر الجوز أو الكرتونة)"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white placeholder-gray-400 text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30 transition"
          />
        </div>
        {/* قائمة المنتجات */}
        {loading && uploadProgress === 0 ? (
          <div className="flex justify-center py-20">
            <div className="w-16 h-16 border-4 border-red-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : filteredProducts.length === 0 ? (
          <p className="text-center text-slate-400 text-xl py-10">
            لا توجد منتجات بعد. ابدأ بإضافة منتج!
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredProducts.map((product) => (
              <div key={product._id} className="bg-[#242526]/80 backdrop-blur-xl rounded-2xl shadow-xl border border-gray-700/50 overflow-hidden">
                <div className="p-4">
                  {product.images?.[0] ? (
                    <img
                      src={`${process.env.REACT_APP_API_URL}/Uploads/${product.images[0]}`}
                      alt={product.name}
                      className="w-full h-48 object-cover rounded-xl cursor-pointer transition"
                      onClick={() => openMedia(product.images[0], 'image')}
                      onError={e => { e.target.onerror = null; e.target.src = `${process.env.REACT_APP_API_URL}/Uploads/placeholder-image.jpg`; }}
                    />
                  ) : (
                    <img src={`${process.env.REACT_APP_API_URL}/Uploads/placeholder-image.jpg`} alt="بديل" className="w-full h-48 object-cover rounded-xl" />
                  )}
                </div>
                <div className="p-5 space-y-2 text-right border-t border-gray-700">
                  <h3 className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">{product.name}</h3>
                  <p className="text-sm text-gray-300">الحالة: <span className={product.approved ? 'text-green-400' : 'text-yellow-400'}>{product.approved ? 'موافق' : 'في الانتظار'}</span></p>
                  <p className="text-sm text-gray-300">سعر الكرتونة: {product.price} جنيه</p>
                  <p className="text-sm text-gray-300">سعر الجوز: {(product.price / product.quantityPerCarton).toFixed(2)} جنيه</p>
                  <p className="text-sm text-gray-300">عدد الأجواز: {product.quantityPerCarton}</p>
                  <p className="text-sm text-gray-300">المصنع: {product.manufacturer}</p>
                  <p className="text-sm text-gray-300 line-clamp-2">الوصف: {product.description || 'لا يوجد'}</p>
                  <div className="flex flex-wrap gap-2 mt-3 justify-end">
                    {product.images?.map((img, i) => (
                      <img
                        key={i}
                        src={`${process.env.REACT_APP_API_URL}/Uploads/${img}`}
                        alt=""
                        className="w-12 h-12 object-cover rounded-lg cursor-pointer ring-2 ring-red-500 ring-offset-2 ring-offset-[#242526]"
                        onClick={() => openMedia(img, 'image')}
                        onError={e => { e.target.onerror = null; e.target.src = `${process.env.REACT_APP_API_URL}/Uploads/placeholder-image.jpg`; }}
                      />
                    ))}
                    {product.videos?.map((vid, i) => (
                      <video
                        key={i}
                        src={`${process.env.REACT_APP_API_URL}/Uploads/${vid}`}
                        className="w-12 h-12 object-cover rounded-lg cursor-pointer ring-2 ring-red-500 ring-offset-2 ring-offset-[#242526]"
                        onClick={() => openMedia(vid, 'video')}
                      />
                    ))}
                  </div>
                  <div className="flex gap-2 mt-4">
                    <button
                      onClick={() => setEditingProduct({
                        ...product,
                        pairPrice: (product.price / product.quantityPerCarton).toFixed(2) // حساب سعر الجوز للتعديل
                      })}
                      className="flex-1 py-2 rounded-xl text-white font-medium bg-gradient-to-r from-blue-600 to-blue-700 shadow-lg transition"
                    >
                      تحديث
                    </button>
                    <button
                      onClick={() => handleDelete(product._id)}
                      className="flex-1 py-2 rounded-xl text-white font-medium bg-gradient-to-r from-red-600 to-red-700 shadow-lg transition"
                    >
                      حذف
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {/* مودال عرض الوسائط */}
      {selectedMedia && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4" onClick={closeMedia}>
          <div className="relative max-w-4xl max-h-screen" onClick={e => e.stopPropagation()}>
            {selectedMedia.type === 'image' ? (
              <img src={selectedMedia.url} alt="" className="max-w-full max-h-screen rounded-2xl shadow-2xl" />
            ) : (
              <video src={selectedMedia.url} controls autoPlay className="max-w-full max-h-screen rounded-2xl shadow-2xl" />
            )}
            <button onClick={closeMedia} className="absolute top-4 right-4 bg-red-600 text-white w-10 h-10 rounded-full flex items-center justify-center text-xl shadow-lg hover:bg-red-700 transition">X</button>
          </div>
        </div>
      )}
      {/* مودال التحديث */}
      {editingProduct && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4" onClick={() => setEditingProduct(null)}>
          <div
            className="bg-[#242526]/95 backdrop-blur-xl p-6 md:p-8 rounded-2xl shadow-2xl border border-gray-700/50 max-w-2xl w-full"
            onClick={e => e.stopPropagation()}
          >
            <h2 className="text-2xl font-bold text-red-400 mb-6 text-center">تحديث المنتج</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { key: 'name', placeholder: 'اسم المنتج' },
                { key: 'pairPrice', placeholder: 'سعر الجوز', type: 'number' }, // تغيير: سعر الجوز
                { key: 'quantityPerCarton', placeholder: 'عدد الأجواز في الكرتونة', type: 'number' }, // تغيير: عدد الأجواز
                { key: 'manufacturer', placeholder: 'المصنع' },
                { key: 'description', placeholder: 'الوصف (اختياري)' },
              ].map(field => (
                <input
                  key={field.key}
                  type={field.type || 'text'}
                  placeholder={field.placeholder}
                  value={editingProduct[field.key] || ''}
                  onChange={e => setEditingProduct({ ...editingProduct, [field.key]: e.target.value })}
                  className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white placeholder-gray-400 text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30 transition"
                />
              ))}
              <select
                value={editingProduct.type || ''}
                onChange={e => setEditingProduct({ ...editingProduct, type: e.target.value })}
                className="w-full p-4 bg-[#3a3b3c]/60 border border-gray-600 rounded-xl text-white text-sm focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/30 transition"
              >
                <option value="" disabled>اختر النوع</option>
                <option value="رجالي">رجالي</option>
                <option value="حريمي">حريمي</option>
                <option value="أطفال">أطفال</option>
              </select>
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={handleUpdateProduct}
                disabled={loading}
                className="flex-1 py-3 rounded-xl text-white font-bold bg-gradient-to-r from-blue-600 to-blue-700 shadow-lg disabled:opacity-70 transition"
              >
                {loading ? 'جاري التحديث...' : 'تحديث المنتج'}
              </button>
              <button
                onClick={() => setEditingProduct(null)}
                className="flex-1 py-3 rounded-xl text-white font-bold bg-gradient-to-r from-gray-600 to-gray-700 shadow-lg transition"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Chat List Modal */}
      {showChatList && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" onClick={() => setShowChatList(false)}>
          <div className="bg-slate-900 p-8 rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h2 className="text-2xl font-bold text-red-500 mb-6 text-right">الطلبات والرسائل</h2>
            {orders.length === 0 ? (
              <p className="text-center text-slate-400">لا توجد طلبات حاليًا</p>
            ) : (
              <div className="space-y-4">
                {orders.map(order => (
                  !order.isGrouped && (
                    <button
                      key={order._id}
                      onClick={() => {
                        setShowChatList(false);
                        openMessages(order);
                      }}
                      className="w-full flex items-center gap-4 p-4 bg-slate-800 rounded-xl hover:bg-slate-700 transition"
                    >
                      <div className="w-12 h-12 bg-gray-500 rounded-full flex-shrink-0"></div>
                      <div className="flex-1 text-right">
                        <p className="font-semibold text-white">طلب #{order.orderNumber}</p>
                        <p className="text-sm text-slate-400">التاجر: {order.vendorName || 'غير معروف'}</p>
                      </div>
                      {order.unreadCount > 0 && (
                        <span className="bg-red-600 text-white text-xs font-bold rounded-full px-3 py-1">
                          {order.unreadCount}
                        </span>
                      )}
                    </button>
                  )
                ))}
              </div>
            )}
            <button
              onClick={() => setShowChatList(false)}
              className="w-full mt-6 py-3 bg-gray-700 text-white font-bold rounded-xl hover:bg-gray-600"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
      {/* الشات الكامل */}
      {isChatManuallyOpened && selectedOrderForMessages && !selectedOrderForMessages.isGrouped && (
        <div className="fixed inset-0 z-[9999] flex flex-col bg-[#e5ddd5]">
          <div className="bg-[#075e54] px-3 py-3 flex items-center gap-3 shadow-lg">
            <button onClick={closeMessages} className="text-white p-2">
              <X className="w-6 h-6" />
            </button>
            <div className="w-10 h-10 bg-gray-500 rounded-full"></div>
            <div className="flex-1 text-right">
              <h3 className="font-semibold text-white text-base truncate">طلب #{selectedOrderForMessages.orderNumber}</h3>
              <p className="text-xs text-gray-200 truncate">التاجر: {selectedOrderForMessages.vendorName || 'غير معروف'}</p>
            </div>
          </div>
          <div ref={chatContainerRef} className="flex-1 overflow-y-auto bg-[#e5ddd5] px-2 py-6">
            <div className="max-w-4xl mx-auto space-y-3">
              {selectedOrderForMessages.messages?.map((msg, index) => {
                const isMyMessage = msg.from === 'vendor';
                return (
                  <div key={msg._id || index} className={`flex ${isMyMessage ? 'justify-end' : 'justify-start'}`}>
                    <div className={`relative max-w-[85%] px-4 py-2 rounded-lg text-sm ${isMyMessage ? 'bg-[#dcf8c6] text-black' : 'bg-white text-black'}`}>
                      {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                      {msg.image && (
                        <img
                          src={`${process.env.REACT_APP_API_URL}/Uploads/${msg.image}`}
                          alt="صورة"
                          className="mt-2 max-w-full rounded cursor-pointer"
                          onClick={() => openMedia(msg.image, 'image')}
                        />
                      )}
                      <div className={`flex items-center gap-1 mt-1 text-xs ${isMyMessage ? 'text-[#667781]' : 'text-gray-600'}`}>
                        <span>{new Date(msg.timestamp).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span>
                        {isMyMessage && <span className={msg.isRead ? 'text-blue-600' : 'text-gray-600'}>{msg.isRead ? '✓✓' : '✓'}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {showNewMessageBanner && (
              <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-10">
                <button
                  onClick={() => chatContainerRef.current?.scrollTo({ top: chatContainerRef.current.scrollHeight, behavior: 'smooth' })}
                  className="bg-white text-gray-800 px-4 py-2 rounded-full shadow-lg flex items-center gap-2 text-sm"
                >
                  رسالة جديدة
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                  </svg>
                </button>
              </div>
            )}
          </div>
          <div className="bg-[#f0f2f5] p-3">
            {newImagePreview && (
              <div className="mx-2 mb-2 bg-white rounded-lg p-2 flex items-center gap-3">
                <img src={newImagePreview} alt="معاينة" className="w-20 h-20 object-cover rounded" />
                <button onClick={() => { setNewImage(null); setNewImagePreview(null); }} className="text-red-600 text-3xl">×</button>
              </div>
            )}
            {showEmojiPicker && (
              <div className="absolute bottom-16 left-2 right-2 z-50 bg-white rounded-lg shadow-2xl overflow-hidden">
                {/* يمكنك إضافة Picker هنا إذا أردت */}
              </div>
            )}
            <form onSubmit={handleSendMessage} className="flex items-center gap-2 bg-white rounded-full px-3 py-2 shadow-md">
              <input
                ref={messageInputRef}
                type="text"
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                placeholder="اكتب رسالة..."
                className="flex-1 outline-none text-black text-base min-w-0"
                dir="rtl"
              />
              <label className="cursor-pointer text-gray-600 p-2">
                <input type="file" accept="image/*" onChange={(e) => setNewImage(e.target.files[0] || null)} className="hidden" />
                <Upload className="w-6 h-6" />
              </label>
              <button
                type="submit"
                className="bg-[#075e54] text-white rounded-full p-3 flex items-center justify-center shrink-0"
                disabled={!newMessage.trim() && !newImage}
              >
                <svg className="w-6 h-6 text-white -rotate-45" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
export default VendorDashboard;
