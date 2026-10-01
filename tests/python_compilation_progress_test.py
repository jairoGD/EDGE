import json
import tempfile
import threading
import unittest
import urllib.request
from pathlib import Path
from unittest.mock import patch

from engine.editor import python_compiler
import server as editor_server


class PythonCompilationProgressTest(unittest.TestCase):
    def test_reports_completed_file_count_before_and_after_each_script(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            scripts = root / 'scripts'
            scripts.mkdir()
            (scripts / 'first.py').write_text('pass\n', encoding='utf-8')
            (scripts / 'second.py').write_text('pass\n', encoding='utf-8')
            events = []

            def fake_compile(source, force=False, on_compile_start=None, ensure_support=True):
                self.assertFalse(force)
                self.assertFalse(ensure_support)
                on_compile_start()
                return {'status': 'compiled', 'sourcePath': source.name, 'cached': False}

            with patch.object(python_compiler, 'ensure_python_editor_support'), patch.object(
                python_compiler, 'compile_python_asset', side_effect=fake_compile
            ):
                result = python_compiler.compile_project_python_assets(root, on_progress=events.append)

            self.assertEqual(result['status'], 'compiled')
            self.assertEqual([event['completed'] for event in events], [0, 0, 0, 1, 1, 1, 2])
            self.assertTrue(all(event['total'] == 2 for event in events))
            self.assertEqual(events[1]['current'], 'scripts/first.py')
            self.assertEqual(events[4]['current'], 'scripts/second.py')
            self.assertEqual([event['phase'] for event in events], [
                'checking', 'checking', 'compiling', 'compiled',
                'checking', 'compiling', 'compiled'
            ])
            self.assertEqual(result['compiled'], 2)
            self.assertEqual(result['cached'], 0)

    def test_hash_only_changes_for_a_script_or_its_imported_modules(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            scripts = root / 'scripts'
            scripts.mkdir()
            entry = scripts / 'entry.py'
            helper = scripts / 'helper.py'
            unrelated = scripts / 'unrelated.py'
            entry.write_text('import helper\nvalue = helper.VALUE\n', encoding='utf-8')
            helper.write_text('VALUE = 1\n', encoding='utf-8')
            unrelated.write_text('value = 5\n', encoding='utf-8')
            before_entry = python_compiler.hash_transcrypt_source_tree(entry)
            before_unrelated = python_compiler.hash_transcrypt_source_tree(unrelated)
            helper.write_text('VALUE = 2\n', encoding='utf-8')
            self.assertNotEqual(before_entry, python_compiler.hash_transcrypt_source_tree(entry))
            self.assertEqual(before_unrelated, python_compiler.hash_transcrypt_source_tree(unrelated))
            unrelated.write_text('value = 6\n', encoding='utf-8')
            self.assertNotEqual(before_unrelated, python_compiler.hash_transcrypt_source_tree(unrelated))

    def test_transitive_local_imports_invalidate_the_entry_bundle(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            scripts = Path(temp_dir) / 'scripts'
            scripts.mkdir()
            entry = scripts / 'entry.py'
            middle = scripts / 'middle.py'
            leaf = scripts / 'leaf.py'
            entry.write_text('import middle\n', encoding='utf-8')
            middle.write_text('import leaf\n', encoding='utf-8')
            leaf.write_text('VALUE = 1\n', encoding='utf-8')
            before = python_compiler.hash_transcrypt_source_tree(entry)
            leaf.write_text('VALUE = 2\n', encoding='utf-8')
            self.assertNotEqual(before, python_compiler.hash_transcrypt_source_tree(entry))

    def test_reuses_unchanged_bundles_and_recompiles_only_dependents(self):
        runtime = Path(__file__).resolve().parents[1] / 'vendor' / 'python' / 'win-x64' / 'python.exe'
        if not runtime.is_file():
            self.skipTest('Bundled Transcrypt runtime is not prepared.')
        command = {'command': [str(runtime), '-m', 'transcrypt'], 'label': 'Test Transcrypt'}
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            (root / 'projectData.vv').write_text('{}', encoding='utf-8')
            scripts = root / 'scripts'
            scripts.mkdir()
            (scripts / 'entry.py').write_text('import helper\nvalue = helper.VALUE\n', encoding='utf-8')
            helper = scripts / 'helper.py'
            helper.write_text('VALUE = 1\n', encoding='utf-8')
            (scripts / 'unrelated.py').write_text('value = 5\n', encoding='utf-8')

            with patch.object(python_compiler, 'find_transcrypt_command', return_value=command) as find_compiler:
                first = python_compiler.compile_project_python_assets(root)
                find_compiler.reset_mock()
                second = python_compiler.compile_project_python_assets(root)
                self.assertEqual(find_compiler.call_count, 0)
                helper.write_text('VALUE = 2\n', encoding='utf-8')
                third = python_compiler.compile_project_python_assets(root)

            self.assertEqual(first['status'], 'compiled', first['errors'])
            self.assertEqual(first['compiled'], 3)
            self.assertEqual(second['compiled'], 0)
            self.assertEqual(second['cached'], 3)
            self.assertEqual(third['status'], 'compiled', third['errors'])
            self.assertEqual(third['compiled'], 2)
            self.assertEqual(third['cached'], 1)
            self.assertTrue(next(asset for asset in third['assets'] if asset['sourcePath'] == 'scripts/unrelated.py')['cached'])

    def test_existing_whole_tree_cache_is_reused_without_recompiling(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            (root / 'projectData.vv').write_text('{}', encoding='utf-8')
            scripts = root / 'scripts'
            scripts.mkdir()
            (scripts / 'first.py').write_text('value = 1\n', encoding='utf-8')
            (scripts / 'second.py').write_text('value = 2\n', encoding='utf-8')
            old_hash = python_compiler.hash_complete_python_source_tree(scripts)
            assets = {}
            for name in ('first', 'second'):
                relative_output = f'.edge/python/{name}.js'
                output = root / relative_output
                output.parent.mkdir(parents=True, exist_ok=True)
                output.write_text('export const value = 1;\n', encoding='utf-8')
                assets[name] = {
                    'id': name, 'sourcePath': f'scripts/{name}.py',
                    'outputPath': relative_output, 'status': 'compiled',
                    'sourceHash': old_hash,
                    'bundleVersion': python_compiler.PYTHON_BUNDLE_FORMAT_VERSION,
                    'compiler': 'Transcrypt'
                }
            python_compiler.save_manifest(root, {'version': 1, 'assets': assets})

            with patch.object(python_compiler, 'compiler_availability', side_effect=AssertionError('Compiler was checked')):
                result = python_compiler.compile_project_python_assets(root)

            self.assertEqual(result['compiled'], 0)
            self.assertEqual(result['cached'], 2)
            updated = python_compiler.load_manifest(root)
            self.assertEqual(
                updated['assets']['first']['sourceHash'],
                python_compiler.hash_transcrypt_source_tree(scripts / 'first.py')
            )
            self.assertEqual(updated['assets']['first']['sourceHashKind'], 'dependencies-v1')

    def test_stream_sends_progress_before_compilation_finishes(self):
        release = threading.Event()

        def fake_compile(_project_root, on_progress):
            on_progress({'completed': 0, 'total': 1, 'current': 'scripts/long.py'})
            if not release.wait(3):
                raise TimeoutError('Client did not receive the first progress event.')
            on_progress({'completed': 1, 'total': 1, 'current': 'scripts/long.py'})
            return {'status': 'compiled', 'errors': []}

        with patch.object(editor_server, 'compile_project_python_assets', side_effect=fake_compile):
            with editor_server.ThreadingTCPServer(('127.0.0.1', 0), editor_server.ProjectRequestHandler) as httpd:
                worker = threading.Thread(target=httpd.serve_forever, daemon=True)
                worker.start()
                try:
                    request = urllib.request.Request(
                        f'http://127.0.0.1:{httpd.server_address[1]}/api/python/compile_project_stream',
                        data=b'{"projectRoot":"test"}',
                        headers={'Content-Type': 'application/json'},
                        method='POST'
                    )
                    with urllib.request.urlopen(request, timeout=3) as response:
                        first = json.loads(response.readline())
                        self.assertEqual(first['event'], 'progress')
                        self.assertEqual(first['completed'], 0)
                        release.set()
                        second = json.loads(response.readline())
                        final = json.loads(response.readline())
                        self.assertEqual(second['completed'], 1)
                        self.assertEqual(final['event'], 'done')
                finally:
                    release.set()
                    httpd.shutdown()
                    worker.join(timeout=3)


if __name__ == '__main__':
    unittest.main()
