import type { Exercise } from '../catalog'
import { routines } from './routines'

export const muscleTiles = [
  { id: 'chest', label: 'Грудь', muscles: ['Грудь'] },
  { id: 'back', label: 'Спина', muscles: ['Спина'] },
  { id: 'shoulders', label: 'Плечи', muscles: ['Плечи'] },
  { id: 'biceps', label: 'Бицепс', muscles: ['Бицепс'] },
  { id: 'triceps', label: 'Трицепс', muscles: ['Трицепс'] },
  { id: 'legs', label: 'Квадрицепс', muscles: ['Квадрицепсы'] },
  { id: 'glutes', label: 'Ягодицы', muscles: ['Ягодицы'] },
  { id: 'core', label: 'Пресс и кор', muscles: ['Пресс', 'Кор'] },
  { id: 'hamstrings', label: 'Задняя часть бедра', muscles: ['Бицепс бедра'] },
  { id: 'calves', label: 'Икры и голень', muscles: ['Икры', 'Голень'] },
  { id: 'forearms', label: 'Предплечья', muscles: ['Предплечья'] },
  { id: 'adductors', label: 'Приводящие', muscles: ['Приводящие мышцы'] },
  { id: 'full', label: 'Всё тело', muscles: ['Всё тело'] },
] as const

export interface EquipmentPhoto {
  id: string
  name: string
  filename: string
  author: string
  license: 'CC0 1.0' | 'CC BY 2.0' | 'CC BY 4.0' | 'CC BY-SA 3.0' | 'CC BY-SA 4.0'
}

export const equipmentPhotos: readonly EquipmentPhoto[] = [
  { id: 'power-rack', name: 'Силовая рама', filename: 'Power Rack.JPG', author: 'Wissembourg', license: 'CC BY-SA 3.0' },
  { id: 'pull-up', name: 'Турник', filename: 'Pull-up bar.JPG', author: 'Santeri Viinamäki', license: 'CC BY 4.0' },
  { id: 'kettlebells', name: 'Гири', filename: 'Kettlebells for a workout.jpg', author: 'Lululemon Athletica', license: 'CC BY 2.0' },
  { id: 'dumbbells', name: 'Гантели', filename: 'Fitness dumbbell marked with a green logo resting on a gym rack.jpg', author: 'Shixart1985', license: 'CC BY 2.0' },
  { id: 'barbell', name: 'Штанга', filename: 'Olympic barbell.jpg', author: 'Tomáš Pilík', license: 'CC BY-SA 3.0' },
  { id: 'lat-pulldown', name: 'Верхний блок', filename: 'Diverging Lat Pulldown Machine.jpg', author: 'Teddyhtsai', license: 'CC0 1.0' },
  { id: 'leg-press', name: 'Жим ногами', filename: 'Leg press machine.jpg', author: 'Teemeah', license: 'CC BY-SA 4.0' },
  { id: 'leg-extension', name: 'Разгибание ног', filename: 'Leg extender machine.jpg', author: 'Teemeah', license: 'CC BY-SA 4.0' },
  { id: 'smith', name: 'Машина Смита', filename: 'Smith machine.webp', author: 'Wikideas1', license: 'CC0 1.0' },
  { id: 'treadmill', name: 'Беговая дорожка', filename: 'Treadmills.webp', author: 'Wikideas1', license: 'CC0 1.0' },
  { id: 'cable', name: 'Кроссовер', filename: 'Multifunctional cable and row machines in a gym.jpg', author: 'San Francisco Foghorn', license: 'CC BY 2.0' },
  { id: 'bike', name: 'Велотренажёр', filename: 'Boclair exercise bikes.JPG', author: 'OrangeM16', license: 'CC BY-SA 3.0' },
  { id: 'machines', name: 'Тренажёры', filename: 'Machines found in the Gym.jpg', author: 'Samson Ssemakadde', license: 'CC0 1.0' },
]
export const licenseUrls: Record<EquipmentPhoto['license'], string> = {
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC BY 2.0': 'https://creativecommons.org/licenses/by/2.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
}
export const photoUrl = (p: EquipmentPhoto) => 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(p.filename.replaceAll(' ','_'))
export const photoAsset = (p: EquipmentPhoto) => import.meta.env.BASE_URL + 'exercises/equipment/' + p.id + '.webp'

export function equipmentMatch(exercise: Exercise, id: string) {
  switch(id) {
    case 'power-rack': return ['bar-squat', 'front-squat', 'rack-pull', 'pin-squat'].includes(exercise.id)
    case 'pull-up': return ['pull-up', 'chin-up', 'dead-hang', 'scapular-pullup', 'hanging-scapula-hold', 'hanging-knee-raise', 'hanging-leg-raise', 'hanging-hold-knees'].includes(exercise.id)
    case 'kettlebells': return exercise.equipment === 'Гири'
    case 'dumbbells': return exercise.equipment === 'Гантели'
    case 'barbell': return exercise.equipment === 'Штанга'
    case 'lat-pulldown': return ['lat-pulldown','close-pulldown','supinated-pulldown','unilateral-pulldown'].includes(exercise.id)
    case 'leg-press': return ['leg-press','single-leg-press','press-calf'].includes(exercise.id)
    case 'leg-extension': return ['leg-extension','single-leg-extension'].includes(exercise.id)
    case 'smith': return exercise.id.startsWith('smith-')
    case 'treadmill': return exercise.id === 'treadmill'
    case 'cable': return exercise.equipment === 'Кроссовер'
    case 'bike': return exercise.id === 'stationary-bike'
    case 'machines': return exercise.equipment === 'Тренажёр'
    default: return true
  }
}

export function equipmentPhoto(exercise: Exercise) {
  return equipmentPhotos.find(photo=>photo.id!=='machines' && equipmentMatch(exercise,photo.id))
}

export const previewIDs = Object.keys(routines).sort()
const positions = new Map(previewIDs.map((id,n)=>[id,n]))
export const motionSprite = {cols:12, rows:Math.ceil(previewIDs.length/12), width:160, height:128}
export const muscleSprite = {cols:7, rows:Math.ceil(muscleTiles.length/7), width:150, height:152}

export function spriteStyle(index: number, grid: {cols:number;rows:number}, file:string) {
  const x = (index%grid.cols) / (grid.cols-1) * 100
  const y = Math.floor(index/grid.cols) / (grid.rows-1) * 100
  return {
    backgroundImage:'url("' + import.meta.env.BASE_URL + 'exercises/' + file + '.webp")',
    backgroundSize:`${grid.cols * 100}% ${grid.rows * 100}%`,
    backgroundPosition:`${x}% ${y}%`,
  }
}

export function previewStyle(id:string, frame?: number) {
  const position=positions.get(id)
  return position === undefined ? undefined : spriteStyle(position,motionSprite,frame===undefined?'motion-previews':'motion-frame-'+Math.min(5,Math.max(0,Math.round(frame/20))))
}
