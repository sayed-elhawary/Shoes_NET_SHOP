// backend/routes/profile.js
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const bcrypt = require('bcryptjs');
const Customer = require('../models/Customer');
const Vendor = require('../models/Vendor');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// ────────────────────────────────────────────────
// Multer Configuration
// ────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '..', 'Uploads', 'profiles');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    // اسم الملف: userId-timestamp.extension
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueName = `${req.user.id}-${Date.now()}${ext}`;
    cb(null, uniqueName);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 ميجا بايت
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname && mimetype) {
      return cb(null, true);
    }
    cb(new Error('مسموح فقط بصور (jpg, jpeg, png)'));
  },
});

// ────────────────────────────────────────────────
// GET /api/profile ← جلب بيانات الملف الشخصي
// ────────────────────────────────────────────────
router.get('/', auth, async (req, res) => {
  try {
    const UserModel = req.user.role === 'customer' ? Customer : Vendor;
    const user = await UserModel.findById(req.user.id)
      .select('-password -__v') // استبعاد الحقول الحساسة
      .lean(); // أسرع وأخف
    if (!user) {
      return res.status(404).json({ message: 'المستخدم غير موجود' });
    }
    // إضافة المسار الكامل للصورة إذا وُجدت
    if (user.profilePicture) {
      user.profilePicture = `/Uploads/${user.profilePicture}`;
    }
    res.json(user);
  } catch (err) {
    console.error('خطأ في جلب الملف الشخصي:', err);
    res.status(500).json({ message: 'حدث خطأ في الخادم أثناء جلب البيانات' });
  }
});

// ────────────────────────────────────────────────
// PATCH /api/profile ← تعديل الملف الشخصي
// ────────────────────────────────────────────────
router.patch(
  '/',
  auth,
  upload.single('profilePicture'),
  async (req, res) => {
    try {
      const { name, password, secondaryPhones } = req.body;
      const UserModel = req.user.role === 'customer' ? Customer : Vendor;
      const user = await UserModel.findById(req.user.id);
      if (!user) {
        return res.status(404).json({ message: 'المستخدم غير موجود' });
      }
      // 1. تعديل الاسم
      if (name && typeof name === 'string' && name.trim().length > 0) {
        user.name = name.trim();
      }
      // 2. تعديل كلمة المرور
      if (password && typeof password === 'string') {
        if (password.length < 6) {
          return res.status(400).json({ message: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
        }
        user.password = await bcrypt.hash(password, 12);
      }
      // 3. تعديل الأرقام الثانوية
      if (secondaryPhones) {
        let phonesArray = [];
        try {
          phonesArray = JSON.parse(secondaryPhones);
          if (!Array.isArray(phonesArray)) {
            throw new Error('يجب أن تكون الأرقام مصفوفة');
          }
          // تنظيف وتصفية الأرقام (11 رقم فقط – مصري)
          phonesArray = phonesArray
            .map(p => String(p).trim())
            .filter(p => /^\d{11}$/.test(p) && p.startsWith('01'));
        } catch (parseErr) {
          console.warn('خطأ في تحليل secondaryPhones:', parseErr.message, secondaryPhones);
          // لا نرجع خطأ قاسي – نترك القيمة القديمة
        }
        user.secondaryPhones = phonesArray;
      }
      // 4. تعديل الصورة الشخصية
      if (req.file) {
        // حذف الصورة القديمة إن وجدت
        if (user.profilePicture) {
          const oldFilePath = path.join(__dirname, '..', 'Uploads', user.profilePicture);
          if (fs.existsSync(oldFilePath)) {
            try {
              fs.unlinkSync(oldFilePath);
            } catch (unlinkErr) {
              console.warn('فشل حذف الصورة القديمة:', unlinkErr.message);
            }
          }
        }
        // حفظ المسار النسبي الجديد
        user.profilePicture = path.join('profiles', req.file.filename);
      }
      // حفظ التغييرات
      await user.save();
      // إعداد الرد (بدون كلمة المرور)
      const updatedUser = user.toObject();
      delete updatedUser.password;
      delete updatedUser.__v;
      // إضافة المسار الكامل للصورة في الرد
      if (updatedUser.profilePicture) {
        updatedUser.profilePicture = `/Uploads/${updatedUser.profilePicture}`;
      }
      res.json({
        message: 'تم تحديث الملف الشخصي بنجاح',
        user: updatedUser,
      });
    } catch (err) {
      console.error('خطأ أثناء تحديث الملف الشخصي:', err);
      if (err instanceof multer.MulterError) {
        return res.status(400).json({ message: err.message });
      }
      if (err.message?.includes('صورة فقط')) {
        return res.status(400).json({ message: err.message });
      }
      res.status(500).json({ message: 'حدث خطأ في الخادم أثناء التحديث' });
    }
  }
);

// ────────────────────────────────────────────────
// POST /api/profile/update-fcm ← تحديث FCM Token
// ────────────────────────────────────────────────
router.post('/update-fcm', auth, async (req, res) => {
  try {
    const { fcmToken } = req.body;
    if (!fcmToken || typeof fcmToken !== 'string' || fcmToken.length < 10) {
      return res.status(400).json({ message: 'رمز FCM غير صالح' });
    }
    const UserModel = req.user.role === 'customer' ? Customer : Vendor;
    const user = await UserModel.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'المستخدم غير موجود' });
    }
    user.fcmToken = fcmToken.trim();
    await user.save();
    res.json({ success: true, message: 'تم حفظ رمز FCM بنجاح' });
  } catch (err) {
    console.error('خطأ في تحديث FCM token:', err);
    res.status(500).json({ message: 'حدث خطأ أثناء حفظ التوكن' });
  }
});

module.exports = router;
