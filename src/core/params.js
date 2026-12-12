// 参数定义：每个参数都标注它真正影响哪些生成模块（affects），
// CityManager 依据它做增量重建 —— 没被影响的模块不会重新生成。

export const PARAM_GROUPS = [
  {
    id: 'A', title: 'A · 城市整体', hint: '决定城市铺开多大、天际线多高',
    items: [
      { key: 'cityScale', label: '城市规模', min: 0.6, max: 1.4, step: 0.01, def: 1.0, unit: '×', affects: ['roads', 'buildings', 'vegetation'] },
      { key: 'density', label: '城市密度', min: 0.25, max: 1.0, step: 0.01, def: 0.78, unit: '', affects: ['roads', 'buildings', 'vegetation'] },
      { key: 'maxBuildings', label: '建筑数量上限', min: 400, max: 8000, step: 50, def: 4500, unit: '栋', affects: ['buildings'] },
      { key: 'heightScale', label: '建筑高度', min: 0.5, max: 1.8, step: 0.01, def: 1.0, unit: '×', affects: ['buildings'] },
      { key: 'heightVariance', label: '高度变化范围', min: 0.0, max: 1.0, step: 0.01, def: 0.55, unit: '', affects: ['buildings'] },
      { key: 'regularity', label: '布局规则性', min: 0.0, max: 1.0, step: 0.01, def: 0.72, unit: '', affects: ['roads', 'buildings', 'vegetation'] }
    ]
  },
  {
    id: 'B', title: 'B · 建筑系统', hint: '建筑类型配比与体量细节',
    items: [
      { key: 'buildingDensity', label: '建筑密度', min: 0.35, max: 1.0, step: 0.01, def: 0.74, unit: '', affects: ['buildings'] },
      { key: 'supertallRatio', label: '超高层比例', min: 0.0, max: 0.35, step: 0.01, def: 0.09, unit: '', affects: ['buildings'] },
      { key: 'officeRatio', label: '普通写字楼比例', min: 0.1, max: 0.9, step: 0.01, def: 0.46, unit: '', affects: ['buildings'] },
      { key: 'residentialRatio', label: '住宅建筑比例', min: 0.05, max: 0.8, step: 0.01, def: 0.3, unit: '', affects: ['buildings'] },
      { key: 'buildingWidth', label: '建筑宽度', min: 0.6, max: 1.4, step: 0.01, def: 1.0, unit: '×', affects: ['buildings'] },
      { key: 'buildingSpacing', label: '建筑间距', min: 0.0, max: 1.0, step: 0.01, def: 0.35, unit: '', affects: ['buildings'] },
      { key: 'facadeRichness', label: '立面丰富度', min: 0.0, max: 1.0, step: 0.01, def: 0.7, unit: '', affects: ['buildings'] }
    ]
  },
  {
    id: 'C', title: 'C · 地形与自然环境', hint: '山、海、绿地与红树林',
    items: [
      { key: 'mountainHeight', label: '山地高度', min: 0.3, max: 2.0, step: 0.01, def: 1.0, unit: '×', affects: ['terrain'] },
      { key: 'terrainRoughness', label: '地形起伏', min: 0.0, max: 1.0, step: 0.01, def: 0.55, unit: '', affects: ['terrain'] },
      { key: 'greenRatio', label: '绿地比例', min: 0.0, max: 0.5, step: 0.01, def: 0.14, unit: '', affects: ['roads', 'buildings', 'vegetation'] },
      { key: 'vegetationDensity', label: '植被密度', min: 0.0, max: 1.0, step: 0.01, def: 0.6, unit: '', affects: ['vegetation'] },
      { key: 'coastShape', label: '海岸线形态', min: 0.0, max: 1.0, step: 0.01, def: 0.45, unit: '', affects: ['terrain'] },
      { key: 'mangroveRatio', label: '红树林覆盖比例', min: 0.0, max: 1.0, step: 0.01, def: 0.6, unit: '', affects: ['vegetation'] }
    ]
  },
  {
    id: 'D', title: 'D · 道路与城市空间', hint: '路网尺度与公共空间',
    items: [
      { key: 'mainRoadWidth', label: '主干道路宽度', min: 6, max: 20, step: 0.5, def: 12, unit: 'u', affects: ['roads', 'buildings', 'vegetation'] },
      { key: 'secondaryRoadWidth', label: '次干道路宽度', min: 3, max: 10, step: 0.5, def: 5.5, unit: 'u', affects: ['roads', 'buildings', 'vegetation'] },
      { key: 'blockSize', label: '街区大小', min: 30, max: 110, step: 1, def: 40, unit: 'u', affects: ['roads', 'buildings', 'vegetation'] },
      { key: 'roadDensity', label: '道路密度', min: 0.3, max: 1.0, step: 0.01, def: 0.7, unit: '', affects: ['roads', 'buildings', 'vegetation'] },
      { key: 'plazaRatio', label: '城市广场比例', min: 0.0, max: 0.3, step: 0.01, def: 0.06, unit: '', affects: ['roads', 'buildings', 'vegetation'] }
    ]
  },
  {
    id: 'E', title: 'E · 环境与灯光', hint: '时间、太阳、雾与水面',
    items: [
      { key: 'time', label: '时间', min: 0, max: 24, step: 0.1, def: 10.5, unit: 'h', affects: ['lighting'] },
      { key: 'sunElevation', label: '太阳高度偏移', min: -20, max: 20, step: 1, def: 0, unit: '°', affects: ['lighting'] },
      { key: 'ambientIntensity', label: '环境光强度', min: 0.2, max: 2.0, step: 0.01, def: 1.0, unit: '×', affects: ['lighting'] },
      { key: 'windowLight', label: '建筑窗户灯光', min: 0.0, max: 2.0, step: 0.01, def: 1.0, unit: '×', affects: ['lighting'] },
      { key: 'fogIntensity', label: '雾效强度', min: 0.0, max: 1.0, step: 0.01, def: 0.35, unit: '', affects: ['lighting'] },
      { key: 'waterReflect', label: '水面反射强度', min: 0.0, max: 1.0, step: 0.01, def: 0.7, unit: '', affects: ['lighting'] }
    ]
  }
];

export const ALL_PARAMS = PARAM_GROUPS.flatMap((g) => g.items);

export function defaultParams() {
  const p = {};
  for (const it of ALL_PARAMS) p[it.key] = it.def;
  return p;
}

export const TIME_PRESETS = {
  day: { label: '日景', time: 10.5 },
  dusk: { label: '黄昏', time: 18.1 },
  night: { label: '夜景', time: 21.0 }
};

export const CAMERA_PRESETS = [
  { id: 'overview', label: '俯瞰全景', pos: [560, 450, 1140], target: [-110, 30, -150] },
  { id: 'cbd', label: '福田 CBD', pos: [150, 110, -470], target: [10, 45, -100] },
  { id: 'bay', label: '深圳湾', pos: [-520, 74, 520], target: [-150, 26, 130] },
  { id: 'nanshan', label: '南山科技城', pos: [-730, 150, 250], target: [-430, 30, 10] },
  { id: 'street', label: '城市街道', pos: [230, 16, -45], target: [-300, 10, -45] },
  { id: 'mountain', label: '山海全景', pos: [1240, 360, 560], target: [-150, 0, -80] }
];
