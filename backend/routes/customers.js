// backend/routes/customers.js
const express = require('express');
const router = express.Router();
const Customer = require('../models/Customer');
const auth = require('../middleware/auth');

// GET /api/customers
// جلب قائمة العملاء (مقتصر على التجار حالياً)
router.get('/', auth, async (req, res) => {
  try {
    // أمان: التاجر فقط يقدر يشوف العملاء
    if (req.user.role !== 'vendor') {
      return res.status(403).json({
        message: 'غير مصرح لهذا الطلب (يسمح للتجار فقط)'
      });
    }
    const customers = await Customer.find(
      {},
      'name phone profilePicture' // ← أضفنا profilePicture هنا
    )
      .sort({ name: 1 })
      .lean();
    return res.json(customers);
  } catch (err) {
    console.error('خطأ في جلب قائمة العملاء:', err);
    return res.status(500).json({
      message: 'حدث خطأ في السيرفر أثناء جلب العملاء',
      error: err.message
    });
  }
});

// GET /api/customers/me → بيانات العميل الحالي
router.get('/me', auth, async (req, res) => {
  try {
    if (req.user.role !== 'customer') {
      return res.status(403).json({ message: 'غير مصرح' });
    }
    const customer = await Customer.findById(req.user.id)
      .select('name phone profilePicture -password -__v'); // ← أضفنا profilePicture هنا
    if (!customer) return res.status(404).json({ message: 'العميل غير موجود' });
    res.json(customer);
  } catch (err) {
    res.status(500).json({ message: 'خطأ في السيرفر' });
  }
});

module.exports = router;
