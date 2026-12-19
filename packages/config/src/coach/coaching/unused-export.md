An export that nothing uses — no production code, no test — is dead surface. It widens the module's public API with something nobody calls, and it asks every reader to work out whether it matters. This applies to exported types, and to exports of a namespace that is used as a whole, as much as to exported values.

Decide which of three things it is.

- **Dead code.** Delete it, along with anything that existed only to support it. Don't keep it "just in case"; version control remembers.
- **Used only inside its own file.** Drop the `export` keyword and keep the code.
- **Meant to be consumed** — a published package entry, an export an outside process loads that the tool cannot see. The export is not the problem, the missing connection is: declare the file as an entry in knip's configuration so the analysis knows it is a root.

Do not silence the finding by ignoring the path, or by adding the file to knip's entry list without a real consumer. That just hides the dead code.
