import crypto from "crypto";

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, originalHash] = storedHash.split(":");
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHash, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function sbHeaders() {
  const headers = {
    apikey: SERVICE_KEY,
    "Content-Type": "application/json",
    Prefer: "return=representation"
  };
  // Klasik JWT service_role anahtarlarında Bearer gerekir; sb_secret_ anahtarlarında apikey yeterlidir
  if (SERVICE_KEY.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${SERVICE_KEY}`;
  }
  return headers;
}

export default async function handler(req, res) {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return res.status(500).json({ error: "Supabase ortam değişkenleri eksik." });
  }

  try {
    if (req.method === "POST") {
      const { action, email, password, name, phone, address, cardHint } = req.body || {};
      const cleanEmail = String(email || "").trim().toLowerCase();

      if (!cleanEmail || !cleanEmail.includes("@")) {
        return res.status(400).json({ error: "Geçerli bir e-posta adresi girin." });
      }

      if (action === "register") {
        if (!password || String(password).length < 4) {
          return res.status(400).json({ error: "Şifre en az 4 karakter olmalıdır." });
        }

        const checkRes = await fetch(
          `${SUPABASE_URL}/rest/v1/customers?email=eq.${encodeURIComponent(cleanEmail)}&select=id`,
          { headers: sbHeaders() }
        );
        const checkData = await checkRes.json().catch(() => null);
        if (!checkRes.ok) {
          return res.status(400).json({
            error: checkData?.message || "Veritabanı okuma hatası."
          });
        }
        if (Array.isArray(checkData) && checkData.length > 0) {
          return res.status(409).json({ error: "Bu e-posta adresi zaten kayıtlı." });
        }

        const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/customers`, {
          method: "POST",
          headers: sbHeaders(),
          body: JSON.stringify({
            email: cleanEmail,
            password_hash: hashPassword(String(password)),
            full_name: String(name || "").trim() || "VERDONA Müşterisi",
            phone: String(phone || "").trim(),
            shipping_address: String(address || "").trim(),
            email_verified: true
          })
        });

        const createdData = await insertRes.json().catch(() => null);
        if (!insertRes.ok || !Array.isArray(createdData) || !createdData[0]) {
          return res.status(400).json({
            error: createdData?.message || "Kayıt veritabanına yazılamadı."
          });
        }

        const row = createdData[0];
        return res.status(200).json({
          user: {
            id: row.id,
            email: row.email,
            name: row.full_name,
            phone: row.phone || "",
            address: row.shipping_address || "",
            cardHint: cardHint || "",
            emailVerified: true,
            lockedRecord: true
          }
        });
      }

      if (action === "login") {
        const findRes = await fetch(
          `${SUPABASE_URL}/rest/v1/customers?email=eq.${encodeURIComponent(cleanEmail)}&select=*`,
          { headers: sbHeaders() }
        );
        const rows = await findRes.json().catch(() => null);
        const row = Array.isArray(rows) ? rows[0] : null;

        const passwordMatches =
          row && (verifyPassword(String(password || ""), row.password_hash) || row.password_hash === password);

        if (!row || !passwordMatches) {
          return res.status(401).json({ error: "E-posta veya şifre hatalı." });
        }

        return res.status(200).json({
          user: {
            id: row.id,
            email: row.email,
            name: row.full_name,
            phone: row.phone || "",
            address: row.shipping_address || "",
            cardHint: cardHint || "",
            emailVerified: Boolean(row.email_verified),
            lockedRecord: true
          }
        });
      }

      return res.status(400).json({ error: "Geçersiz işlem." });
    }

    if (req.method === "PATCH") {
      const { email, name, phone, address, cardHint } = req.body || {};
      const cleanEmail = String(email || "").trim().toLowerCase();
      if (!cleanEmail) {
        return res.status(400).json({ error: "E-posta zorunludur." });
      }

      const patchRes = await fetch(
        `${SUPABASE_URL}/rest/v1/customers?email=eq.${encodeURIComponent(cleanEmail)}`,
        {
          method: "PATCH",
          headers: sbHeaders(),
          body: JSON.stringify({
            full_name: String(name || "").trim(),
            phone: String(phone || "").trim(),
            shipping_address: String(address || "").trim()
          })
        }
      );

      const updatedRows = await patchRes.json().catch(() => null);
      if (!patchRes.ok || !Array.isArray(updatedRows) || !updatedRows[0]) {
        return res.status(400).json({
          error: updatedRows?.message || "Profil güncellenemedi."
        });
      }

      const row = updatedRows[0];
      return res.status(200).json({
        user: {
          id: row.id,
          email: row.email,
          name: row.full_name,
          phone: row.phone || "",
          address: row.shipping_address || "",
          cardHint: cardHint || "",
          emailVerified: true,
          lockedRecord: true
        }
      });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Sunucu hatası oluştu." });
  }
}
