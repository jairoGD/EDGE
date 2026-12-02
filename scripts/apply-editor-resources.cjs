const { execFileSync } = require('node:child_process');
const path = require('node:path');

module.exports = ({ appOutDir, electronPlatformName, packager }) => {
    if (electronPlatformName !== 'win32') return;

    const root = path.resolve(__dirname, '..');
    const { productFilename, productName, version } = packager.appInfo;
    const executable = path.join(appOutDir, `${productFilename}.exe`);
    const icon = path.resolve(root, packager.platformSpecificBuildOptions.icon);
    const python = path.join(root, 'vendor', 'python', 'win-x64', 'python.exe');
    const resourceEditor = path.join(root, 'engine', 'editor', 'windows_executable_resources.py');
    execFileSync(python, [resourceEditor, executable, icon, productName, version], { stdio: 'inherit', windowsHide: true });
};
