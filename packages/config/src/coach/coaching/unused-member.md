An exported enum member or namespace member that nothing uses is dead surface that makes its enum or namespace appear to have cases and responsibilities it does not exercise. It asks readers to understand and maintain behavior that may not exist.

Investigate every occurrence before changing it. Static analysis may not see a member that is used only through its value or its name: a number or string persisted in a database or sent over the wire, a lookup by key (`Enum[name]`), iteration over every member, a generated caller, or a consumer outside this project. When one of those owns the use, preserve the member and make that use legible to the detector or future readers.

Once those hidden uses are ruled out, choose the design that makes the enum or namespace honest: connect an intended caller, or remove a member confirmed to be dead together with code that exists only to support it. Do not remove a member automatically from this report alone.
