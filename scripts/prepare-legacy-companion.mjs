// Review a device backup offline; no network, credential or shared-store writes.
import {readFile,writeFile} from 'node:fs/promises';
import {legacyCompanionBackup,legacyManualHealthRows} from '../src/account/migrate.mjs';

const args=process.argv.slice(2);
const health=args[0]==='--health';
const [source,profileId,owner,target]=health?args.slice(1):args;
if(!source||!profileId||!owner||!target||args.length!==(health?5:4)){
  console.error('Usage: node scripts/prepare-legacy-companion.mjs [--health] <backup> <verified-profile-id> <verified-account-id> <new-private-file>');
  process.exitCode=2;
}else{
  try{
    const backup=JSON.parse(await readFile(source,'utf8'));
    const prepare=health?legacyManualHealthRows:legacyCompanionBackup;
    const review=prepare({backup,profileId,owner});
    await writeFile(target,JSON.stringify(review),{mode:0o600,flag:'wx'});
    console.log(health?`Prepared ${review.length} manual health rows for operator review.`:
      `Prepared ${Object.keys(review.values).length} verified-profile device keys.`);
  }catch{
    console.error('Could not prepare companion backup; check the source, mapping and unused destination.');
    process.exitCode=1;
  }
}
