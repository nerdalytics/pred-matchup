"""Bundle only the validated Pages rankings with stable paths and timestamps."""

import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

with ZipFile("rankings.zip", "w") as archive:
    for name in sorted(sys.argv[1:]):
        archive.writestr(ZipInfo(name), Path(name).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
