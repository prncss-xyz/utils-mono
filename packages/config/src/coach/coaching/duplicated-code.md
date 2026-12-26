The project's share of duplicated lines is over its threshold, so duplicated pairs are listed, wherever they are, though the project's configuration may narrow the list. Duplication is the cheapest visible sign of a missing abstraction, but matching text is only a hint: what matters is whether the two copies are the same behavior.

**Read both occurrences side by side, with their callers, and decide which case it is:**

1. **The same behavior, and the project already has a name for it.** Search for an existing function, component, type or fixture that does this. Use it in both places and delete the copies.
2. **The same behavior, without a name yet.** They would have to change together: a bug fixed in one is a bug left in the other. Say in one sentence what both do. If the sentence reads naturally, it names the abstraction to create, in the module that owns the concept. If you can only say "the code that does X, Y and Z", look for two or three smaller abstractions instead of one.
3. **Different behaviors that look alike today.** They answer to different requirements and will change for different reasons. Leave them apart. A shared helper would couple them, and each later change would add a flag to it. Duplication is a lesser evil than a wrong abstraction.

Start with the pairs that involve the code you are changing, then the largest ones. The check measures the whole project, so it passes once enough real duplication is gone; the pairs of the third case can stay.

**AVOID**: mechanical extraction. Moving the matching lines into a function with five parameters and a couple of conditionals keeps the tangle and adds a worse name on top. If the extraction feels awkward, the abstraction is wrong: step back and look for the right one.

Do not raise the threshold, ignore the files, or reorder and rename code so that it no longer matches. That hides the finding and keeps the duplication.
