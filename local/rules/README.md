# Database rules tests

Emulator tests for `database.rules.json` (never touch the live database). They cover
what app 1.4 does (create a cup, join, score, undo, end early, warm-up, contests,
a listed admin editing setup, leaving) and what an ordinary member can't do.

    npm i -D firebase-tools @firebase/rules-unit-testing firebase   # once, needs Java 25+
    npx firebase emulators:exec --only database --project demo-dormie "node --test local/rules/rules.test.mjs"

The emulator listens on 127.0.0.1:9123 (see the `database` block below if you add a firebase.json):
`{ "emulators": { "database": { "port": 9123 } } }`
