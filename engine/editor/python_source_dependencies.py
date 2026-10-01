"""Find local Python modules that can affect one Transcrypt entry bundle."""

import ast
import hashlib
from pathlib import Path


def _local_sources(scripts_root):
    sources = {}
    for path in scripts_root.rglob('*'):
        if not path.is_file() or path.suffix.lower() not in {'.py', '.js'}:
            continue
        relative = path.relative_to(scripts_root)
        if any(part.startswith('.') or part == '__pycache__' for part in relative.parts[:-1]):
            continue
        sources[relative.as_posix()] = path
    return sources


def hash_complete_python_source_tree(scripts_root):
    """Recognize existing bundles hashed with the earlier whole-tree rule."""
    sources = _local_sources(Path(scripts_root))
    digest = hashlib.sha256()
    for relative in sorted(sources, key=str.lower):
        digest.update(relative.encode('utf-8'))
        digest.update(b'\0')
        digest.update(sources[relative].read_bytes())
        digest.update(b'\0')
    return digest.hexdigest()


def hash_python_dependency_tree(source, scripts_root):
    """Hash an entry script and the local modules reached by its static imports.

    Dynamic imports, local JavaScript modules, and wildcard package imports
    conservatively include the whole script tree.
    """
    source = Path(source).resolve()
    scripts_root = Path(scripts_root).resolve()
    sources = _local_sources(scripts_root)
    try:
        entry = source.relative_to(scripts_root).as_posix()
    except ValueError:
        entry = source.name
    sources.setdefault(entry, source)
    included = set()
    visited = set()
    include_all = False

    def include_module(parts):
        if not parts:
            return
        for end in range(1, len(parts) + 1):
            stem = '/'.join(parts[:end])
            for candidate in (f'{stem}.py', f'{stem}.js', f'{stem}/__init__.py', f'{stem}/__init__.js'):
                if candidate in sources:
                    visit(candidate)

    def visit(relative):
        nonlocal include_all
        if relative in visited:
            return
        visited.add(relative)
        included.add(relative)
        path = sources[relative]
        if path.suffix.lower() != '.py':
            include_all = True
            return
        try:
            tree = ast.parse(path.read_text(encoding='utf-8'), filename=str(path))
        except (SyntaxError, UnicodeError):
            include_all = True
            return

        parent = list(Path(relative).parent.parts)
        if parent == ['.']:
            parent = []
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    parts = alias.name.split('.')
                    include_module(parts)
                    if parent:
                        include_module(parent + parts)
            elif isinstance(node, ast.ImportFrom):
                base = parent[:max(0, len(parent) - node.level + 1)] if node.level else []
                module = node.module.split('.') if node.module else []
                parts = base + module
                include_module(parts)
                if not node.level and parent:
                    include_module(parent + module)
                for alias in node.names:
                    if alias.name == '*':
                        prefix = '/'.join(parts)
                        if any(key.startswith(prefix + '/') for key in sources):
                            include_all = True
                    else:
                        include_module(parts + alias.name.split('.'))
                        if not node.level and parent:
                            include_module(parent + module + alias.name.split('.'))
            elif isinstance(node, ast.Call) and (
                isinstance(node.func, ast.Name) and node.func.id == '__import__'
                or isinstance(node.func, ast.Attribute) and node.func.attr == 'import_module'
            ):
                include_all = True

    visit(entry)
    if include_all:
        included.update(sources)

    digest = hashlib.sha256()
    for relative in sorted(included, key=str.lower):
        digest.update(relative.encode('utf-8'))
        digest.update(b'\0')
        digest.update(sources[relative].read_bytes())
        digest.update(b'\0')
    return digest.hexdigest()
