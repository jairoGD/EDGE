import http.server
import socketserver
import json
import os
import mimetypes
import urllib.parse
import shutil
import subprocess
import ctypes
import base64
import time
from pathlib import Path

PORT = 8080

REQUIRED_PROJECT_ROOT_FOLDERS = {
    'actions',
    'logics',
    'materials',
    'models',
    'others',
    'prefabs',
    'scenes',
    'scripts',
    'sounds',
    'textures',
}

WATCH_IGNORED_DIR_NAMES = {
    '.git',
    'node_modules',
    '__pycache__',
}


def is_edge_project_root(path):
    try:
        return os.path.isfile(os.path.join(os.path.abspath(path), 'projectData.vv'))
    except Exception:
        return False


def is_protected_project_root_folder(path):
    try:
        full_path = os.path.abspath(path)
        if not os.path.isdir(full_path):
            return False
        parent_path = os.path.dirname(full_path)
        folder_name = os.path.basename(full_path).lower()
        return folder_name in REQUIRED_PROJECT_ROOT_FOLDERS and is_edge_project_root(parent_path)
    except Exception:
        return False


def normalize_fs_path(path):
    return os.path.abspath(path).replace('\\', '/')


def build_file_watch_snapshot(root_path):
    snapshot = {}
    safe_root = os.path.abspath(root_path)

    try:
        for current_root, dir_names, file_names in os.walk(safe_root):
            dir_names[:] = [name for name in dir_names if name not in WATCH_IGNORED_DIR_NAMES]
            for file_name in file_names:
                full_path = os.path.join(current_root, file_name)
                try:
                    stat_info = os.stat(full_path)
                except OSError:
                    continue

                mtime_ns = getattr(stat_info, 'st_mtime_ns', int(stat_info.st_mtime * 1_000_000_000))
                snapshot[normalize_fs_path(full_path)] = (mtime_ns, stat_info.st_size)
    except Exception:
        return snapshot

    return snapshot


def diff_file_watch_snapshots(previous_snapshot, current_snapshot):
    changes = []
    prev = previous_snapshot or {}
    curr = current_snapshot or {}

    for path, meta in curr.items():
        if path not in prev:
            changes.append({'type': 'created', 'path': path})
        elif prev[path] != meta:
            changes.append({'type': 'modified', 'path': path})

    for path in prev.keys():
        if path not in curr:
            changes.append({'type': 'deleted', 'path': path})

    return changes


class ProjectRequestHandler(http.server.SimpleHTTPRequestHandler):

    def end_headers(self):
        # Dev editor should always serve fresh files (avoid stale inspector/module cache).
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def do_HEAD(self):
        print(f"DEBUG: HEAD request for {self.path}")
        if self.path.startswith('/fs/read?path='):
            self.handle_fs_read(head_only=True)
        else:
            super().do_HEAD()

    def do_GET(self):
        print(f"DEBUG: GET request for {self.path}")
        # 1. FS API: List Directory
        if self.path.startswith('/fs/list?path='):
            self.handle_fs_list()
        # 1.5. FS API: List System Drives
        elif self.path.startswith('/fs/drives'):
            self.handle_fs_drives()
        elif self.path.startswith('/fs/special_dirs'):
            self.handle_fs_special_dirs()
        # 2. FS API: Read File
        elif self.path.startswith('/fs/read?path='):
            self.handle_fs_read()
        # 3. FS API: Import Script (serves as JS module)
        elif self.path.startswith('/fs/import?path='):
            self.handle_fs_import()
        # 4. FS API: Search
        elif self.path.startswith('/fs/search?'):
            self.handle_fs_search()
        # 5. FS API: Search Content (UUID)
        elif self.path.startswith('/fs/search_content?'):
            self.handle_fs_search_content()
        elif self.path.startswith('/api/asset_events'):
            self.handle_asset_events_stream()
        # 6. GAME ROUTE
        elif self.path.startswith('/game') or self.path.startswith('/game.html'):
            self.serve_game_html()
        elif self.path == '/api/health':
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"status": "ok", "version": "v1.3_texture_binary_upload"}')
        else:
            # Default behavior (serve editor files)
            super().do_GET()

    def do_POST(self):
        print(f"DEBUG: Received POST request for {self.path}")
        parsed_path = urllib.parse.urlparse(self.path).path.rstrip('/')
        if parsed_path == '/api/save':
            self.handle_save()
        elif parsed_path == '/api/save_base64':
            self.handle_save_base64()
        elif parsed_path == '/api/save_binary':
            self.handle_save_binary()
        elif parsed_path == '/api/save_base64_chunk':
            self.handle_save_base64_chunk()
        elif parsed_path == '/api/create_folder':
            self.handle_create_folder()
        elif parsed_path == '/api/rename':
            self.handle_rename()
        elif parsed_path == '/api/copy':
            self.handle_copy()
        elif parsed_path == '/api/delete':
            self.handle_delete()
        elif parsed_path == '/api/show_in_explorer':
            self.handle_show_in_explorer()
        elif parsed_path == '/api/health':
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"status": "ok", "version": "v1.3_texture_binary_upload"}')
        else:
            self.send_error(404, f"API Endpoint not found: {parsed_path} (Original: {self.path})")

    def get_query_param(self, param):
        query = urllib.parse.urlparse(self.path).query
        params = urllib.parse.parse_qs(query)
        return params.get(param, [None])[0]

    def handle_fs_list(self):
        path = self.get_query_param('path')
        if not path: 
            path = os.getcwd() # Default to current dir
        
        try:
            # Normalize path
            path = os.path.abspath(path)
            
            items = []
            if os.path.isdir(path):
                for name in os.listdir(path):
                    full_path = os.path.join(path, name)
                    items.append({
                        'name': name,
                        'isDir': os.path.isdir(full_path),
                        'path': full_path
                    })
            
            # Sort: Directories first
            items.sort(key=lambda x: (not x['isDir'], x['name'].lower()))

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'path': path, 'items': items}).encode())
        except Exception as e:
            self.send_error(500, str(e))

    def handle_fs_drives(self):
        try:
            drives = []

            if os.name == 'nt':
                kernel32 = ctypes.windll.kernel32
                for letter in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ':
                    drive_root = f'{letter}:/'
                    if os.path.exists(drive_root):
                        volume_label_buf = ctypes.create_unicode_buffer(261)
                        file_system_name_buf = ctypes.create_unicode_buffer(261)
                        serial_num = ctypes.c_ulong()
                        max_component_len = ctypes.c_ulong()
                        file_system_flags = ctypes.c_ulong()

                        label = ''
                        ok = kernel32.GetVolumeInformationW(
                            ctypes.c_wchar_p(drive_root),
                            volume_label_buf,
                            len(volume_label_buf),
                            ctypes.byref(serial_num),
                            ctypes.byref(max_component_len),
                            ctypes.byref(file_system_flags),
                            file_system_name_buf,
                            len(file_system_name_buf)
                        )
                        if ok:
                            label = (volume_label_buf.value or '').strip()

                        display_name = f'{label} ({letter}:)' if label else f'Local Disk ({letter}:)'
                        drives.append({
                            'name': display_name,
                            'path': drive_root,
                            'letter': letter
                        })
            else:
                drives.append({
                    'name': 'Root (/)',
                    'path': '/'
                })

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'items': drives}).encode())
        except Exception as e:
            self.send_error(500, str(e))


    def handle_fs_special_dirs(self):
        try:
            items = []
            home_path = Path.home()

            def add_if_exists(label, candidate_path):
                if not candidate_path:
                    return
                try:
                    resolved = Path(candidate_path).expanduser()
                except Exception:
                    return
                if resolved.exists() and resolved.is_dir():
                    items.append({
                        'name': label,
                        'path': str(resolved)
                    })

            if os.name == 'nt':
                shell32 = ctypes.windll.shell32

                def add_known_folder(label, csidl):
                    buffer = ctypes.create_unicode_buffer(260)
                    if shell32.SHGetFolderPathW(None, csidl, None, 0, buffer) == 0:
                        add_if_exists(label, buffer.value)

                add_known_folder('Desktop', 0x0010)
                add_known_folder('Documents', 0x0005)
            else:
                xdg_dirs = {}
                user_dirs_file = home_path / '.config' / 'user-dirs.dirs'
                if user_dirs_file.exists():
                    try:
                        with open(user_dirs_file, 'r', encoding='utf-8', errors='ignore') as handle:
                            for raw_line in handle:
                                line = raw_line.strip()
                                if not line or line.startswith('#') or '=' not in line:
                                    continue
                                key, value = line.split('=', 1)
                                key = key.strip()
                                value = value.strip().strip('"')
                                value = value.replace('$HOME', str(home_path))
                                xdg_dirs[key] = value
                    except Exception:
                        xdg_dirs = {}

                add_if_exists('Desktop', xdg_dirs.get('XDG_DESKTOP_DIR') or (home_path / 'Desktop'))
                add_if_exists('Documents', xdg_dirs.get('XDG_DOCUMENTS_DIR') or (home_path / 'Documents'))

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'items': items}).encode())
        except Exception as e:
            self.send_error(500, str(e))

    def handle_fs_search(self):
        query = self.get_query_param('query')
        root_path = self.get_query_param('root')
        if not root_path:
            root_path = os.getcwd()
        
        if not query:
            self.send_error(400, "Query parameter is required")
            return
        
        try:
            root_path = os.path.abspath(root_path)
            results = []
            query = query.lower()

            for root, dirs, files in os.walk(root_path):
                # Filter directories (in-place modification of dirs to skip them)
                dirs[:] = [d for d in dirs if not (d.startswith('.') or d in ['node_modules', '.git', 'engine', '.gemini'])]
                
                for name in files:
                    if name.startswith('.') or name in ['projectData.vv', 'gameController.json']:
                        continue
                    
                    if query in name.lower():
                        full_path = os.path.join(root, name)
                        results.append({
                            'name': name,
                            'isDir': False,
                            'path': full_path
                        })

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'items': results}).encode())
        except Exception as e:
            self.send_error(500, str(e))

    def handle_fs_search_content(self):
        query = self.get_query_param('query')
        root_path = self.get_query_param('root')
        if not root_path:
            root_path = os.getcwd()

        if not query:
            self.send_error(400, "Query parameter is required")
            return

        try:
            root_path = os.path.abspath(root_path)
            results = []
            
            # Simple content search in text-based asset files
            # We limit extensions to avoid reading huge binaries
            allowed_extensions = {'.mat', '.model', '.json', '.vv'}

            for root, dirs, files in os.walk(root_path):
                # Filter directories
                dirs[:] = [d for d in dirs if not (d.startswith('.') or d in ['node_modules', '.git', 'engine', '.gemini'])]

                for name in files:
                    ext = os.path.splitext(name)[1].lower()
                    if ext in allowed_extensions:
                        full_path = os.path.join(root, name)
                        try:
                            # Read file content efficiently (maybe limit size?)
                            # For now, just read distinct text files
                            with open(full_path, 'r', encoding='utf-8', errors='ignore') as f:
                                content = f.read()
                                if query in content:
                                    results.append({
                                        'name': name,
                                        'isDir': False,
                                        'path': full_path
                                    })
                                    # Optimization: If searching for UUID, maybe stop at first match?
                                    # But user might want to find duplicates. Let's return all.
                        except Exception:
                            continue # Skip unreadable files

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'items': results}).encode())
        except Exception as e:
            self.send_error(500, str(e))

    def handle_fs_read(self, head_only=False):
        path = self.get_query_param('path')
        if not path or not os.path.exists(path):
            self.send_error(404, "File not found")
            return
            
        try:
            mime_type, _ = mimetypes.guess_type(path)
            if mime_type is None:
                mime_type = 'application/octet-stream'
            file_size = os.path.getsize(path)
            range_header = self.headers.get('Range')
            start = 0
            end = file_size - 1
            status_code = 200

            if range_header and range_header.startswith('bytes='):
                try:
                    requested_range = range_header.split('=', 1)[1].split(',', 1)[0].strip()
                    start_str, end_str = requested_range.split('-', 1)

                    if start_str == '':
                        # Suffix-byte-range-spec: bytes=-N (last N bytes)
                        suffix_length = int(end_str)
                        if suffix_length <= 0:
                            raise ValueError('Invalid suffix range')
                        start = max(file_size - suffix_length, 0)
                    else:
                        start = int(start_str)
                        if end_str != '':
                            end = int(end_str)

                    if start < 0 or start >= file_size:
                        raise ValueError('Range start out of bounds')

                    end = min(end, file_size - 1)
                    if end < start:
                        raise ValueError('Invalid range bounds')

                    status_code = 206
                except Exception:
                    self.send_response(416)
                    self.send_header('Content-Range', f'bytes */{file_size}')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.send_header('Accept-Ranges', 'bytes')
                    self.end_headers()
                    return

            content_length = (end - start) + 1 if file_size > 0 else 0

            self.send_response(status_code)
            self.send_header('Content-type', mime_type)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Accept-Ranges', 'bytes')
            self.send_header('Content-Length', str(content_length))
            if status_code == 206:
                self.send_header('Content-Range', f'bytes {start}-{end}/{file_size}')
            self.end_headers()

            if head_only:
                return

            with open(path, 'rb') as f:
                if start > 0:
                    f.seek(start)
                remaining = content_length
                chunk_size = 64 * 1024
                while remaining > 0:
                    data = f.read(min(chunk_size, remaining))
                    if not data:
                        break
                    self.wfile.write(data)
                    remaining -= len(data)
        except Exception as e:
            self.send_error(500, str(e))

    def handle_fs_import(self):
        path = self.get_query_param('path')
        if not path or not os.path.exists(path):
            self.send_error(404, "File not found")
            return
            
        try:
            with open(path, 'rb') as f:
                content = f.read()
                
            self.send_response(200)
            self.send_header('Content-type', 'application/javascript')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            self.send_error(500, str(e))

    def serve_game_html(self):
        try:
            path = os.path.join(os.getcwd(), 'game.html')
            if not os.path.exists(path):
                 self.send_error(404, "game.html not found")
                 return

            with open(path, 'rb') as f:
                content = f.read()

            self.send_response(200)
            self.send_header('Content-type', 'text/html')
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            self.send_error(500, str(e))

    def handle_save(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            file_path = data.get('path')
            content = data.get('content')

            if not file_path or content is None:
                self.send_response(400)
                self.end_headers()
                return

            # Allow absolute paths now!
            full_path = os.path.abspath(file_path)
            
            os.makedirs(os.path.dirname(full_path), exist_ok=True)

            with open(full_path, 'w', encoding='utf-8') as f:
                f.write(content)

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path}).encode())
            print(f"Saved: {full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_save_base64(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            file_path = data.get('path')
            content_base64 = data.get('contentBase64')

            if not file_path or content_base64 is None:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(file_path)
            os.makedirs(os.path.dirname(full_path), exist_ok=True)

            binary_data = base64.b64decode(content_base64)
            with open(full_path, 'wb') as f:
                f.write(binary_data)

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path}).encode())
            print(f"Saved binary: {full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_save_base64_chunk(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            file_path = data.get('path')
            content_base64_chunk = data.get('contentBase64Chunk')
            append = bool(data.get('append', False))

            if not file_path or content_base64_chunk is None:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(file_path)
            os.makedirs(os.path.dirname(full_path), exist_ok=True)

            binary_data = base64.b64decode(content_base64_chunk)
            write_mode = 'ab' if append else 'wb'
            with open(full_path, write_mode) as f:
                f.write(binary_data)

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path, 'append': append}).encode())
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_save_binary(self):
        try:
            parsed = urllib.parse.urlparse(self.path)
            query_params = urllib.parse.parse_qs(parsed.query or '')
            file_path = query_params.get('path', [None])[0] or self.headers.get('X-File-Path')
            content_length = int(self.headers.get('Content-Length', '0') or 0)

            if not file_path or content_length <= 0:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(file_path)
            os.makedirs(os.path.dirname(full_path), exist_ok=True)

            remaining = content_length
            with open(full_path, 'wb') as f:
                while remaining > 0:
                    chunk = self.rfile.read(min(1024 * 1024, remaining))
                    if not chunk:
                        break
                    f.write(chunk)
                    remaining -= len(chunk)

            if remaining > 0:
                raise IOError(f"Incomplete upload. Missing {remaining} bytes")

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path}).encode())
            print(f"Saved binary stream: {full_path}")
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_copy(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            src_path = data.get('sourcePath')
            dst_path = data.get('destinationPath')

            if not src_path or not dst_path:
                self.send_response(400)
                self.end_headers()
                return

            src_full_path = os.path.abspath(src_path)
            dst_full_path = os.path.abspath(dst_path)

            if os.path.isdir(src_full_path):
                shutil.copytree(str(src_full_path), str(dst_full_path))
            else:
                shutil.copy2(str(src_full_path), str(dst_full_path))

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'sourcePath': src_full_path, 'destinationPath': dst_full_path}).encode())
            print(f"Copied: {src_full_path} -> {dst_full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_rename(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            old_path = data.get('oldPath')
            new_path = data.get('newPath')

            if not old_path or not new_path:
                self.send_response(400)
                self.end_headers()
                return

            old_full_path = os.path.abspath(old_path)
            new_full_path = os.path.abspath(new_path)

            if is_protected_project_root_folder(old_full_path):
                self.send_response(403)
                self.end_headers()
                self.wfile.write(b'Cannot rename default project folders. These folders are required by the engine.')
                return

            os.rename(old_full_path, new_full_path)

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'oldPath': old_full_path, 'newPath': new_full_path}).encode())
            print(f"Renamed: {old_full_path} -> {new_full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_create_folder(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            folder_path = data.get('path')

            if not folder_path:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(folder_path)
            if os.path.exists(full_path):
                self.send_response(409)
                self.send_header('Content-type', 'text/plain; charset=utf-8')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(b'A folder or file with this name already exists.')
                return

            os.makedirs(full_path, exist_ok=False)

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path}).encode())
            print(f"Created folder: {full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_delete(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            path = data.get('path')

            if not path:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(path)

            if is_protected_project_root_folder(full_path):
                self.send_response(403)
                self.end_headers()
                self.wfile.write(b'Cannot delete default project folders. These folders are required by the engine.')
                return

            if os.path.isdir(full_path):
                shutil.rmtree(full_path)
            elif os.path.isfile(full_path):
                os.remove(full_path)
            else:
                self.send_error(404, "File/Folder not found")
                return

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path}).encode())
            print(f"Deleted: {full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_show_in_explorer(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            path = data.get('path')
            if not path:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(path)
            if not os.path.exists(full_path):
                self.send_error(404, "File/Folder not found")
                return

            # Open explorer with file selected
            # /select, ensures it opens the parent folder and highlights the file
            subprocess.run(['explorer', '/select,', os.path.normpath(full_path)])

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success'}).encode())
            print(f"Show in explorer: {full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def _write_sse_event(self, event_name, payload):
        data = json.dumps(payload, separators=(',', ':'))
        self.wfile.write(f"event: {event_name}\n".encode('utf-8'))
        self.wfile.write(f"data: {data}\n\n".encode('utf-8'))
        self.wfile.flush()

    def handle_asset_events_stream(self):
        root = self.get_query_param('root')
        if not root:
            self.send_error(400, "Missing required 'root' query parameter")
            return

        root_abs = os.path.abspath(root)
        if not os.path.isdir(root_abs):
            self.send_error(400, f"Invalid root path: {root}")
            return

        interval_ms_raw = self.get_query_param('intervalMs')
        try:
            interval_ms = int(interval_ms_raw) if interval_ms_raw is not None else 450
        except Exception:
            interval_ms = 450
        interval_ms = max(150, min(5000, interval_ms))
        interval_seconds = interval_ms / 1000.0

        self.send_response(200)
        self.send_header('Content-type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Connection', 'keep-alive')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('X-Accel-Buffering', 'no')
        self.end_headers()

        normalized_root = normalize_fs_path(root_abs)
        previous_snapshot = build_file_watch_snapshot(normalized_root)
        keepalive_deadline = time.time() + 15.0

        try:
            self._write_sse_event('ready', {
                'root': normalized_root,
                'timestamp': int(time.time() * 1000),
                'initialCount': len(previous_snapshot)
            })
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:
            return

        while True:
            time.sleep(interval_seconds)

            current_snapshot = build_file_watch_snapshot(normalized_root)
            changes = diff_file_watch_snapshots(previous_snapshot, current_snapshot)
            previous_snapshot = current_snapshot

            if changes:
                payload = {
                    'root': normalized_root,
                    'timestamp': int(time.time() * 1000),
                    'changes': changes
                }
                try:
                    self._write_sse_event('asset-change-batch', payload)
                except (BrokenPipeError, ConnectionResetError):
                    break
                except Exception:
                    break
            else:
                now = time.time()
                if now >= keepalive_deadline:
                    try:
                        self.wfile.write(b": keepalive\n\n")
                        self.wfile.flush()
                    except (BrokenPipeError, ConnectionResetError):
                        break
                    except Exception:
                        break
                    keepalive_deadline = now + 15.0

class ThreadingTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


print(f"Starting UNRESTRICTED Game Engine Server at http://localhost:{PORT}")
with ThreadingTCPServer(("", PORT), ProjectRequestHandler) as httpd:
    httpd.serve_forever()


