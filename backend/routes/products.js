// backend/routes/products.js - النسخة المعدلة 2026 - مع validation + pairPrice محسوب في الـ response
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const Product = require('../models/Product');
const Order = require('../models/Order');
const auth = require('../middleware/auth');
const isAdmin = require('../middleware/isAdmin');
const isVendor = require('../middleware/isVendor');
const sharp = require('sharp');
const FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE_PATH = process.env.FFPROBE_PATH || 'ffprobe';

// مجلد الرفع الرئيسي (كل الملفات هتترفع هنا مباشرة)
const UPLOADS_DIR = path.join(__dirname, '../Uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// رفع مؤقت في temp ثم نقل للـ Uploads الرئيسي
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const tempDir = path.join(UPLOADS_DIR, 'temp');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
    cb(null, tempDir);
  },
  filename: (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, unique + path.extname(file.originalname));
  }
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|webp|mp4|mov|avi|mkv|webm/;
    const extOk = allowed.test(path.extname(file.originalname).toLowerCase());
    const mimeOk = allowed.test(file.mimetype);
    if (extOk && mimeOk) return cb(null, true);
    cb(new Error('نوع الملف غير مدعوم! صور وفيديوهات فقط'));
  },
  limits: { fileSize: 500 * 1024 * 1024 } // 500 ميجا
});

const multerErrorHandler = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ message: 'حجم الملف كبير جدًا! الحد 500 ميجا' });
    if (err.code === 'LIMIT_UNEXPECTED_FILE') return res.status(400).json({ message: 'أكثر من 10 ملفات!' });
  }
  if (err) return res.status(400).json({ message: err.message });
  next();
};

// ضغط الصور
async function compressImage(tempPath, finalPath) {
  try {
    await sharp(tempPath)
      .rotate()
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85, effort: 6 })
      .toFile(finalPath.replace(/\.[^.]+$/, '.webp'));
  } catch (err) {
    await sharp(tempPath)
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85, mozjpeg: true })
      .toFile(finalPath);
  }
}

// ضغط الفيديو في الخلفية
function compressVideoInBackground(rawPath, finalPath, productId) {
  const ffprobe = spawn(FFPROBE_PATH, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', rawPath]);
  let duration = '';
  ffprobe.stdout.on('data', d => duration += d);

  ffprobe.on('close', code => {
    if (code !== 0 || !duration.trim()) {
      console.log(`[VIDEO PROCESSING FAILED] ffprobe error for ${path.basename(rawPath)}`);
      return fs.unlinkSync(rawPath);
    }

    const dur = parseFloat(duration);
    if (dur > 180) {
      console.log(`[VIDEO REJECTED] طويل جدًا ${dur.toFixed(1)}s - ${path.basename(finalPath)}`);
      fs.unlinkSync(rawPath);
      Product.findByIdAndUpdate(productId, { $pull: { videos: path.basename(finalPath) } }).exec();
      return;
    }

    const optimized = finalPath.replace('.mp4', '.opt.mp4');
    const ffmpeg = spawn(FFMPEG_PATH, [
      '-i', rawPath, '-c:v', 'libx264', '-preset', 'medium', '-crf', '30',
      '-maxrate', '1000k', '-bufsize', '2000k', '-vf', 'scale=720:-2',
      '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', '-y', optimized
    ]);

    ffmpeg.unref();

    ffmpeg.on('close', code => {
      if (code === 0 && fs.existsSync(optimized)) {
        fs.unlinkSync(rawPath);
        fs.renameSync(optimized, finalPath);
        console.log(`[VIDEO READY] ${path.basename(finalPath)} - duration: ${dur.toFixed(1)}s`);
      } else {
        console.log(`[VIDEO COMPRESSION FAILED] code ${code} for ${path.basename(finalPath)}`);
      }
    });
  });
}

// دالة مساعدة لإضافة pairPrice محسوب
function enhanceProductResponse(product) {
  const plain = product.toObject ? product.toObject() : product;
  const pairPrice = plain.quantityPerCarton > 0 
    ? Number((plain.price / plain.quantityPerCarton).toFixed(2)) 
    : 0;

  return {
    ...plain,
    pairPrice
  };
}

// ======================= الروتات كاملة =======================
router.post('/', auth, isVendor, upload.array('files', 10), async (req, res) => {
  let productId;
  try {
    if (!req.files || req.files.length === 0)
      return res.status(400).json({ message: 'يجب رفع صورة واحدة على الأقل' });

    const { name, type, price, quantityPerCarton, manufacturer, description } = req.body;

    // ──── Validation إضافي ────
    if (!quantityPerCarton || isNaN(quantityPerCarton) || Number(quantityPerCarton) < 1 || !Number.isInteger(Number(quantityPerCarton))) {
      return res.status(400).json({ message: 'عدد الأجواز في الكرتونة لازم يكون رقم صحيح موجب ≥ 1' });
    }
    if (!price || isNaN(price) || Number(price) <= 0) {
      return res.status(400).json({ message: 'السعر لازم يكون رقم موجب أكبر من صفر' });
    }
    // ────────────────────────

    const tempProduct = new Product({
      name,
      type,
      price: Number(price),
      quantityPerCarton: Number(quantityPerCarton),
      manufacturer,
      description,
      images: [],
      videos: [],
      vendor: req.user.id,
      approved: false
    });

    await tempProduct.save();
    productId = tempProduct._id;

    const images = [];
    const videos = [];

    for (const file of req.files) {
      const tempPath = file.path;
      const unique = Date.now() + '-' + Math.round(Math.random() * 1E9);
      const finalName = file.mimetype.startsWith('image/') ? unique + '.webp' : unique + '.mp4';
      const finalPath = path.join(UPLOADS_DIR, finalName);

      if (file.mimetype.startsWith('image/')) {
        images.push(finalName);
        await compressImage(tempPath, finalPath);
        fs.unlinkSync(tempPath);
      } else {
        videos.push(finalName);
        fs.renameSync(tempPath, finalPath);
        compressVideoInBackground(finalPath, finalPath, productId);
      }
    }

    if (videos.length > 0 && images.length === 0) {
      videos.forEach(v => fs.unlinkSync(path.join(UPLOADS_DIR, v)));
      await Product.findByIdAndDelete(productId);
      return res.status(400).json({ message: 'يجب رفع صورة واحدة على الأقل عند رفع فيديو' });
    }

    const product = await Product.findByIdAndUpdate(productId, { images, videos }, { new: true })
      .populate('vendor', 'name');

    const enhanced = enhanceProductResponse(product);

    const io = req.app.get('io');
    if (io) io.to('admin_notifications').emit('newPendingProduct', enhanced);

    res.status(201).json({
      ...enhanced,
      message: 'تم الرفع بنجاح! الصور والفيديوهات تُعالج في الخلفية'
    });
  } catch (err) {
    if (productId) await Product.findByIdAndDelete(productId);
    if (req.files) req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));
    console.error('Add product error:', err);
    res.status(400).json({ message: err.message || 'فشل إضافة المنتج' });
  }
});

router.put('/:id', auth, isVendor, upload.array('files', 10), async (req, res) => {
  try {
    const product = await Product.findOne({ _id: req.params.id, vendor: req.user.id });
    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });

    // Validation إضافي لو فيه price أو quantityPerCarton جديد
    if (req.body.price !== undefined && (isNaN(req.body.price) || Number(req.body.price) <= 0)) {
      return res.status(400).json({ message: 'السعر لازم يكون رقم موجب أكبر من صفر' });
    }
    if (req.body.quantityPerCarton !== undefined && 
        (isNaN(req.body.quantityPerCarton) || Number(req.body.quantityPerCarton) < 1 || !Number.isInteger(Number(req.body.quantityPerCarton)))) {
      return res.status(400).json({ message: 'عدد الأجواز في الكرتونة لازم يكون رقم صحيح موجب ≥ 1' });
    }

    let images = product.images;
    let videos = product.videos;

    if (req.files && req.files.length > 0) {
      const newImages = [];
      const newVideos = [];

      for (const file of req.files) {
        const tempPath = file.path;
        const unique = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const finalName = file.mimetype.startsWith('image/') ? unique + '.webp' : unique + '.mp4';
        const finalPath = path.join(UPLOADS_DIR, finalName);

        if (file.mimetype.startsWith('image/')) {
          newImages.push(finalName);
          await compressImage(tempPath, finalPath);
          fs.unlinkSync(tempPath);
        } else {
          newVideos.push(finalName);
          fs.renameSync(tempPath, finalPath);
          compressVideoInBackground(finalPath, finalPath, req.params.id);
        }
      }

      images = newImages.length > 0 ? newImages : images;
      videos = newVideos.length > 0 ? newVideos : videos;

      if (newVideos.length > 0 && newImages.length === 0 && images.length === 0) {
        newVideos.forEach(v => fs.unlinkSync(path.join(UPLOADS_DIR, v)));
        return res.status(400).json({ message: 'يجب رفع صورة واحدة عند رفع فيديو' });
      }
    }

    // حذف الملفات القديمة اللي اتمسحت
    const oldImages = product.images.filter(i => !images.includes(i));
    const oldVideos = product.videos.filter(v => !videos.includes(v));
    [...oldImages, ...oldVideos].forEach(f => {
      const p = path.join(UPLOADS_DIR, f);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    });

    const updated = await Product.findByIdAndUpdate(
      req.params.id,
      { ...req.body, images, videos },
      { new: true, runValidators: true }
    ).populate('vendor', 'name');

    const enhanced = enhanceProductResponse(updated);

    const io = req.app.get('io');
    if (io) io.to('public_products').emit('productUpdated', enhanced);

    res.json(enhanced);
  } catch (err) {
    if (req.files) req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));
    console.error('Update product error:', err);
    res.status(400).json({ message: err.message || 'فشل تحديث المنتج' });
  }
});

// باقي الروتات (مع إضافة pairPrice في اللي بيرجع منتج)
router.put('/:id/text-update', auth, isVendor, async (req, res) => {
  try {
    const { name, type, price, quantityPerCarton, manufacturer, description } = req.body;

    // Validation إضافي
    if (price !== undefined && (isNaN(price) || Number(price) <= 0)) {
      return res.status(400).json({ message: 'السعر لازم يكون رقم موجب أكبر من صفر' });
    }
    if (quantityPerCarton !== undefined && 
        (isNaN(quantityPerCarton) || Number(quantityPerCarton) < 1 || !Number.isInteger(Number(quantityPerCarton)))) {
      return res.status(400).json({ message: 'عدد الأجواز في الكرتونة لازم يكون رقم صحيح موجب ≥ 1' });
    }

    const updates = {
      name,
      type,
      price: price !== undefined ? Number(price) : undefined,
      quantityPerCarton: quantityPerCarton !== undefined ? Number(quantityPerCarton) : undefined,
      manufacturer,
      description: description || '',
    };

    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, vendor: req.user.id },
      updates,
      { new: true, runValidators: true }
    ).populate('vendor', 'name');

    if (!product) return res.status(404).json({ message: 'المنتج غير موجود أو ليس ملكك' });

    const enhanced = enhanceProductResponse(product);

    const io = req.app.get('io');
    if (io) io.to('public_products').emit('productUpdated', enhanced);

    res.json(enhanced);
  } catch (err) {
    console.error('Text update error:', err);
    res.status(400).json({ message: err.message || 'فشل تحديث البيانات' });
  }
});

router.put('/:id/update', auth, isVendor, async (req, res) => {
  try {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, vendor: req.user.id },
      { updatedAt: new Date() },
      { new: true }
    ).populate('vendor', 'name');

    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });

    const enhanced = enhanceProductResponse(product);

    const io = req.app.get('io');
    if (io) io.to('public_products').emit('productUpdated', enhanced);

    res.json(enhanced);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.put('/:id/approve', auth, isAdmin, async (req, res) => {
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, { approved: true }, { new: true })
      .populate('vendor', 'name');

    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });

    const enhanced = enhanceProductResponse(product);

    const io = req.app.get('io');
    if (io) {
      io.to('public_products').emit('productUpdated', enhanced);
      io.to(`vendor_${product.vendor._id}`).emit('productApproved', enhanced);
    }

    res.json(enhanced);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.put('/:id/unapprove', auth, isAdmin, async (req, res) => {
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, { approved: false }, { new: true })
      .populate('vendor', 'name');

    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });

    const enhanced = enhanceProductResponse(product);

    const io = req.app.get('io');
    if (io) {
      io.to('public_products').emit('productDeleted', { _id: product._id });
      io.to(`vendor_${product.vendor._id}`).emit('productUnapproved', enhanced);
    }

    res.json(enhanced);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'المنتج غير موجود' });

    if (req.user.role !== 'admin' && product.vendor.toString() !== req.user.id) {
      return res.status(403).json({ message: 'غير مصرح' });
    }

    await Order.updateMany(
      { product: req.params.id, status: { $nin: ['shipped', 'delivered', 'rejected'] } },
      { status: 'rejected' }
    );

    // حذف كل الصور والفيديوهات الخاصة بالمنتج (بس لو مش مستخدمة في طلب)
    const usedFiles = await Order.distinct('selectedImage', {
      selectedImage: { $in: [...product.images, ...product.videos] }
    });

    const keep = new Set(usedFiles.map(f => f.toString()));
    [...product.images, ...product.videos].forEach(f => {
      if (!keep.has(f)) {
        const p = path.join(UPLOADS_DIR, f);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    });

    await Product.findByIdAndDelete(req.params.id);

    const io = req.app.get('io');
    if (io) {
      io.to('public_products').emit('productDeleted', { _id: req.params.id });
      io.emit('ordersUpdated');
    }

    res.json({ message: 'تم حذف المنتج بنجاح' });
  } catch (err) {
    console.error('Delete product error:', err);
    res.status(500).json({ message: err.message });
  }
});

router.post('/cleanup-orphaned-files', auth, isAdmin, async (req, res) => {
  try {
    const usedInOrders = await Order.distinct('selectedImage');
    const products = await Product.find({});
    const usedInProducts = new Set();
    products.forEach(p => {
      [...p.images, ...p.videos].forEach(f => usedInProducts.add(f));
    });

    const allUsed = new Set([...usedInOrders, ...Array.from(usedInProducts)]);

    const deleteOrphaned = (dir) => {
      if (!fs.existsSync(dir)) return;
      fs.readdirSync(dir).forEach(file => {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          if (file !== 'temp') deleteOrphaned(fullPath);
        } else {
          const relative = path.relative(UPLOADS_DIR, fullPath).replace(/\\/g, '/');
          if (!allUsed.has(relative) && file !== 'placeholder-image.jpg') {
            fs.unlinkSync(fullPath);
            console.log('تم حذف ملف يتيم:', relative);
          }
        }
      });
    };

    deleteOrphaned(UPLOADS_DIR);

    res.json({ message: 'تم تنظيف الملفات اليتيمة بنجاح' });
  } catch (err) {
    console.error('Cleanup error:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const products = await Product.find({ approved: true }).populate('vendor', 'name');
    const enhanced = products.map(enhanceProductResponse);
    res.json(enhanced);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/all-products', auth, isAdmin, async (req, res) => {
  try {
    const products = await Product.find({}).populate('vendor', 'name');
    const enhanced = products.map(enhanceProductResponse);
    res.json(enhanced);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/vendor/:vendorId', async (req, res) => {
  try {
    const products = await Product.find({ vendor: req.params.vendorId, approved: true }).populate('vendor', 'name');
    const enhanced = products.map(enhanceProductResponse);
    res.json(enhanced);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/my-products', auth, isVendor, async (req, res) => {
  try {
    const products = await Product.find({ vendor: req.user.id }).populate('vendor', 'name');
    const enhanced = products.map(enhanceProductResponse);
    res.json(enhanced);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// آخر حاجة
router.use(multerErrorHandler);

module.exports = router;
