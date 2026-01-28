import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { useNavigate, useLocation } from 'react-router-dom';
import { useSocket } from "../context/SocketContext";

const DARK_BG = "#0F0F0F";
const DARK_SIDEBAR = "#121212";
const DARK_MESSAGE_FROM_ME = "#1E3A5F";
const DARK_MESSAGE_FROM_OTHER = "#252525";
const DARK_TEXT = "#E0E0E0";
const DARK_BORDER = "#333333";
const DARK_INPUT_BG = "#1A1A1A";
const PRIMARY_BLUE = "#60A5FA";
const SECONDARY_BLUE = "#3B82F6";
const SCROLL_BG = "#374151";
const API_BASE_URL = process.env.REACT_APP_API_URL || "https://shoesnet.online";
const AVATAR_BG = "1E40AF";
const AVATAR_COLOR = "E0F2FE";

const Chats = () => {
  const { socket, isConnected } = useSocket() || {};

  const [otherUsers, setOtherUsers] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [selectedConv, setSelectedConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [image, setImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [userId, setUserId] = useState(null);
  const [searchConv, setSearchConv] = useState("");
  const [searchUsers, setSearchUsers] = useState("");
  const [totalUnread, setTotalUnread] = useState(0);
  const [showFloatingButton, setShowFloatingButton] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [myProfile, setMyProfile] = useState(null);

  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const [shouldAutoScroll, setShouldAutoScroll] = useState(true);

  // ── منطق صوت الإشعار ── مطابق قدر الإمكان لما في Home.js
  const notificationSoundRef = useRef(null);
  const previousUnreadCountRef = useRef(0);

  useEffect(() => {
    notificationSoundRef.current = new Audio('/messenger.mp3');
    notificationSoundRef.current.preload = 'auto';
  }, []);

  const playNotificationSound = useCallback(() => {
    const sound = notificationSoundRef.current;
    if (!sound) return;

    sound.currentTime = 0;
    sound.play().catch(e => {
      console.log('تم منع تشغيل الصوت (يتطلب تفاعل المستخدم)', e);
    });
  }, []);

  // مراقبة التغيير في عدد الرسائل غير المقروءة → تشغيل الصوت عند الزيادة
  useEffect(() => {
    const currentUnread = totalUnread;

    if (currentUnread > previousUnreadCountRef.current && currentUnread > 0) {
      playNotificationSound();
    }

    previousUnreadCountRef.current = currentUnread;
  }, [totalUnread, playNotificationSound]);

  // محاولة فتح قفل الصوت عند أول تفاعل (نفس ما في Home)
  useEffect(() => {
    const unlockAudio = () => {
      const sound = notificationSoundRef.current;
      if (!sound) return;

      sound.play()
        .then(() => {
          sound.pause();
          sound.currentTime = 0;
          // نلغي الـ listeners بعد أول نجاح
          document.removeEventListener('click', unlockAudio);
          document.removeEventListener('touchstart', unlockAudio);
        })
        .catch(() => {
          // نستمر في المحاولة في كل click/touch
        });
    };

    document.addEventListener('click', unlockAudio);
    document.addEventListener('touchstart', unlockAudio);

    return () => {
      document.removeEventListener('click', unlockAudio);
      document.removeEventListener('touchstart', unlockAudio);
    };
  }, []);

  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }
    try {
      const payload = JSON.parse(atob(token.split(".")[1]));
      setUserRole(payload.role || "customer");
      setUserId(payload.id || payload._id || payload.userId);
      axios
        .get(`${API_BASE_URL}/api/profile`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        .then((res) => setMyProfile(res.data))
        .catch(() => setMyProfile(null));
    } catch {
      setUserRole("customer");
    }
  }, [navigate]);

  useEffect(() => {
    if (!userRole) return;
    const fetchData = async () => {
      try {
        setLoading(true);
        setError(null);
        const convsRes = await axios.get(`${API_BASE_URL}/api/conversations`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        const convs = convsRes.data || [];
        setConversations(convs);
        const initialTotal = convs.reduce((sum, conv) => sum + (conv.unreadCount || 0), 0);
        setTotalUnread(initialTotal);
        setShowFloatingButton(initialTotal > 0);
        if (userRole === "customer") {
          const vendorsRes = await axios.get(`${API_BASE_URL}/api/vendors`, {
            headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
          });
          setOtherUsers(vendorsRes.data || []);
        } else if (userRole === "vendor") {
          const customersRes = await axios.get(`${API_BASE_URL}/api/customers`, {
            headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
          });
          setOtherUsers(customersRes.data || []);
        }
      } catch (err) {
        setError(err.response?.data?.message || err.message || "حدث خطأ غير متوقع");
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [userRole]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const convIdFromNotification = params.get("convId");
    if (convIdFromNotification && conversations.length > 0) {
      const targetConv = conversations.find((c) => c._id === convIdFromNotification);
      if (targetConv) {
        selectConversation(targetConv);
        navigate("/chats", { replace: true });
      }
    }
  }, [location.search, conversations, navigate]);

  useEffect(() => {
    if (!showModal || !shouldAutoScroll) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, showModal, shouldAutoScroll]);

  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleNewMessage = (msg) => {
      if (selectedConv?._id && msg.conversationId === selectedConv._id) {
        setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
        if (!msg.isRead) markAsRead(selectedConv._id);
        setShouldAutoScroll(true);
      } else {
        setConversations((prev) =>
          prev.map((c) =>
            c._id === msg.conversationId ? { ...c, unreadCount: (c.unreadCount || 0) + 1 } : c
          )
        );
        setTotalUnread((prev) => prev + 1);
        setShowFloatingButton(true);
      }
    };

    const handleMessagesUpdated = (updatedMessages) => {
      if (selectedConv?._id) {
        setMessages(updatedMessages || []);
        if (updatedMessages.some((m) => !m.isRead)) markAsRead(selectedConv._id);
        setShouldAutoScroll(true);
      }
    };

    const handleInitialMessages = ({ conversationId, messages: initialMsgs }) => {
      if (conversationId === selectedConv?._id) {
        setMessages(initialMsgs || []);
        if (initialMsgs?.some((m) => !m.isRead)) markAsRead(conversationId);
        setShouldAutoScroll(true);
      }
    };

    const handleUnreadConvUpdate = ({ convId, unreadCount }) => {
      setConversations((prev) =>
        prev.map((c) => (c._id === convId ? { ...c, unreadCount } : c))
      );
      const newTotal = conversations.reduce(
        (sum, c) => sum + (c._id === convId ? unreadCount : c.unreadCount || 0),
        0
      );
      setTotalUnread(newTotal);
      setShowFloatingButton(newTotal > 0);
      if (selectedConv?._id === convId && unreadCount > 0) markAsRead(convId);
    };

    const handleConversationUpdated = (updatedConv) => {
      setConversations((prev) =>
        prev.map((c) => (c._id === updatedConv._id ? updatedConv : c))
      );
      if (selectedConv?._id === updatedConv._id) {
        setSelectedConv(updatedConv);
        setMessages(updatedConv.messages || []);
        if (updatedConv.unreadCount > 0) markAsRead(updatedConv._id);
        setShouldAutoScroll(true);
      }
      const newTotal = conversations.reduce(
        (sum, c) =>
          sum +
          (c._id === updatedConv._id ? updatedConv.unreadCount || 0 : c.unreadCount || 0),
        0
      );
      setTotalUnread(newTotal);
      setShowFloatingButton(newTotal > 0);
    };

    socket.on("newMessage", handleNewMessage);
    socket.on("messagesUpdated", handleMessagesUpdated);
    socket.on("initialMessages", handleInitialMessages);
    socket.on("unreadConvUpdate", handleUnreadConvUpdate);
    socket.on("conversationUpdated", handleConversationUpdated);

    return () => {
      socket.off("newMessage", handleNewMessage);
      socket.off("messagesUpdated", handleMessagesUpdated);
      socket.off("initialMessages", handleInitialMessages);
      socket.off("unreadConvUpdate", handleUnreadConvUpdate);
      socket.off("conversationUpdated", handleConversationUpdated);
    };
  }, [socket, isConnected, selectedConv?._id, conversations]);

  useEffect(() => {
    const interval = setInterval(async () => {
      if (!userRole || showModal) return;
      try {
        const res = await axios.get(`${API_BASE_URL}/api/conversations`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        const convs = res.data || [];
        const newTotal = convs.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
        if (newTotal !== totalUnread || convs.length !== conversations.length) {
          setConversations(convs);
          setTotalUnread(newTotal);
          setShowFloatingButton(newTotal > 0);
          if (selectedConv?._id) {
            const updated = convs.find((c) => c._id === selectedConv._id);
            if (updated) {
              setSelectedConv(updated);
              setMessages(updated.messages || []);
              if (updated.unreadCount > 0) markAsRead(updated._id);
              setShouldAutoScroll(false);
            }
          }
        }
      } catch (err) {
        // silent fail
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [userRole, totalUnread, selectedConv?._id, conversations.length, showModal]);

  useEffect(() => {
    if (!selectedConv?._id || !userRole) return;

    const pollSingleConversation = async () => {
      try {
        const res = await axios.get(`${API_BASE_URL}/api/conversations/${selectedConv._id}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        const updatedConv = res.data;
        if (updatedConv) {
          setMessages(updatedConv.messages || []);
          setConversations((prev) =>
            prev.map((c) =>
              c._id === updatedConv._id ? { ...c, ...updatedConv } : c
            )
          );
          setSelectedConv((prev) => ({ ...prev, ...updatedConv }));
          setTotalUnread((prevTotal) => {
            const oldUnread =
              conversations.find((c) => c._id === updatedConv._id)?.unreadCount || 0;
            const newUnread = updatedConv.unreadCount || 0;
            const diff = newUnread - oldUnread;
            return prevTotal + diff;
          });
          if (updatedConv.unreadCount > 0) markAsRead(updatedConv._id);
          setShouldAutoScroll(false);
        }
      } catch (err) {
        // silent fail
      }
    };

    pollSingleConversation();
    const interval = setInterval(pollSingleConversation, 3000);
    return () => clearInterval(interval);
  }, [selectedConv?._id, userRole]);

  useEffect(() => {
    if (!socket || !isConnected || !selectedConv?._id) return;
    socket.emit("joinConv", selectedConv._id);
    return () => {
      socket.emit("leaveConv", selectedConv._id);
    };
  }, [socket, isConnected, selectedConv?._id]);

  const onMessagesScroll = () => {
    if (messagesContainerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
      if (scrollHeight - scrollTop - clientHeight < 30) {
        setShouldAutoScroll(true);
      } else {
        setShouldAutoScroll(false);
      }
    }
  };

  const selectConversation = (conv) => {
    setSelectedConv(conv);
    setMessages(conv.messages || []);
    setShowModal(true);
    setShouldAutoScroll(true);
    if (conv.unreadCount > 0) markAsRead(conv._id);
    setShowFloatingButton(false);
  };

  const startChat = async (otherUserId) => {
    if (!userRole || !otherUserId) return;
    try {
      const res = await axios.post(
        `${API_BASE_URL}/api/conversations/${otherUserId}`,
        {},
        {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        }
      );
      const newConv = res.data;
      setConversations((prev) => {
        if (prev.some((c) => c._id === newConv._id)) return prev;
        return [newConv, ...prev];
      });
      selectConversation(newConv);
    } catch {
      setError("فشل في بدء المحادثة");
    }
  };

  const sendMessage = async () => {
    if ((!text.trim() && !image) || !selectedConv || !userId) return;
    const tempId = "temp-" + Date.now();
    const newMsg = {
      _id: tempId,
      from: userRole,
      text: text.trim(),
      image: image ? URL.createObjectURL(image) : null,
      timestamp: new Date().toISOString(),
      isRead: false,
      isDelivered: false,
    };
    setMessages((prev) => [...prev, newMsg]);
    setText("");
    setImage(null);
    setShouldAutoScroll(true);
    const formData = new FormData();
    formData.append("text", newMsg.text);
    if (image) formData.append("image", image);
    try {
      const res = await axios.post(
        `${API_BASE_URL}/api/conversations/${selectedConv._id}/message`,
        formData,
        {
          headers: {
            "Content-Type": "multipart/form-data",
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
        }
      );
      if (res.data?.messages) setMessages(res.data.messages);
    } catch {
      setMessages((prev) => prev.filter((m) => m._id !== tempId));
    }
  };

  const markAsRead = async (convId) => {
    if (!convId) return;
    try {
      const res = await axios.post(
        `${API_BASE_URL}/api/conversations/${convId}/markRead`,
        {},
        {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        }
      );
      if (res.data?.conversation) {
        const updatedConv = res.data.conversation;
        setConversations((prev) =>
          prev.map((c) =>
            c._id === convId ? { ...updatedConv, unreadCount: 0 } : c
          )
        );
        if (selectedConv?._id === convId) {
          setSelectedConv({ ...updatedConv, unreadCount: 0 });
          setMessages(updatedConv.messages || []);
        }
        setTotalUnread((prev) => {
          const oldUnread =
            conversations.find((c) => c._id === convId)?.unreadCount || 0;
          return Math.max(0, prev - oldUnread);
        });
        setShowFloatingButton(totalUnread > 0);
      }
    } catch {}
  };

  const getUserAvatar = (user) => {
    if (!user) {
      return `https://ui-avatars.com/api/?name=مستخدم&background=${AVATAR_BG}&color=${AVATAR_COLOR}&size=70&bold=true&rounded=true&format=svg`;
    }
    const pic = user.profilePicture || user.avatar || "";
    if (pic && pic.trim() !== "") {
      let url = pic;
      if (pic.startsWith("profiles/") || pic.startsWith("avatars/")) {
        url = `${API_BASE_URL}/Uploads/${pic}`;
      } else if (!pic.startsWith("http")) {
        url = `${API_BASE_URL}/Uploads/${pic}`;
      }
      return url;
    }
    const name = user.name || "مستخدم";
    return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=${AVATAR_BG}&color=${AVATAR_COLOR}&size=70&bold=true&rounded=true&format=svg`;
  };

  const getMyAvatar = () =>
    myProfile
      ? getUserAvatar(myProfile)
      : `https://ui-avatars.com/api/?name=أنا&background=${AVATAR_BG}&color=${AVATAR_COLOR}&size=70&bold=true&rounded=true&format=svg`;

  const filteredConversations = conversations.filter((conv) => {
    const otherUser = userRole === "customer" ? conv.vendor : conv.customer;
    const term = searchConv.toLowerCase();
    return !term || otherUser?.name?.toLowerCase().includes(term);
  });

  const filteredOtherUsers = otherUsers.filter((user) => {
    const term = searchUsers.toLowerCase();
    return (
      !term ||
      user.name?.toLowerCase().includes(term) ||
      (user.description && user.description.toLowerCase().includes(term))
    );
  });

  const isCustomer = userRole === "customer";
  const otherSideLabel = isCustomer ? "تاجر" : "عميل";

  const getFloatingAvatar = () => {
    const conv = conversations.find((c) => (c.unreadCount || 0) > 0);
    if (!conv) return getMyAvatar();
    const who = isCustomer ? conv.vendor : conv.customer;
    return getUserAvatar(who);
  };

  const isMobile = typeof window !== "undefined" ? window.innerWidth < 768 : false;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-[#0F0F0F] text-blue-400 font-bold">
        جاري التحميل...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-center text-red-400 bg-[#0F0F0F] h-screen flex flex-col items-center justify-center">
        <span className="mb-4">{error}</span>
        <button
          onClick={() => window.location.reload()}
          className="px-6 py-3 bg-blue-600 text-white rounded-lg shadow-lg hover:bg-blue-700 transition"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className="w-full h-screen flex font-[Tajawal]"
      style={{ background: DARK_BG }}
    >
      {(!isMobile || !showModal) && (
        <aside
          className="w-full md:w-72 min-w-[270px] border-r flex flex-col h-full shadow-md"
          style={{ background: DARK_SIDEBAR, borderColor: DARK_BORDER }}
        >
          <div className="p-4 flex items-center gap-1 border-b" style={{ borderColor: DARK_BORDER }}>
            <h2 className="text-lg font-extrabold text-blue-400 flex-1">المحادثات</h2>
            <input
              type="text"
              placeholder="بحث..."
              value={searchConv}
              onChange={(e) => setSearchConv(e.target.value)}
              className="p-2 rounded-full bg-[#1A1A1A] text-gray-300 text-sm focus:outline-none focus:bg-[#222] border border-gray-700 focus:border-blue-500"
            />
          </div>
          <div className="flex-1 overflow-y-auto" style={{ scrollbarColor: `${SCROLL_BG} ${DARK_SIDEBAR}` }}>
            {filteredConversations.length === 0 ? (
              <div className="py-8 text-center text-gray-500 text-base">
                {searchConv ? "لا توجد نتائج بحث" : "لا توجد محادثات"}
              </div>
            ) : (
              <ul>
                {filteredConversations.map((conv) => {
                  const otherUser = isCustomer ? conv.vendor : conv.customer;
                  return (
                    <li
                      key={conv._id}
                      className={`flex items-center gap-2 px-4 py-3 cursor-pointer rounded-xl transition mb-1 hover:bg-[#1E1E1E] ${
                        selectedConv?._id === conv._id && showModal ? "bg-[#1E3A5F]" : ""
                      }`}
                      onClick={() => selectConversation(conv)}
                    >
                      <img
                        src={getUserAvatar(otherUser)}
                        alt="avatar"
                        className="w-11 h-11 rounded-full object-cover border-2 border-blue-800"
                        onError={(e) => {
                          e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                            otherUser?.name || "مستخدم"
                          )}&background=${AVATAR_BG}&color=${AVATAR_COLOR}&size=70&bold=true&rounded=true&format=svg`;
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="truncate font-bold text-base text-gray-200">
                          {otherUser?.name || "مستخدم"}
                        </div>
                        <div className="text-xs text-gray-500 truncate max-w-xs">
                          {conv.messages?.length > 0
                            ? conv.messages[conv.messages.length - 1]?.text
                            : "ابدأ المحادثة الآن"}
                        </div>
                      </div>
                      {conv.unreadCount > 0 && (
                        <span className="ml-1 bg-blue-600 text-white text-[12px] font-extrabold rounded-full min-w-7 h-7 flex items-center justify-center shadow border border-blue-400">
                          {conv.unreadCount > 99 ? "99+" : conv.unreadCount}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="border-t bg-[#1A1A1A]" style={{ borderColor: DARK_BORDER }}>
            <div className="p-4 flex items-center gap-1">
              <h2 className="text-base font-bold text-gray-300 flex-1">
                ابدأ محادثة مع {otherSideLabel}
              </h2>
              <input
                type="text"
                placeholder={`بحث عن ${otherSideLabel}...`}
                value={searchUsers}
                onChange={(e) => setSearchUsers(e.target.value)}
                className="p-2 rounded-full bg-[#222] text-gray-300 text-sm focus:outline-none focus:bg-[#2A2A2A] border border-gray-700 focus:border-blue-500"
              />
            </div>
            <div className="max-h-32 overflow-y-auto px-2 pb-3">
              {filteredOtherUsers.length === 0 ? (
                <div className="py-4 text-center text-gray-500">
                  {searchUsers
                    ? `لا يوجد ${otherSideLabel} يطابق البحث`
                    : `لا يوجد ${otherSideLabel} متاحين الآن`}
                </div>
              ) : (
                <ul>
                  {filteredOtherUsers.map((user) => (
                    <li
                      key={user._id}
                      className={`flex items-center gap-2 px-4 py-2 rounded-xl cursor-pointer hover:bg-[#1E1E1E] transition mb-[2px] ${
                        selectedConv &&
                        (isCustomer
                          ? selectedConv.vendor?._id === user._id
                          : selectedConv.customer?._id === user._id) &&
                        showModal
                          ? "bg-[#1E3A5F]"
                          : ""
                      }`}
                      onClick={() => startChat(user._id)}
                    >
                      <img
                        src={getUserAvatar(user)}
                        alt="avatar"
                        className="w-9 h-9 rounded-full object-cover border border-blue-800"
                        onError={(e) => {
                          e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                            user.name || "مستخدم"
                          )}&background=${AVATAR_BG}&color=${AVATAR_COLOR}&size=70&bold=true&rounded=true&format=svg`;
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="truncate font-medium text-blue-300">{user.name}</div>
                        {user.description && (
                          <div className="text-xs text-gray-600 truncate">{user.description}</div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </aside>
      )}

      {(showModal && selectedConv) && (
        <div
          className={
            isMobile
              ? "fixed inset-0 z-50 flex flex-col h-screen w-screen"
              : "flex-1 flex flex-col bg-[#0F0F0F] h-full"
          }
          style={{ background: DARK_BG }}
        >
          <div
            className={
              isMobile
                ? "w-full h-full flex flex-col relative"
                : "w-full md:max-w-2xl mx-auto flex flex-col h-full md:h-[99vh] relative border border-gray-800 rounded-2xl"
            }
            style={isMobile ? { borderRadius: 0, border: "none" } : {}}
          >
            <div
              className="flex items-center px-4 py-3 border-b gap-2 sticky top-0 z-20"
              style={{ background: DARK_SIDEBAR, borderColor: DARK_BORDER }}
            >
              <img
                src={getUserAvatar(isCustomer ? selectedConv.vendor : selectedConv.customer)}
                alt="avatar"
                className="w-12 h-12 rounded-full object-cover border-2 border-blue-800"
                onError={(e) => {
                  e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                    (isCustomer ? selectedConv.vendor : selectedConv.customer)?.name || "مستخدم"
                  )}&background=${AVATAR_BG}&color=${AVATAR_COLOR}&size=70&bold=true&rounded=true&format=svg`;
                }}
              />
              <div className="flex-1 min-w-0">
                <span className="font-bold text-gray-200 text-lg">
                  {isCustomer ? selectedConv.vendor?.name : selectedConv.customer?.name}
                </span>
              </div>
              <button
                onClick={() => markAsRead(selectedConv._id)}
                className="px-3 py-1 bg-blue-900/40 text-blue-300 rounded-full text-xs hover:bg-blue-800/60 transition border border-blue-800"
                style={{ minWidth: 80 }}
              >
                تمييز كمقروء
              </button>
              <button
                onClick={() => setShowModal(false)}
                className="hover:bg-gray-800 p-2 rounded-full transition"
                tabIndex={-1}
                title="إغلاق"
                aria-label="إغلاق"
              >
                <svg width={20} height={20} viewBox="0 0 22 22" fill="none">
                  <path stroke="#aaa" strokeWidth={2} strokeLinecap="round" d="M7 7l8 8M15 7l-8 8" />
                </svg>
              </button>
            </div>

            <div
              className="flex-1 px-3 py-4 overflow-y-auto relative"
              ref={messagesContainerRef}
              onScroll={onMessagesScroll}
              style={{ scrollbarColor: `${SCROLL_BG} ${DARK_BG}` }}
            >
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-gray-500 font-medium">
                  لا توجد رسائل بعد. ابدأ المحادثة!
                </div>
              ) : (
                messages.map((msg, idx) => {
                  const fromMe =
                    (isCustomer && msg.from === "customer") ||
                    (!isCustomer && msg.from === "vendor");
                  return (
                    <div
                      key={msg._id || idx}
                      className={`flex w-full mb-4 ${fromMe ? "justify-end" : "justify-start"}`}
                    >
                      {!fromMe && (
                        <img
                          src={getUserAvatar(isCustomer ? selectedConv.vendor : selectedConv.customer)}
                          alt="avatar"
                          className="w-8 h-8 rounded-full object-cover mr-2 border border-gray-700"
                          onError={(e) => {
                            e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                              (isCustomer ? selectedConv.vendor : selectedConv.customer)?.name || "مستخدم"
                            )}&background=${AVATAR_BG}&color=${AVATAR_COLOR}&size=70&bold=true&rounded=true&format=svg`;
                          }}
                        />
                      )}
                      <div
                        className={`max-w-[75%] flex flex-col rounded-2xl px-4 py-3 shadow-sm ${
                          fromMe ? "bg-[#1E3A5F] text-gray-100" : "bg-[#252525] text-gray-200"
                        }`}
                      >
                        {msg.image && (
                          <div className="mb-2">
                            <img
                              src={
                                msg.image.includes("blob:")
                                  ? msg.image
                                  : `${API_BASE_URL}/Uploads/${msg.image}`
                              }
                              alt="مرفق"
                              className="max-w-[180px] rounded-lg shadow border border-gray-700"
                            />
                          </div>
                        )}
                        <span className="text-[15px] leading-relaxed">{msg.text}</span>
                        <div className="text-xs mt-1 opacity-60 text-right">
                          {new Date(msg.timestamp).toLocaleString("ar-EG")}
                        </div>
                      </div>
                      {fromMe && (
                        <img
                          src={getMyAvatar()}
                          alt="me"
                          className="w-8 h-8 rounded-full object-cover ml-2 border border-gray-700"
                          onError={(e) => {
                            e.target.src = `https://ui-avatars.com/api/?name=أنا&background=${AVATAR_BG}&color=${AVATAR_COLOR}&size=70&bold=true&rounded=true&format=svg`;
                          }}
                        />
                      )}
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            <div
              className="flex flex-row items-center px-3 py-3 border-t gap-2"
              style={{ background: DARK_SIDEBAR, borderColor: DARK_BORDER }}
            >
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="اكتب رسالة..."
                className="flex-1 min-w-0 p-3 bg-[#1A1A1A] border border-gray-700 rounded-full text-gray-200 focus:outline-none focus:border-blue-500 focus:bg-[#222]"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
              />
              <label className="cursor-pointer">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setImage(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <span className="p-3 bg-gray-800 rounded-full hover:bg-gray-700 transition">
                  <svg className="w-6 h-6 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15.172 7l-6.586 6.586a2 2 0 00-.586 1.414V21h2a2 2 0 002-2v-4.172l6.414-6.414a2 2 0 00-2.828-2.828z"
                    />
                  </svg>
                </span>
              </label>
              <button
                onClick={sendMessage}
                disabled={!text.trim() && !image}
                className="p-3 px-4 bg-gradient-to-r from-blue-600 to-blue-500 text-white rounded-full font-medium shadow-md hover:from-blue-500 hover:to-blue-400 disabled:opacity-50 disabled:cursor-not-allowed transition whitespace-nowrap"
              >
                إرسال
              </button>
            </div>
          </div>
        </div>
      )}

      {!showModal && (
        <div className="flex-1 flex flex-col items-center justify-center text-gray-500">
          <img
            src="https://static.xx.fbcdn.net/rsrc.php/y4/r/-PAXP-deijE.gif"
            alt="Messenger"
            style={{ width: 110, opacity: 0.25 }}
          />
        </div>
      )}

      {totalUnread > 0 && showFloatingButton && (
        <button
          onClick={() => {
            const convWithUnread = conversations.find((c) => (c.unreadCount || 0) > 0);
            if (convWithUnread) selectConversation(convWithUnread);
          }}
          className="fixed bottom-8 right-8 z-50 w-16 h-16 rounded-full flex items-center justify-center transition"
          style={{
            boxShadow: "0 8px 32px rgba(0,0,0,0.5), 0 1px 6px 1px rgba(70,130,255,0.23)",
            background: "rgba(22,22,34,0.65)",
            backdropFilter: "blur(10px)",
            border: "4px solid #1939B7",
            transition: "transform 0.2s",
            animation: "floatingBounce 1s infinite",
          }}
        >
          <style>
            {`
              @keyframes floatingBounce {
                0%,100%{transform:scale(1);}
                50%{transform:scale(1.1);}
              }
            `}
          </style>
          <img
            src={getFloatingAvatar()}
            alt="avatar"
            className="w-13 h-13 shadow-xl object-cover rounded-full ring-2 ring-blue-600"
            style={{
              position: "absolute",
              top: 3, left: 3,
              width: "52px", height: "52px",
              zIndex: 11,
              transition: "box-shadow 0.2s",
              boxShadow: "0 4px 20px 2px #2544ad85"
            }}
            onError={(e) => {
              e.target.src = `https://ui-avatars.com/api/?name=إشعار&background=${AVATAR_BG}&color=${AVATAR_COLOR}&size=70&bold=true&rounded=true&format=svg`;
            }}
          />
          <span className="absolute -top-3 -right-2 bg-blue-600 text-white text-sm font-bold rounded-full w-8 h-8 flex items-center justify-center animate-bounce border-2 border-gray-900 shadow-lg">
            {totalUnread > 99 ? "99+" : totalUnread}
          </span>
        </button>
      )}
    </div>
  );
};

export default Chats;
