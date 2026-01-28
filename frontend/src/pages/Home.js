// frontend/src/pages/Home.js
// النسخة المعدلة كاملة - أيقونة إشعارات منفصلة + عرض سعر الجوز + زرار تحميل + فتح الصورة/الفيديو في fullscreen مع زر X
// التعديل الأخير: 
// - إيقاف التشغيل التلقائي للفيديو (إزالة autoPlay)
// - الفيديو يبدأ فقط عند الضغط عليه أو على زر Play في controls
// - الاحتفاظ بـ controls و playsInline و poster
// - بدون أسهم تنقل، بدون أيقونة play overlay، مع dots و thumbnails

import { useState, useEffect, useRef, useCallback, useLayoutEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { io } from 'socket.io-client';
import Picker from 'emoji-picker-react';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Capacitor } from '@capacitor/core';

const Home = () => {
  const [products, setProducts] = useState([]);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [filterType, setFilterType] = useState('');
  const [priceRange, setPriceRange] = useState({ min: '', max: '' });
  const [cart, setCart] = useState([]);
  const [showCartModal, setShowCartModal] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [orderForm, setOrderForm] = useState({ address: '' });
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [currentMediaIndex, setCurrentMediaIndex] = useState({});
  const [currentMediaType, setCurrentMediaType] = useState({});
  const [showAddedToCart, setShowAddedToCart] = useState(false);
  const [error, setError] = useState('');
  const [previousOrders, setPreviousOrders] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Chat states
  const [orders, setOrders] = useState([]);
  const [selectedOrderForMessages, setSelectedOrderForMessages] = useState(null);
  const [newMessage, setNewMessage] = useState('');
  const [newImage, setNewImage] = useState(null);
  const [newImagePreview, setNewImagePreview] = useState(null);
  const [isChatManuallyOpened, setIsChatManuallyOpened] = useState(false);
  const [showFloatingChatButton, setShowFloatingChatButton] = useState(false);
  const [showNotificationButton, setShowNotificationButton] = useState(false);
  const [showNewMessageBanner, setShowNewMessageBanner] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showChatList, setShowChatList] = useState(false);
  // Refs
  const socketRef = useRef(null);
  const currentOrderIdRef = useRef(null);
  const chatContainerRef = useRef(null);
  const isFirstOpenRef = useRef(true);
  const pollingIntervalRef = useRef(null);
  const previousUnreadCountRef = useRef(0);
  const notificationSoundRef = useRef(null);
  const messageInputRef = useRef(null);
  const navigate = useNavigate();

  // تحميل صوت التنبيه
  useEffect(() => {
    notificationSoundRef.current = new Audio('/messenger.mp3');
    notificationSoundRef.current.preload = 'auto';
  }, []);

  const playNotificationSound = useCallback(() => {
    if (notificationSoundRef.current) {
      notificationSoundRef.current.currentTime = 0;
      notificationSoundRef.current.play().catch(e => {
        console.log('تم منع تشغيل الصوت (يتطلب تفاعل المستخدم)', e);
      });
    }
  }, []);

  useEffect(() => {
    const totalNewOrders = orders.filter(o => {
      const msgs = o.messages || [];
      return msgs.length > 0 &&
             msgs[0].from === 'customer' &&
             !msgs[0].isRead &&
             msgs[0].text === 'تم إنشاء طلب جديد.';
    }).length;

    const totalNewMessages = orders.reduce((acc, o) => {
      const msgs = o.messages || [];
      return acc + msgs.filter(m => !m.isRead && !(m.from === 'customer' && m.text === 'تم إنشاء طلب جديد.')).length;
    }, 0);

    const totalUnread = totalNewOrders + totalNewMessages;

    if (totalUnread > previousUnreadCountRef.current && totalUnread > 0) {
      playNotificationSound();
    }
    previousUnreadCountRef.current = totalUnread;
  }, [orders, playNotificationSound]);

  useEffect(() => {
    if (newImage) {
      const reader = new FileReader();
      reader.onloadend = () => setNewImagePreview(reader.result);
      reader.readAsDataURL(newImage);
    } else {
      setNewImagePreview(null);
    }
  }, [newImage]);

  const scrollToBottom = useCallback(() => {
    if (chatContainerRef.current) {
      requestAnimationFrame(() => {
        setTimeout(() => {
          const container = chatContainerRef.current;
          if (container) {
            container.scrollTop = container.scrollHeight + 200;
            setShowNewMessageBanner(false);
          }
        }, 50);
      });
    }
  }, []);

  const isAtBottom = () => {
    if (!chatContainerRef.current) return true;
    const c = chatContainerRef.current;
    return c.scrollHeight - c.scrollTop - c.clientHeight < 150;
  };

  const handleChatScroll = () => {
    if (isAtBottom()) {
      setShowNewMessageBanner(false);
    }
  };

  useEffect(() => {
    if (!isChatManuallyOpened) {
      isFirstOpenRef.current = true;
    }
  }, [isChatManuallyOpened]);

  const fetchProducts = useCallback(() => {
    const token = localStorage.getItem('token');
    if (!token) return;
    axios.get(`${process.env.REACT_APP_API_URL}/api/products`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(res => {
      const approved = res.data.filter(p => p.approved);
      const sorted = [...approved].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      setProducts(sorted);
      setFilteredProducts(sorted);
      const indexes = {};
      const types = {};
      sorted.forEach(p => {
        indexes[p._id] = 0;
        const hasVideos = p.videos && p.videos.length > 0;
        types[p._id] = hasVideos ? 'video' : 'image';
      });
      setCurrentMediaIndex(indexes);
      setCurrentMediaType(types);
      setError('');
    }).catch(err => {
      if (err.response?.status === 401) {
        localStorage.clear();
        navigate('/login');
      }
    });
  }, [navigate]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const role = localStorage.getItem('role');
    const userId = localStorage.getItem('userId');
    if (!token || !['admin', 'vendor', 'customer'].includes(role)) {
      setError('غير مصرح: يرجى تسجيل الدخول');
      navigate('/login');
      return;
    }
    fetchProducts();
    if (role === 'customer') {
      const saved = localStorage.getItem('cart');
      if (saved) setCart(JSON.parse(saved));
    }
    if (role === 'customer' && userId) {
      axios.get(`${process.env.REACT_APP_API_URL}/orders/user/${userId}`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then(res => setPreviousOrders(res.data)).catch(() => {});
    }
  }, [navigate, fetchProducts]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      socketRef.current = io(process.env.REACT_APP_API_URL, { autoConnect: false });
      const socket = socketRef.current;
      socket.connect();
      socket.emit('authenticate', { userId: payload.id, role: payload.role });
      socket.on('connect', () => {
        console.log('Socket connected');
        fetchProducts();
        if (currentOrderIdRef.current) socket.emit('joinOrder', currentOrderIdRef.current);
      });
      socket.on('productUpdated', (updatedProduct) => {
        setProducts(prev => {
          const exists = prev.some(p => p._id === updatedProduct._id);
          const list = exists
            ? prev.map(p => p._id === updatedProduct._id ? updatedProduct : p)
            : [updatedProduct, ...prev];
          return list.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        });
        setFilteredProducts(prev => {
          let list = prev.some(p => p._id === updatedProduct._id)
            ? prev.map(p => p._id === updatedProduct._id ? updatedProduct : p)
            : [updatedProduct, ...prev];
          list = list.filter(p => p.approved);
          if (filterType) list = list.filter(p => p.type === filterType);
          if (priceRange.min || priceRange.max) {
            const min = parseFloat(priceRange.min) || 0;
            const max = parseFloat(priceRange.max) || Infinity;
            list = list.filter(p => {
              const pairPrice = p.price / p.quantityPerCarton;
              return pairPrice >= min && pairPrice <= max;
            });
          }
          return list.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        });
      });
      socket.on('productDeleted', ({ _id }) => {
        setProducts(prev => prev.filter(p => p._id !== _id));
        setFilteredProducts(prev => prev.filter(p => p._id !== _id));
      });
      return () => socket.disconnect();
    } catch (e) {
      localStorage.clear();
      navigate('/login');
    }
  }, [navigate, fetchProducts, filterType, priceRange]);

  const fetchUnreadOrders = useCallback(() => {
    const token = localStorage.getItem('token');
    if (!token) return;
    axios.get(`${process.env.REACT_APP_API_URL}/api/orders?unreadOnly=true`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(res => {
      const newOrders = res.data.orders || [];
      setOrders(newOrders);
      const newOrdersCount = newOrders.filter(o => {
        const msgs = o.messages || [];
        return msgs.length > 0 &&
               msgs[0].from === 'customer' &&
               !msgs[0].isRead &&
               msgs[0].text === 'تم إنشاء طلب جديد.';
      }).length;
      const newMessagesCount = newOrders.reduce((acc, o) => {
        const msgs = o.messages || [];
        return acc + msgs.filter(m => !m.isRead && !(m.from === 'customer' && m.text === 'تم إنشاء طلب جديد.')).length;
      }, 0);
      const userRole = getUserRole();
      if (userRole === 'vendor') {
        setShowNotificationButton(newOrdersCount > 0);
        setShowFloatingChatButton(newMessagesCount > 0);
      } else {
        setShowFloatingChatButton((newOrdersCount + newMessagesCount) > 0);
        setShowNotificationButton(false);
      }
    }).catch(err => {
      if (err.response?.status === 401) {
        localStorage.clear();
        navigate('/login');
      }
    });
  }, [navigate]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const role = localStorage.getItem('role');
    if (!token || !['customer', 'vendor'].includes(role)) return;
    fetchUnreadOrders();
    pollingIntervalRef.current = setInterval(fetchUnreadOrders, 3000);
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, [fetchUnreadOrders]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const userRole = getUserRole();
    const handleMessagesUpdated = ({ orderId, messages }) => {
      const unreadCount = messages.filter(m => !m.isRead && m.from !== userRole).length;
      setOrders(prev => prev.map(o => o._id === orderId ? { ...o, messages, unreadCount } : o));
      if (isChatManuallyOpened && selectedOrderForMessages?._id === orderId) {
        setSelectedOrderForMessages(prev => ({
          ...prev,
          messages: messages || [],
          unreadCount: 0
        }));
        if (!isAtBottom()) {
          setShowNewMessageBanner(true);
        } else {
          scrollToBottom();
        }
      }
      fetchUnreadOrders();
    };
    const handleUnreadUpdate = ({ orderId, unreadCount }) => {
      setOrders(prev => prev.map(o => o._id === orderId ? { ...o, unreadCount } : o));
      if (selectedOrderForMessages?._id === orderId) {
        setSelectedOrderForMessages(prev => ({ ...prev, unreadCount }));
      }
      fetchUnreadOrders();
    };
    socket.on('messagesUpdated', handleMessagesUpdated);
    socket.on('unreadUpdate', handleUnreadUpdate);
    return () => {
      socket.off('messagesUpdated', handleMessagesUpdated);
      socket.off('unreadUpdate', handleUnreadUpdate);
    };
  }, [isChatManuallyOpened, selectedOrderForMessages, scrollToBottom, orders, fetchUnreadOrders]);

  useEffect(() => {
    if (!isChatManuallyOpened || !selectedOrderForMessages || selectedOrderForMessages.isGrouped) {
      if (currentOrderIdRef.current && socketRef.current) {
        socketRef.current.emit('leaveOrder', currentOrderIdRef.current);
        currentOrderIdRef.current = null;
      }
      return;
    }
    const orderId = selectedOrderForMessages._id;
    currentOrderIdRef.current = orderId;
    socketRef.current.emit('joinOrder', orderId);
    const token = localStorage.getItem('token');
    axios.post(`${process.env.REACT_APP_API_URL}/api/orders/${orderId}/markRead`, {}, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(res => {
      setOrders(prev => prev.map(o => o._id === orderId ? res.data.order : o));
      setSelectedOrderForMessages({
        ...res.data.order,
        unreadCount: 0,
        messages: res.data.order.messages || []
      });
      fetchUnreadOrders();
    }).catch(() => {});
    if (isFirstOpenRef.current) {
      scrollToBottom();
      isFirstOpenRef.current = false;
    }
    return () => {
      socketRef.current.emit('leaveOrder', orderId);
      currentOrderIdRef.current = null;
    };
  }, [isChatManuallyOpened, selectedOrderForMessages, scrollToBottom, fetchUnreadOrders]);

  useLayoutEffect(() => {
    if (isChatManuallyOpened && selectedOrderForMessages && isAtBottom()) {
      scrollToBottom();
    }
  }, [selectedOrderForMessages?.messages?.length, isChatManuallyOpened, scrollToBottom]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    if (!token || (!newMessage.trim() && !newImage)) return;
    const formData = new FormData();
    if (newMessage.trim()) formData.append('text', newMessage.trim());
    if (newImage) formData.append('image', newImage);
    try {
      await axios.post(
        `${process.env.REACT_APP_API_URL}/api/orders/${selectedOrderForMessages._id}/message`,
        formData,
        { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' } }
      );
      setNewMessage('');
      setNewImage(null);
      setNewImagePreview(null);
      setShowEmojiPicker(false);
      scrollToBottom();
      setTimeout(() => messageInputRef.current?.focus(), 100);
    } catch (err) {
      setError(err.response?.data?.message || 'فشل الإرسال');
    }
  };

  const openMessages = (order) => {
    if (order.isGrouped) {
      alert('الشات للطلبات الفردية فقط');
      return;
    }
    setSelectedOrderForMessages(order);
    setShowFloatingChatButton(false);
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
    fetchUnreadOrders();
  };

  const getUserRole = () => {
    const token = localStorage.getItem('token');
    if (!token) return 'user';
    try {
      return JSON.parse(atob(token.split('.')[1])).role || 'user';
    } catch {
      localStorage.clear();
      navigate('/login');
      return 'user';
    }
  };

  const userRole = getUserRole();

  useEffect(() => {
    let filtered = products;
    if (filterType) filtered = filtered.filter(p => p.type === filterType);
    if (priceRange.min || priceRange.max) {
      const min = parseFloat(priceRange.min) || 0;
      const max = parseFloat(priceRange.max) || Infinity;
      filtered = filtered.filter(p => {
        const pairPrice = p.price / p.quantityPerCarton;
        return pairPrice >= min && pairPrice <= max;
      });
    }
    setFilteredProducts(filtered.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)));
  }, [filterType, priceRange, products]);

  useEffect(() => {
    if (userRole === 'customer') {
      localStorage.setItem('cart', JSON.stringify(cart));
    }
  }, [cart, userRole]);

  const addToCart = (product) => {
    const currentIdx = currentMediaIndex[product._id] || 0;
    const videosCount = product.videos && product.videos.length > 0 ? product.videos.length : 0;
    if (currentIdx < videosCount) {
      alert('اختر صورة أولاً');
      return;
    }
    const imgIndex = currentIdx - videosCount;
    const selectedImage = product.images?.[imgIndex] || 'placeholder.jpg';
    setCart(prev => {
      const exists = prev.find(i => i.product._id === product._id && i.selectedImage === selectedImage);
      if (exists) {
        return prev.map(i => i.product._id === product._id && i.selectedImage === selectedImage
          ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, { product, quantity: 1, selectedImage }];
    });
    setShowAddedToCart(true);
    setTimeout(() => setShowAddedToCart(false), 1500);
  };

  const updateCartQuantity = (id, img, qty) => {
    if (qty < 1) return;
    setCart(prev => prev.map(i => i.product._id === id && i.selectedImage === img ? { ...i, quantity: qty } : i));
  };

  const removeFromCart = (id, img) => {
    setCart(prev => prev.filter(i => !(i.product._id === id && i.selectedImage === img)));
  };

  const handleOrderSubmit = () => {
    if (isSubmitting || !orderForm.address) return;
    const token = localStorage.getItem('token');
    const userId = localStorage.getItem('userId');
    if (!token || !userId) return navigate('/login');
    if (previousOrders.length > 0 && !window.confirm('لقد طلبت سابقًا، هل تريد الطلب مجددًا؟')) return;
    setIsSubmitting(true);
    const groupedCart = {};
    cart.forEach(item => {
      const vendorId = item.product.vendor?._id || item.product.vendor;
      if (!groupedCart[vendorId]) groupedCart[vendorId] = [];
      groupedCart[vendorId].push({
        product: item.product._id,
        quantity: item.quantity,
        selectedImage: item.selectedImage
      });
    });
    const promises = Object.keys(groupedCart).map(vendorId => {
      return axios.post(`${process.env.REACT_APP_API_URL}/api/orders`, {
        vendor: vendorId,
        items: groupedCart[vendorId],
        user: userId,
        address: orderForm.address
      }, { headers: { Authorization: `Bearer ${token}` } });
    });
    Promise.all(promises)
      .then(() => {
        alert('تم الطلب بنجاح!');
        setCart([]);
        setShowOrderForm(false);
        setOrderForm({ address: '' });
        axios.get(`${process.env.REACT_APP_API_URL}/api/orders/user/${userId}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).then(res => setPreviousOrders(res.data));
      })
      .catch(err => {
        setError(err.response?.data?.message || 'فشل الطلب');
      })
      .finally(() => setIsSubmitting(false));
  };

  const openMedia = (file, type) => {
    setSelectedMedia({ url: `${process.env.REACT_APP_API_URL}/Uploads/${file}`, type });
  };

  const closeMedia = () => setSelectedMedia(null);

  const handleDownload = async (fileName, type) => {
    const fileUrl = `${process.env.REACT_APP_API_URL}/Uploads/${fileName}`;
    const fileExtension = fileName.split('.').pop()?.toLowerCase() || 'jpg';
    const isVideo = type === 'video';
    const mimeType = isVideo ? 'video/mp4' : `image/${fileExtension === 'jpg' ? 'jpeg' : fileExtension}`;
    console.log('بدء التحميل:', { fileUrl, type, fileExtension, mimeType });
    try {
      if (Capacitor.isNativePlatform()) {
        let permissionStatus = await Filesystem.checkPermissions();
        if (permissionStatus.publicStorage !== 'granted') {
          permissionStatus = await Filesystem.requestPermissions();
          if (permissionStatus.publicStorage !== 'granted') {
            throw new Error('تم رفض إذن التخزين');
          }
        }
        const response = await fetch(fileUrl, { mode: 'cors' });
        if (!response.ok) throw new Error(`HTTP ${response.status} - فشل جلب الملف: ${response.statusText}`);
        const blob = await response.blob();
        const userId = localStorage.getItem('userId') || 'unknown';
        const safeFileName = `${type}_${userId}_${Date.now()}.${fileExtension}`;
        const base64Data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64 = reader.result.split(',')[1];
            if (!base64) reject(new Error('فشل تحويل إلى base64'));
            resolve(base64);
          };
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        const writeResult = await Filesystem.writeFile({
          path: `ShoesNet/${safeFileName}`,
          data: base64Data,
          directory: Directory.Documents,
          recursive: true,
        });
        const fileUri = await Filesystem.getUri({
          path: `ShoesNet/${safeFileName}`,
          directory: Directory.Documents,
        });
        await Share.share({
          title: `تم تحميل ${isVideo ? 'فيديو' : 'صورة'} - ${fileName}`,
          text: 'ملف من ShoesNet',
          url: fileUri.uri,
          dialogTitle: 'حفظ أو مشاركة الملف',
        });
        alert(`تم حفظ الملف بنجاح!\nالمسار: Documents → ShoesNet → ${safeFileName}`);
      } else {
        const response = await fetch(fileUrl);
        if (!response.ok) throw new Error(`فشل تحميل الملف: ${response.statusText}`);
        const blob = await response.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = `${type}_${fileName}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(blobUrl);
        alert(`تم تحميل الملف: ${type}_${fileName}`);
      }
    } catch (err) {
      console.error('Download error:', err);
      let errorMsg = 'حدث خطأ أثناء التحميل';
      if (err.message.includes('HTTP')) errorMsg += `\nخطأ الشبكة: ${err.message}`;
      else if (err.message.includes('إذن')) errorMsg += '\nيرجى منح إذن التخزين في الإعدادات';
      else errorMsg += `\n${err.message || 'حاول مرة أخرى لاحقًا'}`;
      alert(errorMsg);
    }
  };

  const selectMediaIndex = (id, idx, videosLength) => {
    setCurrentMediaIndex(prev => ({ ...prev, [id]: idx }));
    setCurrentMediaType(prev => ({
      ...prev,
      [id]: idx < videosLength ? 'video' : 'image'
    }));
  };

  const getCurrentMediaInfo = (product) => {
    const idx = currentMediaIndex[product._id] || 0;
    const videosLength = product.videos?.length || 0;
    const imagesLength = product.images?.length || 0;
    const total = videosLength + imagesLength;
    if (total === 0) return { type: 'image', file: 'placeholder.jpg' };
    if (idx < videosLength) {
      return { type: 'video', file: product.videos[idx] };
    } else {
      const imageIndex = idx - videosLength;
      if (imageIndex < imagesLength) {
        return { type: 'image', file: product.images[imageIndex] };
      } else {
        return { type: 'image', file: product.images[0] };
      }
    }
  };

  const getAllMedia = (product) => {
    return [
      ...(product.videos || []).map(v => ({ type: 'video', file: v })),
      ...(product.images || []).map(i => ({ type: 'image', file: i }))
    ];
  };

  const onEmojiClick = (emojiData) => {
    const emoji = emojiData.emoji;
    if (!emoji || !messageInputRef.current) return;
    const input = messageInputRef.current;
    const start = input.selectionStart || 0;
    const end = input.selectionEnd || 0;
    const newText = newMessage.substring(0, start) + emoji + newMessage.substring(end);
    setNewMessage(newText);
    setTimeout(() => {
      input.focus();
      const cursorPos = start + emoji.length;
      input.setSelectionRange(cursorPos, cursorPos);
    }, 0);
    setShowEmojiPicker(false);
  };

  const totalUnread = orders.reduce((a, o) => a + (o.unreadCount || 0), 0);
  const cartItemsCount = cart.reduce((a, i) => a + i.quantity, 0);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-black text-white relative overflow-hidden">
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-0 left-0 w-96 h-96 bg-red-900/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-red-800/10 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto p-4 pb-32">
        <div className="flex flex-col sm:flex-row justify-between items-center mb-8 gap-4">
          <select
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
            className="p-3 rounded-xl bg-slate-800 border border-slate-600 text-white focus:outline-none focus:border-red-500"
          >
            <option value="">الكل</option>
            <option value="رجالي">رجالي</option>
            <option value="حريمي">حريمي</option>
            <option value="أطفال">أطفال</option>
          </select>

          <div className="flex items-center gap-2">
            <input
              type="number"
              placeholder="من"
              value={priceRange.min}
              onChange={e => setPriceRange(p => ({ ...p, min: e.target.value }))}
              className="p-3 w-24 rounded-xl bg-slate-800 border border-slate-600 text-white placeholder:text-slate-400 focus:outline-none focus:border-red-500"
            />
            <span className="text-slate-400">إلى</span>
            <input
              type="number"
              placeholder="إلى"
              value={priceRange.max}
              onChange={e => setPriceRange(p => ({ ...p, max: e.target.value }))}
              className="p-3 w-24 rounded-xl bg-slate-800 border border-slate-600 text-white placeholder:text-slate-400 focus:outline-none focus:border-red-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredProducts.length === 0 ? (
            <p className="col-span-full text-center text-slate-400 text-xl">لا توجد منتجات...</p>
          ) : (
            filteredProducts.map(product => {
              const currentMedia = getCurrentMediaInfo(product);
              const allMedia = getAllMedia(product);
              const currentIdx = currentMediaIndex[product._id] || 0;
              const videosLength = product.videos?.length || 0;
              const totalMedia = allMedia.length;

              return (
                <div
                  key={product._id}
                  className="bg-slate-900 rounded-2xl border border-slate-700 overflow-hidden flex flex-col h-full"
                >
                  <div className="relative aspect-square bg-slate-800 overflow-hidden group">
                    {/* زر التحميل */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownload(currentMedia.file, currentMedia.type);
                      }}
                      className="absolute top-4 right-4 bg-black/80 hover:bg-black/95 text-white p-3 rounded-full flex items-center justify-center shadow-xl z-20 transition-all hover:scale-110"
                      title="تحميل الصورة/الفيديو الحالية"
                    >
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                    </button>

                    <div
                      onClick={() => openMedia(currentMedia.file, currentMedia.type)}
                      className="cursor-pointer w-full h-full"
                    >
                      {currentMedia.type === 'video' ? (
                        <video
                          src={`${process.env.REACT_APP_API_URL}/Uploads/${currentMedia.file}`}
                          className="w-full h-full object-contain"
                          controls
                          playsInline
                          poster={product.images?.[0] ? `${process.env.REACT_APP_API_URL}/Uploads/${product.images[0]}` : undefined}
                        />
                      ) : (
                        <img
                          src={`${process.env.REACT_APP_API_URL}/Uploads/${currentMedia.file}`}
                          alt={product.name}
                          className="w-full h-full object-contain transition-transform group-hover:scale-105"
                          loading="lazy"
                        />
                      )}
                    </div>

                    {/* نقاط التنقل فقط */}
                    {totalMedia > 1 && (
                      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2 z-10">
                        {allMedia.map((_, i) => (
                          <button
                            key={i}
                            onClick={(e) => {
                              e.stopPropagation();
                              selectMediaIndex(product._id, i, videosLength);
                            }}
                            className={`w-3 h-3 rounded-full transition-all ${
                              currentIdx === i ? 'bg-red-500 scale-125' : 'bg-white/70 hover:bg-white'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {totalMedia > 1 && (
                    <div className="p-4 bg-slate-800 border-t border-slate-700">
                      <div className="flex justify-center gap-3 flex-wrap">
                        {allMedia.map((media, i) => {
                          const isVideo = media.type === 'video';
                          const thumb = isVideo ? (product.images?.[0] || 'placeholder.jpg') : media.file;
                          return (
                            <button
                              key={i}
                              onClick={(e) => {
                                e.stopPropagation();
                                selectMediaIndex(product._id, i, videosLength);
                              }}
                              className={`relative w-16 h-16 rounded-lg border-2 overflow-hidden transition-all ${
                                currentIdx === i ? 'border-red-500 scale-110 shadow-lg' : 'border-slate-600 hover:border-slate-500 hover:scale-105'
                              }`}
                            >
                              <img
                                src={`${process.env.REACT_APP_API_URL}/Uploads/${thumb}`}
                                alt=""
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                              {isVideo && (
                                <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                                  <svg className="w-6 h-6" fill="white" viewBox="0 0 24 24">
                                    <path d="M8 5v14l11-7L8 5z" />
                                  </svg>
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="p-5 text-right space-y-3 flex-1 flex flex-col justify-between">
                    <div>
                      <h2 className="text-xl font-bold text-red-500 line-clamp-2">{product.name}</h2>
                      <div className="text-sm text-slate-300 space-y-1 mt-3">
                        <p>
                          التاجر: <Link to={`/vendors/${product.vendor?._id}/products`} className="text-red-400 hover:underline">
                            {product.vendor?.name || 'غير معروف'}
                          </Link>
                        </p>
                        <p>النوع: {product.type}</p>
                        <p>
                          سعر الكرتونة: <span className="font-bold">{product.price}</span> جنيه
                        </p>
                        <p>
                          سعر الجوز: <span className="font-bold text-red-400">
                            {(product.price / product.quantityPerCarton).toFixed(2)}
                          </span> جنيه
                        </p>
                        <p>الكرتونة: {product.quantityPerCarton} جوز</p>
                        <p>المصنع: {product.manufacturer}</p>
                      </div>
                    </div>

                    {userRole === 'customer' && (
                      <button
                        onClick={() => addToCart(product)}
                        className="w-full mt-4 py-3 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700 transition shadow-lg"
                      >
                        إضافة إلى السلة
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Floating Cart Button */}
      {userRole === 'customer' && (
        <button
          onClick={() => setShowCartModal(true)}
          className="fixed bottom-6 left-6 z-50 w-16 h-16 bg-red-600 rounded-full shadow-lg flex items-center justify-center hover:scale-110 transition"
        >
          <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"
            />
          </svg>
          {cartItemsCount > 0 && (
            <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs rounded-full w-7 h-7 flex items-center justify-center">
              {cartItemsCount > 99 ? '99+' : cartItemsCount}
            </span>
          )}
        </button>
      )}

      {showAddedToCart && (
        <div className="fixed top-6 right-6 bg-red-600 text-white px-5 py-3 rounded-full z-50">
          تمت الإضافة
        </div>
      )}

      {showCartModal && userRole === 'customer' && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" onClick={() => setShowCartModal(false)}>
          <div className="bg-slate-900 p-8 rounded-3xl max-w-lg w-full" onClick={e => e.stopPropagation()}>
            <h2 className="text-2xl font-bold text-red-500 mb-6 text-right">السلة</h2>
            {cart.length === 0 ? (
              <p className="text-center text-slate-400">فارغة</p>
            ) : (
              <div className="space-y-4 max-h-96 overflow-y-auto">
                {cart.map(item => (
                  <div
                    key={`${item.product._id}-${item.selectedImage}`}
                    className="flex items-center gap-4 p-3 bg-slate-800 rounded-xl"
                  >
                    <img
                      src={`${process.env.REACT_APP_API_URL}/Uploads/${item.selectedImage}`}
                      className="w-16 h-16 object-cover rounded-lg"
                      alt=""
                    />
                    <div className="flex-1 text-right">
                      <p className="font-semibold">{item.product.name}</p>
                      <p className="text-sm text-slate-400">{item.product.price} جنيه</p>
                    </div>
                    <input
                      type="number"
                      min="1"
                      value={item.quantity}
                      onChange={e => updateCartQuantity(item.product._id, item.selectedImage, +e.target.value)}
                      className="w-16 p-2 bg-slate-700 rounded text-center"
                    />
                    <button
                      onClick={() => removeFromCart(item.product._id, item.selectedImage)}
                      className="text-red-400 hover:text-red-300"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            {cart.length > 0 && (
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => { setShowCartModal(false); setShowOrderForm(true); }}
                  className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700"
                >
                  طلب
                </button>
                <button
                  onClick={() => setShowCartModal(false)}
                  className="flex-1 py-3 bg-gray-700 text-white font-bold rounded-xl hover:bg-gray-600"
                >
                  إغلاق
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {showOrderForm && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" onClick={() => setShowOrderForm(false)}>
          <div className="bg-slate-900 p-8 rounded-3xl max-w-md w-full" onClick={e => e.stopPropagation()}>
            <input
              type="text"
              placeholder="العنوان"
              value={orderForm.address}
              onChange={e => setOrderForm({ address: e.target.value })}
              className="w-full p-4 mb-6 bg-slate-800 border border-slate-600 rounded-xl text-white placeholder:text-slate-400 focus:border-red-500 focus:outline-none"
            />
            <div className="flex gap-3">
              <button
                onClick={handleOrderSubmit}
                disabled={isSubmitting}
                className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl disabled:opacity-70 hover:bg-red-700 disabled:hover:bg-red-600"
              >
                {isSubmitting ? 'جاري...' : 'إرسال'}
              </button>
              <button
                onClick={() => setShowOrderForm(false)}
                className="flex-1 py-3 bg-gray-700 text-white font-bold rounded-xl hover:bg-gray-600"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedMedia && (
        <div
          className="fixed inset-0 bg-black/95 z-[10000] flex items-center justify-center p-4"
          onClick={closeMedia}
        >
          <div
            className="relative w-full max-w-[95vw] max-h-[95vh] md:max-w-[1200px] lg:max-w-[1400px]"
            onClick={e => e.stopPropagation()}
          >
            {selectedMedia.type === 'image' ? (
              <img
                src={selectedMedia.url}
                className="max-w-full max-h-[90vh] md:max-h-[85vh] object-contain rounded-xl shadow-2xl mx-auto"
                alt=""
              />
            ) : (
              <video
                src={selectedMedia.url}
                className="max-w-full max-h-[90vh] md:max-h-[85vh] object-contain rounded-xl shadow-2xl mx-auto"
                controls
                playsInline
              />
            )}

            <button
              onClick={closeMedia}
              className="absolute top-4 right-4 bg-red-600 hover:bg-red-700 text-white w-14 h-14 rounded-full flex items-center justify-center text-3xl font-bold shadow-lg transition-all z-50"
              aria-label="إغلاق"
            >
              ×
            </button>

            <button
              onClick={(e) => {
                e.stopPropagation();
                const fileName = selectedMedia.url.split('/').pop();
                handleDownload(fileName, selectedMedia.type);
              }}
              className="absolute top-4 left-4 bg-black/80 hover:bg-black/95 text-white p-3 rounded-full flex items-center justify-center shadow-xl z-50 transition-all hover:scale-110"
              title="تحميل الصورة/الفيديو"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {isChatManuallyOpened && selectedOrderForMessages && !selectedOrderForMessages.isGrouped && (
        <div className="fixed inset-0 z-[9999] flex flex-col bg-[#e5ddd5]">
          <div className="bg-[#075e54] px-3 py-3 flex items-center gap-3 shadow-lg">
            <button onClick={closeMessages} className="text-white p-2">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <div className="w-10 h-10 bg-gray-500 rounded-full"></div>
            <div className="flex-1 text-right">
              <h3 className="font-semibold text-white text-base truncate">
                طلب #{selectedOrderForMessages.orderNumber}
              </h3>
              <p className="text-xs text-gray-200 truncate">
                التاجر: {selectedOrderForMessages.vendorName || 'غير معروف'}
              </p>
            </div>
          </div>

          <div
            ref={chatContainerRef}
            onScroll={handleChatScroll}
            className="flex-1 overflow-y-auto bg-[#e5ddd5] px-2 py-6"
          >
            <div className="max-w-4xl mx-auto space-y-3">
              {selectedOrderForMessages.messages?.map((msg, index) => {
                const isMyMessage = msg.from === userRole;
                return (
                  <div key={msg._id || index} className={`flex ${isMyMessage ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`relative max-w-[85%] px-4 py-2 rounded-lg text-sm ${
                        isMyMessage ? 'bg-[#dcf8c6] text-black' : 'bg-white text-black'
                      }`}
                    >
                      {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                      {msg.image && (
                        <img
                          src={`${process.env.REACT_APP_API_URL}/Uploads/${msg.image}`}
                          alt="صورة"
                          className="mt-2 max-w-full rounded cursor-pointer"
                          onClick={() => openMedia(msg.image, 'image')}
                        />
                      )}
                      <div
                        className={`flex items-center gap-1 mt-1 text-xs ${
                          isMyMessage ? 'text-[#667781]' : 'text-gray-600'
                        }`}
                      >
                        <span>{new Date(msg.timestamp).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span>
                        {isMyMessage && (
                          <span className={msg.isRead ? 'text-blue-600' : 'text-gray-600'}>
                            {msg.isRead ? '✓✓' : '✓'}
                          </span>
                        )}
                      </div>
                      <div
                        className={`absolute bottom-0 ${isMyMessage ? 'right-0' : 'left-0'} w-3 h-3`}
                        style={{
                          background: isMyMessage ? '#dcf8c6' : 'white',
                          clipPath: isMyMessage ? 'polygon(100% 0, 0 0, 100% 100%)' : 'polygon(0 0, 100% 0, 0 100%)',
                          transform: isMyMessage ? 'translateX(1px)' : 'translateX(-1px)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {showNewMessageBanner && (
              <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-10">
                <button
                  onClick={scrollToBottom}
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
                <button
                  onClick={() => { setNewImage(null); setNewImagePreview(null); }}
                  className="text-red-600 text-3xl"
                >
                  ×
                </button>
              </div>
            )}

            {showEmojiPicker && (
              <div className="absolute bottom-16 left-2 right-2 z-50 bg-white rounded-lg shadow-2xl overflow-hidden">
                <Picker onEmojiClick={onEmojiClick} native />
              </div>
            )}

            <form onSubmit={handleSendMessage} className="flex items-center gap-2 bg-white rounded-full px-3 py-2 shadow-md">
              <button type="button" onClick={() => setShowEmojiPicker(prev => !prev)} className="text-gray-600 p-2">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </button>

              <input
                ref={messageInputRef}
                type="text"
                value={newMessage}
                onChange={e => setNewMessage(e.target.value)}
                placeholder="اكتب رسالة..."
                className="flex-1 outline-none text-black text-base min-w-0"
                dir="rtl"
              />

              <label className="cursor-pointer text-gray-600 p-2">
                <input
                  type="file"
                  accept="image/*"
                  onChange={e => setNewImage(e.target.files[0] || null)}
                  className="hidden"
                />
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13"
                  />
                </svg>
              </label>

              <button
                type="submit"
                className="bg-[#075e54] text-white rounded-full p-3 flex items-center justify-center shrink-0"
                style={{ minWidth: '48px', minHeight: '48px' }}
                disabled={!newMessage.trim() && !newImage}
              >
                <svg className="w-6 h-6 text-white -rotate-45" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                  />
                </svg>
              </button>
            </form>
          </div>
        </div>
      )}

      {userRole === 'vendor' && (
        <div className="fixed bottom-6 right-6 z-50 flex flex-col items-center gap-4">
          {showNotificationButton && (
            <button
              onClick={() => setShowChatList(true)}
              className="w-16 h-16 bg-red-700 rounded-full shadow-2xl flex items-center justify-center relative hover:scale-110 transition"
              title="إشعارات الطلبات الجديدة"
            >
              <svg className="w-9 h-9 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                />
              </svg>
              <span className="absolute -top-2 -right-2 bg-red-600 text-white text-xs font-bold rounded-full w-7 h-7 flex items-center justify-center">
                {orders.filter(o => {
                  const msgs = o.messages || [];
                  return msgs.length > 0 && msgs[0].from === 'customer' && !msgs[0].isRead && msgs[0].text === 'تم إنشاء طلب جديد.';
                }).length}
              </span>
            </button>
          )}

          {showFloatingChatButton && (
            <button
              onClick={() => setShowChatList(true)}
              className="w-16 h-16 bg-red-600 rounded-full shadow-2xl flex items-center justify-center relative hover:scale-110 transition"
              title="الرسائل الجديدة"
            >
              <svg className="w-9 h-9 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                />
              </svg>
              <span className="absolute -top-2 -right-2 bg-red-600 text-white text-xs font-bold rounded-full w-7 h-7 flex items-center justify-center">
                {orders.reduce((acc, o) => {
                  const msgs = o.messages || [];
                  return acc + msgs.filter(m => !m.isRead && !(m.from === 'customer' && m.text === 'تم إنشاء طلب جديد.')).length;
                }, 0)}
              </span>
            </button>
          )}
        </div>
      )}

      {userRole === 'customer' && (showFloatingChatButton || showNotificationButton) && (
        <button
          onClick={() => setShowChatList(true)}
          className="fixed bottom-6 right-6 z-50 w-16 h-16 bg-red-600 rounded-full shadow-2xl flex items-center justify-center"
        >
          <svg className="w-9 h-9 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
            />
          </svg>
          <span className="absolute -top-2 -right-2 bg-red-600 text-white text-xs font-bold rounded-full w-7 h-7 flex items-center justify-center">
            {totalUnread}
          </span>
        </button>
      )}

      {showChatList && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" onClick={() => setShowChatList(false)}>
          <div className="bg-slate-900 p-8 rounded-3xl max-w-lg w-full" onClick={e => e.stopPropagation()}>
            <h2 className="text-2xl font-bold text-red-500 mb-6 text-right">اختر الطلب</h2>
            {orders.length === 0 ? (
              <p className="text-center text-slate-400">لا توجد طلبات</p>
            ) : (
              <div className="space-y-4 max-h-96 overflow-y-auto">
                {orders.map(order => (
                  !order.isGrouped && (
                    <button
                      key={order._id}
                      onClick={() => {
                        setShowChatList(false);
                        openMessages(order);
                      }}
                      className="w-full flex items-center gap-4 p-3 bg-slate-800 rounded-xl hover:bg-slate-700 transition"
                    >
                      <div className="w-10 h-10 bg-gray-500 rounded-full"></div>
                      <div className="flex-1 text-right">
                        <p className="font-semibold text-white">طلب #{order.orderNumber}</p>
                        <p className="text-sm text-slate-400">التاجر: {order.vendorName || 'غير معروف'}</p>
                      </div>
                      {order.unreadCount > 0 && (
                        <span className="bg-red-600 text-white text-xs rounded-full px-2 py-1">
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
    </div>
  );
};

export default Home;
