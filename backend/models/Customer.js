// backend/models/Customer.js
const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  phone: {
    type: String,
    required: true,
    unique: true,
    validate: {
      validator: function (v) {
        return /^\d{11}$/.test(v);
      },
      message: 'رقم الهاتف يجب أن يتكون من 11 رقمًا',
    },
  },
  password: {
    type: String,
    required: true,
  },
  isBlocked: {
    type: Boolean,
    default: false,
  },
  blockReason: {
    type: String,
    default: '',
  },
  isPending: {
    type: Boolean,
    default: true, // في انتظار الموافقة
  },
  isApproved: {
    type: Boolean,
    default: false, // لم تتم الموافقة بعد
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  // ==== حالة الاتصال الحالية (للسوكيت) ====
  isOnline: {
    type: Boolean,
    default: false,
  },
  // ==== NEW: FCM Token للإشعارات حتى لو التطبيق مقفول ====
  fcmToken: {
    type: String,
    default: null,
    trim: true,
  },
  // ────────────────────────────────────────────────
  // الحقول الجديدة لتعديل الملف الشخصي
  // ────────────────────────────────────────────────
  profilePicture: {
    type: String,
    default: null, // مثال: "profiles/64f8a123456789abc1234567-avatar.jpg"
  },
  secondaryPhones: {
    type: [String],
    default: [],
    validate: {
      validator: function (v) {
        return v.every(phone => /^\d{11}$/.test(phone));
      },
      message: 'كل رقم هاتف إضافي يجب أن يكون 11 رقمًا',
    },
  },
});

module.exports = mongoose.model('Customer', customerSchema);
