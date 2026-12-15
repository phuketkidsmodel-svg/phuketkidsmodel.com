import importlib.util, json, tempfile, unittest
from pathlib import Path
from PIL import Image
SPEC=importlib.util.spec_from_file_location("portrait_import",Path(__file__).resolve().parent/"import-young-portraits.py")
M=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(M)
class TestImport(unittest.TestCase):
    def test_batch_and_no_partial_activation(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)/"repo"; src=Path(folder)/"input"; src.mkdir()
            p=root/"talent-showcase/profiles.js";p.parent.mkdir(parents=True)
            data={"profiles":[{"name":n,"media":["young-"+c]} for n,c in M.ROSTER.items()],"photos":{"young-"+c:{"ready":False} for c in M.ROSTER.values()}}
            original="window.PKMPrototypeData = "+json.dumps(data)+";";p.write_text(original)
            for i,name in enumerate(M.ROSTER):
                Image.new("RGB",(720,960),(20+i*20,90,140)).save(src/(name+".jpg"))
            self.assertEqual(len(M.prepare(src,root,True)),8);self.assertEqual(p.read_text(),original)
            (src/"NICK.jpg").unlink()
            with self.assertRaises(ValueError):M.prepare(src,root)
            self.assertEqual(p.read_text(),original);self.assertFalse((p.parent/"media").exists())
            Image.new("RGB",(720,960),(220,30,30)).save(src/"NICK.jpg")
            self.assertEqual(len(M.prepare(src,root)),8)
            s=p.read_text();result=json.loads(s[s.index("{"):s.rindex("}")+1])
            self.assertTrue(all(v["ready"] for v in result["photos"].values()))
            self.assertEqual(len(list((p.parent/"media").glob("*.webp"))),16)
if __name__=="__main__":unittest.main()
