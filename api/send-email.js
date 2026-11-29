module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const { email, code } = body;

    if (!email || !code) {
      return res.status(400).json({ error: "E-posta ve dogrulama kodu gereklidir." });
    }

    const apiKey = process.env.RESEND_API_KEY;
    const fromAddr = process.env.MAIL_FROM || "VERDONA <onboarding@resend.dev>";

    if (!apiKey) {
      return res.status(500).json({ error: "RESEND_API_KEY tanimli degil." });
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [email],
        subject: "VERDONA — E-posta Dogrulama Kodunuz",
        html: `<div style="font-family:Arial,sans-serif;background:#0b0b0c;color:#f5f5f7;padding:28px;border-radius:12px;"><h2 style="color:#ead5b2;letter-spacing:2px;margin-top:0;">VERDONA</h2><p style="color:#d4d4d8;font-size:15px;">Kayit isleminizi tamamlamak icin 6 haneli dogrulama kodunuz:</p><div style="font-size:28px;font-weight:700;letter-spacing:6px;color:#c8a97e;background:#141416;padding:14px 20px;border-radius:8px;display:inline-block;margin:10px 0;">${code}</div></div>`
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data.message || "E-posta gonderilemedi." });
    }

    return res.status(200).json({ ok: true, id: data.id });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Sunucu hatasi" });
  }
};
