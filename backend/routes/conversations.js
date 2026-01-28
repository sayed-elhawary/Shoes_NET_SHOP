const express = require('express');
const router = express.Router();
const Conversation = require('../models/Conversation');
const Vendor = require('../models/Vendor');
const Customer = require('../models/Customer');
const auth = require('../middleware/auth');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');

// Multer setup for conversation images
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '..', 'Uploads', 'conversations');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

// دالة مساعدة لحساب عدد الرسائل غير المقروءة لطرف معين
const calculateUnreadCount = (messages = [], userRole) => {
  const fromField = userRole === 'vendor' ? 'customer' : 'vendor';
  return messages.filter(msg => msg.from === fromField && !msg.isRead).length;
};

// GET /api/conversations
// جلب كل المحادثات مع عدد الرسائل غير المقروءة
router.get('/', auth, async (req, res) => {
  try {
    const { id: userId, role } = req.user;
    const query = role === 'customer' ? { customer: userId } : { vendor: userId };
    const conversations = await Conversation.find(query)
      .populate('customer', 'name phone profilePicture')     // ← أضفنا profilePicture هنا
      .populate('vendor', 'name profilePicture')             // ← أضفنا profilePicture هنا
      .sort({ updatedAt: -1 })
      .lean();
    const enriched = conversations.map(conv => ({
      ...conv,
      unreadCount: calculateUnreadCount(conv.messages, role)
    }));
    return res.json(enriched);
  } catch (err) {
    console.error('Error fetching conversations:', err);
    return res.status(500).json({ message: 'خطأ في جلب المحادثات', error: err.message });
  }
});

// GET /api/conversations/:convId
// جلب محادثة واحدة مع الرسائل وعدد الغير مقروء
router.get('/:convId', auth, async (req, res) => {
  try {
    const conversation = await Conversation.findById(req.params.convId)
      .populate('customer', 'name phone profilePicture')     // ← أضفنا profilePicture
      .populate('vendor', 'name profilePicture')             // ← أضفنا profilePicture
      .lean();
    if (!conversation) {
      return res.status(404).json({ message: 'المحادثة غير موجودة' });
    }
    const { id: userId, role } = req.user;
    const isCustomer = role === 'customer' && conversation.customer._id.toString() === userId;
    const isVendor = role === 'vendor' && conversation.vendor._id.toString() === userId;
    if (!isCustomer && !isVendor) {
      return res.status(403).json({ message: 'غير مصرح بالوصول إلى هذه المحادثة' });
    }
    const enriched = {
      ...conversation,
      unreadCount: calculateUnreadCount(conversation.messages, role)
    };
    return res.json(enriched);
  } catch (err) {
    console.error('Error fetching single conversation:', err);
    return res.status(500).json({ message: 'خطأ في جلب المحادثة', error: err.message });
  }
});

// POST /api/conversations/:otherPartyId
// إنشاء محادثة جديدة أو جلب الموجودة
router.post('/:otherPartyId', auth, async (req, res) => {
  try {
    const { id: userId, role } = req.user;
    const otherPartyId = req.params.otherPartyId;
    let customerId, vendorId;
    if (role === 'customer') {
      customerId = userId;
      vendorId = otherPartyId;
    } else if (role === 'vendor') {
      customerId = otherPartyId;
      vendorId = userId;
    } else {
      return res.status(403).json({ message: 'غير مصرح لهذا الدور' });
    }
    // التحقق من وجود الطرف الآخر
    if (role === 'customer') {
      if (!(await Vendor.exists({ _id: vendorId }))) {
        return res.status(404).json({ message: 'التاجر غير موجود' });
      }
    } else {
      if (!(await Customer.exists({ _id: customerId }))) {
        return res.status(404).json({ message: 'العميل غير موجود' });
      }
    }
    let conversation = await Conversation.findOne({
      $or: [
        { customer: customerId, vendor: vendorId },
        { customer: vendorId, vendor: customerId }
      ]
    });
    if (!conversation) {
      conversation = new Conversation({
        customer: customerId,
        vendor: vendorId,
        messages: [],
        updatedAt: new Date()
      });
      await conversation.save();
    }
    const populated = await Conversation.findById(conversation._id)
      .populate('customer', 'name phone profilePicture')     // ← أضفنا profilePicture
      .populate('vendor', 'name profilePicture')             // ← أضفنا profilePicture
      .lean();
    return res.json(populated);
  } catch (err) {
    console.error('Error create/get conversation:', err);
    return res.status(500).json({ message: 'خطأ في إنشاء/جلب المحادثة', error: err.message });
  }
});

// POST /api/conversations/:convId/message
// إرسال رسالة جديدة (نص + صورة اختيارية)
router.post('/:convId/message', auth, upload.single('image'), async (req, res) => {
  let uploadedFilePath = null;
  try {
    const conversation = await Conversation.findById(req.params.convId);
    if (!conversation) return res.status(404).json({ message: 'المحادثة غير موجودة' });
    const { id: userId, role } = req.user;
    const isCustomer = role === 'customer' && conversation.customer.toString() === userId;
    const isVendor = role === 'vendor' && conversation.vendor.toString() === userId;
    if (!isCustomer && !isVendor) {
      return res.status(403).json({ message: 'غير مصرح بإرسال رسالة في هذه المحادثة' });
    }
    const { text } = req.body;
    const imagePath = req.file ? `conversations/${req.file.filename}` : null;
    uploadedFilePath = req.file?.path;
    if (!text?.trim() && !imagePath) {
      if (uploadedFilePath) fs.unlinkSync(uploadedFilePath);
      return res.status(400).json({ message: 'يجب إرسال نص أو صورة على الأقل' });
    }
    const from = isCustomer ? 'customer' : 'vendor';
    const messageObj = {
      from,
      text: text?.trim() || '',
      image: imagePath,
      timestamp: new Date(),
      isDelivered: false,
      isRead: false
    };
    conversation.messages.push(messageObj);
    conversation.updatedAt = new Date();
    await conversation.save();
    // ────────────────────────────────────────────────────────
    // تحديد المستلم + تحديث isDelivered إذا كان أونلاين
    // ────────────────────────────────────────────────────────
    const recipientId = from === 'customer' ? conversation.vendor.toString() : conversation.customer.toString();
    const onlineUsers = req.app.get('onlineUsers');
    const recipientIsOnline = onlineUsers.has(recipientId);
    if (recipientIsOnline) {
      messageObj.isDelivered = true;
      await conversation.save();
    }
    // ملحوظة: لا نرسل push notification خارج التطبيق
    const io = req.app.get('io');
    const room = `conv_${req.params.convId}`;
    const messageWithConvId = {
      ...messageObj,
      _id: messageObj._id || new mongoose.Types.ObjectId().toString(),
      conversationId: req.params.convId
    };
    // إرسال الرسالة الجديدة للغرفة وللمستخدمين مباشرة
    io.to(room).emit('newMessage', messageWithConvId);
    io.to(`user_${conversation.customer}`).emit('newMessage', messageWithConvId);
    io.to(`user_${conversation.vendor}`).emit('newMessage', messageWithConvId);
    // إرسال تحديث كامل للرسائل (احتياطي)
    io.to(room).emit('messagesUpdated', conversation.messages);
    // حساب وإرسال عدد الغير مقروء لكل طرف
    const customerUnread = calculateUnreadCount(conversation.messages, 'customer');
    const vendorUnread = calculateUnreadCount(conversation.messages, 'vendor');
    io.to(`user_${conversation.customer}`).emit('unreadConvUpdate', {
      convId: req.params.convId,
      unreadCount: customerUnread
    });
    io.to(`user_${conversation.vendor}`).emit('unreadConvUpdate', {
      convId: req.params.convId,
      unreadCount: vendorUnread
    });
    // ────────────────────────────────────────────────────────
    // إرسال المحادثة كاملة محدثة لكلا الطرفين
    // حتى يتم تحديث الـ sidebar والـ floating button فورًا
    // ────────────────────────────────────────────────────────
    const populated = await Conversation.findById(conversation._id)
      .populate('customer', 'name phone profilePicture')     // ← أضفنا profilePicture هنا كمان
      .populate('vendor', 'name profilePicture')             // ← أضفنا profilePicture هنا كمان
      .lean();
    const enrichedForCustomer = {
      ...populated,
      unreadCount: customerUnread
    };
    const enrichedForVendor = {
      ...populated,
      unreadCount: vendorUnread
    };
    io.to(`user_${conversation.customer}`).emit('conversationUpdated', enrichedForCustomer);
    io.to(`user_${conversation.vendor}`).emit('conversationUpdated', enrichedForVendor);
    return res.json(populated);
  } catch (err) {
    if (uploadedFilePath) {
      try { fs.unlinkSync(uploadedFilePath); } catch (e) {}
    }
    console.error('Error sending message:', err);
    return res.status(500).json({ message: 'خطأ في إرسال الرسالة', error: err.message });
  }
});

// POST /api/conversations/:convId/markRead
router.post('/:convId/markRead', auth, async (req, res) => {
  try {
    const conversation = await Conversation.findById(req.params.convId);
    if (!conversation) return res.status(404).json({ message: 'المحادثة غير موجودة' });
    const { id: userId, role } = req.user;
    const isCustomer = role === 'customer' && conversation.customer.toString() === userId;
    const isVendor = role === 'vendor' && conversation.vendor.toString() === userId;
    if (!isCustomer && !isVendor) return res.status(403).json({ message: 'غير مصرح' });
    let updated = false;
    const fromField = role === 'customer' ? 'vendor' : 'customer';
    for (const msg of conversation.messages) {
      if (msg.from === fromField) {
        if (!msg.isDelivered) {
          msg.isDelivered = true;
          updated = true;
        }
        if (!msg.isRead) {
          msg.isRead = true;
          updated = true;
        }
      }
    }
    if (updated) {
      conversation.updatedAt = new Date();
      await conversation.save();
    }
    const io = req.app.get('io');
    const room = `conv_${req.params.convId}`;
    io.to(room).emit('messagesUpdated', conversation.messages);
    const customerUnread = calculateUnreadCount(conversation.messages, 'customer');
    const vendorUnread = calculateUnreadCount(conversation.messages, 'vendor');
    io.to(`user_${conversation.customer}`).emit('unreadConvUpdate', {
      convId: req.params.convId,
      unreadCount: customerUnread
    });
    io.to(`user_${conversation.vendor}`).emit('unreadConvUpdate', {
      convId: req.params.convId,
      unreadCount: vendorUnread
    });
    const populated = await Conversation.findById(conversation._id)
      .populate('customer', 'name phone profilePicture')     // ← أضفنا profilePicture هنا كمان
      .populate('vendor', 'name profilePicture')             // ← أضفنا profilePicture هنا كمان
      .lean();
    const enrichedConv = {
      ...populated,
      unreadCount: role === 'customer' ? customerUnread : vendorUnread
    };
    // إرسال التحديث للمستخدم اللي عمل mark as read
    io.to(`user_${userId}`).emit('conversationUpdated', enrichedConv);
    // إرسال التحديث أيضًا للطرف الآخر (اختياري لكن مفيد)
    const otherUserId = role === 'customer' ? conversation.vendor.toString() : conversation.customer.toString();
    io.to(`user_${otherUserId}`).emit('conversationUpdated', {
      ...populated,
      unreadCount: role === 'customer' ? vendorUnread : customerUnread
    });
    return res.json({
      message: 'تم تمييز الرسائل كمقروءة بنجاح',
      updated,
      conversation: enrichedConv
    });
  } catch (err) {
    console.error('Error marking as read:', err);
    return res.status(500).json({ message: 'خطأ أثناء تمييز الرسائل كمقروءة', error: err.message });
  }
});

module.exports = router;
