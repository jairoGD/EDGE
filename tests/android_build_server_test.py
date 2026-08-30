import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import server


class AndroidBuildServerTest(unittest.TestCase):
    def test_debug_build_packages_payload_and_cleans_staging(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            output = root / 'output'
            payload = output / '.edge-android-payload'
            payload.mkdir(parents=True)
            (payload / 'index.html').write_text('<!doctype html><title>Test</title>', encoding='utf-8')
            (payload / 'runtime.js').write_text('window.ready = true;', encoding='utf-8')

            toolchain = {
                'ready': True,
                'missing': [],
                'javaHome': str(root / 'jdk'),
                'sdkRoot': str(root / 'sdk'),
                'compileSdk': 36,
                'targetSdk': 36,
                'minSdk': 24,
                'gradleVersion': '9.5.0',
            }

            def fake_gradle(command, cwd, **_kwargs):
                apk = Path(cwd) / 'app' / 'build' / 'outputs' / 'apk' / 'debug' / 'app-debug.apk'
                apk.parent.mkdir(parents=True)
                apk.write_bytes(b'fake-apk-for-pipeline-test')
                return subprocess.CompletedProcess(command, 0, stdout='BUILD SUCCESSFUL')

            metadata = {
                'gameName': 'Android Test',
                'description': 'Pipeline test',
                'applicationId': 'com.edge.androidtest',
                'versionName': '1.2.3-test',
                'versionCode': 12,
                'orientation': 'sensorLandscape',
                'buildType': 'debug',
            }
            with mock.patch.object(server, 'get_android_build_toolchain_status', return_value=toolchain), \
                    mock.patch.object(server.subprocess, 'run', side_effect=fake_gradle):
                result = server.build_android_apk(payload, output, metadata)

            apk_path = Path(result['apkPath'])
            self.assertTrue(apk_path.is_file())
            self.assertEqual(apk_path.read_bytes(), b'fake-apk-for-pipeline-test')
            self.assertFalse(payload.exists())
            self.assertFalse((output / '.edge-android-project').exists())
            self.assertTrue((output / 'README.txt').is_file())
            public_metadata = json.loads((output / 'android-build-metadata.json').read_text(encoding='utf-8'))
            self.assertEqual(public_metadata['applicationId'], 'com.edge.androidtest')
            self.assertNotIn('signing', public_metadata)


if __name__ == '__main__':
    unittest.main()
