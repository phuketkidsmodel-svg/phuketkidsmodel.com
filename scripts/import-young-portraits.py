#!/usr/bin/env python3
"""Import eight approved illustrative portraits from a local folder. No network or git writes."""
import argparse, hashlib, io, json, os, re, sys, tempfile
from pathlib import Path
from PIL import Image, ImageOps

ROSTER = {"MILA":"modeling","NEO":"acting","RAY":"music","ARIA":"dance","PIM":"culture","AUSTIN":"presenting","AVA":"creative","NICK":"specialty"}
Image.MAX_IMAGE_PIXELS = 30_000_000

def prepare(source, root, check_only=False):
    root = root.resolve()
    source = source.resolve()
    profile = root / "talent-showcase/profiles.js"
    media = root / "talent-showcase/media"
    raw = profile.read_text(encoding="utf-8")
    data = json.loads(raw[raw.index("{"):raw.rindex("}")+1])
    expected = {p["name"]:p["media"][0] for p in data["profiles"]}
    if expected != {name:"young-"+category for name,category in ROSTER.items()}:
        raise ValueError("Unexpected collection; use the matching showcase branch.")
    files = {}
    for name in ROSTER:
        candidates = [p for p in source.iterdir() if p.is_file() and p.stem.upper()==name and p.suffix.lower() in {".jpg",".jpeg",".png",".webp"}]
        if len(candidates)!=1:
            raise ValueError(f"{name}: expected exactly one JPG, PNG or WebP file")
        files[name]=candidates[0]
    prepared={}
    seen=set()
    report=[]
    for name, file in files.items():
        original=file.read_bytes()
        if len(original)>20*1024*1024:
            raise ValueError(f"{name}: source exceeds 20 MiB")
        digest=hashlib.sha256(original).hexdigest()
        if digest in seen: raise ValueError(f"{name}: duplicate source image")
        seen.add(digest)
        with Image.open(io.BytesIO(original)) as img:
            if img.format not in {"JPEG","PNG","WEBP"} or getattr(img,"n_frames",1)!=1:
                raise ValueError(f"{name}: unsupported or animated image")
            img=ImageOps.exif_transpose(img).convert("RGB")
            w,h=img.size
            if w<480 or h<640 or not 0.65<=w/h<=0.85:
                raise ValueError(f"{name}: expected portrait image of at least 480x640; got {w}x{h}")
            key=expected[name]
            sizes=[]
            for suffix,max_size in [("",(960,1280)),("-small",(480,640))]:
                copy=img.copy()
                copy.thumbnail(max_size,Image.Resampling.LANCZOS)
                out=io.BytesIO()
                copy.save(out,format="WEBP",quality=86,method=6)
                prepared[key+suffix+".webp"]=out.getvalue()
                sizes.append(copy.size)
            data["photos"][key].update(width=sizes[0][0],height=sizes[0][1],smallWidth=sizes[1][0],ready=True)
            report.append({"profile":name,"source_sha256":digest,"width":sizes[0][0],"height":sizes[0][1]})
    if check_only:
        return report
    # Complete validation and rendering before touching any existing website file.
    media.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root) as temp:
        tmp=Path(temp)
        for name,content in prepared.items(): (tmp/name).write_bytes(content)
        new=tmp/"profiles.js"
        new.write_text("window.PKMPrototypeData = "+json.dumps(data,ensure_ascii=False,indent=2)+";\n",encoding="utf-8")
        for name in prepared: os.replace(tmp/name,media/name)
        # Activate only after all files are present.
        os.replace(new,profile)
    return report

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path,help="Folder with MILA.jpg, NEO.jpg, RAY.jpg, ARIA.jpg, PIM.jpg, AUSTIN.jpg, AVA.jpg, NICK.jpg (or PNG/WebP)")
    parser.add_argument("--root",type=Path,default=Path(__file__).resolve().parents[1])
    parser.add_argument("--check",action="store_true",help="Validate and render in memory without writing")
    args=parser.parse_args()
    try:
        print(json.dumps(prepare(args.source,args.root,args.check),indent=2))
    except (ValueError,OSError,KeyError) as error:
        sys.exit(str(error))
