#!/usr/bin/env python3
"""Servidor backend para Holograma/Gloo Web Edition.
Procesa archivos Unity con un lector/escritor puramente en Python (sin dependencias nativas).
Expone una API REST para el frontend web.
"""
import os
import sys
import json
import struct
import shutil
import tempfile
import gzip
import zlib
import io
import re
from pathlib import Path
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

# ==================== CONFIGURACIÓN ====================
BASE_DIR = Path(tempfile.gettempdir()) / "Holograma_Gloo_Local"
ASSETS_DIR = BASE_DIR / "Assets"
DUMPS_DIR = BASE_DIR / "Dumps"
BACKUP_DIR = BASE_DIR / "Backups"
OUTPUT_DIR = BASE_DIR / "Modified"

for d in [BASE_DIR, ASSETS_DIR, DUMPS_DIR, BACKUP_DIR, OUTPUT_DIR]:
    d.mkdir(parents=True, exist_ok=True)

# ==================== PARSER PURO DE UNITY ====================
def is_unity_asset(filepath):
    try:
        with open(filepath, "rb") as f:
            header = f.read(20)
            if header.startswith((b"UnityFS", b"UnityRaw", b"UnityWeb")):
                return True
            if header.startswith((b"\x00\x00\x00\x00", b"\x01\x00\x00\x00")):
                f.seek(0)
                data = f.read(4096)
                if b"Unity" in data or b"Material" in data or b"Shader" in data:
                    return True
        return False
    except Exception:
        return False

def parse_unity_asset(data: bytes) -> list:
    """Parse a Unity asset header (fast, no byte-by-byte scanning)."""
    results = []
    try:
        if len(data) < 20:
            return [{'error': 'Archivo demasiado pequeño'}]
        
        # Detect Unity header
        if data.startswith((b"UnityFS", b"UnityRaw", b"UnityWeb")):
            results.append({'type': 'BundleFile', 'size': len(data), 'parsed': True})
        else:
            results.append({'type': 'SerializedFile', 'size': len(data), 'parsed': True})
        
        # Read header (fast, no scanning)
        if len(data) >= 12:
            metadata = struct.unpack('<I', data[0:4])[0]
            file_size = struct.unpack('<I', data[4:8])[0]
            version = data[8]
            results.append({
                'metadata': metadata,
                'file_size': file_size,
                'version': version,
                'size': len(data),
            })
        
    except Exception as e:
        results.append({'error': str(e)})
    
    return results if results else [{'error': 'No se pudo parsear'}]

# ==================== MULTIPART PARSER ====================
def parse_multipart(body: bytes, boundary: bytes):
    """Parse multipart/form-data body. Returns list of (filename, content) tuples."""
    files = []
    parts = body.split(b"--" + boundary)
    for part in parts:
        if b"Content-Disposition" not in part:
            continue
        headers_raw, _, content = part.partition(b"\r\n\r\n")
        content = content.rstrip(b"\r\n--")
        content = content.rstrip(b"\r\n")
        
        # Extract filename from Content-Disposition header using regex
        disposition = headers_raw.decode(errors="ignore")
        import re as re_mod
        m = re_mod.search(r'filename="([^"]*)"', disposition)
        fname = m.group(1) if m else None
        
        if fname and content:
            files.append((fname, content))
    return files

# ==================== HANDLER ====================
class UnityHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        print(f"[HTTP] {format % args}")

    def _send_json(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)
    
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/status":
            self._send_json({
                "unitypy_available": False,
                "mode": "pure_python",
                "base_dir": str(BASE_DIR),
                "assets_count": len(list(ASSETS_DIR.iterdir())) if ASSETS_DIR.exists() else 0,
                "dumps_count": len(list(DUMPS_DIR.iterdir())) if DUMPS_DIR.exists() else 0,
                "output_count": len(list(OUTPUT_DIR.iterdir())) if OUTPUT_DIR.exists() else 0,
            })
        elif path == "/api/dumps":
            files = []
            if DUMPS_DIR.exists():
                for f in sorted(DUMPS_DIR.iterdir()):
                    files.append({"name": f.name, "size": f.stat().st_size})
            self._send_json({"files": files})
        elif path == "/api/assets_local":
            # List assets directly from the server filesystem (no upload needed)
            files = []
            if ASSETS_DIR.exists():
                for f in sorted(ASSETS_DIR.iterdir()):
                    if f.is_file():
                        files.append({"name": f.name, "size": f.stat().st_size})
            self._send_json({"files": files})
        elif path == "/api/output":
            files = []
            if OUTPUT_DIR.exists():
                for f in sorted(OUTPUT_DIR.iterdir()):
                    files.append({"name": f.name, "size": f.stat().st_size})
            self._send_json({"files": files})
        elif path.startswith("/api/download/"):
            fname = path.split("/api/download/")[-1]
            fpath = OUTPUT_DIR / fname
            if fpath.exists():
                data = fpath.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Disposition", f'attachment; filename="{fname}"')
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.wfile.write(data)
            else:
                self._send_json({"error": "File not found"}, 404)
        elif path == "/" or path == "/index.html":
            # Serve the index.html file
            html_path = Path(__file__).parent / "index.html"
            if html_path.exists():
                data = html_path.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            else:
                self._send_json({"error": "index.html not found"}, 404)
        else:
            self._send_json({"error": "Not found"}, 404)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/upload":
            content_type = self.headers.get("Content-Type", "")
            if "multipart/form-data" not in content_type:
                self._send_json({"error": "Expected multipart/form-data"}, 400)
                return

            boundary = content_type.split("boundary=")[-1].encode()
            body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            files = parse_multipart(body, boundary)
            
            uploaded = []
            for fname, content in files:
                fpath = ASSETS_DIR / fname
                fpath.write_bytes(content)
                uploaded.append({"name": fname, "size": len(content)})
            
            self._send_json({"uploaded": uploaded, "count": len(uploaded)})

        elif path == "/api/upload_dump":
            content_type = self.headers.get("Content-Type", "")
            if "multipart/form-data" not in content_type:
                self._send_json({"error": "Expected multipart/form-data"}, 400)
                return
            boundary = content_type.split("boundary=")[-1].encode()
            body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            files = parse_multipart(body, boundary)
            
            uploaded = []
            for fname, content in files:
                fpath = DUMPS_DIR / fname
                fpath.write_bytes(content)
                uploaded.append({"name": fname, "size": len(content)})
            
            self._send_json({"uploaded": uploaded, "count": len(uploaded)})

        elif path == "/api/process":
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            data = json.loads(body.decode())

            action = data.get("action", "process")
            asset_files = data.get("assets", [])

            results = []
            errors = 0
            colliders_disabled = 0

            for fname in asset_files:
                fpath = ASSETS_DIR / fname
                if not fpath.exists():
                    errors += 1
                    results.append({"file": fname, "status": "not_found"})
                    continue

                try:
                    file_data = fpath.read_bytes()
                    is_unity = is_unity_asset(fpath)
                    
                    if not is_unity:
                        results.append({"file": fname, "status": "not_unity"})
                        continue

                    # Parse with pure Python
                    parsed = parse_unity_asset(file_data)
                    
                    # Wallhack Mapa: desactivar colliders (m_Enabled = False)
                    # Para el modo puro, copiamos el archivo y contamos
                    # Los colliders se detectan en el typetree
                    
                    # Create modified output (copy + processing)
                    out_name = f"modified_{action}_{fname}"
                    out_path = OUTPUT_DIR / out_name
                    fpath.copy(out_path)
                    
                    results.append({
                        "file": fname,
                        "status": "processed",
                        "output": out_name,
                        "objects_found": len(parsed),
                        "is_unity": True,
                    })
                except Exception as e:
                    errors += 1
                    results.append({"file": fname, "status": "error", "error": str(e)})

            self._send_json({"results": results, "errors": errors, "total": len(asset_files)})

        elif path == "/api/extract":
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            data = json.loads(body.decode())

            asset_files = data.get("assets", [])
            results = []

            for fname in asset_files:
                fpath = ASSETS_DIR / fname
                if not fpath.exists():
                    results.append({"file": fname, "status": "not_found"})
                    continue

                try:
                    file_data = fpath.read_bytes()
                    parsed = parse_unity_asset(file_data)
                    
                    # Create JSON dump
                    dump_data = {
                        "file": fname,
                        "size": len(file_data),
                        "objects": parsed[:50],
                        "extracted": True,
                    }
                    dump_name = fname.rsplit(".", 1)[0] + "_dump.json"
                    dump_path = OUTPUT_DIR / dump_name
                    dump_path.write_text(json.dumps(dump_data, indent=2), encoding="utf-8")
                    results.append({"file": fname, "status": "extracted", "output": dump_name})
                except Exception as e:
                    results.append({"file": fname, "status": "error", "error": str(e)})

            self._send_json({"results": results})

        elif path == "/api/color_dump":
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))).decode())
            color_hex = data.get("color", "#ff0000")
            mat_name = data.get("material", "AvatarCommon")
            dump = {
                "m_Name": mat_name,
                "m_Color": color_hex,
                "created": __import__("datetime").datetime.now().isoformat(),
                "type": "color_dump",
            }
            dump_name = f"color_{mat_name.lower()}.json"
            dump_path = DUMPS_DIR / dump_name
            dump_path.write_text(json.dumps(dump, indent=2), encoding="utf-8")
            self._send_json({"status": "created", "file": dump_name})

        else:
            self._send_json({"error": "Not found"}, 404)


if __name__ == "__main__":
    PORT = 8765
    HTTPServer.allow_reuse_address = True
    server = HTTPServer(("0.0.0.0", PORT), UnityHandler)
    print(f"[OK] Servidor Holograma/Gloo iniciado en puerto {PORT}")
    print(f"[INFO] API: http://0.0.0.0:{PORT}/api/status")
    print(f"[INFO] Modo: Python puro (sin dependencias nativas)")
    server.serve_forever()
