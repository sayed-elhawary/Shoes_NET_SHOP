// frontend/src/pages/Orders.js
import { useState, useEffect, useRef, useCallback, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { saveAs } from 'file-saver';
import { io } from 'socket.io-client';
import Picker from 'emoji-picker-react';

const Orders = () => {
  const [orders, setOrders] = useState([]);
  const [vendorSearch, setVendorSearch] = useState('');
  const [phoneSearch, setPhoneSearch] = useState('');
  const [orderNumberSearch, setOrderNumberSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusFilters, setStatusFilters] = useState({ rejected: false, shipped: false, delivered: false });
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const [editOrder, setEditOrder] = useState(null);
  const [editForm, setEditForm] = useState({ address: '' });
  const [selectedOrderForMessages, setSelectedOrderForMessages] = useState(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [newImage, setNewImage] = useState(null);
  const [newImagePreview, setNewImagePreview] = useState(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showFloatingChatButton, setShowFloatingChatButton] = useState(true);
  const [showNewMessageBanner, setShowNewMessageBanner] = useState(false);
  const [selectedViews, setSelectedViews] = useState({});
  const limit = 20;
  const navigate = useNavigate();
  const socketRef = useRef(null);
  const currentOrderIdRef = useRef(null);
  const chatContainerRef = useRef(null);
  const isFirstOpenRef = useRef(true);
  const pollingIntervalRef = useRef(null);
  const notificationSoundRef = useRef(null);
  const previousUnreadCountRef = useRef(0);
  const messageInputRef = useRef(null);

  // صوت التنبيه
  useEffect(() => {
    notificationSoundRef.current = new Audio('/messenger.mp3');
    notificationSoundRef.current.preload = 'auto';
  }, []);

  const playNotificationSound = useCallback(() => {
    if (notificationSoundRef.current) {
      notificationSoundRef.current.currentTime = 0;
      notificationSoundRef.current.play().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const totalUnread = orders.reduce((acc, o) => acc + (o.unreadCount || 0), 0);
    if (totalUnread > previousUnreadCountRef.current && previousUnreadCountRef.current !== 0) {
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
    if (isAtBottom()) setShowNewMessageBanner(false);
  };

  useEffect(() => {
    if (!isChatOpen) isFirstOpenRef.current = true;
  }, [isChatOpen]);

  const onEmojiClick = (emojiData) => {
    const emoji = emojiData?.emoji || emojiData?.native || '';
    if (emoji && messageInputRef.current) {
      const input = messageInputRef.current;
      const start = input.selectionStart || 0;
      const end = input.selectionEnd || 0;
      const newText = newMessage.substring(0, start) + emoji + newMessage.substring(end);
      setNewMessage(newText);
      setTimeout(() => {
        input.focus();
        input.setSelectionRange(start + emoji.length, start + emoji.length);
      }, 0);
      setShowEmojiPicker(false);
    }
  };

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: '' }), 4000);
  };

  // إخفاء الـ Navbar عند فتح الشات
  useEffect(() => {
    const navbar = document.querySelector('nav');
    if (!navbar) return;
    if (isChatOpen) {
      navbar.style.setProperty('display', 'none', 'important');
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    } else {
      navbar.style.display = '';
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    }
    return () => {
      if (navbar) {
        navbar.style.display = '';
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
      }
    };
  }, [isChatOpen]);

  // Socket.IO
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
        console.log('Socket connected - Orders page');
        if (currentOrderIdRef.current) socket.emit('joinOrder', currentOrderIdRef.current);
      });

      socket.on('orderStatusUpdated', ({ orderId, status, message }) => {
        setOrders(prev => prev.map(o =>
          o._id === orderId ? { ...o, status } : o
        ));
        const toastMessage = message || {
          shipped: 'جاري شحن طلبك الآن',
          delivered: 'تم تسليم طلبك بنجاح!',
          rejected: 'تم رفض طلبك من التاجر'
        }[status] || `تم تغيير حالة الطلب إلى ${status}`;
        showToast(toastMessage, status === 'rejected' ? 'error' : status === 'delivered' ? 'success' : 'info');
        playNotificationSound();
      });

      return () => socket.disconnect();
    } catch (e) {
      localStorage.clear();
      navigate('/login');
    }
  }, [navigate]);

  const fetchOrders = useCallback(() => {
    setLoading(true);
    const token = localStorage.getItem('token');
    if (!token) { navigate('/login'); return; }
    let url = `${process.env.REACT_APP_API_URL}/api/orders`;
    const params = new URLSearchParams();
    if (vendorSearch) params.append('vendorName', vendorSearch);
    if (phoneSearch) params.append('phone', phoneSearch);
    if (orderNumberSearch) params.append('orderNumber', orderNumberSearch);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (statusFilters.rejected) params.append('status', 'rejected');
    if (statusFilters.shipped) params.append('status', 'shipped');
    if (statusFilters.delivered) params.append('status', 'delivered');
    if (showUnreadOnly) params.append('unreadOnly', 'true');
    params.append('page', page);
    params.append('limit', limit);
    if (params.toString()) url += `?${params.toString()}`;
    axios.get(url, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => {
        const fetched = res.data.orders || [];
        setOrders(fetched.map(o => ({
          ...o,
          unreadCount: o.unreadCount || 0,
          messages: o.messages || [],
        })));
        setTotal(res.data.total || 0);
        setLoading(false);
      })
      .catch(err => {
        console.error('فشل جلب الطلبات:', err);
        showToast('فشل جلب الطلبات', 'error');
        setLoading(false);
      });
  }, [vendorSearch, phoneSearch, orderNumberSearch, startDate, endDate, statusFilters, page, showUnreadOnly, navigate]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  const fetchUnreadOrders = useCallback(() => {
    const token = localStorage.getItem('token');
    if (!token) return;
    axios.get(`${process.env.REACT_APP_API_URL}/api/orders?unreadOnly=true`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(res => {
      const newOrders = res.data.orders || [];
      setOrders(prev => {
        const map = new Map(prev.map(o => [o._id, o]));
        newOrders.forEach(o => map.set(o._id, { ...map.get(o._id), ...o }));
        return Array.from(map.values());
      });
      const hasUnread = newOrders.some(o => (o.unreadCount || 0) > 0);
      setShowFloatingChatButton(hasUnread && !isChatOpen);
    }).catch(() => {});
  }, [navigate, isChatOpen]);

  useEffect(() => {
    const role = getUserRole();
    if (['customer', 'vendor', 'admin'].includes(role)) {
      fetchUnreadOrders();
      pollingIntervalRef.current = setInterval(fetchUnreadOrders, 3000);
    }
    return () => clearInterval(pollingIntervalRef.current);
  }, [fetchUnreadOrders]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const userRole = getUserRole();
    const handleMessagesUpdated = ({ orderId, messages }) => {
      const unreadCount = messages.filter(m => !m.isRead && m.from !== userRole).length;
      setOrders(prev => prev.map(o =>
        o._id === orderId ? { ...o, messages, unreadCount } : o
      ));
      if (isChatOpen && selectedOrderForMessages?._id === orderId) {
        setSelectedOrderForMessages(prev => ({
          ...prev,
          messages: messages || [],
          unreadCount: 0
        }));
        if (!isAtBottom()) setShowNewMessageBanner(true);
        else scrollToBottom();
      }
    };
    socket.on('messagesUpdated', handleMessagesUpdated);
    return () => socket.off('messagesUpdated', handleMessagesUpdated);
  }, [isChatOpen, selectedOrderForMessages, scrollToBottom]);

  useEffect(() => {
    if (!isChatOpen || !selectedOrderForMessages) {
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
    }).catch(() => {});
    if (isFirstOpenRef.current) {
      scrollToBottom();
      isFirstOpenRef.current = false;
    }
    return () => {
      if (socketRef.current) socketRef.current.emit('leaveOrder', orderId);
      currentOrderIdRef.current = null;
    };
  }, [isChatOpen, selectedOrderForMessages, scrollToBottom]);

  useLayoutEffect(() => {
    if (isChatOpen && selectedOrderForMessages && isAtBottom()) scrollToBottom();
  }, [selectedOrderForMessages?.messages?.length, isChatOpen, scrollToBottom]);

  const handleDeleteOrder = (ids) => {
    if (!window.confirm('هل تريد حذف هذا الطلب؟')) return;
    const token = localStorage.getItem('token');
    if (!Array.isArray(ids)) ids = [ids];
    ids.forEach(id => {
      axios.delete(`${process.env.REACT_APP_API_URL}/api/orders/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(() => {
          setOrders(prev => prev.filter(o => o._id !== id));
          showToast('تم حذف الطلب', 'success');
        })
        .catch(() => showToast('فشل الحذف', 'error'));
    });
  };

  const handleUpdateStatus = (ids, status) => {
    const token = localStorage.getItem('token');
    if (!Array.isArray(ids)) ids = [ids];
    Promise.all(ids.map(id =>
      axios.put(`${process.env.REACT_APP_API_URL}/api/orders/${id}/status`, { status }, {
        headers: { Authorization: `Bearer ${token}` }
      })
    )).then(responses => {
      setOrders(prev => {
        let newOrders = [...prev];
        responses.forEach(res => {
          const updatedOrder = res.data.order;
          const index = newOrders.findIndex(o => o._id === updatedOrder._id);
          if (index !== -1) newOrders[index] = { ...newOrders[index], status: updatedOrder.status };
        });
        return newOrders;
      });
      showToast('تم تحديث الحالة', 'success');
      if (status === 'shipped') {
        showToast('جاري شحن طلبك الآن', 'info');
        playNotificationSound();
      }
    }).catch(() => showToast('فشل التحديث', 'error'));
  };

  const handleEditOrder = (order) => {
    setEditOrder(order);
    setEditForm({ address: order.address || '' });
  };

  const handleEditSubmit = () => {
    const token = localStorage.getItem('token');
    axios.put(`${process.env.REACT_APP_API_URL}/api/orders/${editOrder._id}`, { address: editForm.address }, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(res => {
      setOrders(prev => prev.map(o => o._id === editOrder._id ? res.data.order : o));
      setEditOrder(null);
      showToast('تم التعديل بنجاح', 'success');
    }).catch(() => showToast('فشل التعديل', 'error'));
  };

  const handleRemoveItem = (orderId, itemId) => {
    if (!window.confirm('هل تريد حذف هذه الكرتونة من الطلب؟')) return;
    const token = localStorage.getItem('token');
    axios.put(`${process.env.REACT_APP_API_URL}/api/orders/${orderId}/remove-item`, { itemId }, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => {
        setOrders(prev => prev.map(o =>
          o._id === orderId ? res.data.order : o
        ));
        showToast('تم حذف الكرتونة بنجاح', 'success');
        if (res.data.order.items.length === 0) {
          handleDeleteOrder(orderId);
        }
      })
      .catch(err => {
        console.error(err);
        showToast('فشل حذف الكرتونة', 'error');
      });
  };

  const openMedia = (file) => {
    setSelectedMedia({ url: `${process.env.REACT_APP_API_URL}/Uploads/${file}`, type: 'image' });
  };

  const closeMedia = () => setSelectedMedia(null);

  const groupByUserAndDate = useCallback((ordersList) => {
    const grouped = {};
    ordersList.forEach(order => {
      const dateKey = new Date(order.createdAt).toISOString().split('T')[0];
      const addressKey = order.address ? order.address.trim().toLowerCase() : 'no-address';
      const key = `${order.user?._id || 'guest'}-${dateKey}-${addressKey}`;
      if (!grouped[key]) {
        grouped[key] = {
          ...order,
          items: [],
          totalQuantity: 0,
          orderIds: [],
          unreadCount: 0,
          messages: [],
          isGrouped: true,
          groupDate: dateKey,
          groupAddress: order.address,
          groupOrders: [],
        };
      }
      grouped[key].items.push(...order.items);
      grouped[key].totalQuantity += order.items.reduce((s, i) => s + i.quantity, 0);
      grouped[key].orderIds.push(order._id);
      grouped[key].unreadCount += (order.unreadCount || 0);
      grouped[key].messages.push(...(order.messages || []));
      grouped[key].groupOrders.push(order);
    });
    return Object.values(grouped);
  }, []);

  const getPreviousOrdersCount = (userId) => {
    return orders.filter(o => o.user?._id === userId).length;
  };

  const exportToWord = async () => {
    showToast('جاري تصدير الملف...', 'success');
    // باقي كود التصدير لو موجود...
  };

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
      scrollToBottom();
      setTimeout(() => messageInputRef.current?.focus(), 100);
    } catch (err) {
      showToast('فشل إرسال الرسالة', 'error');
    }
  };

  const openMessages = (order) => {
    console.log('فتح الشات للطلب:', order._id, order.orderNumber); // للـ debug
    setSelectedOrderForMessages(order);
    setIsChatOpen(true);
    setShowFloatingChatButton(false);
    setShowNewMessageBanner(false);
    setShowEmojiPicker(false);
    isFirstOpenRef.current = true;
    setTimeout(() => messageInputRef.current?.focus(), 300);
  };

  const closeMessages = () => {
    setSelectedOrderForMessages(null);
    setNewMessage('');
    setNewImage(null);
    setNewImagePreview(null);
    setIsChatOpen(false);
    setShowNewMessageBanner(false);
    setShowEmojiPicker(false);
    const hasUnread = orders.some(o => (o.unreadCount || 0) > 0);
    setShowFloatingChatButton(hasUnread);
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
  const rawDisplayOrders = showUnreadOnly ? orders.filter(o => (o.unreadCount || 0) > 0) : orders;
  const displayOrders = userRole === 'vendor' || userRole === 'admin' ? groupByUserAndDate(rawDisplayOrders) : rawDisplayOrders;
  const totalUnread = orders.reduce((a, o) => a + (o.unreadCount || 0), 0);

  const handleViewChange = (groupKey, value) => {
    setSelectedViews(prev => ({ ...prev, [groupKey]: value }));
  };

  const calculateOrderTotal = (items) => {
    return items.reduce((total, item) => {
      const cartonPrice = item.priceAtOrder || 0;
      const quantity = item.quantity || 1;
      return total + (cartonPrice * quantity);
    }, 0);
  };

  return (
    <div className="min-h-screen bg-black text-white p-4 relative overflow-hidden">
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-0 left-0 w-96 h-96 bg-red-900/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-0 w-80 h-80 bg-red-800/10 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-7xl mx-auto pb-24 md:pb-8">
        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600">
            قائمة الطلبات
          </h1>
        </div>

        {toast.show && (
          <div className={`fixed top-6 right-6 px-6 py-4 rounded-full shadow-2xl flex items-center gap-3 z-50 ${toast.type === 'success' ? 'bg-green-600' : toast.type === 'error' ? 'bg-red-600' : 'bg-yellow-600'} text-white animate-pulse`}>
            <span className="font-bold">{toast.message}</span>
          </div>
        )}

        {userRole !== 'customer' && (
          <div className="bg-slate-900/80 backdrop-blur-xl p-6 md:p-8 rounded-2xl shadow-2xl border border-slate-700/50 mb-10">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 mb-6">
              <input type="text" placeholder="ابحث باسم التاجر" value={vendorSearch} onChange={e => setVendorSearch(e.target.value)} className="w-full p-4 bg-slate-800/60 border border-slate-600 rounded-xl text-white placeholder-slate-400 text-sm focus:outline-none focus:border-red-500" />
              <input type="text" placeholder="ابحث برقم الهاتف" value={phoneSearch} onChange={e => setPhoneSearch(e.target.value)} className="w-full p-4 bg-slate-800/60 border border-slate-600 rounded-xl text-white placeholder-slate-400 text-sm focus:outline-none focus:border-red-500" />
              <input type="text" placeholder="ابحث برقم الطلب" value={orderNumberSearch} onChange={e => setOrderNumberSearch(e.target.value)} className="w-full p-4 bg-slate-800/60 border border-slate-600 rounded-xl text-white placeholder-slate-400 text-sm focus:outline-none focus:border-red-500" />
              <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full p-4 bg-slate-800/60 border border-slate-600 rounded-xl text-white text-sm focus:outline-none focus:border-red-500" />
              <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full p-4 bg-slate-800/60 border border-slate-600 rounded-xl text-white text-sm focus:outline-none focus:border-red-500" />
            </div>

            <div className="flex flex-wrap items-center gap-4 mb-6">
              <span className="text-slate-300 font-medium">فلتر الحالة:</span>
              {['rejected', 'shipped', 'delivered'].map(s => (
                <label key={s} className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={statusFilters[s]} onChange={e => setStatusFilters(p => ({ ...p, [s]: e.target.checked }))} className="w-5 h-5 accent-red-500" />
                  <span className="text-white">{s === 'rejected' ? 'مرفوض' : s === 'shipped' ? 'جاري الشحن' : 'تم التسليم'}</span>
                </label>
              ))}
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={showUnreadOnly} onChange={e => setShowUnreadOnly(e.target.checked)} className="w-5 h-5 accent-red-500" />
                <span className="text-white">رسائل غير مقروءة فقط</span>
              </label>
            </div>

            <div className="flex gap-4">
              <button onClick={fetchOrders} className="px-8 py-4 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-700 shadow-lg transition">بحث</button>
              <button onClick={exportToWord} className="px-8 py-4 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-700 shadow-lg transition">تصدير إلى Word</button>
            </div>
          </div>
        )}

        {loading && (
          <div className="flex justify-center py-20">
            <div className="w-16 h-16 border-4 border-red-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
        )}

        {!loading && displayOrders.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {displayOrders.map((order) => {
              const groupKey = order.isGrouped ? `group-${order.user?._id}-${order.groupDate}` : order._id;
              const selectedView = selectedViews[groupKey] || 'all';
              let displayedItems = order.items;
              let displayedTotalQuantity = order.totalQuantity || order.items.reduce((s, i) => s + i.quantity, 0);
              let displayedUnreadCount = order.unreadCount || 0;
              let displayedStatus = order.status;
              let displayedCreatedAt = order.createdAt;
              let displayedOrderNumber = order.orderNumber;
              let displayedOrderForActions = order;
              if (order.isGrouped && selectedView !== 'all') {
                const singleOrder = order.groupOrders.find(o => String(o.orderNumber) === selectedView);
                if (singleOrder) {
                  displayedItems = singleOrder.items;
                  displayedTotalQuantity = singleOrder.items.reduce((s, i) => s + i.quantity, 0);
                  displayedUnreadCount = singleOrder.unreadCount || 0;
                  displayedStatus = singleOrder.status;
                  displayedCreatedAt = singleOrder.createdAt;
                  displayedOrderNumber = singleOrder.orderNumber;
                  displayedOrderForActions = singleOrder;
                }
              }
              const orderTotalPrice = calculateOrderTotal(displayedItems);
              const canRemoveItems = (userRole === 'vendor') || (userRole === 'customer' && displayedStatus === 'pending');
              const statusColor = {
                pending: 'text-yellow-400',
                shipped: 'text-blue-400',
                delivered: 'text-green-400',
                rejected: 'text-red-400'
              }[displayedStatus] || 'text-gray-400';

              return (
                <div
                  key={groupKey}
                  className="bg-slate-900/80 backdrop-blur-xl rounded-2xl shadow-2xl border border-slate-700/50 overflow-hidden flex flex-col max-h-[80vh] md:max-h-[90vh]"
                >
                  <div className="p-3">
                    <div className="relative">
                      <p className="text-xs text-slate-400 mb-1 text-right">
                        عدد الموديلات: <span className="text-red-400 font-bold">{displayedItems.length}</span>
                      </p>
                      <div className="grid grid-cols-3 gap-1.5 max-h-40 overflow-y-auto rounded-xl p-1.5 bg-slate-800/50 scrollbar-thin scrollbar-thumb-red-600">
                        {displayedItems.slice(0, displayedItems.length > 3 ? 3 : displayedItems.length).map((item, index) => (
                          <div
                            key={index}
                            className="relative group cursor-pointer overflow-hidden rounded-lg"
                            onClick={() => openMedia(item.selectedImage)}
                          >
                            <img
                              src={`${process.env.REACT_APP_API_URL}/Uploads/${item.selectedImage || 'placeholder.jpg'}`}
                              alt={`صورة ${index + 1}`}
                              className="w-full h-20 object-cover rounded-lg transition-all duration-300 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-lg flex items-center justify-center">
                              <span className="text-white text-xs font-bold">عرض</span>
                            </div>
                            {index === 2 && displayedItems.length > 3 && (
                              <div className="absolute inset-0 bg-black/80 rounded-lg flex items-center justify-center">
                                <span className="text-white text-2xl font-bold">+{displayedItems.length - 3}</span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* الجزء اللي فيه scroll داخل الكارد */}
                  <div className="p-3 md:p-4 flex-1 overflow-y-auto min-h-0 border-t border-slate-700">
                    <div className="space-y-2.5 text-right">
                      <h3 className="text-base md:text-lg font-bold text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-red-600 line-clamp-1 break-words">
                        طلب #{displayedOrderNumber || '-'}
                        {order.isGrouped && selectedView === 'all' && ` (مجمع ${order.orderIds.length} طلبات)`}
                      </h3>

                      {order.isGrouped && order.orderIds.length > 1 && (
                        <select
                          value={selectedView}
                          onChange={e => handleViewChange(groupKey, e.target.value)}
                          className="p-2 rounded-xl bg-slate-800/60 text-white text-sm border border-slate-600 focus:outline-none focus:border-red-500 mb-1 w-full"
                        >
                          <option value="all">كل الطلبات (مجمع)</option>
                          {order.groupOrders.map(singleOrder => (
                            <option key={singleOrder._id} value={String(singleOrder.orderNumber)}>
                              طلب #{singleOrder.orderNumber} فقط
                            </option>
                          ))}
                        </select>
                      )}

                      <div className="flex flex-col gap-2 text-sm md:text-xs leading-5">
                        <div className="flex justify-between items-start overflow-hidden">
                          <span className="text-slate-400 flex-shrink-0">العميل:</span>
                          <span className="text-white font-medium text-right overflow-hidden text-ellipsis whitespace-nowrap flex-1 ml-2">
                            {order.user?.name || 'زائر'}
                          </span>
                        </div>

                        <div className="flex justify-between items-start overflow-hidden">
                          <span className="text-slate-400 flex-shrink-0">الهاتف:</span>
                          <span className="text-white font-medium text-right overflow-hidden text-ellipsis whitespace-nowrap flex-1 ml-2">
                            {order.user?.phone || '-'}
                          </span>
                        </div>

                        <div className="flex justify-between items-start overflow-hidden">
                          <span className="text-slate-400 flex-shrink-0">العنوان:</span>
                          <span className="text-white font-medium text-right overflow-hidden text-ellipsis whitespace-nowrap flex-1 ml-2">
                            {order.groupAddress || order.address || '-'}
                          </span>
                        </div>

                        <div className="flex justify-between items-start overflow-hidden">
                          <span className="text-slate-400 flex-shrink-0">التاجر:</span>
                          <span className="text-white font-medium text-right overflow-hidden text-ellipsis whitespace-nowrap flex-1 ml-2">
                            {order.vendor?.name || order.vendorName || '-'}
                          </span>
                        </div>

                        <div className="flex justify-between items-center">
                          <span className="text-slate-300">إجمالي الكمية:</span>
                          <span className="text-red-400 font-bold">{displayedTotalQuantity} كرتونة</span>
                        </div>

                        {(userRole === 'vendor' || userRole === 'admin') && (
                          <div className="flex justify-between items-center">
                            <span className="text-slate-300">عدد الطلبات السابقة:</span>
                            <span className="text-red-400 font-bold">{getPreviousOrdersCount(order.user?._id)}</span>
                          </div>
                        )}

                        <div className="flex justify-between items-center">
                          <span className="text-slate-300">الحالة:</span>
                          <span className={`font-bold ${statusColor}`}>
                            {displayedStatus === 'pending' ? 'تحت المراجعة' :
                             displayedStatus === 'shipped' ? 'جاري الشحن' :
                             displayedStatus === 'delivered' ? 'تم التسليم' : 'مرفوض'}
                          </span>
                        </div>

                        <div className="flex justify-between items-center">
                          <span className="text-slate-300">تاريخ الطلب:</span>
                          <span className="text-red-300">
                            {new Date(displayedCreatedAt).toLocaleDateString('ar-EG')}
                          </span>
                        </div>
                      </div>

                      {/* جدول تفاصيل الفاتورة */}
                      <div className="mt-3 bg-slate-800/50 rounded-xl p-3">
                        <h4 className="text-sm font-bold text-red-400 mb-2 text-right">تفاصيل الفاتورة</h4>
                        <div className="overflow-x-auto max-h-48">
                          <table className="w-full min-w-[400px] text-xs text-right border-collapse table-auto md:table-fixed">
                            <thead>
                              <tr className="border-b border-slate-600">
                                <th className="pb-2 pr-2 w-1/4">الموديل</th>
                                <th className="pb-2 px-2 w-1/6">الكمية</th>
                                <th className="pb-2 px-2 w-1/4">سعر الكرتونة</th>
                                <th className="pb-2 pl-2 w-1/4">الإجمالي</th>
                                {canRemoveItems && <th className="pb-2 pl-2 w-1/6">إجراء</th>}
                              </tr>
                            </thead>
                            <tbody>
                              {displayedItems.map((item, idx) => {
                                const itemTotal = (item.priceAtOrder || 0) * (item.quantity || 1);
                                return (
                                  <tr key={idx} className="border-b border-slate-700/50">
                                    <td className="py-2 pr-2 line-clamp-1 overflow-hidden text-ellipsis whitespace-nowrap">
                                      {item.nameAtOrder || item.product?.name || 'غير معروف'}
                                    </td>
                                    <td className="py-2 px-2 text-center overflow-hidden text-ellipsis whitespace-nowrap">{item.quantity || 1}</td>
                                    <td className="py-2 px-2 overflow-hidden text-ellipsis whitespace-nowrap">{(item.priceAtOrder || 0).toLocaleString()} جنيه</td>
                                    <td className="py-2 pl-2 font-bold text-red-400 overflow-hidden text-ellipsis whitespace-nowrap">
                                      {itemTotal.toLocaleString()} جنيه
                                    </td>
                                    {canRemoveItems && (
                                      <td className="py-2 pl-2 overflow-hidden text-ellipsis whitespace-nowrap">
                                        <button
                                          onClick={() => handleRemoveItem(displayedOrderForActions._id, item._id)}
                                          className="text-red-500 hover:text-red-300 text-xs font-bold"
                                        >
                                          حذف
                                        </button>
                                      </td>
                                    )}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        <div className="mt-3 pt-2 border-t border-slate-600 text-right">
                          <p className="text-base md:text-lg font-extrabold text-red-500">
                            الإجمالي الكلي: {orderTotalPrice.toLocaleString()} جنيه مصري
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* أزرار التحكم (ثابتة تحت) */}
                  <div className="p-3 border-t border-slate-700 flex items-center justify-between flex-wrap gap-2 bg-slate-900/60">
                    <button
                      onClick={() => openMessages(displayedOrderForActions)}
                      className="relative"
                    >
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center shadow-lg ${displayedUnreadCount > 0 ? 'bg-gradient-to-r from-red-600 to-red-700 animate-pulse' : 'bg-gradient-to-r from-gray-600 to-gray-700'}`}>
                        <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                        </svg>
                      </div>
                      {displayedUnreadCount > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 bg-red-600 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center animate-bounce">
                          {displayedUnreadCount > 99 ? '99+' : displayedUnreadCount}
                        </span>
                      )}
                    </button>

                    <div className="flex gap-1.5 flex-wrap">
                      {userRole === 'admin' && (
                        <>
                          <button
                            onClick={() => handleEditOrder(displayedOrderForActions)}
                            className="px-3 py-1.5 rounded-xl text-white font-bold bg-gradient-to-r from-blue-600 to-blue-700 shadow-lg text-xs"
                          >
                            تعديل
                          </button>
                          <button
                            onClick={() => handleDeleteOrder(displayedOrderForActions.orderIds || [displayedOrderForActions._id])}
                            className="px-3 py-1.5 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-700 shadow-lg text-xs"
                          >
                            حذف الطلب
                          </button>
                        </>
                      )}
                      {userRole === 'vendor' && (
                        <select
                          value={displayedStatus}
                          onChange={e => handleUpdateStatus(displayedOrderForActions.orderIds || [displayedOrderForActions._id], e.target.value)}
                          className="p-1.5 rounded-xl bg-slate-800/60 text-white text-xs border border-slate-600 focus:outline-none focus:border-red-500"
                        >
                          <option value="pending">تحت المراجعة</option>
                          <option value="shipped">جاري الشحن</option>
                          <option value="delivered">تم التسليم</option>
                          <option value="rejected">مرفوض</option>
                        </select>
                      )}
                      {userRole === 'customer' && displayedStatus === 'pending' && (
                        <>
                          <button
                            onClick={() => handleEditOrder(displayedOrderForActions)}
                            className="px-3 py-1.5 rounded-xl text-white font-bold bg-gradient-to-r from-blue-600 to-blue-700 shadow-lg text-xs"
                          >
                            تعديل العنوان
                          </button>
                          <button
                            onClick={() => handleDeleteOrder(displayedOrderForActions._id)}
                            className="px-3 py-1.5 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-700 shadow-lg text-xs"
                          >
                            حذف الطلب
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!loading && total > limit && (
          <div className="flex justify-center gap-6 mt-10">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-8 py-4 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-700 shadow-lg disabled:opacity-50"
            >
              السابق
            </button>
            <span className="text-xl text-red-300 self-center">
              صفحة {page} من {Math.ceil(total / limit)}
            </span>
            <button
              onClick={() => setPage(p => p + 1)}
              disabled={page * limit >= total}
              className="px-8 py-4 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-700 shadow-lg disabled:opacity-50"
            >
              التالي
            </button>
          </div>
        )}

        {selectedMedia && (
          <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-[999999] p-4" onClick={closeMedia}>
            <div className="relative max-w-4xl max-h-screen" onClick={e => e.stopPropagation()}>
              <img src={selectedMedia.url} alt="" className="max-w-full max-h-screen rounded-2xl shadow-2xl" />
              <button
                onClick={closeMedia}
                className="absolute top-4 right-4 bg-red-600 text-white w-10 h-10 rounded-full flex items-center justify-center text-xl shadow-lg hover:bg-red-700 transition"
              >
                X
              </button>
            </div>
          </div>
        )}

        {editOrder && (
          <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-[999999] p-4" onClick={() => setEditOrder(null)}>
            <div className="bg-slate-900/95 backdrop-blur-xl p-8 rounded-2xl shadow-2xl border border-slate-700/50 max-w-2xl w-full" onClick={e => e.stopPropagation()}>
              <h2 className="text-2xl font-bold text-red-400 mb-6 text-center">تعديل الطلب</h2>
              <input
                type="text"
                placeholder="العنوان"
                value={editForm.address}
                onChange={e => setEditForm({ address: e.target.value })}
                className="w-full p-4 mb-4 bg-slate-800/60 border border-slate-600 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:border-red-500"
              />
              <div className="flex gap-3 mt-6">
                <button
                  onClick={handleEditSubmit}
                  className="flex-1 py-3 rounded-xl text-white font-bold bg-gradient-to-r from-red-600 to-red-700 shadow-lg transition"
                >
                  حفظ
                </button>
                <button
                  onClick={() => setEditOrder(null)}
                  className="flex-1 py-3 rounded-xl text-white font-bold bg-gradient-to-r from-gray-600 to-gray-700 shadow-lg transition"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        )}

        {/* الشات الكامل */}
        {isChatOpen && selectedOrderForMessages && (
          <div className="fixed inset-0 z-[9999999] flex flex-col bg-[#e5ddd5]">
            <div className="fixed top-0 left-0 right-0 bg-red-600 px-4 py-4 flex items-center gap-3 shadow-2xl z-[10000000] border-b border-red-700" style={{ paddingTop: 'env(safe-area-inset-top, 20px)' }}>
              <button onClick={closeMessages} className="text-white p-2">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <div className="w-10 h-10 bg-gray-400 rounded-full overflow-hidden">
                <img
                  src={`${process.env.REACT_APP_API_URL}/Uploads/${selectedOrderForMessages.items?.[0]?.selectedImage || 'placeholder.jpg'}`}
                  alt="صورة الطلب"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 text-right">
                <h3 className="font-semibold text-white text-base truncate">
                  طلب #{selectedOrderForMessages.orderNumber}
                </h3>
                <p className="text-xs text-gray-200 truncate">
                  {userRole === 'customer'
                    ? `التاجر: ${selectedOrderForMessages.vendor?.name || selectedOrderForMessages.vendorName}`
                    : `العميل: ${selectedOrderForMessages.user?.name || 'زائر'}`
                  }
                </p>
              </div>
            </div>

            <div
              ref={chatContainerRef}
              onScroll={handleChatScroll}
              className="flex-1 overflow-y-auto bg-[#e5ddd5] px-2 py-6"
              style={{
                paddingTop: 'calc(80px + env(safe-area-inset-top, 20px))',
                paddingBottom: 'env(safe-area-inset-bottom, 20px)'
              }}
            >
              <div className="max-w-4xl mx-auto space-y-3">
                {selectedOrderForMessages.messages?.map((msg, i) => {
                  const isMyMessage = msg.from === userRole;
                  return (
                    <div key={i} className={`flex ${isMyMessage ? 'justify-end' : 'justify-start'}`}>
                      <div className={`relative max-w-[85%] px-4 py-2 rounded-lg text-sm ${isMyMessage ? 'bg-[#dcf8c6] text-black' : 'bg-white text-black'}`}>
                        {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                        {msg.image && (
                          <img
                            src={`${process.env.REACT_APP_API_URL}/Uploads/${msg.image}`}
                            alt="صورة"
                            className="mt-2 max-w-full rounded cursor-pointer"
                            onClick={() => openMedia(msg.image)}
                          />
                        )}
                        <div className={`flex items-center gap-1 mt-1 text-xs ${isMyMessage ? 'text-[#667781]' : 'text-gray-600'}`}>
                          <span>{new Date(msg.timestamp).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span>
                          {isMyMessage && <span className={msg.isRead ? 'text-blue-600' : 'text-gray-600'}>{msg.isRead ? '✓✓' : '✓'}</span>}
                        </div>
                        <div className={`absolute bottom-0 ${isMyMessage ? 'right-0' : 'left-0'} w-3 h-3`} style={{
                          background: isMyMessage ? '#dcf8c6' : 'white',
                          clipPath: isMyMessage ? 'polygon(100% 0, 0 0, 100% 100%)' : 'polygon(0 0, 100% 0, 0 100%)',
                          transform: isMyMessage ? 'translateX(1px)' : 'translateX(-1px)',
                        }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {showNewMessageBanner && (
                <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[999999]">
                  <button onClick={scrollToBottom} className="bg-white text-gray-800 px-4 py-2 rounded-full shadow-lg flex items-center gap-2 text-sm">
                    رسالة جديدة
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                    </svg>
                  </button>
                </div>
              )}
            </div>

            {userRole !== 'admin' && (
              <div className="bg-[#f0f2f5] p-3 pb-safe flex-shrink-0">
                {newImagePreview && (
                  <div className="mx-2 mb-2 bg-white rounded-lg p-2 flex items-center gap-3">
                    <img src={newImagePreview} alt="معاينة" className="w-20 h-20 object-cover rounded" />
                    <button onClick={() => { setNewImage(null); setNewImagePreview(null); }} className="text-red-600 text-3xl">×</button>
                  </div>
                )}
                {showEmojiPicker && (
                  <div className="absolute bottom-16 left-2 right-2 z-[10000000] bg-white rounded-lg shadow-2xl overflow-hidden">
                    <Picker onEmojiClick={onEmojiClick} native />
                  </div>
                )}
                <form onSubmit={handleSendMessage} className="flex items-center gap-2 bg-white rounded-full px-3 py-2 shadow-md">
                  <button type="button" onClick={() => setShowEmojiPicker(p => !p)} className="text-gray-600 p-2">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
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
                    <input type="file" accept="image/*" onChange={e => setNewImage(e.target.files[0] || null)} className="hidden" />
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                    </svg>
                  </label>
                  <button
                    type="submit"
                    className="bg-red-600 text-white rounded-full p-3 flex items-center justify-center shrink-0"
                    style={{ minWidth: '48px', minHeight: '48px' }}
                    disabled={!newMessage.trim() && !newImage}
                  >
                    <svg className="w-6 h-6 text-white -rotate-45" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                    </svg>
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {totalUnread > 0 && showFloatingChatButton && (
          <button
            onClick={() => {
              const orderWithUnread = orders.find(o => o.unreadCount > 0);
              if (orderWithUnread) openMessages(orderWithUnread);
            }}
            className="fixed bottom-6 right-6 z-[9999] w-16 h-16 bg-red-600 rounded-full shadow-2xl flex items-center justify-center"
            style={{ bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))' }}
          >
            <svg className="w-9 h-9 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <span className="absolute -top-2 -right-2 bg-red-600 text-white text-xs font-bold rounded-full w-7 h-7 flex items-center justify-center">
              {totalUnread > 99 ? '99+' : totalUnread}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};

export default Orders;
