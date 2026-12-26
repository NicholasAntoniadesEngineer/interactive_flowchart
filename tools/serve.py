import functools
import hashlib
import http.server
import json
import os
import re
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

PORT = 4173
BIND_ADDRESS = ""
PROJECTS_PREFIX = "/projects/"
CATALOG_FILE = "index.json"
PROBE_PATH = "/__store__"
PROBE_BODY = {"format": "waterfall-store", "version": 1}
PROJECT_FILE = re.compile(r"^[a-z0-9][a-z0-9-]*\.json$")
LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "::ffff:127.0.0.1"})
BYTES_PER_MEBIBYTE = 1024 * 1024
MAX_BODY_MEBIBYTES = 4
MAX_BODY_BYTES = MAX_BODY_MEBIBYTES * BYTES_PER_MEBIBYTE
NO_BODY = 0
JSON_TYPE = "application/json"


def etag_of(data):
    return '"' + hashlib.sha256(data).hexdigest() + '"'


class PlannerHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def route(self):
        return urlsplit(self.path).path

    def project_file(self):
        route = self.route()
        if not route.startswith(PROJECTS_PREFIX):
            return None
        name = route[len(PROJECTS_PREFIX):]
        if not PROJECT_FILE.fullmatch(name) or name == CATALOG_FILE:
            return None
        return name

    def projects_dir(self):
        return Path(self.directory) / PROJECTS_PREFIX.strip("/")

    def listed_projects(self):
        catalog = json.loads((self.projects_dir() / CATALOG_FILE).read_text(encoding="utf-8"))
        return frozenset(catalog["projects"])

    def reply(self, status, body, etag=None):
        data = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", JSON_TYPE)
        self.send_header("Content-Length", str(len(data)))
        if etag:
            self.send_header("ETag", etag)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.route() == PROBE_PATH:
            self.reply(http.HTTPStatus.OK, PROBE_BODY)
            return
        name = self.project_file()
        if name is None:
            super().do_GET()
            return
        target = self.projects_dir() / name
        if not target.is_file():
            self.reply(http.HTTPStatus.NOT_FOUND, {"error": f"{name} not found"})
            return
        data = target.read_bytes()
        self.send_response(http.HTTPStatus.OK)
        self.send_header("Content-Type", JSON_TYPE)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("ETag", etag_of(data))
        self.end_headers()
        self.wfile.write(data)

    def do_PUT(self):
        if self.client_address[0] not in LOOPBACK_HOSTS:
            self.reply(http.HTTPStatus.FORBIDDEN, {"error": "Saving works only from this computer"})
            return
        name = self.project_file()
        if name is None or name not in self.listed_projects():
            self.reply(http.HTTPStatus.NOT_FOUND, {"error": "Not a listed project file"})
            return
        length = int(self.headers.get("Content-Length", str(NO_BODY)))
        if length <= NO_BODY or length > MAX_BODY_BYTES:
            self.reply(http.HTTPStatus.BAD_REQUEST, {"error": "Body missing or too large"})
            return
        body = self.rfile.read(length)
        try:
            json.loads(body)
        except ValueError as error:
            self.reply(http.HTTPStatus.BAD_REQUEST, {"error": f"Not JSON: {error}"})
            return
        target = self.projects_dir() / name
        current = etag_of(target.read_bytes())
        if self.headers.get("If-Match") != current:
            self.reply(http.HTTPStatus.CONFLICT, {"error": f"{name} changed on disk"}, current)
            return
        handle, temporary = tempfile.mkstemp(dir=target.parent, prefix=f".{name}.", suffix=".tmp")
        with os.fdopen(handle, "wb") as stream:
            stream.write(body)
        os.replace(temporary, target)
        self.reply(http.HTTPStatus.OK, {"saved": name}, etag_of(body))


def main(root, port):
    handler = functools.partial(PlannerHandler, directory=root)
    with http.server.ThreadingHTTPServer((BIND_ADDRESS, port), handler) as server:
        server.serve_forever()


if __name__ == "__main__":
    arguments = sys.argv[1:]
    repository = str(Path(__file__).resolve().parent.parent)
    main(arguments[0] if arguments else repository, int(arguments[1]) if len(arguments) > 1 else PORT)
