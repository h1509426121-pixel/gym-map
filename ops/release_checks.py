"""Release-only validation; no production data access."""
import hashlib, json, os, re, sys, time, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

PACKAGE = "io.github.h1509426121pixel.easypro"
CERT = "8229a079ed6115b5bdd0dce11aa17310bd2b36bb0c576609de4014f275253f7a"
MIN_RELEASE_CODE = 30101  # 3.1.1 already distributed; never reuse its version.
SITE = "https://h1509426121-pixel.github.io/gym-map/"
def require(ok, msg):
    if not ok: raise ValueError(msg)
def digest(data): return hashlib.sha256(data).hexdigest()
def load(path): return json.loads(Path(path).read_text())
def write(path, value): Path(path).write_text(json.dumps(value, indent=2, sort_keys=True)+"\n")
def version_code(version):
    m=re.fullmatch(r"([1-9]\d*)\.(0|[1-9]\d?)\.(0|[1-9]\d?)", version)
    require(m, "Invalid canonical version")
    a,b,c=map(int,m.groups())
    result=a*10000+b*100+c
    require(result<=2100000000,"Android versionCode out of range")
    return result
def sha_ref(value): require(re.fullmatch(r"[0-9a-f]{40}",value),"Invalid source SHA")
def web(dist):
    dist=Path(dist); m=load(dist/"version.json"); page=(dist/"index.html").read_bytes(); sw=(dist/"sw.js").read_bytes()
    v=m["version"]; version_code(v)
    require(m["schema"]==1 and m["channel"]=="stable","Incompatible fallback schema/channel")
    require(m["sha256"]==digest(page),"Web manifest SHA mismatch")
    require(('name="easy-pro-version" content="'+v+'"').encode() in page,"HTML version mismatch")
    require(("const VERSION='"+v+"'").encode() in sw,"Service worker version mismatch")
    return m
def public(dist):
    expected=web(dist); dist=Path(dist)
    for attempt in range(12):
        try:
            for filename in ("version.json","index.html","sw.js"):
                with urllib.request.urlopen(SITE+filename+"?epverify="+str(time.time_ns()),timeout=12) as response:
                    remote=response.read()
                require(remote==(dist/filename).read_bytes(),"Public "+filename+" mismatch")
            print("Public web verified:",expected["version"]);return
        except Exception as error:
            print("Waiting for exact public deployment:",str(error))
            if attempt<11: time.sleep(5)
    raise ValueError("Public web not verified")
def prepare(config, dist, output, native_sha, web_sha, public_release):
    root=ET.parse(config).getroot()
    v=root.attrib["version"]; code=int(root.attrib["android-versionCode"])
    require(root.attrib["id"]==PACKAGE,"Unexpected package")
    require(code==version_code(v),"versionCode must match semver")
    require(code>MIN_RELEASE_CODE or public_release=="false","Increase native versionCode before public release")
    sha_ref(native_sha);sha_ref(web_sha);m=web(dist)
    meta=dict(package=PACKAGE,androidVersion=v,versionCode=code,nativeSource=native_sha,webSource=web_sha,webVersion=m["version"],webSha256=m["sha256"])
    write(output,meta)
    with open(os.environ["GITHUB_OUTPUT"],"a") as f:
        f.write(f"version={v}\nversion_code={code}\nnative_sha={native_sha}\n")
def apk(meta_path, apk_path, badging):
    m=load(meta_path); s=Path(badging).read_text()
    package=re.search(r"^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'",s,re.M)
    require(package and package.groups()==(PACKAGE,str(m["versionCode"]),m["androidVersion"]),"APK package/version mismatch")
    require("application-debuggable" not in s,"Debuggable APK forbidden")
    with ZipFile(apk_path) as z:
        require(digest(z.read("assets/www/bootstrap/index.html"))==m["webSha256"],"APK bootstrap differs from verified web")
def zip_payload(path):
    with ZipFile(path) as z: return {n:digest(z.read(n)) for n in z.namelist() if not n.startswith("META-INF/")}
def signed(meta_path,unsigned_path,apk_path,cert_path,output):
    m=load(meta_path); certs=re.findall(r"Signer #\d+ certificate SHA-256 digest:\s*([0-9a-fA-F]+)",Path(cert_path).read_text())
    require([x.lower() for x in certs]==[CERT],"Unexpected signing certificate")
    require(zip_payload(unsigned_path)==zip_payload(apk_path),"Signing changed APK payload")
    m.update(certificateSha256=CERT,apkSha256=digest(Path(apk_path).read_bytes()),apkFile=Path(apk_path).name)
    write(output,m)
def publish(meta_path,apk_path,version,code,native_sha,tags_path):
    m=load(meta_path); code=int(code)
    require(code>MIN_RELEASE_CODE and code==version_code(version),"Version already distributed or invalid")
    require((m["androidVersion"],m["versionCode"],m["nativeSource"],m["package"])==(version,code,native_sha,PACKAGE),"Release metadata mismatch")
    require(m["certificateSha256"]==CERT and m["apkFile"]==Path(apk_path).name and m["apkSha256"]==digest(Path(apk_path).read_bytes()),"APK certificate/bytes mismatch")
    for tag in Path(tags_path).read_text().splitlines():
        if tag.startswith("android-v"):
            require(version_code(tag[9:])<code,"Existing Android release has same or higher version")
if __name__=="__main__":
    commands={"web":web,"public":public,"prepare":prepare,"apk":apk,"signed":signed,"publish":publish}
    commands[sys.argv[1]](*sys.argv[2:])
