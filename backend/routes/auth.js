// backend/routes/auth.js
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Vendor = require('../models/Vendor');
const Merchant = require('../models/Merchant');
const Customer = require('../models/Customer');
const auth = require('../middleware/auth');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// إعداد multer لرفع الصور (للتاجر فقط)
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '..', 'Uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// ────────────────────────────────────────────────
// حذف عميل (DELETE) – يتوافق مع ما يرسله الـ frontend حاليًا
// ────────────────────────────────────────────────
router.delete('/delete-customer', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    // الفرونت يرسل { phone } في body مع DELETE
    const { phone } = req.body;
    if (!phone) {
      return res.status(400).json({ message: 'رقم الهاتف مطلوب' });
    }
    const customer = await Customer.findOneAndDelete({ phone: phone.trim() });
    if (!customer) {
      return res.status(404).json({ message: 'العميل غير موجود' });
    }
    // يمكنك هنا إضافة أي عمليات تنظيف إضافية إذا كان هناك صور أو بيانات مرتبطة
    res.json({ message: 'تم حذف العميل بنجاح' });
  } catch (err) {
    console.error('خطأ أثناء حذف العميل (DELETE):', err.message);
    res.status(500).json({ message: 'خطأ في السيرفر أثناء الحذف' });
  }
});

// تسجيل عام (عميل أو تاجر - بدون موافقة فورية للتاجر)
// تسجيل عام (عميل أو تاجر - بدون موافقة فورية للتاجر)
router.post('/register-public', upload.single('profilePicture'), async (req, res) => {
  try {
    const { name, phone, email, password, role } = req.body;

    // 1. التحقق من الحقول الأساسية
    if (!name?.trim() || !password?.trim() || !role) {
      return res.status(400).json({ message: 'يرجى ملء الاسم، كلمة المرور، ونوع الحساب' });
    }

    if (!['customer', 'vendor'].includes(role)) {
      return res.status(400).json({ message: 'نوع الحساب غير صالح (customer أو vendor فقط)' });
    }

    const hashedPassword = await bcrypt.hash(password.trim(), 12);

    // ────────────────────────────────────────────────
    // التحقق من عدم تكرار رقم الهاتف (مشترك بين العميل والتاجر)
    // ────────────────────────────────────────────────
    let trimmedPhone = phone ? phone.trim() : null;
    if (trimmedPhone) {
      const phoneInCustomers = await Customer.findOne({ phone: trimmedPhone });
      const phoneInVendors = await Vendor.findOne({ phone: trimmedPhone });
      if (phoneInCustomers || phoneInVendors) {
        return res.status(400).json({
          message: 'رقم الهاتف مستخدم بالفعل (كعميل أو كتاجر)، يرجى استخدام رقم آخر'
        });
      }
    }

    // ────────────────────────────────────────────────
    // تسجيل العميل
    // ────────────────────────────────────────────────
    if (role === 'customer') {
      if (!trimmedPhone) {
        return res.status(400).json({ message: 'رقم الهاتف مطلوب لتسجيل العميل' });
      }
      const customer = new Customer({
        name: name.trim(),
        phone: trimmedPhone,
        password: hashedPassword,
        isPending: true,
        isApproved: false,
      });
      await customer.save();
      return res.status(201).json({
        message: 'تم إرسال طلب التسجيل كعميل بنجاح، بانتظار موافقة الأدمن',
      });
    }

    // ────────────────────────────────────────────────
    // تسجيل التاجر (vendor) ← الجزء الأكثر أهمية
    // ────────────────────────────────────────────────
    if (role === 'vendor') {
      const trimmedName = name.trim();
      let normalizedEmail = null;

      // ── معالجة الإيميل بشكل آمن ───────────────────────────────
      if (email && typeof email === 'string' && email.trim()) {
        normalizedEmail = email.trim().toLowerCase();
        const existingVendor = await Vendor.findOne({ email: normalizedEmail });
        if (existingVendor) {
          return res.status(400).json({
            message: 'البريد الإلكتروني مستخدم بالفعل',
          });
        }
      }

      // تحسين: التأكد من وجود طريقة تواصل واحدة على الأقل (هاتف أو إيميل)
      if (!trimmedPhone && !normalizedEmail) {
        return res.status(400).json({
          message: 'يجب إدخال رقم هاتف أو بريد إلكتروني واحد على الأقل لتسجيل التاجر'
        });
      }

      // ── إنشاء كائن البيانات بدون إضافة email إلا لو موجود فعليًا ──
      const vendorData = {
        name: trimmedName,
        phone: trimmedPhone,
        password: hashedPassword,
        isPending: false,
        isApproved: true,
        profilePicture: req.file ? req.file.filename : null,
        // يمكن إضافة حقول أخرى إذا أردت (description, logo, ...)
      };

      // فقط إذا كان فيه إيميل حقيقي → نضيفه
      if (normalizedEmail) {
        vendorData.email = normalizedEmail;
      }
      // لو مفيش إيميل → ما نضيفش الحقل خالص (مش نعمل delete، لأننا مش بنضيفه أصلاً)

      const vendor = new Vendor(vendorData);

      try {
        await vendor.save();
        return res.status(201).json({
          message: 'تم إنشاء حساب التاجر بنجاح وتفعيله مباشرة، يمكنك تسجيل الدخول الآن',
        });
      } catch (saveError) {
        console.error('خطأ أثناء حفظ التاجر:', saveError);
        if (saveError.code === 11000) {
          const keyPattern = saveError.keyPattern || {};
          if (keyPattern.phone) {
            return res.status(400).json({
              message: 'رقم الهاتف مستخدم بالفعل',
            });
          }
          if (keyPattern.email) {
            return res.status(400).json({
              message: 'البريد الإلكتروني مستخدم بالفعل',
            });
          }
          return res.status(400).json({
            message: 'بيانات مكررة (راجع رقم الهاتف أو البريد الإلكتروني)',
          });
        }
        return res.status(500).json({
          message: 'حدث خطأ أثناء إنشاء حساب التاجر',
        });
      }
    }

    // في حالة ما وصلناش لأي من الحالتين (نادر جدًا)
    return res.status(400).json({ message: 'نوع الحساب غير مدعوم' });
  } catch (generalError) {
    console.error('خطأ عام في /register-public:', generalError);
    return res.status(500).json({
      message: 'حدث خطأ في السيرفر أثناء التسجيل، حاول مرة أخرى لاحقًا',
    });
  }
});

// جلب العملاء المعلقين (للأدمن)
router.get('/pending-customers', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح' });
    }
    const pending = await Customer.find({ isPending: true }).select('-password');
    res.json(pending);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// موافقة على عميل
router.post('/approve-customer', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { phone } = req.body;
    const customer = await Customer.findOne({ phone });
    if (!customer) {
      return res.status(404).json({ message: 'العميل غير موجود' });
    }
    if (!customer.isPending) {
      return res.status(400).json({ message: 'العميل ليس في حالة انتظار' });
    }
    customer.isPending = false;
    customer.isApproved = true;
    await customer.save();
    res.json({ message: 'تمت الموافقة على العميل بنجاح' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// رفض عميل (مع سبب اختياري)
router.post('/reject-customer', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { phone, reason } = req.body;
    const customer = await Customer.findOne({ phone });
    if (!customer) {
      return res.status(404).json({ message: 'العميل غير موجود' });
    }
    if (!customer.isPending) {
      return res.status(400).json({ message: 'العميل ليس في حالة انتظار' });
    }
    await Customer.deleteOne({ _id: customer._id });
    res.json({ message: `تم رفض الطلب: ${reason || 'لا يوجد سبب'}` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// جلب التجار المعلقين (للأدمن) ← ممكن تحتاجه لاحقًا لو رجعت نظام الموافقة
router.get('/pending-vendors', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح' });
    }
    const pending = await Vendor.find({ isPending: true }).select('-password');
    res.json(pending);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// موافقة على تاجر
router.post('/approve-vendor', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { id } = req.body;
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }
    if (!vendor.isPending) {
      return res.status(400).json({ message: 'التاجر ليس في حالة انتظار' });
    }
    vendor.isPending = false;
    vendor.isApproved = true;
    await vendor.save();
    res.json({ message: 'تمت الموافقة على التاجر بنجاح' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// رفض تاجر
router.post('/reject-vendor', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { id, reason } = req.body;
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }
    if (!vendor.isPending) {
      return res.status(400).json({ message: 'التاجر ليس في حالة انتظار' });
    }
    if (vendor.profilePicture) {
      const filePath = path.join(__dirname, '..', 'Uploads', vendor.profilePicture);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
    await Vendor.deleteOne({ _id: vendor._id });
    res.json({ message: `تم رفض الطلب: ${reason || 'لا يوجد سبب'}` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// جلب كل التجار
router.get('/vendors', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح' });
    }
    const vendors = await Vendor.find().select('-password');
    res.json(vendors);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// تعديل بيانات تاجر
router.put('/update-vendor', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { id, name, newPhone, newEmail, password } = req.body;
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }
    if (newPhone && newPhone !== vendor.phone) {
      const exists = await Vendor.findOne({ phone: newPhone });
      if (exists) {
        return res.status(400).json({ message: 'رقم الهاتف الجديد موجود بالفعل' });
      }
      vendor.phone = newPhone;
    }
    if (newEmail && newEmail !== vendor.email) {
      const exists = await Vendor.findOne({ email: newEmail });
      if (exists) {
        return res.status(400).json({ message: 'البريد الإلكتروني الجديد موجود بالفعل' });
      }
      vendor.email = newEmail;
    }
    if (name) vendor.name = name;
    if (password) {
      vendor.password = await bcrypt.hash(password, 12);
    }
    await vendor.save();
    res.json({ message: 'تم تحديث بيانات التاجر بنجاح' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// حظر تاجر
router.post('/block-vendor', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { id, reason } = req.body;
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }
    if (vendor.isBlocked) {
      return res.status(400).json({ message: 'التاجر محظور بالفعل' });
    }
    vendor.isBlocked = true;
    vendor.blockReason = reason || 'لا يوجد سبب محدد';
    await vendor.save();
    res.json({ message: 'تم حظر التاجر بنجاح' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// إلغاء حظر تاجر
router.post('/unblock-vendor', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { id } = req.body;
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }
    if (!vendor.isBlocked) {
      return res.status(400).json({ message: 'التاجر غير محظور' });
    }
    vendor.isBlocked = false;
    vendor.blockReason = '';
    await vendor.save();
    res.json({ message: 'تم إلغاء حظر التاجر بنجاح' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// تسجيل تاجر جديد من الأدمن
router.post('/register-vendor-admin', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { name, email, phone, password } = req.body;
    if (!name || !password || (!email && !phone)) {
      return res.status(400).json({
        message: 'يرجى ملء الاسم، كلمة المرور، ورقم هاتف أو إيميل على الأقل'
      });
    }
    if (phone) {
      const existingPhone = await Vendor.findOne({ phone });
      if (existingPhone) {
        return res.status(400).json({ message: 'رقم الهاتف موجود بالفعل' });
      }
    }
    if (email) {
      const existingEmail = await Vendor.findOne({ email });
      if (existingEmail) {
        return res.status(400).json({ message: 'البريد الإلكتروني موجود بالفعل' });
      }
    }
    const hashedPassword = await bcrypt.hash(password, 12);
    const vendor = new Vendor({
      name: name.trim(),
      email: email ? email.trim().toLowerCase() : null,
      phone: phone || null,
      password: hashedPassword,
      isPending: false,
      isApproved: true,
      isBlocked: false,
      description: '',
      logo: null,
      profilePicture: null,
      secondaryPhones: [],
      fcmToken: null,
      isOnline: false
    });
    await vendor.save();
    res.status(201).json({
      message: 'تم إنشاء التاجر بنجاح وتفعيله مباشرة',
      vendor: {
        _id: vendor._id,
        name: vendor.name,
        email: vendor.email,
        phone: vendor.phone,
        isApproved: vendor.isApproved,
        isPending: vendor.isPending
      }
    });
  } catch (err) {
    console.error('خطأ في إنشاء تاجر من الأدمن:', err);
    if (err.code === 11000) {
      return res.status(400).json({ message: 'رقم الهاتف أو الإيميل مكرر' });
    }
    res.status(500).json({
      message: err.message || 'حدث خطأ أثناء إنشاء التاجر'
    });
  }
});

// تسجيل الدخول (النسخة المحسنة)
router.post('/login', async (req, res) => {
  try {
    const { phone, email, password } = req.body;
    let user = null;
    let role = null;

    // 1. البحث برقم الهاتف أولاً (أولوية vendor ثم customer)
    if (phone) {
      user = await Vendor.findOne({ phone });
      if (user) {
        role = 'vendor';
      } else {
        user = await Customer.findOne({ phone });
        if (user) {
          role = 'customer';
        }
      }
    }

    // 2. إذا لم يُوجد → نبحث بالإيميل (أولوية: admin → vendor → customer)
    if (!user && email) {
      user = await Merchant.findOne({ email });
      if (user) {
        role = 'admin';
      }

      if (!user) {
        user = await Vendor.findOne({ email });
        if (user) {
          role = 'vendor';
        }
      }

      if (!user) {
        user = await Customer.findOne({ email });
        if (user) {
          role = 'customer';
        }
      }
    }

    if (!user) {
      return res.status(400).json({ message: 'بيانات الدخول غير صحيحة' });
    }

    // التحقق من حالة الحساب (يُطبق على العملاء فقط الآن)
    if (role === 'customer') {
      if (user.isPending) {
        return res.status(403).json({ message: 'حسابك في انتظار موافقة الأدمن' });
      }
      if (user.isBlocked) {
        return res.status(403).json({ message: 'حسابك محظور، تواصل مع الإدارة' });
      }
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'بيانات الدخول غير صحيحة' });
    }

    const token = jwt.sign(
      { id: user._id, role },
      process.env.JWT_SECRET,
      { expiresIn: '365d' }
    );

    res.json({ token, role, userId: user._id });
  } catch (err) {
    console.error('Error in login:', err);
    res.status(500).json({ message: err.message });
  }
});

// حذف تاجر
router.post('/delete-vendor', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }

    const { id } = req.body;

    // 1. جلب التاجر أولاً لمعرفة إذا كان موجوداً وللحصول على الصورة
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }

    // 2. حذف كل المنتجات الخاصة بهذا التاجر
    const productsToDelete = await Product.find({ vendor: id }).select('images videos');

    // جمع كل أسماء الملفات التي سنحذفها
    const filesToDelete = [];
    productsToDelete.forEach(p => {
      filesToDelete.push(...p.images, ...p.videos);
    });

    // 3. حذف المنتجات من قاعدة البيانات
    await Product.deleteMany({ vendor: id });

    // 4. حذف صورة البروفايل للتاجر إن وجدت
    if (vendor.profilePicture) {
      const filePath = path.join(__dirname, '..', 'Uploads', vendor.profilePicture);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    // 5. حذف التاجر نفسه
    await Vendor.findByIdAndDelete(id);

    // 6. حذف الملفات الفعلية من الـ Uploads (مع تجنب حذف ملفات مستخدمة في طلبات قديمة إن أمكن)
    const usedFiles = await Order.distinct('selectedImage');
    const keep = new Set(usedFiles);

    filesToDelete.forEach(file => {
      if (!keep.has(file)) {
        const filePath = path.join(__dirname, '..', 'Uploads', file);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
    });

    // 7. إشعار الـ frontend (مهم جداً لإزالة المنتجات فوراً من الصفحة الرئيسية)
    const io = req.app.get('io');
    if (io) {
      // إشعار عام → حذف كل المنتجات الخاصة بهذا التاجر من عند الجميع
      io.to('public_products').emit('vendorDeleted', {
        vendorId: id,
        // اختياري: يمكنك إرسال array بالـ _id اللي اتمسحت لو حابب تكون أدق
      });

      // إشعار خاص للتاجر (لو كان متصل) – "حسابك تم حذفه"
      io.to(`vendor_${id}`).emit('accountDeleted', {
        message: 'تم حذف حسابك من قبل الإدارة'
      });
    }

    res.json({ message: 'تم حذف التاجر وجميع منتجاته بنجاح' });

  } catch (err) {
    console.error('خطأ أثناء حذف التاجر ومنتجاته:', err);
    res.status(500).json({ message: 'حدث خطأ أثناء الحذف' });
  }
});
// التحقق من التوكن
router.get('/verify', auth, (req, res) => {
  res.status(200).json({ valid: true, user: req.user });
});

// تعديل البروفايل للتاجر
router.put('/api/profile', auth, upload.single('profilePicture'), async (req, res) => {
  try {
    console.log('وصل طلب PUT /api/profile');
    if (req.user.role !== 'vendor') {
      return res.status(403).json({ message: 'غير مصرح: للتجار فقط' });
    }
    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }
    const { name, phone, description } = req.body;
    if (name) vendor.name = name;
    if (phone && phone !== vendor.phone) {
      const existingPhone = await Vendor.findOne({ phone, _id: { $ne: req.user.id } });
      if (existingPhone) {
        return res.status(400).json({ message: 'رقم الهاتف مستخدم بالفعل' });
      }
      vendor.phone = phone;
    }
    if (description !== undefined) vendor.description = description;
    if (req.file) {
      if (vendor.profilePicture) {
        const oldPath = path.join(__dirname, '..', 'Uploads', vendor.profilePicture);
        if (fs.existsSync(oldPath)) {
          try {
            fs.unlinkSync(oldPath);
          } catch (err) {
            console.error('Failed to delete old profilePicture:', err);
          }
        }
      }
      vendor.profilePicture = req.file.filename;
    }
    await vendor.save();
    const updatedVendor = await Vendor.findById(req.user.id)
      .select('name email phone description logo profilePicture -password -__v');
    res.json({
      message: 'تم تحديث بيانات البروفايل بنجاح',
      vendor: updatedVendor
    });
  } catch (err) {
    console.error('Error in /api/profile:', err);
    res.status(500).json({ message: 'خطأ في التحديث: ' + err.message });
  }
});

// GET /api/auth/admin/customers
router.get('/admin/customers', auth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'للإدارة فقط' });
  }
  try {
    const customers = await Customer.find({})
      .select('name phone isBlocked blockReason isPending isApproved createdAt profilePicture')
      .sort({ createdAt: -1 })
      .lean();
    res.json(customers);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// تعديل بيانات عميل (للأدمن)
router.put('/update-customer', auth, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
  }
  const { phone, name, newPhone, password } = req.body;
  // phone = الرقم القديم (المفروض يكون موجود دايماً)
  if (!phone) {
    return res.status(400).json({ message: 'رقم الهاتف الحالي (phone) مطلوب لتحديد العميل' });
  }
  try {
    const customer = await Customer.findOne({ phone: phone.trim() });
    if (!customer) {
      return res.status(404).json({ message: 'لم يتم العثور على عميل بهذا الرقم' });
    }
    let changes = [];
    // 1. تحديث الاسم
    if (name && name.trim() && name.trim() !== customer.name) {
      customer.name = name.trim();
      changes.push('الاسم');
    }
    // 2. تحديث رقم الهاتف الجديد
    if (newPhone && newPhone.trim() !== phone.trim()) {
      if (!/^\d{10,11}$/.test(newPhone.trim())) {
        return res.status(400).json({ message: 'رقم الهاتف الجديد يجب أن يكون 10 أو 11 رقم' });
      }
      const phoneExists = await Customer.findOne({
        phone: newPhone.trim(),
        _id: { $ne: customer._id }
      });
      if (phoneExists) {
        return res.status(400).json({ message: 'رقم الهاتف الجديد مستخدم من قبل عميل آخر' });
      }
      customer.phone = newPhone.trim();
      changes.push('رقم الهاتف');
    }
    // 3. تحديث كلمة المرور (اختياري)
    if (password && password.trim()) {
      customer.password = await bcrypt.hash(password.trim(), 12);
      changes.push('كلمة المرور');
    }
    if (changes.length === 0) {
      return res.status(200).json({
        message: 'لم يتم إجراء أي تغييرات (جميع البيانات متطابقة)',
        customer: customer
      });
    }
    await customer.save();
    const updatedCustomer = await Customer.findById(customer._id).select(
      'name phone isBlocked blockReason isPending isApproved createdAt'
    );
    res.json({
      message: `تم تحديث ${changes.join(' و ')} بنجاح`,
      customer: updatedCustomer
    });
  } catch (err) {
    console.error('خطأ أثناء تحديث العميل:', err);
    res.status(500).json({
      message: 'حدث خطأ أثناء تحديث بيانات العميل',
      error: err.message
    });
  }
});

// ────────────────────────────────────────────────
// حظر عميل (Customer) من قبل الأدمن
// ────────────────────────────────────────────────
router.post('/block-customer', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { phone, reason } = req.body;
    if (!phone) {
      return res.status(400).json({ message: 'رقم الهاتف مطلوب' });
    }
    const customer = await Customer.findOne({ phone });
    if (!customer) {
      return res.status(404).json({ message: 'لا يوجد عميل بهذا الرقم' });
    }
    if (customer.isBlocked) {
      return res.status(400).json({ message: 'العميل محظور بالفعل' });
    }
    customer.isBlocked = true;
    customer.blockReason = reason?.trim() || 'غير محدد';
    customer.blockedAt = new Date();
    await customer.save();
    res.json({
      message: 'تم حظر العميل بنجاح',
      customer: {
        _id: customer._id,
        name: customer.name,
        phone: customer.phone,
        isBlocked: customer.isBlocked,
        blockReason: customer.blockReason
      }
    });
  } catch (err) {
    console.error('خطأ في حظر العميل:', err);
    res.status(500).json({
      message: 'حدث خطأ في السيرفر أثناء حظر العميل',
      error: err.message
    });
  }
});

// ────────────────────────────────────────────────
// إلغاء حظر عميل (Customer)
// ────────────────────────────────────────────────
router.post('/unblock-customer', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { phone } = req.body;
    if (!phone) {
      return res.status(400).json({ message: 'رقم الهاتف مطلوب' });
    }
    const customer = await Customer.findOne({ phone });
    if (!customer) {
      return res.status(404).json({ message: 'لا يوجد عميل بهذا الرقم' });
    }
    if (!customer.isBlocked) {
      return res.status(400).json({ message: 'العميل غير محظور أصلاً' });
    }
    customer.isBlocked = false;
    customer.blockReason = undefined;
    customer.blockedAt = undefined;
    await customer.save();
    res.json({
      message: 'تم إلغاء حظر العميل بنجاح',
      customer: {
        _id: customer._id,
        name: customer.name,
        phone: customer.phone,
        isBlocked: customer.isBlocked
      }
    });
  } catch (err) {
    console.error('خطأ في إلغاء حظر العميل:', err);
    res.status(500).json({
      message: 'حدث خطأ في السيرفر أثناء إلغاء الحظر',
      error: err.message
    });
  }
});


// إنشاء عميل جديد مباشرة من الأدمن (بدون انتظار موافقة)
router.post('/register-customer', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }

    const { name, phone, password } = req.body;

    if (!name?.trim() || !phone || !password?.trim()) {
      return res.status(400).json({ message: 'الاسم ورقم الهاتف وكلمة المرور مطلوبة' });
    }

    if (!/^\d{10,11}$/.test(phone.trim())) {
      return res.status(400).json({ message: 'رقم الهاتف يجب أن يكون 10 أو 11 رقم' });
    }

    // التحقق من عدم تكرار رقم الهاتف
    const existing = await Customer.findOne({ phone: phone.trim() });
    if (existing) {
      return res.status(400).json({ message: 'رقم الهاتف مستخدم بالفعل' });
    }

    const hashedPassword = await bcrypt.hash(password.trim(), 12);

    const customer = new Customer({
      name: name.trim(),
      phone: phone.trim(),
      password: hashedPassword,
      isPending: false,     // مباشرة مفعّل
      isApproved: true,     // مباشرة موافق عليه
      isBlocked: false,
    });

    await customer.save();

    res.status(201).json({
      message: 'تم إنشاء حساب العميل بنجاح وتفعيله مباشرة',
      customer: {
        _id: customer._id,
        name: customer.name,
        phone: customer.phone,
        isApproved: customer.isApproved
      }
    });
  } catch (err) {
    console.error('خطأ في إنشاء عميل من الأدمن:', err);
    if (err.code === 11000) {
      return res.status(400).json({ message: 'رقم الهاتف مكرر' });
    }
    res.status(500).json({ message: 'حدث خطأ في السيرفر' });
  }
});

module.exports = router;
