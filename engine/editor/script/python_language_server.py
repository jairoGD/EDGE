"""Local Pyright LSP bridge for the script editor."""

import json
import os
import queue
import shutil
import subprocess
import threading
from pathlib import Path


class PythonLanguageServer:
    def __init__(self, engine_root):
        self.engine_root = Path(engine_root)
        self.lock = threading.RLock()
        self.process = None
        self.responses = queue.Queue()
        self.root = None
        self.documents = {}
        self.next_id = 0

    def _read_messages(self, process, responses):
        stream = process.stdout
        try:
            while True:
                headers = {}
                while True:
                    line = stream.readline()
                    if not line:
                        return
                    if line == b'\r\n':
                        break
                    name, _, value = line.decode('ascii').partition(':')
                    headers[name.lower()] = value.strip()
                length = int(headers['content-length'])
                body = stream.read(length)
                if len(body) != length:
                    return
                message = json.loads(body)
                if 'id' in message and ('result' in message or 'error' in message):
                    responses.put(message)
                elif 'id' in message:
                    # Pyright can ask for client configuration during startup.
                    self._send({'jsonrpc': '2.0', 'id': message['id'], 'result': None}, process)
        finally:
            responses.put(None)

    def _send(self, message, process=None):
        process = process or self.process
        body = json.dumps(message, separators=(',', ':')).encode('utf-8')
        header = f'Content-Length: {len(body)}\r\n\r\n'.encode('ascii')
        process.stdin.write(header + body)
        process.stdin.flush()

    def _request(self, method, params, timeout=20):
        self.next_id += 1
        request_id = self.next_id
        self._send({'jsonrpc': '2.0', 'id': request_id, 'method': method, 'params': params})
        while True:
            message = self.responses.get(timeout=timeout)
            if message is None:
                raise RuntimeError('Pyright language server stopped')
            if message['id'] == request_id:
                if 'error' in message:
                    raise RuntimeError(str(message['error']))
                return message.get('result')

    def _notify(self, method, params):
        self._send({'jsonrpc': '2.0', 'method': method, 'params': params})

    def _start(self, root):
        script = self.engine_root / 'engine' / 'vendor' / 'pyright' / 'langserver.cjs'
        if not script.is_file():
            raise FileNotFoundError(f'Bundled Pyright not found: {script}')
        command = os.environ.get('EDGE_NODE_EXECUTABLE') or shutil.which('node')
        if not command:
            raise RuntimeError('Local Node runtime is required for Pyright')
        environment = os.environ.copy()
        if os.environ.get('EDGE_NODE_EXECUTABLE'):
            environment['ELECTRON_RUN_AS_NODE'] = '1'
        self.process = subprocess.Popen(
            [command, str(script), '--stdio'],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, cwd=str(root), env=environment
        )
        self.responses = queue.Queue()
        self.root = root
        self.documents = {}
        threading.Thread(target=self._read_messages,
                         args=(self.process, self.responses), daemon=True).start()
        root_uri = root.as_uri()
        self._request('initialize', {
            'processId': os.getpid(),
            'rootUri': root_uri,
            'rootPath': str(root),
            'workspaceFolders': [{'uri': root_uri, 'name': root.name}],
            'capabilities': {
                'workspace': {'configuration': False},
                'textDocument': {'completion': {'completionItem': {'snippetSupport': False}}}
            }
        })
        self._notify('initialized', {})

    def _request_at_position(self, method, project_root, file_path, content, line, character):
        root = Path(project_root).resolve()
        file = Path(file_path).resolve()
        if not root.is_dir() or not file.is_relative_to(root) or file.suffix.lower() != '.py':
            raise ValueError('Python file must belong to an existing project')
        with self.lock:
            if self.process is None or self.process.poll() is not None or root != self.root:
                if self.process is not None and self.process.poll() is None:
                    self.process.terminate()
                self._start(root)
            uri = file.as_uri()
            version = self.documents.get(uri, 0) + 1
            if uri not in self.documents:
                self._notify('textDocument/didOpen', {
                    'textDocument': {'uri': uri, 'languageId': 'python', 'version': version, 'text': content}
                })
            else:
                self._notify('textDocument/didChange', {
                    'textDocument': {'uri': uri, 'version': version},
                    'contentChanges': [{'text': content}]
                })
            self.documents[uri] = version
            return self._request(method, {
                'textDocument': {'uri': uri},
                'position': {'line': line, 'character': character}
            })

    def complete(self, project_root, file_path, content, line, character):
        result = self._request_at_position(
            'textDocument/completion', project_root, file_path, content, line, character)
        return result.get('items', []) if isinstance(result, dict) else (result or [])

    def signature_help(self, project_root, file_path, content, line, character):
        return self._request_at_position(
            'textDocument/signatureHelp', project_root, file_path, content, line, character)
