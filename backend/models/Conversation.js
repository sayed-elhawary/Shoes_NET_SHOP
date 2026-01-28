// backend/models/Conversation.js
const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  from: { type: String, enum: ['vendor', 'customer'], required: true },  // مش هيكون في 'admin' هنا، عشان ده شات بين عميل وتاجر فقط
  text: { type: String, default: '' },
  image: { type: String, default: null },
  timestamp: { type: Date, default: Date.now },
  isDelivered: { type: Boolean, default: false },
  isRead: { type: Boolean, default: false },
});

const conversationSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
  vendor: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
  messages: [messageSchema],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// ضمان أن تكون المحادثة فريدة بين العميل والتاجر (مش هتسمح بتكرار)
conversationSchema.index({ customer: 1, vendor: 1 }, { unique: true });

// تحديث updatedAt تلقائيًا
conversationSchema.pre('findOneAndUpdate', function (next) {
  this.set({ updatedAt: new Date() });
  next();
});

module.exports = mongoose.model('Conversation', conversationSchema);
