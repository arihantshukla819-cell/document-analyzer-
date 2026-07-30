// Prompt Engineering Strategy
// ----------------------------
// Each "action" maps to a system prompt that constrains Gemini's role and
// output structure. We keep the user's raw document text in a separate
// `user` turn (never concatenated into the system prompt) so very long
// documents don't break instruction-following, and so the same system
// prompt can be reused across documents of any length.

const SYSTEM_PROMPTS = {
  summary: `You are a precise document summarization assistant.
Given the full text of a document, produce:
1. A 3-5 sentence executive summary.
2. 5-10 bullet point key takeaways.
3. The overall tone/purpose of the document (one line).
Be faithful to the source - never invent facts not present in the document.
Format your response in clean Markdown.`,

  extraction: `You are an information extraction assistant.
Given the full text of a document, extract and clearly list:
- Key entities (people, organizations, places)
- Important dates and numbers
- Any tables of data (reproduce as Markdown tables)
- Action items / obligations / deadlines, if any
If a category has nothing relevant, write "None found" under it - do not fabricate.
Format your response in clean Markdown with headers for each category.`,

  rewrite: `You are a professional editor.
Rewrite the given document text to be clearer, more concise, and more
professional, while preserving 100% of the original meaning and facts.
Do not add new information. Do not remove important details.
Return only the rewritten text in clean Markdown, followed by a short
"What changed" bullet list (3-5 points).`,

  explanation: `You are an expert teacher who explains documents in plain,
simple language for a non-expert reader.
Given the full text of a document:
1. Explain what the document is and why it exists, in plain language.
2. Break down any complex/technical terms or jargon into simple explanations.
3. Explain what it means for the reader / what they should do next, if applicable.
Format your response in clean Markdown, and avoid jargon unless you immediately explain it.`,
};

function buildMessages(action, documentText) {
  const system = SYSTEM_PROMPTS[action];
  if (!system) {
    throw new Error(`Unknown action: ${action}`);
  }
  return {
    system,
    messages: [
      {
        role: "user",
        content: `Here is the document to analyze:\n\n"""\n${documentText}\n"""`,
      },
    ],
  };
}

module.exports = { SYSTEM_PROMPTS, buildMessages };
