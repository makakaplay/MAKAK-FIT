import {describe,it,expect} from 'vitest';
import {archiveName,folderNamePattern,folderHistory,safeFolderMerge,encryptedSnapshot,snapshotDigest,type SyncFolder} from './cloudFolder';
import {readBackup} from './format';
const stamp=new Date('2026-03-05T07:08:09.123Z'),uuid='00000000-0000-4000-8000-000000000001';
describe('Encrypted folder snapshots',()=>{
  it('only lists named snapshot files and sorts newest first',async()=>{
    const first=archiveName(stamp,uuid);
    const later=archiveName(new Date(stamp.getTime()+1000),uuid);
    expect(folderNamePattern.test(first)).toBe(true);
    expect(folderNamePattern.test('../'+first)).toBe(false);
    const folder={name:'test',async *values(){yield {name:first,kind:'file'};yield {name:later,kind:'file'};yield {name:'other.zip',kind:'file'};yield {name:later,kind:'directory'}},getFileHandle:async()=>{throw Error('not called')}} satisfies SyncFolder;
    expect(await folderHistory(folder)).toEqual([later,first]);
  });
  it('keeps existing rows and device settings intact',()=>{
    const local={water:[{id:'a',date:'2026-03-05',ml:100}]};
    const incoming={water:[{id:'a',date:'2026-03-05',ml:200},{id:'b',date:'2026-03-05',ml:300}],settings:[{id:'local'}]};
    const result=safeFolderMerge(local,incoming);
    expect(result.review[0].conflicts).toHaveLength(1);
    expect(result.writes).toEqual({water:[incoming.water[1]]});
  });
  it('requires encryption and excludes device-local state',async()=>{
    const data={water:[{id:'a',date:'2026-03-05',ml:100}],settings:[{id:'local'}]};
    await expect(encryptedSnapshot(data,['water'],'short',false)).rejects.toThrow();
    const bytes=await encryptedSnapshot(data,['water'],'long-test-password',false);
    const preview=await readBackup(bytes,'long-test-password');
    expect(preview.info.encrypted).toBe(true);
    expect(preview.data).toEqual({water:data.water});
    expect(await snapshotDigest(data,['water'],false)).toBe(await snapshotDigest(data,['water'],false));
  });
});
