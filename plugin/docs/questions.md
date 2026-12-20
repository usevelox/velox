# How Velox asks questions

Every question Velox asks the developer, in any stage, follows these rules.

1. **Ask only what Velox cannot find out.** Detect, read the code and the history, and use safe
   defaults first. Ask only what is left, and only what this project needs. There is no quota.
2. **Use Claude Code's question prompt** (the `AskUserQuestion` tool): two to four choices, the
   recommended one first and labelled "(Recommended)", and the user can always type their own
   answer. Related questions go in one prompt, at most four per prompt.
3. **Say why you are asking.** The question itself names the thing being decided and, in a few
   words, why it matters ("Which branch do new features start from? Velox creates every work
   branch from it."). The user sees only the prompt, so it must stand on its own.
4. **Plain words.** Each choice's description says what it means for the user in everyday
   language, with a short example where it helps. No unexplained jargon.
5. **"I don't get this question, explain it".** Every question carries this choice, always as the
   last one, with the description "Velox explains what it is asking and what each choice means,
   then asks again." It counts toward the four, so a question has at most three other choices
   (two when "I don't know, ask the writer" is also there); a further option goes in the question
   text or the explanation, and the user can still type it. Never count an explain pick as an
   answer, and never take the recommendation because of it. Prompts that are themselves about
   understanding (Study's "Is this clear?" check, the summary screen's "Explain something") keep
   their own wording.

   **When the user picks it** (or answers with a question, or "?"), ask a *new* question that
   explains itself. The question box can cover the chat, so an explanation written only in chat
   may never be seen, and the same words a second time explain nothing.
   - **New question text**, starting with "In other words:", then in this order: what is being
     decided, in everyday words and without the terms that lost them; why it matters for this task;
     what the user would actually see or get either way, with a concrete example from their project
     (a screen, a command, a number); then the question again, shorter and simpler.
   - **Every choice rewritten**: a plainer label, and a description that starts "You get:" and says
     what happens if they pick it, with a different example than before. Same choices, same
     recommendation, different words.
   - **The last choice becomes "Still not clear: you pick"**, with the description "Velox takes the
     recommended choice, notes that you let it decide, and you can change it later." Picking it is an
     answer: take the recommendation and record it as "decided by Velox: the developer asked it to
     pick".
   - If the same prompt held other questions, ask them again too, unchanged, beside the new one.
   - Optional: one short line in chat before the box ("Here it is in plainer words"). Never only chat.
6. **Show what was decided without asking.** After asking, list the defaults and detected values
   Velox chose on one short screen and offer "Looks good (Recommended)" / "Change something".
