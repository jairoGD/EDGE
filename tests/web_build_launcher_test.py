import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from server import create_web_build_launcher_executable


class WebBuildLauncherTest(unittest.TestCase):
    def test_compiles_portable_executable_with_selected_icon(self):
        captured_command = []

        def compile_launcher(command, **_options):
            captured_command.extend(command)
            output_argument = next(argument for argument in command if argument.startswith('/out:'))
            Path(output_argument[5:]).write_bytes(b'MZ-launcher')
            return SimpleNamespace(returncode=0, stdout='')

        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            (root / 'run.bat').write_text('@echo off', encoding='utf-8')
            source_icon = root / 'source.ico'
            source_icon.write_bytes(b'icon-data')

            with patch('server.find_windows_csharp_compiler', return_value=Path('C:/Windows/csc.exe')):
                with patch('server.subprocess.run', side_effect=compile_launcher):
                    result = create_web_build_launcher_executable(root, 'My Web Game', source_icon)

            executable_path = root / 'My Web Game.exe'
            self.assertEqual(result['executableName'], 'My Web Game.exe')
            self.assertEqual(executable_path.read_bytes(), b'MZ-launcher')
            self.assertIn('/target:winexe', captured_command)
            self.assertIn('/optimize+', captured_command)
            self.assertIn(f'/win32icon:{source_icon}', captured_command)
            self.assertIn(f'/out:{executable_path}', captured_command)


if __name__ == '__main__':
    unittest.main()
