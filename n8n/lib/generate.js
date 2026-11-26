// Generation logic shared by the n8n Code nodes and the unit tests.
// Plain JavaScript with no imports: scripts/build-workflows.mjs pastes this file into each Code node.
// Implements process specs 6.3 (platform prompt rules) and 6.4 (validate AI copy) from M2.

const PLATFORM_LABEL = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };

// Spec 6.3 decision tree: what each platform's post must look like.
const PLATFORM_BRIEF = {
  facebook:
    "Facebook post on the Kennesaw store's own page. Friendly promotional copy, 1 to 3 short sentences. " +
    "Name the Kennesaw store and include a call to action with the address (2825 S Main St NW, Kennesaw) or ordering/catering info. " +
    "0 to 2 hashtags.",
  instagram:
    "Instagram caption. Primary text must be 150 characters or fewer, punchy and visual. Put hashtags in the hashtags list, not the caption. " +
    "5 to 10 hashtags, always including #GusKennesaw.",
  tiktok:
    "TikTok post for a vertical video. A scroll-stopping hook of 100 characters or fewer, then a short caption (300 characters max). " +
    "3 to 5 hashtags, always including #GusKennesaw.",
  youtube:
    "YouTube Short. A searchable title of 100 characters or fewer that includes a keyword like fried chicken or Kennesaw, " +
    "and a description of at least 200 characters with location and ordering info. Put keywords in the hashtags list (0 to 3).",
};

const CATEGORY_LABEL = {
  special: "a special", event: "an event", new_menu_item: "a new menu item", behind_the_scenes: "a behind-the-scenes look",
  staff_spotlight: "a staff spotlight", customer_photo: "a customer photo", poll: "a poll", pie_of_the_week: "the pie of the week",
  catering: "catering", community: "community involvement", origin_story: "the Mason, Tennessee origin story",
};
const AUDIENCE_LABEL = {
  ksu_students: "KSU students", families: "local families", local_professionals: "local professionals", catering_clients: "catering customers",
};

// Brand facts the AI may use, all from gusfriedchicken.com and press coverage
// (school output/is3060-gus-brand-research-2026-11-25.md). Anything not here or in the manager's text is off limits.
const BRAND_FACTS = [
  "A Bonner family recipe from Mason, Tennessee, served since 1953; it grew into a Memphis tradition.",
  "Chicken is hand-battered, made to order, and fresh, never frozen. One original flavor: Southern spicy, with heat that builds but isn't painful.",
  "Sides are made in-house and lean a little sweet to balance the spice. Fan favorites you may name: baked beans, fried pickles, chess pie, chocolate chess pie, sweet tea.",
  "Use exact menu names: 2 Piece or 3 Piece Dark or White plate, 3 Piece Wing, Half Chicken Plate, Tenders. Plates come with two sides and white bread.",
  "Brand lines to use sparingly, at most one per post: \"World Famous\", \"Since 1953\", \"Quality food, served fast\", \"Leave Happy\", \"bringing people together, one piece of chicken at a time\".",
];

// Who the post is for (research: is3060-college-restaurant-ads-research-2026-11-25.md + Steps 1.8/1.9 research).
const AUDIENCE_GUIDE = {
  ksu_students:
    "KSU students, mostly 18-24 and mostly commuters. Sound like a friend recommending a spot, not an ad. Angles that land: a study-break dinner, " +
    "game day with friends, finals fuel, feeding a group or an org meeting, trying Gus's for the first time. Frame value as filling and worth it, " +
    "or splitting a plate with friends; never say cheap. No forced slang, memes, or 'fellow kids' tone. Don't mention late-night hours or student " +
    "discounts unless the manager wrote them.",
  families: "Local families. Warm and welcoming: sharing a meal, bringing everyone together, sweet sides and pie the kids will like.",
  local_professionals: "Local professionals. Short and practical: a lunch worth leaving the office for, call-ahead pickup, quality food served fast.",
  catering_clients: "Catering customers planning for a group: office lunches, team events, parties, org meetings. Make ordering for a crowd sound easy and the food the star.",
};

// Short style references written for this prompt (not real Gus's posts). They show tone, not wording to copy.
const STYLE_EXAMPLES = [
  "Facebook: \"Same Bonner family recipe since 1953, hand-battered right here in Kennesaw. Pair it with our baked beans and save room for chess pie. See you at 2825 S Main St NW.\"",
  "Instagram: \"That first crunch, then the heat builds. Southern spicy, made to order.\"",
];

// Which platforms get a draft. TikTok and YouTube need video (spec 6.3), so they're skipped with a reason.
function planPlatforms(content, platforms) {
  const hasVideo = content.content_type === "video";
  return content.target_platforms.map((name) => {
    const rule = platforms.find((p) => p.name === name);
    if (!rule) return { name, skip: `${name}: unknown platform` };
    if ((name === "tiktok" || name === "youtube") && !hasVideo)
      return { name, rule, skip: `${PLATFORM_LABEL[name]} skipped: it needs a video and this post has none.` };
    return { name, rule };
  });
}

function buildPrompt({ content, platform, rule, brandRules, campaign, feedback, failedRules }) {
  const voice = brandRules.filter((r) => r.rule_type === "voice").map((r) => `- ${r.rule_text}`).join("\n");
  const banned = brandRules.filter((r) => r.rule_type === "banned_phrase").map((r) => `"${r.rule_text}"`).join(", ");
  const hashtagRules = brandRules.filter((r) => r.rule_type === "hashtag").map((r) => `- ${r.rule_text}`).join("\n");
  const details = [
    `Post type: ${CATEGORY_LABEL[content.content_category] || content.content_category}`,
    `Audience: ${AUDIENCE_LABEL[content.target_audience] || content.target_audience}`,
    content.menu_item ? `Menu item: ${content.menu_item}` : null,
    campaign ? `Promotion: ${campaign.name}${campaign.offer_terms ? ` (${campaign.offer_terms})` : ""}, ${campaign.start_date}${campaign.end_date ? ` to ${campaign.end_date}` : ""}` : null,
    content.event_name ? `Event: ${content.event_name}${content.event_start ? ` on ${content.event_start.replace("T", " at ").slice(0, 19)}` : ""}` : null,
    `Media: ${content.content_type === "video" ? "a video" : content.content_type === "image" ? "a photo" : "text only"}`,
  ].filter(Boolean).join("\n");

  return [
    "You write social media posts for Gus's World Famous Fried Chicken, Kennesaw, Georgia location (2825 S Main St NW). " +
      "Gus's serves hand-battered Southern spicy fried chicken.",
    "",
    "Facts you may use:",
    BRAND_FACTS.map((f) => `- ${f}`).join("\n"),
    "",
    `Audience: ${AUDIENCE_GUIDE[content.target_audience] || AUDIENCE_LABEL[content.target_audience] || content.target_audience}`,
    "",
    "What the store manager wrote (this is the main point of the post; keep its specifics such as the event, menu items, sides, and offer):",
    `"""${content.post_text}"""`,
    "",
    details,
    "",
    `Write for: ${PLATFORM_BRIEF[platform]}`,
    "",
    "Brand voice:",
    voice,
    hashtagRules,
    `Never use these phrases or hashtags: ${banned}.`,
    "Style references (match the tone, don't copy the words):",
    STYLE_EXAMPLES.map((s) => `- ${s}`).join("\n"),
    "Only describe what the manager wrote plus the facts above; do not invent details about the photo or video, prices, hours, deals, awards, or menu items.",
    "Do not use em dashes.",
    feedback ? `\nThe manager asked for a new version. Their feedback: "${feedback}"` : "",
    failedRules && failedRules.length ? `\nYour last draft broke these rules, fix them: ${failedRules.join("; ")}` : "",
    "",
    "Write two different versions, A and B, with different angles. Return only JSON in exactly this shape:",
    '{"variants":[{"variant":"A","caption":"...","hook":null,"hashtags":["#GusKennesaw"],"yt_title":null,"yt_description":null,"cta":"..."},' +
      '{"variant":"B","caption":"...","hook":null,"hashtags":[],"yt_title":null,"yt_description":null,"cta":"..."}]}',
    `Use "hook" only for TikTok and "yt_title"/"yt_description" only for YouTube; otherwise null. Character limit for "caption": ${rule.char_limit}.`,
    `Each version must have ${rule.hashtag_min} to ${rule.hashtag_max} hashtags, no more.`,
    "Give each version a different angle on the manager's message, never a different topic. Add one fact from the list only when it fits naturally (the family recipe, made to order, or a side or pie pairing).",
  ].join("\n");
}

// Pull the variants out of a Gemini response; returns [] if the reply wasn't usable JSON.
function parseVariants(geminiResponse) {
  const text = geminiResponse?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  try {
    const json = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    const list = Array.isArray(json) ? json : json.variants || []; // models sometimes drop the wrapper
    return list.filter((v) => v && (v.variant === "A" || v.variant === "B") && typeof v.caption === "string");
  } catch {
    return [];
  }
}

const norm = (s) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Spec 6.4: every rule a draft breaks. Empty array = passes.
function validateDraft(platform, v, rule, brandRules, otherCaptions) {
  const issues = [];
  const tags = (v.hashtags || []).map((t) => (t.startsWith("#") ? t : `#${t}`));
  const allText = [v.caption, v.hook, v.yt_title, v.yt_description, v.cta, ...tags].filter(Boolean).join(" ").toLowerCase();
  if ((v.caption || "").length > rule.char_limit) issues.push(`caption is ${v.caption.length} characters, limit is ${rule.char_limit}`);
  for (const r of brandRules.filter((b) => b.rule_type === "banned_phrase"))
    if (allText.includes(r.rule_text.toLowerCase())) issues.push(`uses the banned phrase "${r.rule_text}" (BR-05)`);
  if (tags.length < rule.hashtag_min || tags.length > rule.hashtag_max)
    issues.push(`has ${tags.length} hashtags, needs ${rule.hashtag_min} to ${rule.hashtag_max}`);
  if ((platform === "instagram" || platform === "tiktok") && !tags.some((t) => t.toLowerCase() === "#guskennesaw"))
    issues.push("missing #GusKennesaw");
  if (platform === "tiktok" && (!v.hook || v.hook.length > 100)) issues.push("TikTok needs a hook of 100 characters or fewer");
  if (platform === "youtube" && (!v.yt_title || v.yt_title.length > 100)) issues.push("YouTube title must be 1 to 100 characters");
  if (platform === "youtube" && (v.yt_description || "").length < 200) issues.push("YouTube description must be at least 200 characters");
  if (!/kennesaw|2825|575-9026|order/i.test(`${v.cta} ${v.caption}`)) issues.push("call to action doesn't mention Kennesaw, the address, or ordering (FR-AI-03)");
  if (otherCaptions.some((c) => norm(c) && norm(c) === norm(v.caption))) issues.push("caption is identical to another platform's (BR-08)");
  if (/—/.test(allText)) issues.push("uses an em dash");
  return issues;
}

// Saved-copy backup for a live demo when the AI service is unavailable. Rows are labeled
// ai_service = "saved-demo-copy" so it's never mistaken for real AI output.
function savedDemoCopy(platform, content) {
  const item = content.menu_item || "our Southern spicy fried chicken";
  const base = {
    facebook: { caption: `Fresh, hand-battered ${item} is ready at Gus's in Kennesaw. Come see us at 2825 S Main St NW.`, hashtags: ["#GusKennesaw"], cta: "Stop by 2825 S Main St NW, Kennesaw, or order online." },
    instagram: { caption: `Hand-battered, made fresh in Kennesaw. ${item} hits different.`, hashtags: ["#GusKennesaw", "#FriedChicken", "#KennesawEats", "#KSU", "#SouthernFood"], cta: "Find us in Kennesaw" },
    tiktok: { caption: "Made fresh all day in Kennesaw.", hook: "POV: you finally see how real Southern spicy is made", hashtags: ["#GusKennesaw", "#FriedChicken", "#KSU"], cta: "Visit us in Kennesaw" },
    youtube: { caption: "Hand-battered fried chicken in Kennesaw.", yt_title: "Hand-Battered Fried Chicken in Kennesaw, GA", yt_description: "Watch how every piece of chicken is hand-battered at Gus's World Famous Fried Chicken in Kennesaw. Southern spicy, made fresh all day. Visit us at 2825 S Main St NW, Kennesaw, GA, or order online for pickup and catering.", hashtags: ["fried chicken", "Kennesaw"], cta: "Order online or visit 2825 S Main St NW, Kennesaw" },
  }[platform];
  return ["A", "B"].map((variant) => ({ variant, hook: null, yt_title: null, yt_description: null, ...base,
    caption: variant === "B" ? `${base.caption} (version B)` : base.caption }));
}

if (typeof module !== "undefined") module.exports = { planPlatforms, buildPrompt, parseVariants, validateDraft, savedDemoCopy, PLATFORM_LABEL };
