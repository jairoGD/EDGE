"""Smoke test for the bundled offline Python completion service."""

import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from engine.editor.script.python_language_server import PythonLanguageServer
from engine.editor.python_compiler import ensure_python_editor_support

with tempfile.TemporaryDirectory(dir=ROOT / 'tests') as directory:
    project = Path(directory)
    (project / 'scripts').mkdir()
    ensure_python_editor_support(project)
    assert (project / 'types' / 'builtins.pyi').is_file()
    script = project / 'scripts' / 'sample.py'
    source = 'from edge import logic\nlogic.\n'
    script.write_text(source)
    server = PythonLanguageServer(ROOT)
    items = server.complete(project, script, source, 1, 6)
    names = {item['label'] for item in items}
    assert 'playSound' in names, sorted(names)[:30]
    call_line = 'logic.getObjectByTag('
    signature_source = f'from edge import logic\n{call_line}\n'
    signature = server.signature_help(
        project, script, signature_source, 1, len(call_line))
    labels = [item['label'] for item in signature['signatures']]
    assert any('tag' in label for label in labels), labels
    second_argument_line = 'lerp(1, '
    second_argument_source = f'from edge import lerp\n{second_argument_line}\n'
    second_argument = server.signature_help(
        project, script, second_argument_source, 1, len(second_argument_line))
    assert second_argument['activeParameter'] == 1, second_argument
    print(f'Pyright returned {len(items)} completions and {len(labels)} function signature(s)')
    server.process.terminate()
