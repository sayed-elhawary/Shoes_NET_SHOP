const mongoose = require('mongoose');

const vendorSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      index: true,           // ← مفيد للبحث السريع
    },
    phone: {
      type: String,
      unique: true,
      sparse: true,
      // required: true,     // ← فكّر في تفعيله لو عايز الهاتف إجباري
      validate: {
        validator: function (v) {
          return v ? /^\d{10,11}$/.test(v) : true;
        },
        message: 'رقم الهاتف يجب أن يكون 10 أو 11 رقمًا',
      },
    },
    password: {
      type: String,
      required: true,
      minlength: 8,          // ← تحسين أمان
    },
    role: {
      type: String,
      default: 'vendor',
    },
    description: String,
    logo: String,
    profilePicture: {
      type: String,
      default: null,
    },
    secondaryPhones: {
      type: [String],
      default: [],
      validate: {
        validator: function (v) {
          return v.every(phone => /^\d{10,11}$/.test(phone));
        },
        message: 'كل رقم هاتف إضافي يجب أن يكون 10 أو 11 رقمًا',
      },
    },
    isOnline: {
      type: Boolean,
      default: false,
    },
    fcmToken: {
      type: String,
      default: null,
      trim: true,
    },
    isPending: {
      type: Boolean,
      default: false,        // ← تغيير مهم في حالتك
    },
    isApproved: {
      type: Boolean,
      default: true,         // ← تغيير مهم في حالتك (لأنك بتوافق فورًا)
    },
    // حالة الحظر (اختياري – لو هتضيفه لاحقًا)
    isBlocked: {
      type: Boolean,
      default: false,
    },
    blockReason: String,
  },
  {
    timestamps: true,        // ← يضيف createdAt + updatedAt تلقائيًا
    toJSON: { virtuals: true, transform: (doc, ret) => {
      delete ret.password;   // أمان: لا ترجع كلمة المرور أبدًا
      return ret;
    }},
    toObject: { virtuals: true, transform: (doc, ret) => {
      delete ret.password;
      return ret;
    }}
  }
);

module.exports = mongoose.model('Vendor', vendorSchema);
