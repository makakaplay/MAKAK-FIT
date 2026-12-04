import type { Mode } from './engine'
import { trainingProExercises } from './catalogPro'
import { techniques } from './catalogTechnique'

export interface Exercise {
  id: string
  name: string
  aliases: string
  muscle: string
  secondary: string
  equipment: string
  mode: Mode
  level: string
  technique: string
  mistakes: string
  caution: string
  notes?: string
  image?: string
  movement?: string
  englishName?: string
  setup?: string
  breathing?: string
}

const noGear = 'Без оборудования'

interface Family {
  muscle: string
  secondary: string
  technique: string
  mistakes: string
  caution: string
  rows: string
}

const families: Family[] = [
  {
    muscle: 'Грудь', secondary: 'Трицепс, передняя дельта',
    technique: 'Удерживайте устойчивые точки опоры. Опускайте сопротивление плавно, выдыхайте на жиме.',
    mistakes: 'Резкая смена направления, отказ от устойчивой опоры, чрезмерно разведённые локти.',
    caution: 'Используйте ограничители или страховку при работе со штангой. Выбирайте комфортную амплитуду.',
    rows: `bench-press|Жим штанги лёжа|Штанга|weight|Bench press
incline-bench|Жим штанги на наклонной скамье|Штанга|weight|Incline press
decline-bench|Жим штанги на скамье с отрицательным наклоном|Штанга
close-bench|Жим штанги узким хватом|Штанга
paused-bench|Жим штанги лёжа с паузой|Штанга
floor-bar-press|Жим штанги с пола|Штанга
dumbbell-bench|Жим гантелей лёжа|Гантели|weight|Dumbbell press
dumbbell-incline|Жим гантелей на наклонной скамье|Гантели
db-neutral-bench|Жим гантелей нейтральным хватом|Гантели
db-floor-press|Жим гантелей с пола|Гантели
single-db-floor|Жим гантели одной рукой с пола|Гантели
smith-bench|Жим лёжа в Смите|Тренажёр
chest-machine|Жим от груди в тренажёре|Тренажёр
chest-cable-press|Жим от груди в кроссовере|Кроссовер
band-chest-press|Жим от груди с эспандером|Эспандер
push-up|Отжимания от пола||body|Push-up
incline-push-up|Отжимания с руками на возвышении||body
decline-push-up|Отжимания с ногами на возвышении||body
diamond-push-up|Алмазные отжимания||body
deficit-push-up|Отжимания на упорах|Турник и брусья|body
weighted-push-up|Отжимания с отягощением|Смешанное|weight
chest-dips|Отжимания на брусьях с наклоном|Турник и брусья|body`,
  },
  {
    muscle: 'Грудь', secondary: 'Передняя дельта',
    technique: 'Сохраняйте небольшой сгиб локтей. Сводите руки по контролируемой дуге без рывка.',
    mistakes: 'Сильное изменение угла локтей и опускание рук ниже комфортного уровня.',
    caution: 'Избегайте болезненного растяжения плеча и увеличивайте рабочий вес постепенно.',
    rows: `db-fly|Разведение гантелей лёжа|Гантели|weight|Dumbbell fly
db-incline-fly|Разведение гантелей на наклонной скамье|Гантели
cable-fly|Сведение рук в кроссовере|Кроссовер
cable-low-fly|Сведение рук снизу вверх в кроссовере|Кроссовер
cable-high-fly|Сведение рук сверху вниз в кроссовере|Кроссовер
pec-deck|Сведение рук в тренажёре «бабочка»|Тренажёр
band-fly|Сведение рук с эспандером|Эспандер`,
  },
  {
    muscle: 'Спина', secondary: 'Бицепс, предплечья, задняя дельта',
    technique: 'Начинайте движение контролируемым подтягиванием плечевого пояса. Ведите локти по траектории тяги, плавно возвращайтесь в исходное положение.',
    mistakes: 'Раскачка, рывок в начале повторения, чрезмерный прогиб в пояснице.',
    caution: 'Подбирайте хват и глубину, при которых движение остаётся комфортным.',
    rows: `pull-up|Подтягивания прямым хватом|Турник и брусья|body|Pull-up
chin-up|Подтягивания обратным хватом|Турник и брусья|body|Chin-up
neutral-pull-up|Подтягивания нейтральным хватом|Турник и брусья|body
weighted-pull-up|Подтягивания с отягощением|Смешанное
band-pull-up|Подтягивания с резиновой петлёй|Эспандер|body
machine-pull-up|Подтягивания в гравитроне|Тренажёр|body
lat-pulldown|Тяга верхнего блока к груди|Кроссовер|weight|Lat pulldown
supinated-pulldown|Тяга верхнего блока обратным хватом|Кроссовер
close-pulldown|Тяга верхнего блока узкой рукоятью|Кроссовер
unilateral-pulldown|Тяга верхнего блока одной рукой|Кроссовер
straight-pulldown|Тяга верхнего блока прямыми руками|Кроссовер
band-pulldown|Вертикальная тяга эспандера|Эспандер
db-pullover|Пуловер с гантелью|Гантели
bar-row|Тяга штанги в наклоне|Штанга|weight|Barbell row
pendlay-row|Тяга Пендлея|Штанга
yates-row|Тяга Йейтса обратным хватом|Штанга
db-row|Тяга гантели одной рукой с опорой|Гантели
db-chest-row|Тяга гантелей с опорой грудью|Гантели
seal-row|Тяга лёжа на высокой скамье|Штанга
t-bar-row|Тяга Т-грифа|Штанга
cable-row|Горизонтальная тяга блока|Кроссовер
cable-one-row|Горизонтальная тяга блока одной рукой|Кроссовер
machine-row|Горизонтальная тяга в рычажном тренажёре|Тренажёр
band-row|Горизонтальная тяга эспандера|Эспандер
inverted-row|Горизонтальные подтягивания|Турник и брусья|body
ring-row|Тяга на кольцах|Смешанное|body
meadows-row|Тяга Медоуза|Штанга
landmine-row|Тяга закреплённой штанги одной рукой|Штанга`,
  },
  {
    muscle: 'Плечи', secondary: 'Трицепс, верх трапеции',
    technique: 'Сохраняйте устойчивость корпуса, ведите сопротивление по плавной траектории.',
    mistakes: 'Разгон с помощью поясницы и потеря контроля при опускании.',
    caution: 'Выбирайте хват и высоту подъёма, при которых нет дискомфорта.',
    rows: `military-press|Армейский жим стоя|Штанга|weight|Overhead press
seated-bar-press|Жим штанги сидя|Штанга
db-press|Жим гантелей сидя|Гантели
db-standing-press|Жим гантелей стоя|Гантели
db-one-press|Жим гантели одной рукой стоя|Гантели
arnold-press|Жим Арнольда|Гантели
kettlebell-press|Жим гири одной рукой|Гири
landmine-press|Жим закреплённой штанги одной рукой|Штанга
push-press|Толчковый жим штанги|Штанга
z-press|Жим штанги сидя на полу|Штанга|weight|Z press
machine-shoulder|Жим вверх в тренажёре|Тренажёр
band-shoulder-press|Жим эспандера над головой|Эспандер
pike-push-up|Отжимания уголком||body
db-lateral|Подъём гантелей в стороны|Гантели|weight|Lateral raise
cable-lateral|Подъём руки в сторону на блоке|Кроссовер
machine-lateral|Подъём рук в стороны в тренажёре|Тренажёр
band-lateral|Подъём рук в стороны с эспандером|Эспандер
db-front|Подъём гантелей перед собой|Гантели
plate-front|Подъём диска перед собой|Штанга
cable-front|Подъём руки вперёд на нижнем блоке|Кроссовер
face-pull|Тяга каната к лицу|Кроссовер
db-reverse-fly|Разведение гантелей в наклоне|Гантели
reverse-pec-deck|Обратное разведение в тренажёре|Тренажёр
cable-reverse-fly|Обратное разведение на блоках|Кроссовер
band-pull-apart|Разведение эспандера перед грудью|Эспандер
db-shrug|Шраги с гантелями|Гантели
bar-shrug|Шраги со штангой|Штанга`,
  },
  {
    muscle: 'Бицепс', secondary: 'Предплечья, плечевая мышца',
    technique: 'Сгибайте локти без разгона корпусом. Опускайте сопротивление плавно.',
    mistakes: 'Раскачка, перегиб кистей, слишком быстрое опускание.',
    caution: 'При дискомфорте кисти попробуйте нейтральный хват и более лёгкое сопротивление.',
    rows: `bar-curl|Сгибание рук со штангой|Штанга|weight|Barbell curl
ez-curl|Сгибание рук с EZ-грифом|Штанга
db-curl|Сгибание рук с гантелями стоя|Гантели
incline-curl|Сгибание рук с гантелями на наклонной скамье|Гантели
hammer-curl|Молотковые сгибания|Гантели
cross-hammer|Молотковые сгибания поперёк корпуса|Гантели
concentration-curl|Концентрированное сгибание с гантелью|Гантели
preacher-curl|Сгибание рук со штангой на скамье Скотта|Штанга
db-preacher-curl|Сгибание с гантелью на скамье Скотта|Гантели
spider-curl|Сгибание рук с опорой грудью|Гантели
cable-curl|Сгибание рук на нижнем блоке|Кроссовер
bayesian-curl|Сгибание руки на блоке из-за корпуса|Кроссовер
rope-curl|Молотковые сгибания с канатом|Кроссовер
band-curl|Сгибание рук с эспандером|Эспандер
machine-curl|Сгибание рук в тренажёре|Тренажёр`,
  },
  {
    muscle: 'Трицепс', secondary: 'Предплечья, плечевой пояс',
    technique: 'Стабилизируйте плечевой пояс. Разгибайте локти плавно, не проваливаясь в конечной точке.',
    mistakes: 'Рывки, сильные движения корпуса, болезненное переразгибание.',
    caution: 'Используйте меньший вес и удобный хват при неприятных ощущениях в локтях.',
    rows: `rope-pushdown|Разгибание рук с канатом на верхнем блоке|Кроссовер
bar-pushdown|Разгибание рук с прямой рукоятью на верхнем блоке|Кроссовер
one-pushdown|Разгибание одной руки на верхнем блоке|Кроссовер
reverse-pushdown|Разгибание рук на блоке обратным хватом|Кроссовер
overhead-cable-extension|Разгибание рук над головой с канатом|Кроссовер
ez-skullcrusher|Французский жим лёжа с EZ-грифом|Штанга
db-skullcrusher|Разгибание рук с гантелями лёжа|Гантели
db-overhead-extension|Разгибание с гантелью над головой двумя руками|Гантели
db-single-overhead|Разгибание с гантелью над головой одной рукой|Гантели
db-kickback|Разгибание руки с гантелью в наклоне|Гантели
band-pushdown|Разгибание рук с высоким креплением эспандера|Эспандер
band-overhead-extension|Разгибание рук над головой с эспандером|Эспандер
triceps-dip|Отжимания на брусьях с вертикальным корпусом|Турник и брусья|body
bench-dip|Отжимания от скамьи с опорой сзади||body`,
  },
  {
    muscle: 'Предплечья', secondary: 'Кисти, плечевой пояс',
    technique: 'Удерживайте стабильное положение кисти либо двигайтесь только в рабочей амплитуде запястья.',
    mistakes: 'Слишком большой вес, рывки и потеря опоры.',
    caution: 'При выраженном дискомфорте прекратите выполнение и смените движение.',
    rows: `bar-wrist-curl|Сгибание кистей со штангой|Штанга
db-wrist-curl|Сгибание кисти с гантелью|Гантели
db-reverse-wrist|Разгибание кисти с гантелью|Гантели
reverse-curl|Сгибание рук со штангой обратным хватом|Штанга
gripper|Сжимание кистевого эспандера|Эспандер|body
dead-hang|Вис на перекладине|Турник и брусья|time
plate-pinch|Удержание дисков пальцами|Штанга|time
farmer-walk|Прогулка фермера|Гантели|distance
suitcase-walk|Перенос веса в одной руке|Гири|distance`,
  },
  {
    muscle: 'Квадрицепсы', secondary: 'Ягодицы, приводящие мышцы',
    technique: 'Сохраняйте устойчивую опору и направляйте колени по линии стоп. Плавно опускайтесь и поднимайтесь.',
    mistakes: 'Потеря опоры стоп, падение вниз под весом, недостаточный контроль корпуса.',
    caution: 'Используйте ограничители стойки для приседаний со штангой. Подбирайте доступную глубину.',
    rows: `bar-squat|Приседание со штангой на спине|Штанга|weight|Back squat
front-squat|Фронтальное приседание со штангой|Штанга|weight|Front squat
box-squat|Приседание со штангой на коробку|Штанга
paused-squat|Приседание со штангой с паузой|Штанга
zercher-squat|Приседание Зерчера|Штанга
smith-squat|Приседание в Смите|Тренажёр
goblet-squat|Кубковое приседание|Гири|weight|Goblet squat
db-squat|Приседание с гантелями по бокам|Гантели
body-squat|Приседание с собственным весом||body
heel-raised-squat|Приседание с приподнятыми пятками||body
wall-sit|Статический присед у стены||time
leg-press|Жим ногами в тренажёре|Тренажёр
single-leg-press|Жим одной ногой в тренажёре|Тренажёр
hack-squat|Гакк-приседание в тренажёре|Тренажёр
belt-squat|Приседание с весом на поясе|Тренажёр
leg-extension|Разгибание ног в тренажёре|Тренажёр
single-leg-extension|Разгибание одной ноги в тренажёре|Тренажёр
split-squat|Сплит-приседание||body
bulgarian-squat|Болгарское сплит-приседание с гантелями|Гантели
forward-lunge|Выпады вперёд||body
walking-lunge|Ходьба выпадами с гантелями|Гантели
reverse-lunge|Обратные выпады с гантелями|Гантели
lateral-lunge|Боковые выпады||body
db-step-up|Зашагивание на тумбу с гантелями|Гантели
pistol-squat|Приседание «пистолет»||body`,
  },
  {
    muscle: 'Бицепс бедра', secondary: 'Ягодицы, разгибатели спины',
    technique: 'Держите корпус устойчиво. В наклонах отводите таз назад, а в сгибаниях не отрывайте его от опоры.',
    mistakes: 'Перенос движения в поясницу, работа рывками, потеря опоры.',
    caution: 'Подбирайте контролируемую амплитуду и не форсируйте растяжение.',
    rows: `bar-rdl|Румынская тяга со штангой|Штанга|weight|Romanian deadlift
db-rdl|Румынская тяга с гантелями|Гантели
single-rdl|Румынская тяга на одной ноге|Гантели
kickstand-rdl|Румынская тяга с опорной ногой сзади|Гантели
good-morning|Наклон со штангой на спине|Штанга|weight|Good morning
lying-leg-curl|Сгибание ног лёжа в тренажёре|Тренажёр
seated-leg-curl|Сгибание ног сидя в тренажёре|Тренажёр
standing-leg-curl|Сгибание ноги стоя в тренажёре|Тренажёр
nordic-curl|Северное сгибание ног||body|Nordic hamstring curl
slider-curl|Сгибание ног с полотенцами на скользком полу||body
ball-leg-curl|Сгибание ног на фитболе|Смешанное|body
band-leg-curl|Сгибание ноги с эспандером|Эспандер
back-extension|Разгибание спины на римском стуле|Тренажёр|body`,
  },
  {
    muscle: 'Ягодицы', secondary: 'Бицепс бедра, приводящие мышцы, кор',
    technique: 'Контролируйте положение таза и завершайте движение в тазобедренном суставе.',
    mistakes: 'Компенсация поясничным прогибом, потеря равновесия и неконтролируемое опускание.',
    caution: 'Надёжно закрепляйте опору, страховочный ремень или эспандер.',
    rows: `glute-bridge|Ягодичный мост на полу||body
single-glute-bridge|Ягодичный мост на одной ноге||body
bar-hip-thrust|Подъём таза со штангой от скамьи|Штанга|weight|Hip thrust
db-hip-thrust|Подъём таза с гантелью от скамьи|Гантели
machine-hip-thrust|Подъём таза в тренажёре|Тренажёр
frog-pump|Ягодичный мост со сведёнными стопами||body|Frog pump
cable-kickback|Отведение ноги назад на нижнем блоке|Кроссовер
band-kickback|Отведение ноги назад с эспандером|Эспандер
donkey-kick|Разгибание бедра на четвереньках||body
fire-hydrant|Отведение бедра в сторону на четвереньках||body
side-lying-abduction|Отведение ноги лёжа на боку||body
machine-abduction|Разведение бёдер в тренажёре|Тренажёр
clamshell|«Ракушка» с эспандером|Эспандер|body
band-side-walk|Боковые шаги с резиновой петлёй|Эспандер|body
cable-pull-through|Разгибание таза с нижним блоком|Кроссовер`,
  },
  {
    muscle: 'Икры', secondary: 'Мышцы стопы',
    technique: 'Поднимайтесь и опускайтесь на носках плавно, сохраняйте опору передней части стопы.',
    mistakes: 'Пружинистые рывки, подворачивание стоп, перенос веса на руки.',
    caution: 'Начинайте с удобной высоты подъёма и используйте устойчивую опору.',
    rows: `standing-calf|Подъём на носки стоя||body
db-calf|Подъём на носки с гантелями|Гантели
single-calf|Подъём на носок одной ноги||body
seated-calf|Подъём на носки сидя в тренажёре|Тренажёр
machine-calf|Подъём на носки стоя в тренажёре|Тренажёр
press-calf|Подъём на носки в тренажёре для жима ногами|Тренажёр
smith-calf|Подъём на носки в Смите|Тренажёр`,
  },
  {
    muscle: 'Пресс', secondary: 'Косые мышцы живота, сгибатели бедра',
    technique: 'Контролируйте движение корпуса или таза, дышите ровно, сохраняйте паузу в удобной точке.',
    mistakes: 'Рывок шеей, раскачивание и завершение подхода за счёт инерции.',
    caution: 'Ограничьте амплитуду, если теряется контроль положения поясницы.',
    rows: `crunch|Скручивания лёжа||body|Crunch
reverse-crunch|Обратные скручивания||body
cable-crunch|Скручивания на верхнем блоке|Кроссовер
machine-crunch|Скручивания в тренажёре|Тренажёр
bicycle-crunch|Велосипедные скручивания||body
hanging-knee-raise|Подъём коленей в висе|Турник и брусья|body
hanging-leg-raise|Подъём прямых ног в висе|Турник и брусья|body
captain-knee-raise|Подъём коленей с опорой на локти|Тренажёр|body
lying-leg-raise|Подъём ног лёжа||body
sit-up|Подъём корпуса лёжа||body|Sit-up
decline-sit-up|Подъём корпуса на наклонной скамье||body
v-up|Складка лёжа||body
heel-tap|Касание пяток лёжа||body
russian-twist|Повороты корпуса сидя||body
db-side-bend|Наклон в сторону с гантелью|Гантели`,
  },
  {
    muscle: 'Кор', secondary: 'Ягодицы, мышцы плечевого пояса',
    technique: 'Удерживайте корпус в устойчивом положении. Дышите ровно, пока можете сохранять форму.',
    mistakes: 'Задержка дыхания, провисание поясницы, ускорение при потере контроля.',
    caution: 'Упрощайте положение опор, если движение перестаёт быть устойчивым.',
    rows: `plank|Планка на предплечьях||time|Plank
high-plank|Планка на прямых руках||time
side-plank|Боковая планка||time
side-plank-knees|Боковая планка с опорой на колено||time
copenhagen-plank|Копенгагенская планка||time
hollow-hold|Удержание «лодочка» на спине||time|Hollow hold
bird-dog|Разноимённое вытяжение на четвереньках||body|Bird dog
dead-bug|«Мёртвый жук»||body|Dead bug
pallof-press|Жим Палофа|Кроссовер
band-pallof|Жим Палофа с эспандером|Эспандер
cable-chop|Диагональная тяга блока сверху вниз|Кроссовер
cable-lift|Диагональная тяга блока снизу вверх|Кроссовер
ab-wheel|Выкатывание ролика с колен|Смешанное|body
ball-rollout|Выкатывание фитбола с колен|Смешанное|body
plank-taps|Касание плеча в планке||body
renegade-row|Тяга гантели в планке|Гантели
bear-crawl|Передвижение в позиции медведя||distance`,
  },
  {
    muscle: 'Всё тело', secondary: 'Передняя и задняя цепи, кор',
    technique: 'Начинайте в умеренном темпе и отрабатывайте отдельные фазы движения. Плавно распределяйте усилие.',
    mistakes: 'Слишком быстрый старт, потеря устойчивости и попытка сохранить темп любой ценой.',
    caution: 'Осваивайте сложные движения с лёгким сопротивлением и достаточным пространством.',
    rows: `deadlift|Классическая становая тяга|Штанга|weight|Deadlift
sumo-deadlift|Становая тяга сумо|Штанга
trap-deadlift|Становая тяга с трэп-грифом|Штанга
kb-deadlift|Становая тяга с гирей|Гири
kb-swing|Махи гирей до уровня груди|Гири|weight|Kettlebell swing
double-kb-clean|Взятие двух гирь на грудь|Гири
kb-clean|Взятие гири на грудь|Гири
kb-snatch|Рывок гири одной рукой|Гири
db-snatch|Рывок гантели одной рукой|Гантели
power-clean|Взятие штанги на грудь в стойку|Штанга|weight|Power clean
hang-power-clean|Взятие штанги на грудь с виса в стойку|Штанга
power-snatch|Рывок штанги в стойку|Штанга
db-thruster|Выброс гантелей из приседа|Гантели|weight|Thruster
bar-thruster|Выброс штанги из приседа|Штанга
turkish-getup|Турецкий подъём с гирей|Гири
burpee|Бёрпи||body|Burpee
box-jump|Прыжки на тумбу||body
jump-squat|Приседания с выпрыгиванием||body
jumping-jack|Прыжки с разведением ног и рук||body|Jumping jack
mountain-climber|«Альпинист» в упоре лёжа||body
jump-rope|Прыжки со скакалкой|Смешанное|time
running|Бег||distance
treadmill|Бег на дорожке|Тренажёр|distance
walking|Ходьба||distance
rowing|Гребля на тренажёре|Тренажёр|distance
cycling|Велосипед|Смешанное|distance
stationary-bike|Велотренажёр|Тренажёр|distance
elliptical|Эллиптический тренажёр|Тренажёр|time
stair-climber|Подъём на лестничном тренажёре|Тренажёр|time
swimming|Плавание||distance
sled-push|Толкание тренировочных саней|Смешанное|distance`,
  },
]

const techniqueDetails: Record<string, Pick<Exercise, 'technique' | 'mistakes' | 'caution'>> = {
  'bench-press': { technique: 'Лягте на скамью, поставьте стопы устойчиво. Сведите лопатки, держите кисти над предплечьями. Опускайте гриф контролируемо к нижней части груди и выжимайте без отбива.', mistakes: 'Отбив грифа, потеря опоры стоп, чрезмерный прогиб и залом кистей.', caution: 'Используйте страховочные упоры или помощника. Не работайте через боль.' },
  'bar-squat': { technique: 'Расположите гриф на верхней части спины, выберите устойчивую стойку. Сгибайте колени и таз одновременно, сохраняя опору всей стопой. Поднимайтесь без рывка.', mistakes: 'Отрыв пяток, потеря контроля коленей, чрезмерный наклон под нагрузкой.', caution: 'Настройте стойки и страховочные упоры; глубина должна быть комфортной.' },
  'deadlift': { technique: 'Гриф над серединой стопы. Отведите таз, возьмитесь за гриф, создайте напряжение корпуса и поднимайтесь, разгибая колени и таз. Опускайте вес контролируемо.', mistakes: 'Рывок с пола, отдаление грифа от ног, переразгибание поясницы вверху.', caution: 'Начните с лёгкого веса и отработайте движение с тренером.' },
  'bar-rdl': { technique: 'Начните стоя, слегка согните колени. Отводите таз назад, ведите гриф вдоль ног, остановитесь до потери положения спины. Вернитесь за счёт разгибания таза.', mistakes: 'Превращение в присед, округление спины ради глубины, отрыв грифа от ног.', caution: 'Не пытайтесь опустить гриф до пола ценой контроля.' },
  'lat-pulldown': { technique: 'Зафиксируйте бёдра, возьмитесь за рукоять. Ведите локти вниз, тяните к верхней части груди, плавно возвращайтесь вверх.', mistakes: 'Рывки корпусом, тяга за голову, чрезмерное отклонение назад.', caution: 'Выбирайте хват и амплитуду без боли в плечах.' },
  'bar-row': { technique: 'Наклонитесь за счёт тазобедренных суставов, удерживайте корпус. Тяните гриф к нижним рёбрам, затем плавно опускайте.', mistakes: 'Раскачка, разгибание корпуса на каждом повторе, потеря контроля поясницы.', caution: 'При дискомфорте рассмотрите тягу с опорой грудью.' },
  'pull-up': { technique: 'Начните из контролируемого виса. Направляйте локти вниз, поднимайтесь без маха, опускайтесь плавно.', mistakes: 'Раскачка, запрокидывание головы, резкое падение в нижнюю позицию.', caution: 'Используйте облегчённый вариант, если не получается контролировать движение.' },
  'leg-press': { technique: 'Прижмите таз и спину к опоре, стопы поставьте устойчиво. Опускайте платформу до комфортной глубины, выжимайте без резкого блокирования коленей.', mistakes: 'Отрыв таза, потеря опоры пятками, резкое выпрямление коленей.', caution: 'Проверьте ограничители тренажёра и не превышайте контролируемую амплитуду.' },
  'plank': { technique: 'Локти под плечами, опора на предплечья и носки. Удерживайте корпус ровным, дышите свободно. Завершите подход при потере положения.', mistakes: 'Провисание поясницы, подъём таза слишком высоко, задержка дыхания.', caution: 'Сократите длительность или используйте опору на колени.' },
  'push-up': { technique: 'Ладони чуть шире плеч, корпус устойчив. Сгибайте локти и опускайте грудь контролируемо, затем выжимайтесь вверх.', mistakes: 'Провисание таза, резкое движение, слишком широкое разведение локтей.', caution: 'При необходимости используйте возвышение для рук.' },
}

const originalCatalog = families.flatMap(({ rows, ...family }) =>
  rows.split('\n').map((line): Exercise => {
    const [id, name, equipment, mode, aliases] = line.split('|')
    return {
      ...family, ...techniqueDetails[id], id, name, equipment: equipment || noGear, aliases: aliases ?? '',
      mode: (mode || 'weight') as Mode, movement: movementOf(id, name),
      level: /snatch|clean|pistol|nordic|copenhagen|push-press|turkish/.test(id) ? 'Продвинутый'
        : /squat|press|deadlift|pull-up|row|rdl|lunge/.test(id) ? 'Средний' : 'Базовый',
    }
  }),
)

export function normalizeExerciseSearch(value: string) {
  return value.toLocaleLowerCase('ru').replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function movementOf(id: string, name: string) {
  if (/press|push-up|dip|жим/.test(id+' '+name.toLocaleLowerCase('ru'))) return 'Жим'
  if (/row|pull|deadlift|rdl/.test(id)) return 'Тяга'
  if (/squat|lunge|step/.test(id)) return 'Приседание и выпад'
  if (/curl/.test(id)) return 'Сгибание'
  if (/extension|pushdown/.test(id)) return 'Разгибание'
  if (/hold|plank|hang/.test(id)) return 'Удержание'
  return 'Движение и стабилизация'
}

export const exerciseCatalog = [...originalCatalog, ...trainingProExercises, ...techniques]

export function exerciseSearchText(exercise: Exercise) {
  return normalizeExerciseSearch([exercise.name, exercise.id, exercise.aliases, exercise.englishName,
    exercise.muscle, exercise.secondary, exercise.equipment, exercise.movement].join(' '))
}

export function exerciseMatches(exercise: Exercise, query: string) {
  const search = exerciseSearchText(exercise)
  return normalizeExerciseSearch(query).split(' ').every(word => search.includes(word))
}

export function exerciseAlternatives(catalog: Exercise[], exercise: Exercise) {
  return catalog.filter(item => item.id !== exercise.id && item.muscle === exercise.muscle && item.mode === exercise.mode)
    .sort((a, b) => Number(b.movement === exercise.movement) - Number(a.movement === exercise.movement)
      || Number(b.equipment === exercise.equipment) - Number(a.equipment === exercise.equipment)
      || a.name.localeCompare(b.name, 'ru'))
}

export const modes: Record<Mode, string> = {
  assisted: 'Помощь × повторения',
  weight: 'Вес и повторения', body: 'Собственный вес', time: 'Время', distance: 'Время и дистанция',
}
