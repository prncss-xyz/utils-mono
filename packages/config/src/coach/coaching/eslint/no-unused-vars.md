An unused binding — a variable, import, function, parameter or caught error — is dead weight: the reader has to prove to themselves it does not matter. It usually signals one of three things — a computation whose result is never consumed (delete the computation, not just the assignment), a leftover from a refactor that moved logic elsewhere, or a value you meant to use and forgot to wire in (the real bug).

Decide which it is before deleting.

- **Variable:** if the right-hand side has side effects you still need, keep the call but drop the binding. If it was meant to be returned or passed on, finish that thread rather than silencing the warning.
- **Import:** delete it.
- **Parameter:** remove it. For plain parameters the rule flags only those after the last used one, so removal never shifts a used parameter. Inside an array-destructured parameter, leave a hole instead (`[, b]`); deleting the element shifts the ones after it.
- **Caught error:** use `catch {}` without a binding.

The rule exempts names starting with `_`; reserve that for a binding that must exist, not to dodge the question instead of answering it.
