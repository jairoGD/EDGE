import ctypes
import os
import re
import struct
import sys
import time
from pathlib import Path


def sanitize_windows_file_name(value, fallback='EDGE Game'):
    name = str(value or '').strip()
    name = re.sub(r'[<>:"/\\|?*\x00-\x1F]', '-', name)
    name = re.sub(r'\s+', ' ', name).strip(' .')
    return name or fallback


def read_ico_resources(ico_path):
    data = Path(ico_path).read_bytes()
    if len(data) < 6:
        raise ValueError('Invalid .ico file.')

    reserved, icon_type, count = struct.unpack_from('<HHH', data, 0)
    if reserved != 0 or icon_type != 1 or count <= 0:
        raise ValueError('Invalid .ico file header.')

    entries = []
    offset = 6
    for index in range(count):
        if offset + 16 > len(data):
            raise ValueError('Invalid .ico directory entry.')

        width, height, color_count, reserved_byte, planes, bit_count, bytes_in_res, image_offset = struct.unpack_from('<BBBBHHII', data, offset)
        offset += 16
        image_end = image_offset + bytes_in_res
        if image_offset < 0 or image_end > len(data):
            raise ValueError('Invalid .ico image data.')

        entries.append({
            'width': width,
            'height': height,
            'color_count': color_count,
            'reserved': reserved_byte,
            'planes': planes,
            'bit_count': bit_count,
            'bytes_in_res': bytes_in_res,
            'image_data': data[image_offset:image_end],
            'resource_id': index + 1
        })

    return entries


def apply_ico_to_windows_executable(exe_path, ico_path):
    if os.name != 'nt':
        raise RuntimeError('Windows executable icon editing is only available on Windows.')

    entries = read_ico_resources(ico_path)
    kernel32 = ctypes.windll.kernel32

    BeginUpdateResourceW = kernel32.BeginUpdateResourceW
    BeginUpdateResourceW.argtypes = [ctypes.c_wchar_p, ctypes.c_bool]
    BeginUpdateResourceW.restype = ctypes.c_void_p

    UpdateResourceW = kernel32.UpdateResourceW
    UpdateResourceW.argtypes = [
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.c_ushort,
        ctypes.c_void_p,
        ctypes.c_uint
    ]
    UpdateResourceW.restype = ctypes.c_bool

    EndUpdateResourceW = kernel32.EndUpdateResourceW
    EndUpdateResourceW.argtypes = [ctypes.c_void_p, ctypes.c_bool]
    EndUpdateResourceW.restype = ctypes.c_bool

    RT_ICON = ctypes.c_void_p(3)
    RT_GROUP_ICON = ctypes.c_void_p(14)
    language_english_us = 0x0409

    handle = BeginUpdateResourceW(str(Path(exe_path)), False)
    if not handle:
        raise ctypes.WinError()

    discard_changes = True
    try:
        group_data = bytearray(struct.pack('<HHH', 0, 1, len(entries)))
        for entry in entries:
            resource_id = entry['resource_id']
            image_data = entry['image_data']
            image_buffer = ctypes.create_string_buffer(image_data)
            if not UpdateResourceW(
                handle,
                RT_ICON,
                ctypes.c_void_p(resource_id),
                language_english_us,
                image_buffer,
                len(image_data)
            ):
                raise ctypes.WinError()

            group_data.extend(struct.pack(
                '<BBBBHHIH',
                entry['width'],
                entry['height'],
                entry['color_count'],
                entry['reserved'],
                entry['planes'],
                entry['bit_count'],
                entry['bytes_in_res'],
                resource_id
            ))

        group_buffer = ctypes.create_string_buffer(bytes(group_data))
        if not UpdateResourceW(
            handle,
            RT_GROUP_ICON,
            ctypes.c_void_p(1),
            language_english_us,
            group_buffer,
            len(group_data)
        ):
            raise ctypes.WinError()

        discard_changes = False
    finally:
        if not EndUpdateResourceW(handle, discard_changes):
            raise ctypes.WinError()


def utf16le_null(value):
    return str(value or '').encode('utf-16le') + b'\x00\x00'


def pad_resource_bytes(data):
    remainder = len(data) % 4
    if remainder:
        data += b'\x00' * (4 - remainder)
    return data


def build_version_block(key, value=b'', children=b'', value_length=0, value_type=1):
    key_bytes = utf16le_null(key)
    header = struct.pack('<HHH', 0, value_length, value_type) + key_bytes
    data = pad_resource_bytes(header) + value
    data = pad_resource_bytes(data) + children
    return struct.pack('<H', len(data)) + data[2:]


def parse_windows_version(value):
    parts = [int(part) for part in re.findall(r'\d+', str(value or ''))[:4]]
    if not parts:
        parts = [1, 0, 0, 0]
    while len(parts) < 4:
        parts.append(0)
    return [max(0, min(65535, part)) for part in parts[:4]]


def build_string_version_block(key, value):
    text = str(value or '')
    value_bytes = utf16le_null(text)
    return build_version_block(key, value_bytes, value_length=len(text) + 1, value_type=1)


def build_windows_version_info_resource(metadata, exe_path):
    game_name = sanitize_windows_file_name(metadata.get('gameName'), 'EDGE Game')
    author = str(metadata.get('author') or '').strip()
    description = str(metadata.get('description') or '').strip()
    version_text = str(metadata.get('version') or '1.0.0').strip() or '1.0.0'
    original_filename = Path(exe_path).name
    copyright_text = f'Copyright (C) {time.strftime("%Y")} {author}' if author else ''
    numeric_version = parse_windows_version(version_text)
    version_fixed_string = '.'.join(str(part) for part in numeric_version)

    fixed_file_info = struct.pack(
        '<13I',
        0xFEEF04BD,
        0x00010000,
        (numeric_version[0] << 16) | numeric_version[1],
        (numeric_version[2] << 16) | numeric_version[3],
        (numeric_version[0] << 16) | numeric_version[1],
        (numeric_version[2] << 16) | numeric_version[3],
        0x0000003F,
        0x00000000,
        0x00040004,
        0x00000001,
        0x00000000,
        0x00000000,
        0x00000000
    )

    string_values = {
        'CompanyName': author,
        'FileDescription': description or game_name,
        'FileVersion': version_fixed_string,
        'InternalName': Path(original_filename).stem,
        'LegalCopyright': copyright_text,
        'OriginalFilename': original_filename,
        'ProductName': game_name,
        'ProductVersion': version_text,
        'Comments': description,
        'Authors': author,
        'Studio': author
    }

    string_table_children = b''.join(
        build_string_version_block(key, value)
        for key, value in string_values.items()
        if value
    )
    string_table = build_version_block('040904B0', children=string_table_children, value_length=0, value_type=1)
    string_file_info = build_version_block('StringFileInfo', children=string_table, value_length=0, value_type=1)
    translation = struct.pack('<HH', 0x0409, 0x04B0)
    var = build_version_block('Translation', translation, value_length=len(translation), value_type=0)
    var_file_info = build_version_block('VarFileInfo', children=var, value_length=0, value_type=1)

    return build_version_block(
        'VS_VERSION_INFO',
        fixed_file_info,
        children=string_file_info + var_file_info,
        value_length=len(fixed_file_info),
        value_type=0
    )


def apply_version_info_to_windows_executable(exe_path, metadata):
    if os.name != 'nt':
        raise RuntimeError('Windows executable metadata editing is only available on Windows.')

    kernel32 = ctypes.windll.kernel32
    BeginUpdateResourceW = kernel32.BeginUpdateResourceW
    BeginUpdateResourceW.argtypes = [ctypes.c_wchar_p, ctypes.c_bool]
    BeginUpdateResourceW.restype = ctypes.c_void_p

    UpdateResourceW = kernel32.UpdateResourceW
    UpdateResourceW.argtypes = [
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.c_ushort,
        ctypes.c_void_p,
        ctypes.c_uint
    ]
    UpdateResourceW.restype = ctypes.c_bool

    EndUpdateResourceW = kernel32.EndUpdateResourceW
    EndUpdateResourceW.argtypes = [ctypes.c_void_p, ctypes.c_bool]
    EndUpdateResourceW.restype = ctypes.c_bool

    RT_VERSION = ctypes.c_void_p(16)
    language_english_us = 0x0409
    version_info = build_windows_version_info_resource(metadata or {}, exe_path)
    version_buffer = ctypes.create_string_buffer(version_info)

    handle = BeginUpdateResourceW(str(Path(exe_path)), False)
    if not handle:
        raise ctypes.WinError()

    discard_changes = True
    try:
        if not UpdateResourceW(
            handle,
            RT_VERSION,
            ctypes.c_void_p(1),
            language_english_us,
            version_buffer,
            len(version_info)
        ):
            raise ctypes.WinError()

        discard_changes = False
    finally:
        if not EndUpdateResourceW(handle, discard_changes):
            raise ctypes.WinError()


if __name__ == '__main__':
    executable, icon, product_name, version = sys.argv[1:]
    apply_ico_to_windows_executable(executable, icon)
    apply_version_info_to_windows_executable(executable, {'gameName': product_name, 'version': version})
