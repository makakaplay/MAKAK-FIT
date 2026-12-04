import {log} from 'node:console';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(p,'utf8');
const pkg=JSON.parse(await read('package.json'));
const lock=JSON.parse(await read('package-lock.json'));
const version=pkg.version;
if(!/^\d+\.\d+\.\d+$/.test(version)||lock.version!==version||lock.packages[''].version!==version)throw Error('Package versions disagree');
const source=await read('src/version.ts');
if(!source.includes("APP_VERSION='"+version+"'"))throw Error('Displayed version disagrees');
const nativeVersion=version.split('.').slice(0,2).join('.');
const gradle=await read('android/app/build.gradle');
const ios=await read('ios/App/App.xcodeproj/project.pbxproj');
if(!gradle.includes('versionName "'+nativeVersion+'"')||!ios.includes('MARKETING_VERSION = '+nativeVersion+';'))throw Error('Native versions disagree');
const androidBuild = Number(gradle.match(/\bversionCode\s+(\d+)/)?.[1]);
const iosBuilds = [...ios.matchAll(/CURRENT_PROJECT_VERSION = (\d+);/g)].map(entry => Number(entry[1]));
if (!Number.isSafeInteger(androidBuild) || androidBuild < 1 || !iosBuilds.length || iosBuilds.some(build => build !== androidBuild)) {
  throw Error('Native build numbers disagree');
}
log('Version consistency checked:', version, 'native build', androidBuild);
