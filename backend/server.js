const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');
const http = require('http');

dotenv.config();

const app = express();
const server = http.createServer(app);

// === CORS ===
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  credentials: true
}));

// === JSON + URLENCODED ===
app.use(express.json({ limit: '550mb' }));
app.use(express.urlencoded({ limit: '550mb', extended: true }));

// === Uploads & Public Folders ===
const uploadsDir = path.join(__dirname, 'Uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  console.log('Created Uploads directory');
}

// ────────────────────────────────────────────────
// مجلد خاص بالصور الشخصية (profiles)
// ────────────────────────────────────────────────
const profilesDir = path.join(uploadsDir, 'profiles');
if (!fs.existsSync(profilesDir)) {
  fs.mkdirSync(profilesDir, { recursive: true });
  console.log('Created Uploads/profiles directory for user profile pictures');
}

const placeholderImagePath = path.join(uploadsDir, 'placeholder-image.jpg');
if (!fs.existsSync(placeholderImagePath)) {
  try {
    const source = path.join(__dirname, 'public', 'placeholder-image.jpg');
    if (fs.existsSync(source)) {
      fs.copyFileSync(source, placeholderImagePath);
      console.log('Copied placeholder-image.jpg');
    }
  } catch (err) {
    console.error('Error copying placeholder:', err);
  }
}

const publicDir = path.join(__dirname, 'public');
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
  console.log('Created public directory');
}

// === Static Files ===
// 1. الملفات العادية في Uploads (مع placeholder إذا مش موجود)
app.use('/Uploads', (req, res, next) => {
  const filePath = path.join(uploadsDir, req.path);
  if (!fs.existsSync(filePath)) {
    if (fs.existsSync(placeholderImagePath)) {
      return res.sendFile(placeholderImagePath);
    }
    return res.status(404).send('Not found');
  }
  const stats = fs.statSync(filePath);
  const etag = `${stats.size.toString(16)}-${stats.mtime.getTime().toString(16)}`;
  res.setHeader('ETag', etag);
  res.setHeader('Last-Modified', stats.mtime.toUTCString());
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  if (req.headers['if-none-match'] === etag) {
    return res.status(304).end();
  }
  next();
}, express.static(uploadsDir));

// 2. عرض الصور الشخصية مباشرة
app.use('/Uploads/profiles', express.static(profilesDir));

// 3. المجلد العام public
app.use(express.static(publicDir));

// === Socket.IO Setup ===
const io = require('socket.io')(server, {
  path: '/socket.io/',
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
    credentials: true
  },
  pingTimeout: 60000,
  pingInterval: 25000
});

// === Online Users Tracking ===
const onlineUsers = new Map();
app.set('io', io);
app.set('onlineUsers', onlineUsers);

function broadcastOnlineUsersUpdate() {
  const data = {
    count: onlineUsers.size,
    users: Array.from(onlineUsers.entries()).map(([id, info]) => ({
      id, name: info.name, role: info.role, connectedAt: info.connectedAt
    }))
  };
  io.to('admin_room').emit('onlineUsersUpdate', data);
  console.log(`[ONLINE] ${onlineUsers.size} users → admin_room`);
}

// ────────────────────────────────────────────────
// Order-related functions
// ────────────────────────────────────────────────
async function emitUnreadCountUpdate(orderId, io) {
  try {
    const Order = require('./models/Order');
    const order = await Order.findById(orderId)
      .populate('user', '_id')
      .populate({ path: 'product', populate: { path: 'vendor', select: '_id' } });
    if (!order?.product?.vendor) return;
    const customerId = order.user._id.toString();
    const vendorId = order.product.vendor._id.toString();
    const customerUnread = (order.messages || []).filter(m => m.from === 'vendor' && !m.isRead).length;
    const vendorUnread = (order.messages || []).filter(m => m.from === 'customer' && !m.isRead).length;
    io.to(`user_${customerId}`).emit('unreadUpdate', { orderId, unreadCount: customerUnread });
    io.to(`user_${vendorId}`).emit('unreadUpdate', { orderId, unreadCount: vendorUnread });
    io.to('admin_room').emit('unreadUpdate', { orderId, unreadCount: Math.max(customerUnread, vendorUnread) });
    console.log(`[UNREAD] order=${orderId}, C:${customerUnread}, V:${vendorUnread}`);
  } catch (err) {
    console.error('emitUnreadCountUpdate error:', err);
  }
}

async function markDeliveredForOrders(userId, role, io) {
  try {
    const Order = require('./models/Order');
    const query = role === 'customer' ? { user: userId }
                : role === 'vendor' ? { 'product.vendor': userId }
                : role === 'admin' ? {} : null;
    if (!query) return;
    const orders = await Order.find(query).populate('product', 'vendor');
    for (let order of orders) {
      const from = role === 'customer' ? 'vendor' : 'customer';
      let updated = false;
      for (let msg of order.messages) {
        if (msg.from === from && !msg.isDelivered) {
          msg.isDelivered = true;
          updated = true;
        }
      }
      if (updated) {
        await order.save();
        io.to(`order_${order._id}`).emit('messagesUpdated', order.messages);
        emitUnreadCountUpdate(order._id, io);
      }
    }
  } catch (err) {
    console.error('markDeliveredForOrders error:', err);
  }
}

// ────────────────────────────────────────────────
// Conversation (permanent chat) functions
// ────────────────────────────────────────────────
async function emitUnreadConvCountUpdate(convId, io) {
  try {
    const Conversation = require('./models/Conversation');
    const conv = await Conversation.findById(convId);
    if (!conv) return;
    const customerUnread = conv.messages.filter(
      m => m.from === 'vendor' && !m.isRead
    ).length;
    const vendorUnread = conv.messages.filter(
      m => m.from === 'customer' && !m.isRead
    ).length;
    io.to(`user_${conv.customer}`).emit('unreadConvUpdate', {
      convId,
      unreadCount: customerUnread
    });
    io.to(`user_${conv.vendor}`).emit('unreadConvUpdate', {
      convId,
      unreadCount: vendorUnread
    });
    console.log(`[UNREAD CONV] conv=${convId}, C:${customerUnread}, V:${vendorUnread}`);
  } catch (err) {
    console.error('emitUnreadConvCountUpdate error:', err);
  }
}

async function markDeliveredForConversations(userId, role, io) {
  try {
    const Conversation = require('./models/Conversation');
    let query;
    if (role === 'customer') query = { customer: userId };
    else if (role === 'vendor') query = { vendor: userId };
    else return;
    const conversations = await Conversation.find(query);
    for (let conv of conversations) {
      const from = role === 'customer' ? 'vendor' : 'customer';
      let updated = false;
      for (let msg of conv.messages) {
        if (msg.from === from && !msg.isDelivered) {
          msg.isDelivered = true;
          updated = true;
        }
      }
      if (updated) {
        await conv.save();
        io.to(`conv_${conv._id}`).emit('messagesUpdated', conv.messages);
        await emitUnreadConvCountUpdate(conv._id, io);
      }
    }
  } catch (err) {
    console.error('markDeliveredForConversations error:', err);
  }
}

// === Socket.IO Events ===
io.on('connection', (socket) => {
  console.log('New socket connected:', socket.id);
  const queryRole = socket.handshake.query.role;
  if (queryRole === 'admin') {
    socket.join('admin_room');
    console.log(`[PRE-AUTH] Admin joined admin_room (socket: ${socket.id})`);
    broadcastOnlineUsersUpdate();
  }

  socket.on('authenticate', async ({ userId, role }) => {
    if (!userId || !role) {
      socket.emit('error', { message: 'userId or role missing' });
      socket.disconnect(true);
      return;
    }

    // Disconnect old socket if exists
    if (onlineUsers.has(userId)) {
      const old = onlineUsers.get(userId);
      if (old.socketId !== socket.id) {
        const oldSocket = io.sockets.sockets.get(old.socketId);
        if (oldSocket) oldSocket.disconnect(true);
      }
    }

    let userName = 'مجهول';
    try {
      if (role === 'customer') {
        const Customer = require('./models/Customer');
        const c = await Customer.findById(userId).select('name').lean();
        userName = c?.name || 'عميل مجهول';
      } else if (role === 'vendor') {
        const Vendor = require('./models/Vendor');
        const v = await Vendor.findById(userId).select('name').lean();
        userName = v?.name || 'تاجر مجهول';
      } else if (role === 'admin') {
        userName = 'الإدارة';
      }
    } catch (err) {
      console.error(`[AUTH ERROR] Failed to fetch name for ${role} ${userId}:`, err.message);
      userName = role === 'vendor' ? 'تاجر مجهول' : role === 'customer' ? 'عميل مجهول' : 'مستخدم';
    }

    onlineUsers.set(userId, {
      socketId: socket.id,
      role,
      name: userName,
      connectedAt: new Date()
    });
    socket.userId = userId;
    socket.join(`user_${userId}`);

    if (role === 'admin') {
      socket.join('admin_room');
      socket.emit('onlineUsersUpdate', {
        count: onlineUsers.size,
        users: Array.from(onlineUsers.entries()).map(([id, info]) => ({
          id, name: info.name, role: info.role, connectedAt: info.connectedAt
        }))
      });
    }

    console.log(`[AUTH SUCCESS] ${userId} (${userName}, ${role}) online`);
    broadcastOnlineUsersUpdate();

    try {
      await markDeliveredForOrders(userId, role, io);
      await markDeliveredForConversations(userId, role, io);
    } catch (deliveryErr) {
      console.error('[DELIVERY ERROR] After auth:', deliveryErr.message);
    }

    socket.emit('authSuccess', { userId, role, name: userName });
  });

  // ───── Order rooms ─────
  socket.on('joinOrder', (orderId) => {
    if (!socket.userId) return;
    socket.join(`order_${orderId}`);
    console.log(`User ${socket.userId} joined order_${orderId}`);
    socket.emit('orderJoined', { orderId });
  });

  socket.on('leaveOrder', (orderId) => {
    socket.leave(`order_${orderId}`);
  });

  // ───── Conversation rooms ─────
  socket.on('joinConv', async (convId) => {
    if (!socket.userId) return;
    const room = `conv_${convId}`;
    socket.join(room);
    console.log(`User ${socket.userId} joined ${room}`);

    try {
      const Conversation = require('./models/Conversation');
      const conv = await Conversation.findById(convId)
        .select('messages customer vendor')
        .lean();

      if (!conv) {
        console.log(`Conversation not found: ${convId}`);
        socket.emit('convError', { message: 'المحادثة غير موجودة' });
        return;
      }

      // 1. إرسال الرسائل الأولية أولاً
      const initialMessages = conv.messages || [];
      console.log(`Sending ${initialMessages.length} initial messages to ${socket.userId} for conv ${convId}`);
      socket.emit('initialMessages', {
        conversationId: convId,
        messages: initialMessages
      });

      // 2. تأكيد الدخول
      socket.emit('convJoined', convId);
    } catch (err) {
      console.error(`Error loading conversation ${convId} for user ${socket.userId}:`, err.message);
      socket.emit('convError', { message: 'حدث خطأ أثناء تحميل المحادثة' });
    }
  });

  socket.on('leaveConv', (convId) => {
    socket.leave(`conv_${convId}`);
    console.log(`User ${socket.userId} left conv_${convId}`);
  });

  socket.on('disconnect', () => {
    if (socket.userId && onlineUsers.has(socket.userId)) {
      const user = onlineUsers.get(socket.userId);
      onlineUsers.delete(socket.userId);
      console.log(`[DISCONNECT] ${socket.userId} (${user.name})`);
      broadcastOnlineUsersUpdate();
    }
  });
});

// Periodic broadcast
setInterval(broadcastOnlineUsersUpdate, 15000);

// Make functions available via app
app.set('emitUnreadCountUpdate', emitUnreadCountUpdate);
app.set('emitUnreadConvCountUpdate', emitUnreadConvCountUpdate);

// === MongoDB Connection ===
mongoose.connect(process.env.MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
  .then(() => console.log('MongoDB connected'))
  .catch(err => console.error('MongoDB error:', err));

// === Routes ===
app.use('/api/products', require('./routes/products'));
app.use('/api/vendors', require('./routes/vendors'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/conversations', require('./routes/conversations'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/app-version', require('./routes/app-version'));
// ────────────────────────────────────────────────
// Profile routes – دعم المسارين (المكرر والصحيح)
// ────────────────────────────────────────────────
app.use('/api/profile', require('./routes/profile'));       // ← المسار الصحيح

// === Global Error Handler ===
app.use((err, req, res, next) => {
  console.error('Global error:', err);
  if (err instanceof SyntaxError && err.status === 413) {
    return res.status(413).json({ message: 'حجم الطلب كبير جدًا' });
  }
  res.status(err.status || 500).json({
    message: err.message || 'خطأ داخلي في السيرفر'
  });
});

// === Start Server ===
const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://141.136.44.44:${PORT}`);
  console.log('API: https://shoesnet.shop/api');
  console.log('Socket.IO ready on path: /socket.io/');
  console.log('Profile pictures accessible at: /Uploads/profiles/');
});
