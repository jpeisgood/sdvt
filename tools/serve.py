#!/usr/bin/env python3
"""SDVT 로컬 미리보기 서버.

- 이 컴퓨터(127.0.0.1)에서만 열린다. 같은 와이파이의 다른 기기에서는 접속할 수 없다.
  (private/ 폴더의 학생 명단을 미리보기에 쓰기 때문)
- 고친 파일이 바로 보이도록 캐시를 끈다.

실행: python3 tools/serve.py   → 브라우저에서 http://127.0.0.1:5180/site/
"""
import functools
import http.server
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5180
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.json': 'application/json',
        '.svg': 'image/svg+xml',
        '.webp': 'image/webp',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    handler = functools.partial(NoCacheHandler, directory=ROOT)
    with http.server.ThreadingHTTPServer(('127.0.0.1', PORT), handler) as httpd:
        print(f'SDVT 미리보기: http://127.0.0.1:{PORT}/site/  (끄려면 Ctrl+C)', flush=True)
        httpd.serve_forever()
