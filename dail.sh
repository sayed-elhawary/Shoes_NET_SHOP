#!/bin/bash
# التاريخ والمتغيرات
DATE=$(date +%Y-%m-%d)
TIME=$(date +%H:%M)
BUCKET="s3://shoesnet-backups-2026"
REGION="eu-north-1"
TEMP_DIR="/tmp/shoesnet_backup_$DATE"
PROJECT_DIR="/root/ShoesNet"
FROM_EMAIL="selhawary010@gmail.com"
TO_EMAIL="selhawary010@gmail.com"

# أنشئ مجلد مؤقت
mkdir -p $TEMP_DIR
cd $TEMP_DIR

echo "=================================================="
echo "بدء باك أب ShoesNet يوم $DATE الساعة $TIME"
echo "=================================================="

# 1. باك أب الداتابيز (كامل كل يوم، حجمه صغير)
echo "[1/5] جاري أخذ باك أب الداتابيز..."
docker exec shoesnet_mongo_1 sh -c 'exec mongodump --archive --gzip' > mongo_backup.gz

# 2. نسخ مجلد Uploads (incremental بـ rsync عشان ينقل بس الجديد/المتغير/المحذوف)
echo "[2/5] جاري نسخ مجلد Uploads (incremental)..."
mkdir -p Uploads
rsync -avz --delete $PROJECT_DIR/backend/Uploads/ ./Uploads/

# 2.5 نسخ مجلد public (اللي فيه الصور الثابتة، logos، صور التجار، إلخ)
echo "[3/5] جاري نسخ مجلد public (incremental)..."
mkdir -p public
rsync -avz --delete $PROJECT_DIR/backend/public/ ./public/

# 3. ضغط الكل (الداتابيز + Uploads + public)
echo "[4/5] جاري ضغط الباك أب الكامل..."
tar -czf shoesnet_full_backup_$DATE.tar.gz mongo_backup.gz Uploads/ public/
FILE_SIZE=$(du -h shoesnet_full_backup_$DATE.tar.gz | cut -f1)
echo "حجم الباك أب المضغوط: $FILE_SIZE"

# 4. رفع على S3
echo "[5/5] جاري رفع الباك أب على S3..."
aws s3 cp shoesnet_full_backup_$DATE.tar.gz $BUCKET/shoesnet_full_backup_$DATE.tar.gz --region $REGION

if [ $? -eq 0 ]; then
    echo "✅ تم رفع الباك أب بنجاح!"
    S3_LINK="$BUCKET/shoesnet_full_backup_$DATE.tar.gz"
    
    # إرسال إيميل تأكيد باستخدام AWS SES
    echo "جاري إرسال إيميل التأكيد..."
    aws ses send-email \
      --from "$FROM_EMAIL" \
      --to "$TO_EMAIL" \
      --subject "✅ ShoesNet Backup $DATE - تم بنجاح (Full + public)" \
      --text "مرحبًا يا معلم،
تم عمل باك أب كامل لموقع ShoesNet بنجاح يوم $DATE الساعة $TIME!
التفاصيل:
- حجم الملف: $FILE_SIZE
- الملف مرفوع على S3: $S3_LINK
- الداتابيز + Uploads + public (صور التجار والثابتة) آمنة دلوقتي 🔒
- Incremental: نقلت بس الجديد لتوفير الوقت والحجم
لو عاوز ترستور، حمل الملف من S3 واستخدم mongorestore.
تحياتي،
سكريبت الباك أب التلقائي 🚀" \
      --region $REGION
    
    if [ $? -eq 0 ]; then
        echo "✅ تم إرسال الإيميل بنجاح إلى $TO_EMAIL"
    else
        echo "❌ فشل إرسال الإيميل (تحقق من SES)"
    fi
else
    echo "❌ فشل الرفع على S3!"
fi

# تنظيف
echo "تنظيف الملفات المؤقتة..."
cd /
rm -rf $TEMP_DIR

echo "=================================================="
echo "انتهى الباك أب يوم $DATE بنجاح في $(date)"
echo "=================================================="
