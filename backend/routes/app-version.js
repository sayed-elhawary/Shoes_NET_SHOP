// routes/app-version.js    أو حطه في أي route موجود
const express = require('express');
const router = express.Router();

const MINIMUM_VERSION = "1.7";       // ← غيّرها لما تحتاج تجبر تحديث
const LATEST_VERSION  = "1.8";       // اختياري – لعرض في التحديث الاختياري
const FORCE_UPDATE    = true;        // true = إجباري، false = اختياري
const UPDATE_MESSAGE  = "فيه تحديث مهم جدًا لازم تحدث التطبيق عشان تكمل استخدامه";

router.get('/api/app-version/check', (req, res) => {
  const clientVersion = req.query.version || "0.0";

  res.json({
    minimum_required: MINIMUM_VERSION,
    latest: LATEST_VERSION,
    force_update: FORCE_UPDATE,
    message: UPDATE_MESSAGE,
    play_store_url: "https://play.google.com/store/apps/details?id=com.ShoesNNet.aapp",
    need_update: compareVersions(clientVersion, MINIMUM_VERSION) < 0
  });
});

module.exports = router;
