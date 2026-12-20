export const HTML_INTERFACE_TEMPLATE = {
    'index.html': `<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Interface</title>
    <link rel="stylesheet" href="./style.css">
</head>
<body>
    <main>
        <h1>Inventory</h1>
        <ul id="inventory"></ul>
    </main>
    <script type="module" src="./main.js"></script>
</body>
</html>
`,
    'style.css': `:root {
    color-scheme: dark;
    font-family: system-ui, sans-serif;
}

body {
    margin: 0;
    padding: 1rem;
}

main {
    max-width: 24rem;
    padding: 1rem;
    border-radius: 0.5rem;
    background: #18202c;
    color: #f3f5f8;
}

h1 {
    margin: 0 0 0.75rem;
    font-size: 1.2rem;
}

ul {
    padding-left: 1.2rem;
    margin: 0;
}
`,
    'main.js': `const inventory = document.querySelector('#inventory');
let previousItems;

function update() {
    const items = Object.entries(edge.globalvar.inventory ?? {});
    const serialized = JSON.stringify(items);
    if (serialized !== previousItems) {
        previousItems = serialized;
        inventory.replaceChildren(...items.map(([item, quantity]) => {
            const row = document.createElement('li');
            row.textContent = item + ' × ' + quantity;
            return row;
        }));
    }
    requestAnimationFrame(update);
}

update();
`
};
