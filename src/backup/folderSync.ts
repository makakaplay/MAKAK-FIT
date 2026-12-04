import type {Dataset} from '../store';
import {createBackup,readBackup} from './format';
import {portableSnapshot,reviewTransfer,transferWrites} from './transferReview';
import {MAX_ZIP_BYTES} from './zip';

export const folderNamePattern=/^MAKAK_FIT_Sync_(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)_[a-f0-9-]{36}\.zip$/;
export type FolderEntry={name:string;kind:string};
export type SyncFolder={
  name:string;
  values():AsyncIterable<FolderEntry>;
  getFileHandle(name:string,options?:{create?:boolean}):Promise<{
    getFile():Promise<File>;
    createWritable():Promise<{write(data:Uint8Array<ArrayBuffer>):Promise<void>;close():Promise<void>;abort():Promise<void>}>;
  }>;
};
type Picker=()=>Promise<SyncFolder>;
export function folderPicker():Picker|undefined{
  const w=window as unknown as {showDirectoryPicker?:(options:{mode:'readwrite'})=>Promise<SyncFolder>};
  return typeof w.showDirectoryPicker==='function'?()=>w.showDirectoryPicker!({mode:'readwrite'}):undefined;
}
export function archiveName(now=new Date(),id=crypto.randomUUID()){
  return 'MAKAK_FIT_Sync_'+now.toISOString().replaceAll(':','-').replace('.','-')+'_'+id+'.zip';
}
export async function folderHistory(folder:SyncFolder){
  const found:string[]=[];let scanned=0;
  for await(const entry of folder.values()){
    if(++scanned>5000)throw Error('Выберите отдельную папку для MAKAK FIT (до 5000 элементов).');
    if(entry.kind==='file'&&folderNamePattern.test(entry.name))found.push(entry.name);
  }
  return found.sort().reverse().slice(0,30);
}
export function assertPassword(password:string){
  if(password.length<12||password.length>200)throw Error('Пароль должен содержать от 12 до 200 символов.');
}
export async function encryptedSnapshot(data:Dataset,selected:readonly string[],password:string,photos:boolean){
  assertPassword(password);
  if(!selected.length)throw Error('Выберите разделы для сохранения.');
  return createBackup(portableSnapshot(data,selected),{password,photos,cycle:selected.includes('cycle'),health:selected.includes('healthRecords')});
}
export async function writeSnapshot(folder:SyncFolder,bytes:Uint8Array<ArrayBuffer>){
  if(!bytes.length||bytes.length>MAX_ZIP_BYTES)throw Error('Архив превышает допустимый размер.');
  // New UUID for every write; never target an existing snapshot by design.
  const name=archiveName();
  const file=await folder.getFileHandle(name,{create:true});
  const writer=await file.createWritable();
  try{await writer.write(bytes);await writer.close()}
  catch(error){await writer.abort().catch(()=>undefined);throw error}
  return name;
}
export async function inspectSnapshot(folder:SyncFolder,name:string,password:string){
  assertPassword(password);
  if(!folderNamePattern.test(name))throw Error('Неверное имя снимка.');
  const file=await (await folder.getFileHandle(name)).getFile();
  if(!file.size||file.size>MAX_ZIP_BYTES)throw Error('Недопустимый размер файла.');
  const preview=await readBackup(new Uint8Array(await file.arrayBuffer()),password);
  if(!preview.info.encrypted)throw Error('Для обмена нужен зашифрованный снимок.');
  return preview;
}
export function safeFolderMerge(local:Dataset,incoming:Dataset){
  const review=reviewTransfer(local,incoming);
  return {review,writes:transferWrites(review,review.map(s=>s.name),[])};
}
export async function snapshotDigest(data:Dataset,selected:readonly string[],photos:boolean){
  const raw=JSON.stringify([portableSnapshot(data,selected),[...selected].sort(),photos]);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),n=>n.toString(16).padStart(2,'0')).join('');
}
