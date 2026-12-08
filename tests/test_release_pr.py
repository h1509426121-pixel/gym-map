import json,sys,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ops"))
import release_pr as r

A="a"*40
B="b"*40
C="c"*40

class ReleasePR(unittest.TestCase):
    def candidate(self,**changes):
        return dict(number=37,state="open",merged=False,mergeable=True,mergeable_state="clean",merge_commit_sha=C,
                    head={"sha":A,"repo":{"full_name":r.REPO}},
                    base={"sha":B,"ref":"main","repo":{"full_name":r.REPO}},**changes)

    def test_requires_pinned_full_shas(self):
        with self.assertRaises(ValueError):r.Release(37,"abc",B)
        with self.assertRaises(ValueError):r.Release(0,A,B)
    def test_refuses_changed_main_or_head(self):
        release=r.Release(37,A,B)
        p=self.candidate()
        with patch.object(r,"api",return_value=p),patch.object(r,"head",return_value=C):
            with self.assertRaisesRegex(ValueError,"base changed"):release.pr()
        p["head"]["sha"]=C
        with patch.object(r,"api",return_value=p):
            with self.assertRaisesRegex(ValueError,"head, repository"):release.pr()
    def test_only_latest_exact_successful_run_can_merge(self):
        release=r.Release(37,A,B)
        ok={"id":1,"head_sha":A,"event":"pull_request","path":r.WORKFLOW,"status":"completed","conclusion":"success"}
        pending={**ok,"id":2,"status":"in_progress","conclusion":None}
        with patch.object(r,"api",return_value={"workflow_runs":[ok,pending]}):
            self.assertIsNone(release.workflow(A,"pull_request"))
        failed={**pending,"status":"completed","conclusion":"failure"}
        with patch.object(r,"api",return_value={"workflow_runs":[ok,failed]}):
            with self.assertRaisesRegex(ValueError,"run 2"):release.workflow(A,"pull_request")
        with patch.object(r,"api",return_value={"workflow_runs":[ok,{**failed,"head_sha":C}]}):
            self.assertEqual(release.workflow(A,"pull_request"),ok)
    def test_unrelated_or_missing_proof_cannot_merge(self):
        release=r.Release(37,A,B)
        p=self.candidate()
        run={"id":1,"run_attempt":1,"head_sha":A,"event":"pull_request","path":r.WORKFLOW,"status":"completed","conclusion":"success"}
        def download(cmd,**kwargs):
            (Path(cmd[-1])/"pr-tree.json").write_text(json.dumps(dict(tree=C,pr=37,head=A,run=1,attempt=1,repository=r.REPO)))
        with patch.object(r,"api",return_value={"tree":{"sha":B}}),patch.object(r.subprocess,"run",side_effect=download):
            with self.assertRaisesRegex(ValueError,"proof missing or mismatched"):release.verified_pr(p,run)
    def test_does_not_publish_wrong_branch_payload(self):
        release=r.Release(37,A,B)
        with patch.object(r,"head",return_value=C),patch.object(r,"tree_at",side_effect=[(C,{"index.html":{"sha":A}}),(B,{"dist/index.html":{"sha":B}})]),patch.object(r,"public_matches") as fetch:
            self.assertIsNone(release.public_release(B))
            fetch.assert_not_called()
    def test_polling_deadline_is_bounded(self):
        release=r.Release(37,A,B)
        release.deadline=0
        with self.assertRaisesRegex(ValueError,"resume the same pinned command"):release.until("CI pending",lambda:None)

if __name__=="__main__":unittest.main()
