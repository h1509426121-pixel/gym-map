import importlib.util, unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location("proof",Path(__file__).resolve().parents[1]/"ops/pr_regression_proof.py")
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class Proof(unittest.TestCase):
    def test_exact_tree_only(self):
        repo="owner/repo";head="b"*40;tree="a"*40
        pr=dict(number=1,head=dict(sha=head,repo=dict(full_name=repo)),base=dict(ref="main"))
        run=dict(id=2,run_attempt=1,event="pull_request",status="completed",conclusion="success",head_sha=head,path=".github/workflows/easy-pro-check.yml")
        receipt=dict(tree=tree,pr=1,head=head,run=2,attempt=1,repository=repo)
        self.assertTrue(p.valid_receipt(receipt,tree,pr,run,repo))
        self.assertFalse(p.valid_receipt(receipt,"c"*40,pr,run,repo))
        self.assertFalse(p.valid_receipt(receipt,tree,pr,{**run,"run_attempt":2},repo))
        self.assertFalse(p.valid_receipt(receipt,tree,pr,{**run,"conclusion":"failure"},repo))
        self.assertFalse(p.valid_receipt(receipt,tree,pr,{**run,"event":"push"},repo))
if __name__=="__main__":unittest.main()
