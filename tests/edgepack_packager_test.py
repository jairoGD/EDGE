import json
import struct
import tempfile
import unittest
from pathlib import Path

from engine.editor.web_build_packager import EDGE_PACK_MAGIC, build_edgepack


class EdgePackPackagerTest(unittest.TestCase):
    def test_builds_xor_package_and_excludes_python_sources(self):
        xor_key_hex = '0011223344556677'
        xor_key = bytes.fromhex(xor_key_hex)

        with tempfile.TemporaryDirectory() as temporary_directory:
            temporary_root = Path(temporary_directory)
            project_root = temporary_root / 'project'
            scenes_directory = project_root / 'scenes'
            scripts_directory = project_root / 'scripts'
            editor_directory = project_root / '.edge-editor'
            scenes_directory.mkdir(parents=True)
            scripts_directory.mkdir(parents=True)
            editor_directory.mkdir(parents=True)
            (scenes_directory / 'main.scene').write_text('{"ok":true}', encoding='utf-8')
            (scripts_directory / 'main.py').write_text('print(1)', encoding='utf-8')
            (scripts_directory / 'main.js').write_text('console.log(1)', encoding='utf-8')
            (editor_directory / 'action-bindings.json').write_text('{"editorOnly":true}', encoding='utf-8')

            destination = temporary_root / 'build' / 'project.edgepack'
            result = build_edgepack(project_root, destination, xor_key_hex)
            package_bytes = destination.read_bytes()
            manifest_size = struct.unpack('<I', package_bytes[8:12])[0]
            manifest = json.loads(package_bytes[12:12 + manifest_size])
            data_start = 12 + manifest_size

            self.assertEqual(package_bytes[:8], EDGE_PACK_MAGIC)
            self.assertEqual(result['fileCount'], 2)
            self.assertEqual(
                [entry['path'] for entry in manifest['entries']],
                ['project/scenes/main.scene', 'project/scripts/main.js']
            )

            scene_entry = manifest['entries'][0]
            encrypted_scene = package_bytes[
                data_start + scene_entry['offset']:
                data_start + scene_entry['offset'] + scene_entry['size']
            ]
            decoded_scene = bytes(
                value ^ xor_key[index % len(xor_key)]
                for index, value in enumerate(encrypted_scene)
            )
            self.assertEqual(decoded_scene.decode('utf-8'), '{"ok":true}')


if __name__ == '__main__':
    unittest.main()
