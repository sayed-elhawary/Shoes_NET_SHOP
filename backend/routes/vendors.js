// backend/routes/vendors.js
const express = require('express');
const router = express.Router();
const Vendor = require('../models/Vendor');
const Product = require('../models/Product');
const auth = require('../middleware/auth');
const isAdmin = require('../middleware/isAdmin');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// إعداد multer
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

// === جلب التجار (مع رقم الهاتف وصورة البروفايل) ===
router.get('/', async (req, res) => {
  try {
    const vendors = await Vendor.find().select('_id name email description logo phone profilePicture').lean();
    res.json(vendors);
  } catch (err) {
    console.error('Error fetching vendors:', err);
    res.status(500).json({ message: 'خطأ في جلب التجار: ' + err.message });
  }
});

// === إنشاء تاجر (للأدمن فقط) ===
router.post('/', auth, isAdmin, upload.fields([{ name: 'logo', maxCount: 1 }, { name: 'profilePicture', maxCount: 1 }]), async (req, res) => {
  const { name, email, password, description, phone } = req.body;
  try {
    if (!name || !email || !password || !phone) {
      return res.status(400).json({ message: 'يرجى ملء جميع الحقول المطلوبة' });
    }
    const existingVendor = await Vendor.findOne({ email });
    if (existingVendor) {
      return res.status(400).json({ message: 'البريد الإلكتروني مستخدم بالفعل' });
    }
    const existingPhone = await Vendor.findOne({ phone });
    if (existingPhone) {
      return res.status(400).json({ message: 'رقم الهاتف مستخدم بالفعل' });
    }
    const hashedPassword = await bcrypt.hash(password, 12);
    const vendor = new Vendor({
      name,
      email,
      password: hashedPassword,
      description: description || '',
      phone,
      logo: req.files['logo'] ? req.files['logo'][0].filename : null,
      profilePicture: req.files['profilePicture'] ? req.files['profilePicture'][0].filename : null
    });
    await vendor.save();
    const savedVendor = await Vendor.findById(vendor._id).select('-password');
    res.status(201).json({ message: 'تم إنشاء التاجر بنجاح', vendor: savedVendor });
  } catch (err) {
    console.error('Error creating vendor:', err);
    res.status(400).json({ message: 'خطأ في إنشاء التاجر: ' + err.message });
  }
});

// === تعديل تاجر (للأدمن فقط) ===
router.put('/:id', auth, isAdmin, upload.fields([{ name: 'logo', maxCount: 1 }, { name: 'profilePicture', maxCount: 1 }]), async (req, res) => {
  const { id } = req.params;
  const { name, email, password, description, phone } = req.body;
  try {
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }
    if (name) vendor.name = name;
    if (email && email !== vendor.email) {
      const existingEmail = await Vendor.findOne({ email, _id: { $ne: id } });
      if (existingEmail) {
        return res.status(400).json({ message: 'البريد الإلكتروني مستخدم بالفعل' });
      }
      vendor.email = email;
    }
    if (phone && phone !== vendor.phone) {
      const existingPhone = await Vendor.findOne({ phone, _id: { $ne: id } });
      if (existingPhone) {
        return res.status(400).json({ message: 'رقم الهاتف مستخدم بالفعل' });
      }
      vendor.phone = phone;
    }
    if (password) {
      vendor.password = await bcrypt.hash(password, 12);
    }
    if (description !== undefined) {
      vendor.description = description;
    }
    if (req.files['logo']) {
      if (vendor.logo) {
        const oldPath = path.join(__dirname, '..', 'Uploads', vendor.logo);
        if (fs.existsSync(oldPath)) {
          try {
            fs.unlinkSync(oldPath);
          } catch (err) {
            console.error('Failed to delete old logo:', err);
          }
        }
      }
      vendor.logo = req.files['logo'][0].filename;
    }
    if (req.files['profilePicture']) {
      if (vendor.profilePicture) {
        const oldProfilePath = path.join(__dirname, '..', 'Uploads', vendor.profilePicture);
        if (fs.existsSync(oldProfilePath)) {
          try {
            fs.unlinkSync(oldProfilePath);
          } catch (err) {
            console.error('Failed to delete old profilePicture:', err);
          }
        }
      }
      vendor.profilePicture = req.files['profilePicture'][0].filename;
    }
    await vendor.save();
    const updatedVendor = await Vendor.findById(id).select('-password');
    res.json({ message: 'تم تعديل التاجر بنجاح', vendor: updatedVendor });
  } catch (err) {
    console.error('Error updating vendor:', err);
    res.status(400).json({ message: 'خطأ في تعديل التاجر: ' + err.message });
  }
});

// === حذف تاجر (مع حذف المنتجات والملفات) ===
router.delete('/:id', auth, isAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }
    // 1. حذف لوجو التاجر
    if (vendor.logo) {
      const logoPath = path.join(__dirname, '..', 'Uploads', vendor.logo);
      if (fs.existsSync(logoPath)) {
        try {
          fs.unlinkSync(logoPath);
        } catch (err) {
          console.error('Failed to delete vendor logo:', err);
        }
      }
    }
    // 2. حذف صورة البروفايل إذا موجودة
    if (vendor.profilePicture) {
      const profilePath = path.join(__dirname, '..', 'Uploads', vendor.profilePicture);
      if (fs.existsSync(profilePath)) {
        try {
          fs.unlinkSync(profilePath);
        } catch (err) {
          console.error('Failed to delete vendor profilePicture:', err);
        }
      }
    }
    // 3. جلب جميع المنتجات
    const products = await Product.find({ vendor: id }).lean();
    for (const product of products) {
      // حذف الصور
      if (product.images && product.images.length > 0) {
        product.images.forEach(file => {
          const filePath = path.join(__dirname, '..', 'Uploads', file);
          if (fs.existsSync(filePath)) {
            try {
              fs.unlinkSync(filePath);
            } catch (err) {
              console.error(`Failed to delete image ${file}:`, err);
            }
          }
        });
      }
      // حذف الفيديوهات
      if (product.videos && product.videos.length > 0) {
        product.videos.forEach(file => {
          const filePath = path.join(__dirname, '..', 'Uploads', file);
          if (fs.existsSync(filePath)) {
            try {
              fs.unlinkSync(filePath);
            } catch (err) {
              console.error(`Failed to delete video ${file}:`, err);
            }
          }
        });
      }
      // حذف المنتج من القاعدة
      await Product.deleteOne({ _id: product._id });
    }
    // 4. حذف التاجر
    await Vendor.deleteOne({ _id: id });
    res.json({ message: 'تم حذف التاجر وجميع منتجاته وملفاته بنجاح' });
  } catch (err) {
    console.error('Error deleting vendor:', err);
    res.status(500).json({ message: 'خطأ في حذف التاجر: ' + err.message });
  }
});

// جديد: جلب التجار المعلقين (للأدمن)
router.get('/pending', auth, async (req, res) => {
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

// جديد: موافقة على تاجر
router.post('/approve', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { phone } = req.body;
    const vendor = await Vendor.findOne({ phone });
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

// جديد: رفض تاجر (مع سبب اختياري)
router.post('/reject', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح: للأدمن فقط' });
    }
    const { phone, reason } = req.body;
    const vendor = await Vendor.findOne({ phone });
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }
    if (!vendor.isPending) {
      return res.status(400).json({ message: 'التاجر ليس في حالة انتظار' });
    }
    // حذف صورة البروفايل إذا موجودة
    if (vendor.profilePicture) {
      const profilePath = path.join(__dirname, '..', 'Uploads', vendor.profilePicture);
      if (fs.existsSync(profilePath)) {
        try {
          fs.unlinkSync(profilePath);
        } catch (err) {
          console.error('Failed to delete profile picture:', err);
        }
      }
    }
    await Vendor.deleteOne({ _id: vendor._id });
    res.json({ message: `تم رفض الطلب: ${reason || 'لا يوجد سبب'}` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// جلب بيانات التاجر الحالي (للوحة التحكم /me)
router.get('/me', auth, async (req, res) => {
  try {
    if (req.user.role !== 'vendor') {
      return res.status(403).json({ message: 'غير مصرح' });
    }
    const vendor = await Vendor.findById(req.user.id)
      .select('name email phone description logo profilePicture -password -__v');
    if (!vendor) return res.status(404).json({ message: 'التاجر غير موجود' });
    res.json(vendor);
  } catch (err) {
    res.status(500).json({ message: 'خطأ في السيرفر' });
  }
});

// جديد: تعديل بيانات التاجر الشخصية + صورة البروفايل (للتاجر نفسه فقط)
router.put('/profile', auth, upload.single('profilePicture'), async (req, res) => {
  try {
    // التأكد من أن المستخدم تاجر
    if (req.user.role !== 'vendor') {
      return res.status(403).json({ message: 'غير مصرح: للتجار فقط' });
    }

    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) {
      return res.status(404).json({ message: 'التاجر غير موجود' });
    }

    const { name, phone, description } = req.body;

    // تحديث البيانات النصية إذا وُجدت
    if (name) vendor.name = name;
    if (phone && phone !== vendor.phone) {
      const existingPhone = await Vendor.findOne({ phone, _id: { $ne: req.user.id } });
      if (existingPhone) {
        return res.status(400).json({ message: 'رقم الهاتف مستخدم بالفعل' });
      }
      vendor.phone = phone;
    }
    if (description !== undefined) vendor.description = description;

    // تحديث الصورة إذا تم رفع صورة جديدة
    if (req.file) {
      // حذف الصورة القديمة لو موجودة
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

    // إرجاع البيانات المحدثة بدون كلمة المرور
    const updatedVendor = await Vendor.findById(req.user.id)
      .select('name email phone description logo profilePicture -password -__v');

    res.json({ 
      message: 'تم تحديث بيانات البروفايل بنجاح', 
      vendor: updatedVendor 
    });
  } catch (err) {
    console.error('Error updating vendor profile:', err);
    res.status(500).json({ message: 'خطأ في تحديث البروفايل: ' + err.message });
  }
});

module.exports = router;
