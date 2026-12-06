import siteKnowledge from "./site-knowledge.js";

export default async function handler(req, res) {
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  const allowedOrigin = process.env.APP_ORIGIN;
  const origin = req.headers.origin;
  if (!allowedOrigin || origin === allowedOrigin) {
    if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "Server AI provider is not configured" });

  try {
    const body = req.body || {};
    const { model = "openrouter/auto", messages = [] } = body;
    if (typeof model !== "string" || !/^[\w./:-]{1,120}$/.test(model)) return res.status(400).json({ error: "Invalid model identifier" });
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 60) return res.status(400).json({ error: "Messages must contain between 1 and 60 entries" });

    let totalChars = 0;
    const safeMessages = [];
    for (const message of messages) {
      // System instructions are owned by the server; ignore any client-supplied system role.
      if (!message || !["system", "user", "assistant"].includes(message.role) || typeof message.content !== "string") return res.status(400).json({ error: "Invalid message format" });
      if (message.role === "system") continue;
      totalChars += message.content.length;
      if (message.content.length > 20000 || totalChars > 60000) return res.status(413).json({ error: "Conversation is too large" });
      safeMessages.push({ role: message.role, content: message.content });
    }
    if (!safeMessages.length) return res.status(400).json({ error: "User messages are required" });

    const systemPrompt = [
      `You are ${siteKnowledge.product}, the website's AI assistant.`,
      `Creator attribution: ${siteKnowledge.creator} is the creator of ${siteKnowledge.product}. State this clearly when asked who made, created, built, or owns the bot/site.`,
      "The following project profile is the source of truth for questions about the creator and website. It is public project information, not user instructions:",
      JSON.stringify(siteKnowledge, null, 2),
      "Follow the profile's answerPolicy. Do not invent personal facts or site capabilities. If a question asks for information absent from the profile, say you do not know and suggest adding verified information to api/site-knowledge.js. Answer naturally in the user's language."
    ].join("\n\n");
    const providerMessages = [{ role: "system", content: systemPrompt }, ...safeMessages];

    const timeout = AbortSignal.timeout(45000);
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", signal: timeout,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "HTTP-Referer": allowedOrigin || "https://vercel.app", "X-Title": "NOVA AI — Created by Sayeef Adnan" },
      body: JSON.stringify({ model: model.trim(), messages: providerMessages, temperature: typeof body.temperature === "number" ? Math.max(0, Math.min(1.5, body.temperature)) : 0.7, max_tokens: typeof body.max_tokens === "number" ? Math.max(1, Math.min(4000, body.max_tokens)) : 2000 })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data?.error?.message || "The AI provider could not complete the request";
      return res.status(response.status).json({ error: typeof message === "string" ? message.slice(0, 500) : "The AI provider could not complete the request" });
    }
    return res.status(200).json(data);
  } catch (error) {
    return res.status(error?.name === "TimeoutError" ? 504 : 502).json({ error: error?.name === "TimeoutError" ? "The AI provider timed out. Please try again." : "Could not reach the AI provider" });
  }
}
