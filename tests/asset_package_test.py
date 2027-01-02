import io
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

    def test_hierarchy_delete_prunes_only_empty_category_subfolders(self):
        from server import ProjectRequestHandler

        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as temp:
            root = (Path(temp) / 'project').resolve()

            def write(relative):
                path = root / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text('{}', encoding='utf-8')
                return path

            def handle(body, method):
                request = json.dumps(body).encode('utf-8')
                handler = object.__new__(ProjectRequestHandler)
                handler.headers = {'Content-Length': str(len(request))}
                handler.rfile = io.BytesIO(request)
                responses = []
                handler.send_json = lambda result, status=200: responses.append((status, result))
                getattr(handler, method)()
                return responses[0]

            def delete(*paths):
                status, result = handle({'projectRoot': str(root), 'selectedPaths': list(paths)},
                                        'handle_asset_hierarchy_delete')
                self.assertEqual(status, 200)
                self.assertEqual(result['failedFolders'], [])
                return result

            write('projectData.vv')
            write('models/Player/Geometry/player.model')
            write('materials/Player/body.mat')
            write('materials/Player/clothes.mat')
            write('materials/Shared/default.mat')
            keep = write('materials/Shared/.keep')
            write('actions/direct.action')
            sound = write('sounds/Spare/step.wav')
            custom = write('custom/Unused/file.json')
            (root / 'models/EmptySibling').mkdir()

            chosen = ['materials/Player/body.mat', 'materials/Player/clothes.mat',
                      'materials/Shared/default.mat', 'models/Player/Geometry/player.model']
            result = delete(*chosen)
            self.assertEqual(result['deleted'], chosen)
            self.assertEqual(result['removedFolders'], ['models/Player/Geometry', 'materials/Player', 'models/Player'])
            self.assertFalse((root / 'models/Player').exists())
            self.assertFalse((root / 'materials/Player').exists())
            self.assertTrue((root / 'models/EmptySibling').is_dir())
            self.assertEqual(delete('actions/direct.action')['removedFolders'], [])
            self.assertEqual(list((root / 'actions').iterdir()), [])

            self.assertTrue(keep.is_file())
            self.assertTrue((root / 'materials').is_dir())
            self.assertEqual(handle({'path': str(sound)}, 'handle_delete')[0], 200)
            self.assertTrue(sound.parent.is_dir())
            self.assertEqual(delete('custom/Unused/file.json')['removedFolders'], [])
            self.assertTrue(custom.parent.is_dir())

            outside = Path(temp) / 'outside.action'
            outside.write_text('{}', encoding='utf-8')
            self.assertEqual(delete('../outside.action')['failed'], ['../outside.action'])
            self.assertTrue(outside.is_file())
            self.assertEqual(delete('materials/Shared')['failed'], ['materials/Shared'])
            self.assertTrue(keep.is_file())


if __name__ == '__main__':
    unittest.main()
