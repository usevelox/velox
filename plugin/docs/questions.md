# How Flux asks questions

Every question Flux asks the developer, in any stage, follows these rules.

1. **Ask only what Flux cannot find out.** Detect, read the code and the history, and use safe
   defaults first. Ask only what is left, and only what this project needs. There is no quota.
2. **Use Claude Code's question prompt** (the `AskUserQuestion` tool): two to four choices, the
   recommended one first and labelled "(Recommended)", and the user can always type their own
   answer. Related questions go in one prompt, at most four per prompt.
3. **Say why you are asking.** The question itself names the thing being decided and, in a few
   words, why it matters ("Which branch do new features start from? Flux creates every work
   branch from it."). The user sees only the prompt, so it must stand on its own.
4. **Plain words.** Each choice's description says what it means for the user in everyday
   language, with a short example where it helps. No unexplained jargon.
5. **"Explain this to me".** When a question uses a term the user may not know or its effect is
   not obvious, add the choice "Explain this to me" (it counts toward the four). If the user picks
   it, or answers with a question or "?", explain in two or three plain sentences with a concrete
   example from their project, then ask the same question again.
6. **Show what was decided without asking.** After asking, list the defaults and detected values
   Flux chose on one short screen and offer "Looks good (Recommended)" / "Change something".
