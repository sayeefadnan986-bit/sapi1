export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "OPENROUTER_API_KEY is not configured on Vercel" });

  try {
    const { model = "openrouter/auto", messages = [] } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Messages are required" });
    }

    const safeModel = typeof model === "string" && model.trim() ? model.trim() : "openrouter/auto";

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": req.headers["origin"] || "https://vercel.app",
        "X-Title": "NOVA AI"
      },
      body: JSON.stringify({
        model: safeModel,
        messages,
        temperature: typeof req.body?.temperature === "number" ? req.body.temperature : 0.7,
        max_tokens: typeof req.body?.max_tokens === "number" ? req.body.max_tokens : 2000
      })
    });

    const data = await response.json();
    if (!response.ok) {
      const message = data?.error?.message || data?.error || "OpenRouter request failed";
      return res.status(response.status).json({ error: typeof message === "string" ? message : JSON.stringify(message) });
    }

    return res.status(200).json(data);
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Server error" });
  }
}
