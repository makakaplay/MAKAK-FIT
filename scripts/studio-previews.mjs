import { Buffer } from 'node:buffer'
import { log } from 'node:console'
import { cwd, env } from 'node:process'
import { build } from 'esbuild'
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

// Run after changing the published motion list or the shared 3D assets.
// Set MAKAK_CHROME_PATH if using a system Chromium.
const bundle=await build({
  stdin:{contents:`
    import {createStudio} from './src/workouts/studio/scene';
    import {routines} from './src/workouts/studio/routines';
    import {previewIDs,motionSprite,muscleSprite,muscleTiles} from './src/workouts/studio/visuals';
    import {exerciseCatalog} from './src/workouts/catalog';
    globalThis.previewData={createStudio,routines,previewIDs,motionSprite,muscleSprite,muscleTiles,exerciseCatalog};
  `,resolveDir:cwd()},
  bundle:true,format:'iife',write:false,define:{'import.meta.env.BASE_URL':'"./"'},
})
const browser=await chromium.launch({
  executablePath:env.MAKAK_CHROME_PATH,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
})
try {
  const page=await browser.newPage()
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const files=await page.evaluate(()=>{
    const {createStudio,routines,previewIDs,motionSprite,muscleSprite,muscleTiles,exerciseCatalog}=globalThis.previewData
    const document=globalThis.document
    const canvas=document.createElement('canvas')
    const studio=createStudio(canvas,true)
    const pictures=new Map(exerciseCatalog.map(item=>[item.id,item]))
    const atlas=(grid,items,paint)=>{
      const artwork=document.createElement('canvas')
      artwork.width=grid.cols*grid.width;artwork.height=grid.rows*grid.height
      const graphics=artwork.getContext('2d')
      graphics.fillStyle='#eef1f6';graphics.fillRect(0,0,artwork.width,artwork.height)
      studio.resize(grid.width,grid.height)
      for(let i=0;i<items.length;i++){
        paint(items[i],i)
        const x=i%grid.cols*grid.width,y=Math.floor(i/grid.cols)*grid.height
        graphics.drawImage(canvas,x,y)
      }
      return artwork.toDataURL('image/webp',.84).split(',')[1]
    }
    const motions=atlas(motionSprite,previewIDs,id=>{
      const routine=routines[id], exercise=pictures.get(id)
      studio.load(routine,false,exercise.muscle,true)
      studio.frame(undefined)
      studio.draw(routine.hold?0:.46)
    })
    const tiles=atlas(muscleSprite,muscleTiles,(tile,i)=>{
      studio.load({movement:'lateralRaise',equipment:'body'},i%2===1,tile.muscles[0],true)
      const lower=['legs','hamstrings','calves','adductors','glutes'].includes(tile.id)
      studio.frame({
        target:tile.id==='full'?1.10:lower?tile.id==='calves'?.41:.62:1.55,
        zoom:tile.id==='full'?1.20:lower?.67:.57,
        angle:['back','glutes','hamstrings','triceps'].includes(tile.id)?2.63:tile.id==='adductors'?0:.32,
      })
      studio.draw(.44)
    })
    const output={'motion-previews':motions,'muscle-groups':tiles}
    const compact={...motionSprite,width:120,height:96}
    for(let frame=0;frame<6;frame++){
      output['motion-frame-'+frame]=atlas(compact,previewIDs,id=>{
        const routine=routines[id], exercise=pictures.get(id)
        studio.load(routine,false,exercise.muscle,true)
        studio.frame(undefined)
        studio.draw(frame/5)
      })
    }
    studio.dispose()
    return output
  })
  await mkdir('public/exercises',{recursive:true})
  for(const [name,base64] of Object.entries(files)) {
    const bytes=Buffer.from(base64,'base64')
    await writeFile('public/exercises/'+name+'.webp',bytes)
    log(name,bytes.length)
  }
} finally { await browser.close() }
