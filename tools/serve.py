# Local server for BuildSkin (start.bat runs it): python's http.server, but every file is sent with
# "Cache-Control: no-cache", so the browser checks for a newer copy on each load. Without it Chrome
# keeps using old scripts after an edit (a new page with an old script breaks pages).
# Usage: python tools/serve.py [port]   (default 8765), from the BuildSkin folder.
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    root = Path(__file__).resolve().parent.parent
    handler = partial(NoCacheHandler, directory=str(root))
    print(f'BuildSkin on http://localhost:{port}  (Ctrl+C to stop)')
    ThreadingHTTPServer(('', port), handler).serve_forever()
