const fs = require('node:fs');
const path = require('node:path');
const { runRegisteredTests } = require('./harness.cjs');

const testsDir = __dirname;
const entries = fs.readdirSync(testsDir, { withFileTypes: true });
const testFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.cjs'))
    .map((entry) => path.join(testsDir, entry.name))
    .sort();

for (const filePath of testFiles) {
    require(filePath);
}

runRegisteredTests().then((ok) => {
    process.exitCode = ok ? 0 : 1;
});
