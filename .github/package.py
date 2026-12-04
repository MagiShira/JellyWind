"""Zips the plugin and writes the Jellyfin repository manifest that points at it, from build.yaml and the release."""
import datetime
import hashlib
import json
import os
import zipfile

import yaml

meta = yaml.safe_load(open("build.yaml"))
version = os.environ["VERSION"]
archive = f"jellywind_{version}.zip"
with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
    for name in meta["artifacts"]:
        z.write(f"bin/Release/{meta['framework']}/{name}", name)

manifest = [{
    "guid": meta["guid"],
    "name": meta["name"],
    "overview": meta["overview"],
    "description": meta["description"].strip(),
    "owner": meta["owner"],
    "category": meta["category"],
    "versions": [{
        "version": version,
        "targetAbi": meta["targetAbi"],
        "changelog": os.environ.get("NOTES", "").strip(),
        "sourceUrl": f"{os.environ['BASE_URL']}/{archive}",
        "checksum": hashlib.md5(open(archive, "rb").read()).hexdigest(),
        "timestamp": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }],
}]
json.dump(manifest, open("manifest.json", "w"), indent=2)
