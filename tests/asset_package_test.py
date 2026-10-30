import json
import tempfile
import unittest
from pathlib import Path

from engine.editor.asset_package import (
    build_prefab_package,
    collect_asset_dependencies,
    import_prefab_package,
    inspect_prefab_package,
    project_relative_path,
    write_prefab_package,
)


class PrefabPackageTest(unittest.TestCase):
    def test_transitive_dependencies_and_portable_hierarchy(self):
        with (tempfile.TemporaryDirectory(dir=Path(__file__).parent) as source_dir,
              tempfile.TemporaryDirectory(dir=Path(__file__).parent) as target_dir):
            source = Path(source_dir)

            def write(relative, content):
                path = source / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(content, encoding='utf-8')

            write('prefabs/hero.prefab', json.dumps({
                'roots': [{'prefabPath': '/prefabs/parts/arm.prefab',
                           'animatorPath': str(source / 'actions/hero.anmtr'),
                           'scripts': [{'path': '/scripts/hero.js'}]}]
            }))
            write('prefabs/parts/arm.prefab', json.dumps({
                'roots': [{'meshPath': '/models/arm.model', 'materialPath': '/materials/arm.mat'}]
            }))
            write('models/arm.model', '{}')
            write('materials/arm.mat', json.dumps({'textureLayers': [{'path': '/textures/arm.png'}]}))
            write('textures/arm.png', 'image bytes')
            write('actions/hero.anmtr', json.dumps({'states': [{'actionPath': '/actions/walk.action'}]}))
            write('actions/walk.action', '{}')
            write('actions/walk.actionsrc', json.dumps({'name': 'Walk source'}))
            write('actions/sources/walk.actionsrc', json.dumps({'name': 'Walk source variant'}))
            write('actions/run.actionsrc', '{}')
            write('scripts/hero.js', "import './helper.js';")
            write('scripts/helper.js', "const sound = '/sounds/step.wav';")
            write('sounds/step.wav', 'audio bytes')
            write('gameController.json', json.dumps({
                'windowWidth': 640,
                'actions': [
                    {'name': 'jump', 'bindings': [{'type': 'key', 'value': 'space'}]},
                    {'name': 'move', 'bindings': [{'type': 'key', 'value': 'm'}]},
                ],
                'axes': [{'name': 'look', 'bindings': [{'type': 'mouse', 'value': 'deltaX'}]}],
                'axis2': [{'name': 'aim', 'bindings': []}],
            }))
            target_gc = Path(target_dir) / 'gameController.json'
            target_gc.write_text(json.dumps({
                'windowWidth': 777,
                'actions': [{'name': 'jump', 'bindings': [{'type': 'key', 'value': 'j'}]}],
                'axes': [{'name': 'move', 'bindings': [{'type': 'key', 'value': 'x'}]}],
                'axis2': [],
            }), encoding='utf-8')

            graph = collect_asset_dependencies(source, 'prefabs/hero.prefab')
            self.assertEqual(graph['missing'], [])
            self.assertEqual(len(graph['assets']), 12)
            self.assertIn('scripts/helper.js', graph['assets'])
            self.assertIn('actions/walk.action', graph['assets'])
            self.assertIn('actions/walk.actionsrc', graph['assets'])
            self.assertIn('actions/sources/walk.actionsrc', graph['assets'])
            self.assertNotIn('actions/run.actionsrc', graph['assets'])
            self.assertNotIn('gameController.json', graph['assets'])

            selected = [path for path in graph['assets'] if path != 'sounds/step.wav']
            with self.assertRaises(ValueError):
                build_prefab_package(source, 'prefabs/hero.prefab', ['models/arm.model'])
            package = build_prefab_package(source, 'prefabs/hero.prefab', selected)
            output = Path(target_dir) / 'Exports' / 'Hero.package'
            self.assertEqual(write_prefab_package(output, package), str(output.resolve()))
            self.assertEqual(output.read_bytes(), package)
            with self.assertRaises(FileExistsError):
                write_prefab_package(output, b'replacement')
            self.assertEqual(output.read_bytes(), package)
            write_prefab_package(output, package, overwrite=True)
            inspection = inspect_prefab_package(target_dir, package)
            self.assertEqual(inspection['conflicts'], [])
            self.assertEqual(inspection['root'], 'prefabs/hero.prefab')
            self.assertEqual(inspection['inputMappingCount'], 4)
            result = import_prefab_package(target_dir, package)
            self.assertEqual(result['inputMappingsAdded'], 2)
            merged_gc = json.loads(target_gc.read_text(encoding='utf-8'))
            self.assertEqual(merged_gc['windowWidth'], 777)
            self.assertEqual(merged_gc['actions'], [{'name': 'jump', 'bindings': [{'type': 'key', 'value': 'j'}]}])
            self.assertEqual([item['name'] for item in merged_gc['axes']], ['move', 'look'])
            self.assertEqual([item['name'] for item in merged_gc['axis2']], ['aim'])
            for path in selected:
                if path == 'prefabs/hero.prefab':
                    self.assertEqual(json.loads((Path(target_dir) / path).read_text())['roots'][0]['animatorPath'],
                                     '/actions/hero.anmtr')
                else:
                    self.assertEqual((Path(target_dir) / path).read_bytes(), (source / path).read_bytes())
            self.assertFalse((Path(target_dir) / 'sounds/step.wav').exists())
            self.assertEqual(inspect_prefab_package(target_dir, package)['conflicts'], selected)
            with self.assertRaises(FileExistsError):
                import_prefab_package(target_dir, package)

    def test_rejects_paths_outside_project(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as root:
            self.assertIsNone(project_relative_path(root, '../outside.prefab'))
            self.assertIsNone(project_relative_path(root, '/../../outside.prefab'))


if __name__ == '__main__':
    unittest.main()
