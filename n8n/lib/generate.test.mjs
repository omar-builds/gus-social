// Unit tests for the generation logic. Run: node --test n8n/lib/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { planPlatforms, buildPrompt, parseVariants, validateDraft, savedDemoCopy } = createRequire(import.meta.url)("./generate.js");

const rules = {
  facebook: { name: "facebook", char_limit: 2000, hashtag_min: 0, hashtag_max: 2 },
  instagram: { name: "instagram", char_limit: 150, hashtag_min: 5, hashtag_max: 10 },
  tiktok: { name: "tiktok", char_limit: 300, hashtag_min: 3, hashtag_max: 5 },
  youtube: { name: "youtube", char_limit: 100, hashtag_min: 0, hashtag_max: 3 },
};
const brand = [{ rule_type: "banned_phrase", rule_text: "Nashville hot" }, { rule_type: "voice", rule_text: "Warm." }];
const good = { variant: "A", caption: "Hand-battered in Kennesaw.", hashtags: ["#GusKennesaw", "#a", "#b", "#c", "#d"], cta: "Visit us in Kennesaw" };

test("TikTok and YouTube are skipped without video (spec 6.3)", () => {
  const plan = planPlatforms({ content_type: "image", target_platforms: ["facebook", "tiktok", "youtube"] }, Object.values(rules));
  assert.equal(plan[0].skip, undefined);
  assert.match(plan[1].skip, /needs a video/);
  assert.match(plan[2].skip, /needs a video/);
});

test("a clean Instagram draft passes", () => {
  assert.deepEqual(validateDraft("instagram", good, rules.instagram, brand, []), []);
});

test("rule checks catch each violation (spec 6.4)", () => {
  const bad = { variant: "A", caption: "x".repeat(151) + " Nashville hot", hashtags: ["#a"], cta: "Come by" };
  const issues = validateDraft("instagram", bad, rules.instagram, brand, []).join(" | ");
  assert.match(issues, /limit is 150/);
  assert.match(issues, /banned phrase/);
  assert.match(issues, /needs 5 to 10/);
  assert.match(issues, /#GusKennesaw/);
  assert.match(issues, /call to action/);
});

test("duplicate captions across platforms are flagged (BR-08)", () => {
  assert.match(validateDraft("facebook", { ...good, hashtags: [] }, rules.facebook, brand, ["Hand-battered in Kennesaw!"]).join(), /identical/);
});

test("TikTok hook and YouTube fields are required", () => {
  assert.match(validateDraft("tiktok", { ...good, hashtags: ["#GusKennesaw", "#a", "#b"] }, rules.tiktok, brand, []).join(), /hook/);
  const yt = validateDraft("youtube", { ...good, hashtags: [], yt_title: "T", yt_description: "short" }, rules.youtube, brand, []).join();
  assert.match(yt, /at least 200/);
});

test("parses fenced or plain JSON from Gemini, rejects junk", () => {
  const wrap = (text) => ({ candidates: [{ content: { parts: [{ text }] } }] });
  assert.equal(parseVariants(wrap('```json\n{"variants":[{"variant":"A","caption":"hi"}]}\n```')).length, 1);
  assert.equal(parseVariants(wrap("not json")).length, 0);
  assert.equal(parseVariants(wrap('[{"variant":"A","caption":"a"},{"variant":"B","caption":"b"}]')).length, 2); // bare array
});

test("prompt includes manager text, platform brief, banned phrases, and feedback", () => {
  const p = buildPrompt({ content: { post_text: "Pie night Friday", content_category: "pie_of_the_week", target_audience: "families", content_type: "image" },
    platform: "facebook", rule: rules.facebook, brandRules: brand, feedback: "mention pecan" });
  for (const s of ["Pie night Friday", "Facebook post", '"Nashville hot"', "mention pecan", "two different versions"]) assert.ok(p.includes(s), s);
});

test("saved demo copy passes its own platform rules", () => {
  for (const [name, rule] of Object.entries(rules)) {
    const [a, b] = savedDemoCopy(name, { menu_item: "Chess pie" });
    assert.deepEqual(validateDraft(name, a, rule, brand, [b.caption]), [], name);
  }
});

test("banned hashtags are caught and KSU posts get the student audience guide", () => {
  const withTag = [...brand, { rule_type: "banned_phrase", rule_text: "#HotChicken" }];
  const issues = validateDraft("instagram", { ...good, hashtags: ["#GusKennesaw", "#a", "#b", "#c", "#HotChicken"] }, rules.instagram, withTag, []);
  assert.ok(issues.some((i) => i.includes("#HotChicken")));
  const prompt = buildPrompt({ content: { content_category: "special", target_audience: "ksu_students", content_type: "image", post_text: "Finals plates" }, platform: "instagram", rule: rules.instagram, brandRules: brand });
  assert.match(prompt, /mostly commuters/);
  assert.match(prompt, /Bonner family recipe/);
  assert.match(prompt, /never say cheap/);
});
