// backend/models/Order.js (النسخة النهائية والصحيحة 100% - بدون أي خطأ)
const mongoose = require('mongoose');

// ---------------------------------------------------------------
// 1. نعرف الـ Counter Model مرة واحدة فقط خارج كل شيء
// ---------------------------------------------------------------
let Counter;

try {
  // لو كان تم تعريفه قبل كده → نجيبه
  Counter = mongoose.model('Counter');
} catch (error) {
  // لو أول مرة → نعرفه
  Counter = mongoose.model(
    'Counter',
    new mongoose.Schema(
      {
        name: { type: String, required: true, unique: true },
        seq: { type: Number, default: 0 }
      },
      { timestamps: false }
    )
  );
}

// ---------------------------------------------------------------
// 2. الـ Schemas العادية
// ---------------------------------------------------------------
const messageSchema = new mongoose.Schema({
  from: { type: String, enum: ['vendor', 'customer', 'admin'], required: true },
  text: { type: String, default: '' },
  image: { type: String, default: null },
  timestamp: { type: Date, default: Date.now },
  isDelivered: { type: Boolean, default: false },
  isRead: { type: Boolean, default: false },
});

const itemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  quantity: { type: Number, required: true, min: 1 },
  selectedImage: { type: String, required: true },
  priceAtOrder: { type: Number, required: true },
  nameAtOrder: { type: String, required: true },
});

const orderSchema = new mongoose.Schema({
  orderNumber: {
    type: Number,
    unique: true,
    sparse: true // مهم جدًا عشان لو فيه طلبات قديمة بدون orderNumber
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    required: true,
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Customer',
    required: true,
  },
  items: [itemSchema],
  address: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: ['pending', 'shipped', 'delivered', 'rejected'],
    default: 'pending',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
  vendorName: {
    type: String,
    required: true,
  },
  messages: [messageSchema],
  unreadCount: { type: Number, default: 0 },
});

// ---------------------------------------------------------------
// 3. توليد رقم الطلب تلقائيًا بأمان تام
// ---------------------------------------------------------------
orderSchema.pre('save', async function (next) {
  const order = this;

  // لو الطلب جديد ومفيش رقم طلب → نولد واحد
  if (order.isNew && !order.orderNumber) {
    try {
      const counterDoc = await Counter.findOneAndUpdate(
        { name: 'orderNumber' },
        { $inc: { seq: 1 } },
        {
          new: true,
          upsert: true,           // لو مفيش → أنشئ واحد جديد
          setDefaultsOnInsert: true
        }
      );

      order.orderNumber = counterDoc.seq;
      next();
    } catch (err) {
      return next(err);
    }
  } else {
    next();
  }
});

// تحديث الـ updatedAt تلقائيًا
orderSchema.pre('findOneAndUpdate', function (next) {
  this.set({ updatedAt: new Date() });
  next();
});

// تصدير الموديل
module.exports = mongoose.model('Order', orderSchema);
