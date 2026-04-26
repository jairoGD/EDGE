const tests = [];

function test(name, fn) {
    tests.push({ name, fn });
}

async function runRegisteredTests() {
    let passed = 0;
    let failed = 0;

    for (const entry of tests) {
        const startedAt = Date.now();
        try {
            await entry.fn();
            passed += 1;
            const elapsed = Date.now() - startedAt;
            console.log(`PASS ${entry.name} (${elapsed}ms)`);
        } catch (error) {
            failed += 1;
            const elapsed = Date.now() - startedAt;
            console.error(`FAIL ${entry.name} (${elapsed}ms)`);
            console.error(error && error.stack ? error.stack : error);
        }
    }

    console.log('');
    console.log(`Test summary: ${passed} passed, ${failed} failed, ${tests.length} total.`);
    return failed === 0;
}

module.exports = {
    test,
    runRegisteredTests
};
