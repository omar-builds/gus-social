// Approval routing rules shared by the n8n WF2 Code node and the unit tests.
// Spec 6.1 (Apply Store Decision) + spec 6.2 (Route for Brand Review) + spec 3.4 (Corporate Decision).
// Input: the post being decided, its latest approval_record, and the content's consent records.
// Output: what statuses to write and whether to ask WF1 for a new version. Never publishes anything (BR-01).

const MAX_REGENERATE = 3;

// BR-03 / BR-04: brand use or a corporate-controlled account needs corporate sign-off.
function needsCorporate(post) {
  return Boolean(post.uses_brand_assets) || post.platform.account_type === "corporate";
}

function decide({ post, decision, consents }) {
  const tier = decision.approval_tier;
  const action = decision.approval_action;
  const expected = tier === "store" ? "pending_store" : "pending_corporate";
  if (post.approval_status !== expected)
    return { blocked: true, result: `This post is no longer waiting on the ${tier} tier (it is ${post.approval_status}).` };

  const regenerate = () => {
    if ((post.regen_count || 0) >= MAX_REGENERATE)
      return { blocked: true, result: `Already regenerated ${MAX_REGENERATE} times. Edit it or reject it instead.` };
    return {
      blocked: false, chosen: "rejected", others: "rejected",
      regenerate: { content_id: post.content_id, platform: post.platform.name, feedback: decision.reviewer_feedback || "" },
      result: "Sent back to the AI with your feedback. A new version will appear shortly.",
    };
  };

  if (tier === "store") {
    if (action === "approve" || action === "edit") {
      // BR-06: no approving content that shows an employee without signed consent.
      if (consents.some((c) => c.consent_state !== "on_file"))
        return { blocked: true, result: "An employee in this post has no signed consent on file (BR-06)." };
      if (needsCorporate(post))
        return { blocked: false, chosen: "pending_corporate", others: "rejected", result: "Approved. It now goes to corporate for brand review." };
      return { blocked: false, chosen: "approved", others: "rejected", result: "Approved. It's ready to publish." };
    }
    if (action === "regenerate") return regenerate();
    if (action === "reject") return { blocked: false, chosen: "rejected", others: "rejected", result: "Rejected. Nothing will be posted." };
  }

  if (tier === "corporate") {
    if (action === "approve") return { blocked: false, chosen: "approved", others: "rejected", result: "Corporate approved. It's ready to publish." };
    if (action === "regenerate") return regenerate(); // "return for modification" (spec 3.4)
    if (action === "reject") return { blocked: false, chosen: "rejected", others: "rejected", result: "Corporate rejected it. Nothing will be posted." };
    return { blocked: true, result: "Corporate reviewers can approve, return, or reject." };
  }
  return { blocked: true, result: `Unknown decision: ${tier} ${action}` };
}

if (typeof module !== "undefined") module.exports = { decide, needsCorporate, MAX_REGENERATE };
