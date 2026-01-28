// backend/routes/orders.js (النسخة النهائية - مع دعم حذف آيتم + إشعارات حالة الطلب + كل الروتات القديمة محفوظة)
const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/Customer');
const Vendor = require('../models/Vendor');
const auth = require('../middleware/auth');
const isVendor = require('../middleware/isVendor');
const isAdmin = require('../middleware/isAdmin');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// إعداد Multer لتخزين الصور في مجلد Uploads/messages
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '..', 'Uploads', 'messages');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const filename = Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname);
    cb(null, filename);
  },
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

// دالة لحساب عدد الرسائل غير المقروءة لمستخدم معين (بما في ذلك الأدمن)
const calculateUnreadCount = (messages = [], userRole) => {
  if (userRole === 'admin') {
    return messages.filter(msg => msg.from !== 'admin' && !msg.isRead).length;
  }
  const fromField = userRole === 'vendor' ? 'customer' : userRole === 'customer' ? 'vendor' : null;
  return fromField ? messages.filter(msg => msg.from === fromField && !msg.isRead).length : 0;
};

// دالة لإرسال تحديث unreadCount لكل المستخدمين المرتبطين + الأدمن
const broadcastUnreadUpdate = async (orderId, io) => {
  try {
    const order = await Order.findById(orderId)
      .populate('user', '_id name')
      .populate('vendor', '_id name')
      .lean();
    if (!order) return;

    const messages = order.messages || [];
    const customerUnread = calculateUnreadCount(messages, 'customer');
    const vendorUnread = calculateUnreadCount(messages, 'vendor');
    const adminUnread = calculateUnreadCount(messages, 'admin');

    const customerRoom = order.user ? `user_${order.user._id}` : null;
    const vendorRoom = order.vendor ? `user_${order.vendor._id}` : null;
    const adminRoom = 'admin_room';
    const orderRoom = `order_${orderId}`;

    if (customerRoom) io.to(customerRoom).emit('unreadUpdate', { orderId, unreadCount: customerUnread });
    if (vendorRoom) io.to(vendorRoom).emit('unreadUpdate', { orderId, unreadCount: vendorUnread });
    io.to(adminRoom).emit('unreadUpdate', { orderId, unreadCount: adminUnread });
    io.to(orderRoom).emit('unreadUpdate', { orderId, unreadCount: adminUnread });
  } catch (err) {
    console.error('Error broadcasting unread update:', err);
  }
};

// عرض الطلبات (مع كل الفلاتر الجديدة + حماية كاملة)
router.get('/', auth, async (req, res) => {
  try {
    const {
      vendorName,
      startDate,
      endDate,
      phone,
      orderNumber,
      status,
      unreadOnly,
      page = 1,
      limit = 20
    } = req.query;

    let query = {};

    // فلتر التاريخ
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }

    // فلتر رقم الطلب
    if (orderNumber) {
      const num = parseInt(orderNumber);
      if (!isNaN(num)) {
        query.orderNumber = num;
      } else {
        query.orderNumber = { $regex: orderNumber, $options: 'i' };
      }
    }

    // فلتر الحالة
    if (status) {
      const statuses = Array.isArray(status) ? status : [status];
      if (statuses.length > 0) {
        query.status = { $in: statuses };
      }
    }

    // فلتر رقم الهاتف
    if (phone) {
      const users = await User.find({ phone: { $regex: phone, $options: 'i' } }).select('_id').lean();
      if (users.length > 0) {
        query.user = { $in: users.map(u => u._id) };
      } else {
        return res.json({ orders: [], total: 0 });
      }
    }

    // فلتر الرسائل غير المقروءة
    if (unreadOnly === 'true') {
      const role = req.user.role;
      if (role === 'admin') {
        query['messages'] = { $elemMatch: { from: { $ne: 'admin' }, isRead: false } };
      } else {
        const fromField = role === 'vendor' ? 'customer' : 'vendor';
        query['messages'] = { $elemMatch: { from: fromField, isRead: false } };
      }
    }

    // فلتر اسم التاجر (للأدمن)
    if (req.user.role === 'admin' && vendorName) {
      query.vendorName = { $regex: vendorName, $options: 'i' };
    }

    // فلتر التاجر (للتاجر نفسه)
    if (req.user.role === 'vendor') {
      const vendor = await Vendor.findById(req.user.id).select('name').lean();
      if (vendor && vendor.name) {
        query.vendorName = vendor.name;
      } else {
        return res.json({ orders: [], total: 0 });
      }
    }

    // فلتر العميل (للعميل نفسه)
    if (req.user.role === 'customer') {
      query.user = req.user.id;
    }

    // جلب الطلبات مع populate
    let ordersQuery = Order.find(query)
      .populate({
        path: 'items.product',
        select: 'name vendor',
        populate: { path: 'vendor', select: 'name' }
      })
      .populate('user', 'name phone')
      .populate('vendor', 'name')
      .sort({ createdAt: -1 });

    const limitNum = parseInt(limit) || 20;
    const skip = (parseInt(page) - 1) * limitNum;
    ordersQuery = ordersQuery.skip(skip).limit(limitNum);

    let orders = await ordersQuery.lean();

    // الحماية الكاملة ضد الطلبات القديمة أو المحذوفة
    orders = orders.map(order => {
      const safeOrder = { ...order };
      safeOrder.user = safeOrder.user || { name: 'زائر', phone: '-', _id: null };
      safeOrder.vendor = safeOrder.vendor || { name: safeOrder.vendorName || 'غير معروف' };
      if (!Array.isArray(safeOrder.items)) safeOrder.items = [];
      safeOrder.items = safeOrder.items.map(item => {
        if (!item) {
          return {
            product: null,
            quantity: 1,
            selectedImage: 'placeholder.jpg',
            priceAtOrder: 0,
            nameAtOrder: 'منتج محذوف'
          };
        }
        return {
          ...item,
          product: item.product || {
            name: item.nameAtOrder || 'منتج محذوف',
            vendor: { name: safeOrder.vendorName || 'غير معروف' }
          },
          selectedImage: item.selectedImage || 'placeholder.jpg',
          priceAtOrder: item.priceAtOrder || 0,
          nameAtOrder: item.nameAtOrder || 'منتج محذوف',
          quantity: item.quantity || 1
        };
      });
      safeOrder.messages = Array.isArray(safeOrder.messages) ? safeOrder.messages : [];
      const unreadCount = calculateUnreadCount(safeOrder.messages, req.user.role);
      safeOrder.unreadCount = unreadCount;
      return safeOrder;
    });

    const total = await Order.countDocuments(query);
    res.json({ orders, total });
  } catch (err) {
    console.error('Detailed Retrieval Error:', err);
    res.status(500).json({ message: 'خطأ داخلي في السيرفر: ' + err.message });
  }
});

// إضافة طلب جديد (مع رسالة نظامية)
router.post('/', auth, async (req, res) => {
  try {
    const { vendor, items, address } = req.body;
    const userId = req.user.id;

    if (!vendor || !items || !Array.isArray(items) || items.length === 0 || !address) {
      return res.status(400).json({ message: 'جميع الحقول مطلوبة: التاجر، العناصر، العنوان' });
    }

    const productsDetails = await Promise.all(
      items.map(async (item) => {
        const product = await Product.findById(item.product).populate('vendor', 'name');
        if (!product || !product.approved) {
          throw new Error(`المنتج ${item.product} غير موجود أو غير مفعل`);
        }
        if (!product.images?.includes(item.selectedImage) && !product.videos?.includes(item.selectedImage)) {
          throw new Error(`الصورة المختارة غير موجودة في المنتج ${item.product}`);
        }
        return {
          product: product._id,
          quantity: Number(item.quantity),
          selectedImage: item.selectedImage,
          priceAtOrder: product.price,
          nameAtOrder: product.name
        };
      })
    );

    const vendorDoc = await Vendor.findById(vendor);
    if (!vendorDoc) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }

    const order = new Order({
      vendor: vendor,
      user: userId,
      items: productsDetails,
      address,
      status: 'pending',
      vendorName: vendorDoc.name,
      messages: []
    });

    await order.save();

    // رسالة نظامية تلقائية
    const systemMessage = {
      from: 'customer',
      text: 'تم إنشاء طلب جديد.',
      timestamp: new Date(),
      isRead: false,
      isDelivered: false
    };
    order.messages.push(systemMessage);
    await order.save();

    const populatedOrder = await Order.findById(order._id)
      .populate('items.product', 'name price quantityPerCarton images videos')
      .populate('vendor', 'name')
      .populate('user', 'name phone');

    const io = req.app.get('io');
    if (io) {
      const orderRoom = `order_${order._id}`;
      io.to(`vendor_${vendor}`).emit('newOrder', populatedOrder);
      io.to('admin_room').emit('newOrder', populatedOrder);
      io.to(orderRoom).emit('newOrder', populatedOrder);
      io.to(orderRoom).emit('messagesUpdated', { orderId: order._id, messages: populatedOrder.messages });
      await broadcastUnreadUpdate(order._id, io);
    }

    res.status(201).json(populatedOrder);
  } catch (err) {
    console.error('Error creating order:', err);
    res.status(500).json({ message: 'فشل إنشاء الطلب', error: err.message });
  }
});

// تحديث حالة الطلب + إرسال إشعار للعميل والتاجر
router.put('/:id/status', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).populate('vendor', '_id name').populate('user', '_id name');
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });

    if (req.user.role !== 'vendor' || !order.vendor || order.vendor._id.toString() !== req.user.id) {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    const { status } = req.body;
    const validStatuses = ['pending', 'shipped', 'delivered', 'rejected'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: 'حالة غير صالحة' });
    }

    order.status = status;
    await order.save();

    const populated = await Order.findById(order._id)
      .populate('vendor', 'name')
      .populate('user', 'name phone')
      .populate('items.product', 'name price')
      .lean();

    const io = req.app.get('io');
    const room = `order_${req.params.id}`;

    // إرسال إشعار للعميل والتاجر والأدمن
    if (io) {
      const statusMessages = {
        shipped: 'جاري شحن طلبك',
        delivered: 'تم تسليم طلبك بنجاح',
        rejected: 'تم رفض طلبك'
      };
      const message = statusMessages[status] || `تم تغيير حالة الطلب إلى ${status}`;

      io.to(room).emit('orderStatusUpdated', {
        orderId: order._id,
        status,
        message
      });

      // إشعار خاص للعميل
      if (order.user) {
        io.to(`user_${order.user._id}`).emit('orderStatusUpdated', {
          orderId: order._id,
          status,
          message
        });
      }

      // إشعار للتاجر
      if (order.vendor) {
        io.to(`user_${order.vendor._id}`).emit('orderStatusUpdated', {
          orderId: order._id,
          status,
          message
        });
      }

      io.to('admin_room').emit('orderStatusUpdated', {
        orderId: order._id,
        status,
        message
      });

      io.to(room).emit('messagesUpdated', populated.messages || []);
      await broadcastUnreadUpdate(req.params.id, io);
    }

    res.json({ message: 'تم تحديث الحالة', order: populated });
  } catch (err) {
    console.error('Status update error:', err);
    res.status(400).json({ message: err.message });
  }
});

// حذف آيتم واحد من الطلب (جديد)
router.put('/:id/remove-item', auth, async (req, res) => {
  try {
    const { itemId } = req.body;
    if (!itemId) return res.status(400).json({ message: 'معرف العنصر مطلوب' });

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });

    // التحقق من الصلاحية
    const isAuthorized =
      (req.user.role === 'vendor' && order.vendor?.toString() === req.user.id) ||
      (req.user.role === 'customer' && order.user?.toString() === req.user.id && order.status === 'pending') ||
      req.user.role === 'admin';

    if (!isAuthorized) {
      return res.status(403).json({ message: 'غير مصرح بحذف العنصر' });
    }

    const itemIndex = order.items.findIndex(item => item._id.toString() === itemId);
    if (itemIndex === -1) {
      return res.status(404).json({ message: 'العنصر غير موجود في الطلب' });
    }

    order.items.splice(itemIndex, 1);
    await order.save();

    // لو الطلب بقى بدون عناصر → نحذفه
    if (order.items.length === 0) {
      await Order.findByIdAndDelete(req.params.id);
      const io = req.app.get('io');
      if (io) {
        io.to(`order_${req.params.id}`).emit('orderDeleted', { orderId: req.params.id });
      }
      return res.json({ message: 'تم حذف الكرتونة والطلب أصبح فارغًا', order: null });
    }

    const populated = await Order.findById(order._id)
      .populate('items.product', 'name price quantityPerCarton images videos')
      .populate('vendor', 'name')
      .populate('user', 'name phone')
      .lean();

    const io = req.app.get('io');
    if (io) {
      io.to(`order_${req.params.id}`).emit('orderUpdated', populated);
      await broadcastUnreadUpdate(req.params.id, io);
    }

    res.json({ message: 'تم حذف الكرتونة بنجاح', order: populated });
  } catch (err) {
    console.error('Remove item error:', err);
    res.status(500).json({ message: 'خطأ في حذف العنصر', error: err.message });
  }
});

// باقي الروتات بدون تغيير (كاملة)
router.put('/:id', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });

    if (req.user.role !== 'customer' || order.user.toString() !== req.user.id) {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    if (order.status !== 'pending') {
      return res.status(403).json({ message: 'لا يمكن التعديل بعد تغيير الحالة' });
    }

    const { items, address } = req.body;

    if (items && Array.isArray(items)) {
      const productsDetails = await Promise.all(
        items.map(async (item) => {
          const product = await Product.findById(item.product);
          if (!product || !product.approved) {
            throw new Error(`المنتج ${item.product} غير موجود أو غير مفعل`);
          }
          if (!product.images?.includes(item.selectedImage) && !product.videos?.includes(item.selectedImage)) {
            throw new Error(`الصورة المختارة غير موجودة في المنتج ${item.product}`);
          }
          return {
            product: product._id,
            quantity: Number(item.quantity),
            selectedImage: item.selectedImage,
            priceAtOrder: product.price,
            nameAtOrder: product.name
          };
        })
      );
      order.items = productsDetails;
    }

    if (address !== undefined) order.address = address;

    await order.save();

    const populated = await Order.findById(order._id)
      .populate('items.product', 'name price quantityPerCarton images videos')
      .populate('vendor', 'name')
      .populate('user', 'name phone')
      .lean();

    res.json({ message: 'تم التعديل', order: populated });
  } catch (err) {
    console.error('Edit error:', err);
    res.status(400).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });

    const isAdmin = req.user.role === 'admin';
    const isCustomerPending = req.user.role === 'customer' &&
                              order.user.toString() === req.user.id &&
                              order.status === 'pending';

    if (!isAdmin && !isCustomerPending) {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    await Order.findByIdAndDelete(req.params.id);

    const io = req.app.get('io');
    if (io) {
      io.to(`order_${req.params.id}`).emit('orderDeleted', { orderId: req.params.id });
    }

    res.json({ message: 'تم حذف الطلب بنجاح.' });
  } catch (err) {
    console.error('Delete error:', err);
    res.status(400).json({ message: err.message });
  }
});

router.post('/:id/message', auth, upload.single('image'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user', '_id')
      .populate('vendor', '_id name');
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });
    if (!order.vendor) {
      return res.status(500).json({ message: 'خطأ: التاجر غير محدد' });
    }

    const { text } = req.body;
    const image = req.file ? `messages/${req.file.filename}` : null;

    if (!text?.trim() && !image) {
      return res.status(400).json({ message: 'يجب إرسال نص أو صورة' });
    }

    let from;
    if (req.user.role === 'vendor' && order.vendor._id.toString() === req.user.id) {
      from = 'vendor';
    } else if (req.user.role === 'customer' && order.user._id.toString() === req.user.id) {
      from = 'customer';
    } else if (req.user.role === 'admin') {
      from = 'admin';
    } else {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    const messageObj = {
      from,
      text: text?.trim() || '',
      image,
      timestamp: new Date(),
      isDelivered: false,
      isRead: false
    };

    order.messages.push(messageObj);
    await order.save();

    const recipientId = from === 'vendor' ? order.user._id.toString() :
                        from === 'customer' ? order.vendor._id.toString() : null;

    const onlineUsers = req.app.get('onlineUsers') || new Set();
    if (recipientId && onlineUsers.has(recipientId)) {
      order.messages[order.messages.length - 1].isDelivered = true;
      await order.save();
    }

    const populatedOrder = await Order.findById(order._id)
      .populate('vendor', 'name')
      .populate('user', 'name phone')
      .populate('items.product', 'name price')
      .lean();

    const io = req.app.get('io');
    const room = `order_${req.params.id}`;

    io.to(room).emit('newMessage', messageObj);
    io.to(room).emit('messagesUpdated', populatedOrder.messages || []);
    await broadcastUnreadUpdate(req.params.id, io);

    res.json({ message: 'تم إرسال الرسالة', order: populatedOrder });
  } catch (err) {
    if (req.file) fs.unlinkSync(req.file.path);
    console.error('Message send error:', err);
    res.status(500).json({ message: 'خطأ في السيرفر: ' + err.message });
  }
});

router.post('/:id/markRead', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).populate('vendor', '_id');
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });
    if (!order.vendor) return res.status(500).json({ message: 'خطأ: التاجر غير محدد' });

    const role = req.user.role;
    const isAuthorized =
      (role === 'customer' && order.user.toString() === req.user.id) ||
      (role === 'vendor' && order.vendor._id.toString() === req.user.id) ||
      role === 'admin';

    if (!isAuthorized) {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    let updated = false;
    for (let msg of order.messages) {
      if (role === 'admin') {
        if (!msg.isDelivered) {
          msg.isDelivered = true;
          updated = true;
        }
        continue;
      }
      if (msg.from !== role) {
        if (!msg.isDelivered) { msg.isDelivered = true; updated = true; }
        if (!msg.isRead) { msg.isRead = true; updated = true; }
      }
    }

    if (updated) await order.save();

    const io = req.app.get('io');
    io.to(`order_${req.params.id}`).emit('messagesUpdated', order.messages);
    await broadcastUnreadUpdate(req.params.id, io);

    const populatedOrder = await Order.findById(order._id)
      .populate('items.product', 'name price quantityPerCarton images videos')
      .populate('vendor', 'name')
      .populate('user', 'name phone')
      .lean();

    res.json({ message: 'تم تحديث القراءة', order: populatedOrder });
  } catch (err) {
    console.error('Mark read error:', err);
    res.status(400).json({ message: err.message });
  }
});

router.get('/vendor/:vendorId', auth, isVendor, async (req, res) => {
  try {
    const orders = await Order.find({ vendor: req.params.vendorId })
      .populate('user', 'name')
      .populate('items.product', 'name price')
      .sort({ createdAt: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/all', auth, isAdmin, async (req, res) => {
  try {
    const orders = await Order.find({})
      .populate('vendor', 'name')
      .populate('user', 'name')
      .populate('items.product', 'name price')
      .sort({ createdAt: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
