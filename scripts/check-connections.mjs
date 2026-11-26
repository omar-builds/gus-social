// Step 0.2: prove each outside service answers. Prints statuses only, never key values.
// Run: node --env-file=.env.local scripts/check-connections.mjs
const env = process.env;
const results = [];

async function checkSupabase() {
  const base = env.NEXT_PUBLIC_SUPABASE_URL;
  const health = await fetch(`${base}/auth/v1/health`, { headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY } });
  results.push(["Supabase (publishable key)", health.status === 200 ? "OK" : `HTTP ${health.status}`]);
  const rest = await fetch(`${base}/rest/v1/`, { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY } });
  results.push(["Supabase (secret key)", rest.status === 200 ? "OK" : `HTTP ${rest.status}`]);
}

async function checkGemini() {
  const headers = { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" };
  const list = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers, signal: AbortSignal.timeout(20000) });
  if (!list.ok) { results.push(["Gemini (list models)", `HTTP ${list.status}`]); return; }
  const models = (await list.json()).models ?? [];
  const usable = models.filter(m => m.supportedGenerationMethods?.includes("generateContent")
    && /flash/.test(m.name) && !/(lite|image|tts|audio|live|thinking|exp)/.test(m.name));
  // Newest version first; older models get retired for new keys.
  const ver = n => (n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? "0").split(".").map(Number);
  usable.sort((a, b) => { const [x1, y1 = 0] = ver(a.name), [x2, y2 = 0] = ver(b.name); return x2 - x1 || y2 - y1; });
  const candidates = [...usable.filter(m => !/preview/.test(m.name)), ...usable.filter(m => /preview/.test(m.name))].map(m => m.name);
  if (!candidates.length) { results.push(["Gemini", "no Flash model available on this key"]); return; }

  const body = {
    contents: [{ parts: [{ text:
      "Write one Instagram caption (under 150 characters) and 5 hashtags for a behind-the-scenes video of " +
      "Gus's World Famous Fried Chicken in Kennesaw, GA hand-battering chicken. Call it Southern spicy, never Nashville hot. " +
      'Return JSON: {"caption": string, "hashtags": string[]}' }] }],
    generationConfig: { responseMimeType: "application/json" },
  };
  // Busy (429/503) or retired (404) models: retry with backoff, then fall back to the next model.
  let gen, model, last = "";
  outer: for (model of candidates.slice(0, 3)) {
    for (const wait of [0, 4000, 12000]) {
      if (wait) await new Promise(r => setTimeout(r, wait));
      try {
        gen = await fetch(`https://generativelanguage.googleapis.com/v1beta/${model}:generateContent`,
          { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
      } catch (e) { gen = undefined; last = `${model} timed out`; console.log("  ...", last); continue; }
      if (gen.ok) break outer;
      last = `${model} HTTP ${gen.status}`;
      console.log("  ...", last);
      if (![429, 500, 503].includes(gen.status)) break;  // 404 etc: skip to next model
    }
  }
  if (!gen?.ok) { results.push(["Gemini (generate)", `failed, last: ${last}`]); return; }
  results.push(["Gemini model used", model]);
  const text = (await gen.json()).candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  try {
    const parsed = JSON.parse(text);
    results.push(["Gemini (structured JSON)", "OK"]);
    results.push(["  sample caption", parsed.caption]);
    results.push(["  sample hashtags", (parsed.hashtags ?? []).join(" ")]);
  } catch {
    results.push(["Gemini (structured JSON)", "replied, but not valid JSON"]);
  }
}

await checkSupabase().catch(e => results.push(["Supabase", `error: ${e.message}`]));
await checkGemini().catch(e => results.push(["Gemini", `error: ${e.message}`]));
for (const [k, v] of results) console.log(k.padEnd(30), v);
