import hashlib
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import server
from engine.editor import electron_runtime


def make_electron_archive():
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w') as archive:
        archive.writestr('electron.exe', b'fake-electron')
        archive.writestr('resources/default_app.asar', b'fake-resources')
    return output.getvalue()


class WindowsBuildTemplateTest(unittest.TestCase):
    def test_version_comes_from_editor_environment_when_dependencies_are_absent(self):
        with mock.patch.dict(server.os.environ, {'EDGE_ELECTRON_VERSION': 'v41.0.2'}, clear=True), \
                mock.patch.object(server, 'read_json_object', return_value={}):
            self.assertEqual(server.get_required_electron_version(), '41.0.2')

    def test_download_verifies_and_extracts_official_electron_archive(self):
        archive_bytes = make_electron_archive()
        archive_checksum = hashlib.sha256(archive_bytes).hexdigest()

        def fake_download(url, destination):
            destination = Path(destination)
            if url.endswith('/SHASUMS256.txt'):
                destination.write_text(
                    f'{archive_checksum}  electron-v41.0.2-win32-x64.zip\n',
                    encoding='utf-8',
                )
            else:
                destination.write_bytes(archive_bytes)

        with tempfile.TemporaryDirectory() as temporary_directory, \
                mock.patch.object(electron_runtime, '_download_file', side_effect=fake_download):
            destination = Path(temporary_directory) / 'runtime'
            result = server.download_electron_windows_runtime('41.0.2', 'x64', destination)

            self.assertTrue((destination / 'electron.exe').is_file())
            self.assertTrue((destination / 'resources').is_dir())
            self.assertEqual(result['electronVersion'], '41.0.2')
            self.assertEqual(result['architecture'], 'x64')
            self.assertEqual(result['sha256'], archive_checksum)

    def test_download_rejects_an_archive_that_does_not_match_the_release_checksum(self):
        archive_bytes = make_electron_archive()

        def fake_download(url, destination):
            destination = Path(destination)
            if url.endswith('/SHASUMS256.txt'):
                destination.write_text(
                    f'{"0" * 64}  electron-v41.0.2-win32-x64.zip\n',
                    encoding='utf-8',
                )
            else:
                destination.write_bytes(archive_bytes)

        with tempfile.TemporaryDirectory() as temporary_directory, \
                mock.patch.object(electron_runtime, '_download_file', side_effect=fake_download):
            destination = Path(temporary_directory) / 'runtime'
            with self.assertRaisesRegex(RuntimeError, 'checksum mismatch'):
                server.download_electron_windows_runtime('41.0.2', 'x64', destination)

            self.assertFalse(destination.exists())

    def test_missing_local_runtime_is_downloaded_and_installed_atomically(self):
        archive_bytes = make_electron_archive()
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            template_root = root / 'windows-build-template'
            runtime = template_root / 'win-unpacked'
            manifest = template_root / 'template-manifest.json'
            local_dist = root / 'missing-electron-dist'

            def fake_download(version, architecture, destination):
                electron_runtime._extract_electron_archive(io.BytesIO(archive_bytes), destination)
                return {
                    'source': 'https://github.com/electron/electron/releases/download/v41.0.2/'
                              'electron-v41.0.2-win32-x64.zip',
                    'electronVersion': version,
                    'architecture': architecture,
                    'sha256': hashlib.sha256(archive_bytes).hexdigest(),
                }

            with mock.patch.object(server, 'WINDOWS_BUILD_TEMPLATE_DIR', template_root), \
                    mock.patch.object(server, 'WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR', runtime), \
                    mock.patch.object(server, 'WINDOWS_BUILD_TEMPLATE_MANIFEST', manifest), \
                    mock.patch.object(server, 'get_electron_dist_dir', return_value=local_dist), \
                    mock.patch.object(server, 'get_required_electron_version', return_value='41.0.2'), \
                    mock.patch.object(server, 'get_required_electron_architecture', return_value='x64'), \
                    mock.patch.object(server, 'download_electron_windows_runtime', side_effect=fake_download):
                result = server.ensure_windows_build_template(repair=True)

            self.assertTrue(result['ready'])
            self.assertTrue(result['repaired'])
            self.assertTrue((runtime / 'electron.exe').is_file())
            self.assertTrue((runtime / 'resources').is_dir())
            manifest_data = json.loads(manifest.read_text(encoding='utf-8'))
            self.assertEqual(manifest_data['electronVersion'], '41.0.2')
            self.assertEqual(manifest_data['architecture'], 'x64')

    def test_source_launcher_installs_locked_electron_and_reuses_it_offline(self):
        archive_bytes = make_electron_archive()
        archive_checksum = hashlib.sha256(archive_bytes).hexdigest()
        archive_name = 'electron-v41.0.2-win32-x64.zip'
        release_url = 'https://github.com/electron/electron/releases/download/v41.0.2'

        def fake_download(url, destination):
            if url.endswith('/SHASUMS256.txt'):
                destination.write_text(f'{archive_checksum}  {archive_name}\n', encoding='utf-8')
            else:
                destination.write_bytes(archive_bytes)

        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            (root / 'package-lock.json').write_text(json.dumps({
                'packages': {'node_modules/electron': {'version': '41.0.2'}},
            }), encoding='utf-8')
            with mock.patch.object(electron_runtime, 'get_required_electron_architecture', return_value='x64'), \
                    mock.patch.object(electron_runtime, '_download_file', side_effect=fake_download) as download:
                electron_runtime.prepare_electron_runtime(root)
                electron_runtime.prepare_electron_runtime(root)

            self.assertEqual([call.args[0] for call in download.call_args_list], [
                f'{release_url}/SHASUMS256.txt', f'{release_url}/{archive_name}',
            ])
            runtime = root / 'node_modules' / 'electron' / 'dist'
            self.assertEqual((runtime / 'electron.exe').read_bytes(), b'fake-electron')
            self.assertTrue((runtime / 'resources' / 'default_app.asar').is_file())


if __name__ == '__main__':
    unittest.main()
