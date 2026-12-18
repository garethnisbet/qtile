#!/usr/bin/env python3
"""Serve qtile locally with caching off, so edits show on reload.

    python3 serve.py [port]      # default 8090, http://127.0.0.1:8090
"""
import http.server
import sys
from functools import partial
from pathlib import Path


class NoCache(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8090
    handler = partial(NoCache, directory=str(Path(__file__).parent))
    with http.server.ThreadingHTTPServer(('127.0.0.1', port), handler) as srv:
        print(f'qtile on http://127.0.0.1:{port}')
        srv.serve_forever()
