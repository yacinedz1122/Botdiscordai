export type UniversalEngineStyle =
  | 'threejs_modular_openworld'
  | 'threejs_modular_fps'
  | 'threejs_action_rpg'
  | 'threejs_survival_ocean'
  | 'threejs_racing_3d'
  | 'threejs_horror_stealth'
  | 'threejs_modular_3d'
  | 'strategy_rts_builder'
  | 'tiro_native_exe'
  | 'pygame_project'
  | 'godot_project'
  | 'unity_csharp'
  | 'cpp_raylib'
  | 'unreal_cpp'
  | 'canvas_modular_2d';

export type WorldScaleTier = 'standard' | 'gta_sa' | 'mega_open_world' | 'aaa_200gb_streaming';

export interface EngineTrainingModule {
  id: string;
  titleAr: string;
  titleEn: string;
  category: 'animation' | 'environment' | 'architecture' | 'story' | 'formats' | 'streaming';
  summaryAr: string;
  principles: string[];
  codeSnippet: string;
  targetFile: string;
}

export interface SupportedFormatSpec {
  ext: string;
  category: 'web' | '3d' | 'shader' | 'engine' | 'code' | 'audio' | 'image' | 'data' | 'binary';
  label: string;
  descriptionAr: string;
}

export const SUPPORTED_FILE_FORMATS: SupportedFormatSpec[] = [
  { ext: '.html', category: 'web', label: 'HTML5 Shell', descriptionAr: 'واجهة تشغيل اللعبة والـ HUD والـ Importmap' },
  { ext: '.js', category: 'web', label: 'ES Module JS', descriptionAr: 'منطق المحرك، الفيزياء، الذكاء الاصطناعي والأنيميشن' },
  { ext: '.ts', category: 'web', label: 'TypeScript', descriptionAr: 'أنظمة محرك مصممة بأنواع صارمة' },
  { ext: '.css', category: 'web', label: 'Stylesheet', descriptionAr: 'تصميم القوائم، الخرائط، والواجهة السينمائية' },
  { ext: '.glsl', category: 'shader', label: 'GLSL Shader', descriptionAr: 'شيدرات البحر، الأمواج، السماء والتضاريس' },
  { ext: '.wgsl', category: 'shader', label: 'WGSL Shader', descriptionAr: 'شيدرات WebGPU الحديثة والإضاءة المتقدمة' },
  { ext: '.hlsl', category: 'shader', label: 'HLSL Shader', descriptionAr: 'شيدرات DirectX / Unreal / Unity' },
  { ext: '.obj', category: '3d', label: 'Wavefront OBJ', descriptionAr: 'مجسمات 3D حقيقية قابلة للاستيراد في Blender وUnity' },
  { ext: '.mtl', category: '3d', label: 'Material Lib', descriptionAr: 'خامات ومواد PBR مرافقة لملفات OBJ' },
  { ext: '.gltf', category: '3d', label: 'glTF 2.0 Scene', descriptionAr: 'مشاهد ومجسمات 3D قياسية متوافقة مع جميع المحركات' },
  { ext: '.cpp', category: 'code', label: 'C++17/20', descriptionAr: 'نواة المحركات الأصلية وUnreal وRaylib' },
  { ext: '.hpp', category: 'code', label: 'C++ Header', descriptionAr: 'ترويسات المحرك والهياكل الرياضية والفيزيائية' },
  { ext: '.cs', category: 'engine', label: 'Unity C#', descriptionAr: 'سكربتات MonoBehaviour وأنظمة التحكم في Unity' },
  { ext: '.gd', category: 'engine', label: 'Godot GDScript', descriptionAr: 'سكربتات Godot 4 للحركة والأنيميشن والذكاء' },
  { ext: '.tscn', category: 'engine', label: 'Godot Scene', descriptionAr: 'ملفات مشاهد Godot 4 الجاهزة للفتح مباشرة' },
  { ext: '.godot', category: 'engine', label: 'Godot Project', descriptionAr: 'ملف إعدادات مشروع Godot 4 الكامل' },
  { ext: '.py', category: 'code', label: 'Python / Pygame', descriptionAr: 'ألعاب وأدوات بايثون ومولدات التضاريس' },
  { ext: '.lua', category: 'code', label: 'Lua Script', descriptionAr: 'سكربتات المهام والمودات وأنظمة FiveM / Roblox' },
  { ext: '.rs', category: 'code', label: 'Rust / Bevy', descriptionAr: 'أنظمة محركات عالية الأداء وآمنة بالذاكرة' },
  { ext: '.json', category: 'data', label: 'JSON Manifest', descriptionAr: 'مخطط تدفق العالم، المهام، الأسلحة والحوارات' },
  { ext: '.cfg', category: 'data', label: 'World Config', descriptionAr: 'إحداثيات الخرائط، المباني، المركبات ونقاط التوجيه' },
  { ext: '.yaml', category: 'data', label: 'YAML Spec', descriptionAr: 'توصيفات السيناريو والمشاهد والـ Build Pipelines' },
  { ext: '.xml', category: 'data', label: 'XML Data', descriptionAr: 'تعاريف الموارد وقواعد البيانات الهيكلية' },
  { ext: '.sql', category: 'data', label: 'SQL Schema', descriptionAr: 'جداول حفظ اللاعبين والمخزون والمهام والتقدم' },
  { ext: '.csv', category: 'data', label: 'CSV Tables', descriptionAr: 'جداول الموازنة، الأسلحة، الأسعار والترجمة' },
  { ext: '.svg', category: 'image', label: 'SVG Vector', descriptionAr: 'أيقونات الخرائط، الرادار، والشعارات الدقيقة' },
  { ext: '.png', category: 'image', label: 'PNG Texture', descriptionAr: 'تكسترات PBR حقيقية (Albedo / Normal / Roughness)' },
  { ext: '.tga', category: 'image', label: 'TGA Texture', descriptionAr: 'تكسترات خام 32-bit RGBA لمحركات الألعاب الكلاسيكية' },
  { ext: '.wav', category: 'audio', label: 'WAV Audio', descriptionAr: 'مؤثرات صوتية حقيقية (محركات، أمواج، أسلحة، مهام)' },
  { ext: '.bat', category: 'binary', label: 'Windows Launcher', descriptionAr: 'ملف تشغيل فوري بنقرة واحدة على ويندوز' },
  { ext: '.sh', category: 'binary', label: 'Shell Launcher', descriptionAr: 'سكربت تشغيل وبناء على Linux و macOS' },
  { ext: '.exe', category: 'binary', label: 'Win32 Native EXE', descriptionAr: 'ملف تشغيل مستقل 64-bit OpenGL لويندوز (عند توفر المترجم)' },
  { ext: '.zip', category: 'binary', label: 'ZIP Package', descriptionAr: 'حزمة مشروع كاملة جاهزة للتحميل والتشغيل' },
];

export const ENGINE_GENRE_PRESETS: Array<{
  id: string;
  labelAr: string;
  engineStyle: UniversalEngineStyle;
  defaultScale: WorldScaleTier;
  samplePrompt: string;
}> = [
  {
    id: 'openworld_story',
    labelAr: 'عالم مفتوح وقصة (GTA SA+)',
    engineStyle: 'threejs_modular_openworld',
    defaultScale: 'gta_sa',
    samplePrompt:
      'اصنع لعبة عالم مفتوح ضخمة بأسلوب GTA San Andreas مع قصة من 5 فصول ومشاهد سينمائية وحوارات، مدينة واقعية فيها ناطحات سحاب ومباني سكنية وشاطئ وبحر بأمواج متحركة، سيارات قابلة للقيادة مع فيزياء درفت، دورة ليل ونهار ومطر، وشخصيات بهيكل عظمي وأنيميشن مشي وجري وسباحة وقتال واقعي.',
  },
  {
    id: 'action_rpg',
    labelAr: 'أكشن RPG وعالم خيالي',
    engineStyle: 'threejs_action_rpg',
    defaultScale: 'mega_open_world',
    samplePrompt:
      'اصنع لعبة Action RPG عالم مفتوح بجبال وتضاريس وبحيرة وقلعة، شخصية محارب بأنيميشن سيف ودحرجة وصد واقعي، نظام مهام وقصة وحوارات مع NPCs، زعماء، نظام مستويات وتطوير عتاد، وطقس ديناميكي.',
  },
  {
    id: 'survival_ocean',
    labelAr: 'بقاء وبحر وجزر',
    engineStyle: 'threejs_survival_ocean',
    defaultScale: 'mega_open_world',
    samplePrompt:
      'اصنع لعبة بقاء في جزر استوائية وسط محيط بأمواج Gerstner واقعية وسباحة وقوارب قابلة للقيادة، جمع موارد وبناء ملاجئ، صيد، دورة ليل ونهار مع عواصف ومطر، وأنيميشن واقعي للشخصية.',
  },
  {
    id: 'tactical_fps',
    labelAr: 'تصويب تكتيكي FPS',
    engineStyle: 'threejs_modular_fps',
    defaultScale: 'standard',
    samplePrompt:
      'اصنع لعبة تصويب تكتيكي 3D منظور أول بأسلوب احترافي مع خرائط متعددة الطوابق، أسلحة بتكسترات PBR وأنيميشن ارتداد وتلقيم واقعي بأيدي وقفازات، بوتات ذكية بفرق هجوم ودفاع وقنبلة.',
  },
  {
    id: 'racing_city',
    labelAr: 'سباقات ودرفت مدينة',
    engineStyle: 'threejs_racing_3d',
    defaultScale: 'gta_sa',
    samplePrompt:
      'اصنع لعبة سباقات سيارات ودرفت في مدينة ساحلية مفتوحة مع طريق جبلي، فيزياء تعليق وانزلاق، انعكاسات ليلية على الأسفلت المبلل بالمطر، عداد سرعة ونيترو ومنافسين AI.',
  },
  {
    id: 'horror_stealth',
    labelAr: 'رعب وتسلل سينمائي',
    engineStyle: 'threejs_horror_stealth',
    defaultScale: 'standard',
    samplePrompt:
      'اصنع لعبة رعب وتسلل ثلاثية الأبعاد في مصنع وميناء مهجور تحت المطر، كشاف ضوئي بظلال حقيقية، عدو AI يطارد بالصوت والرؤية، ألغاز وقصة وأبواب ومفاتيح ومؤثرات صوتية مرعبة.',
  },
  {
    id: 'strategy_city',
    labelAr: 'استراتيجية وبناء مدن',
    engineStyle: 'strategy_rts_builder',
    defaultScale: 'mega_open_world',
    samplePrompt:
      'اصنع لعبة بناء مدن واستراتيجية 3D بتضاريس وشاطئ ومباني متعددة المراحل (سكنية، طاقة، طرق، ميناء، دفاع)، اقتصاد وموارد، سكان ومركبات تتحرك تلقائياً وكوارث طبيعية.',
  },
  {
    id: 'godot_engine',
    labelAr: 'مشروع Godot 4 كامل',
    engineStyle: 'godot_project',
    defaultScale: 'gta_sa',
    samplePrompt:
      'اصنع مشروع Godot 4 كامل للعبة مغامرات وعالم مفتوح مع تضاريس وبحر ومباني وهيكل أنيميشن AnimationTree كامل وحوارات ومهام.',
  },
  {
    id: 'unity_engine',
    labelAr: 'مشروع Unity C# كامل',
    engineStyle: 'unity_csharp',
    defaultScale: 'aaa_200gb_streaming',
    samplePrompt:
      'اصنع مشروع Unity C# احترافي بمعمارية العالم المفتوح الضخم (Streaming Chunks) مع نظام Animation IK، فيزياء مركبات، شيدر محيط HLSL ونظام مهام متكامل.',
  },
  {
    id: 'unreal_engine',
    labelAr: 'معمارية Unreal C++ (AAA)',
    engineStyle: 'unreal_cpp',
    defaultScale: 'aaa_200gb_streaming',
    samplePrompt:
      'اصنع حزمة معمارية C++ / HLSL كاملة للعبة AAA عالم مفتوح قابلة للتوسيع حتى 200 جيجابايت مع World Partition ومكتبة مواد PBR ونظام Motion Matching للأنيميشن.',
  },
];

export const ENGINE_TRAINING_MODULES: EngineTrainingModule[] = [
  {
    id: 'skeletal_ik_animation',
    titleAr: 'الأنيميشن الهيكلي الواقعي و 2-Bone IK',
    titleEn: 'Realistic Skeletal Rigging, Blend Trees & 2-Bone IK',
    category: 'animation',
    summaryAr:
      'تدريب متكامل على بناء هيكل عظمي هرمي (Root → Pelvis → Spine → Chest → Neck → Head + الأطراف واليدين) مع خلط ناعم بين الحالات، حركة تنفس ثانوية، ومطابقة القدم للأرض واليد للسلاح.',
    principles: [
      'هيكل عظمي هرمي كامل مع محاور دوران صحيحة لكل مفصل (الورك، الركبة، الكاحل، الكتف، المرفق، الرسغ، الرقبة، الرأس).',
      'آلة حالات Blend Tree تدمج بسلاسة عبر exponential damping بين: Idle, Walk, Jog, Sprint, Crouch, Jump, Fall, Land, Swim, Drive, Aim, Attack.',
      'حساب وزن الجسد (pelvis vertical bob, counter-rotation بين الصدر والحوض، إمالة الجذع للأمام عند الجري وللجانب عند الالتفاف).',
      'قانون 2-Bone IK: مطابقة زاوية الركبة والكاحل مع ارتفاع التضاريس groundHeightAt(x, z) لمنع طفو أو غرق الأقدام.',
      'حركة ثانوية بالزنبرك (Damped Spring): تنفس الصدر، تأرجح الشعر/المعطَف، ارتداد الكاميرا، وتأرجح السلاح (weapon sway/recoil).',
      'تنوع التوقيت والانتقال السينمائي (anticipation → action → follow-through → settle) بدون حركة روبوتية صلبة.',
    ],
    targetFile: 'src/animation/humanoidRig.js',
    codeSnippet: `// Analytical 2-Bone IK + Smooth Locomotion Blend Helper
export function solveTwoBoneIK(upperLen, lowerLen, targetDist) {
  const maxReach = upperLen + lowerLen - 0.001;
  const d = Math.max(Math.abs(upperLen - lowerLen) + 0.001, Math.min(maxReach, targetDist));
  const cosHip = (upperLen * upperLen + d * d - lowerLen * lowerLen) / (2 * upperLen * d);
  const cosKnee = (upperLen * upperLen + lowerLen * lowerLen - d * d) / (2 * upperLen * lowerLen);
  return {
    hipPitch: Math.acos(Math.max(-1, Math.min(1, cosHip))),
    kneeBend: Math.PI - Math.acos(Math.max(-1, Math.min(1, cosKnee))),
  };
}

export function updateHumanoidRig(rig, state, dt) {
  const speed = state.speed || 0;
  const damp = 1 - Math.exp(-10 * dt);
  rig.walkWeight += ((speed > 0.2 ? Math.min(1, speed / 4.5) : 0) - rig.walkWeight) * damp;
  rig.runWeight += ((speed > 5.0 ? Math.min(1, (speed - 4.5) / 5.5) : 0) - rig.runWeight) * damp;
  rig.phase += dt * (2.6 + speed * 1.15);
  const stride = rig.walkWeight * (0.48 + rig.runWeight * 0.42);
  rig.leftLeg.rotation.x = Math.sin(rig.phase) * stride;
  rig.rightLeg.rotation.x = -Math.sin(rig.phase) * stride;
  rig.leftKnee.rotation.x = Math.max(0, -Math.cos(rig.phase)) * stride * 1.1;
  rig.rightKnee.rotation.x = Math.max(0, Math.cos(rig.phase)) * stride * 1.1;
  rig.pelvis.position.y = rig.restPelvisY + Math.abs(Math.cos(rig.phase)) * stride * 0.08;
  rig.chest.rotation.y = -Math.sin(rig.phase) * stride * 0.22; // Counter-rotation realism
}`,
  },
  {
    id: 'terrain_biome_engine',
    titleAr: 'التضاريس الطبيعية وتقسيم البيئات (Biomes)',
    titleEn: 'Multi-Octave fBM Heightmap Terrain & Biome Splatting',
    category: 'environment',
    summaryAr:
      'توليد جبال، سهول، شواطئ رملية، ووديان بوظيفة ارتفاع موحدة groundHeightAt(x, z) مع خلط ألوان ومواد PBR حسب الارتفاع والانحدار (رمل → عشب → صخر → ثلج).',
    principles: [
      'ضوضاء fBM متعددة الطبقات (5-6 octaves) + ridged noise للقمم الجبلية وتسطيح ناعم للطرق والمدينة.',
      'دالة ارتفاع واحدة مشتركة groundHeightAt(x, z) تربط الفيزياء، المباني، الأشجار، السيارات، وأقدام الشخصيات.',
      'تلوين/تكستر تلقائي حسب الارتفاع والـ Slope Normal (رمل على الساحل، عشب في السهول، صخر على الجروف الحادة، ثلج فوق القمم).',
      'حدود عالم طبيعية (ساحل وبحر وجبال وبخار ضبابي للأفق) بدون جدران مربعة معلقة في الفراغ.',
      'توزيع أشجار وصخور ونباتات عبر InstancedMesh بتفاوت حجم ولون ±15% لضمان 60fps.',
    ],
    targetFile: 'src/world/terrainEngine.js',
    codeSnippet: `export function fbm2D(x, z, octaves = 5) {
  let value = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = Math.sin(x * freq * 1.27 + z * freq * 0.91) * Math.cos(z * freq * 1.13 - x * freq * 0.67);
    value += amp * n;
    freq *= 2.04;
    amp *= 0.48;
  }
  return value;
}

export function groundHeightAt(x, z) {
  const distFromCenter = Math.hypot(x, z);
  const flatCityMask = Math.max(0, Math.min(1, (distFromCenter - 58) / 42));
  const ridge = (1 - Math.abs(fbm2D(x * 0.008, z * 0.008, 4))) * 22;
  const coastDrop = Math.max(0, (x - 45) * 0.19); // Slopes into realistic ocean
  return Math.max(-7.5, (fbm2D(x * 0.015, z * 0.015, 5) * 14 + ridge) * flatCityMask - coastDrop);
}`,
  },
  {
    id: 'gerstner_ocean_water',
    titleAr: 'البحر والأمواج الواقعية (Gerstner Waves)',
    titleEn: 'Physically Based Gerstner Ocean Shader & Buoyancy',
    category: 'environment',
    summaryAr:
      'شيدر بحر ومحيط واقعي يدمج أمواج Gerstner متعددة الاتجاهات، انعكاسات Fresnel للسماء والشمس، رغوة الشاطئ المتفاعلة مع العمق، وفيزياء طفو القوارب والسباحة.',
    principles: [
      'دمج 4 أمواج Gerstner باتجاهات وترددات مختلفة للحصول على قمم حادة ووديان عريضة طبيعية.',
      'تعديل MeshPhysicalMaterial / MeshStandardMaterial عبر onBeforeCompile للاحتفاظ بالإضاءة والانعكاسات الواقعية.',
      'تدرج لوني بين الفيروزي الشفاف قرب الشاطئ والأزرق العميق في المحيط مع رغوة بيضاء متحركة.',
      'دالة waterHeightAt(x, z, time) مطابقة للشيدر لحساب طفو القوارب وحركة سباحة الشخصية بدقة.',
    ],
    targetFile: 'src/shaders/oceanWaves.glsl',
    codeSnippet: `// Gerstner wave displacement (vertex shader excerpt)
vec3 gerstner(vec2 pos, vec2 dir, float steepness, float wavelength, float t) {
  float k = 6.2831853 / wavelength;
  float c = sqrt(9.8 / k);
  vec2 d = normalize(dir);
  float f = k * (dot(d, pos) - c * t);
  float a = steepness / k;
  return vec3(d.x * a * cos(f), a * sin(f), d.y * a * cos(f));
}`,
  },
  {
    id: 'realistic_architecture',
    titleAr: 'المباني الواقعية وتكسترات PBR لكل مكان',
    titleEn: 'Multi-Part Architectural Buildings & Procedural PBR Maps',
    category: 'architecture',
    summaryAr:
      'كل مبنى يُصنع كمجسم متعدد الأجزاء: قاعدة خرسانية، واجهة طوب/زجاج بتكستر PBR مزدوج (Albedo + Roughness + Bump)، نوافذ مضيئة غائرة، شرفات، مظلات، وحدات تكييف، وأبراج مياه على السطح.',
    principles: [
      'تفكيك كل مبنى إلى 6-14 جزءاً معمارياً (foundation, main shaft, window grid, cornice ledges, balcony overhangs, storefront awning, roof parapet, HVAC/water tower/antenna).',
      'تكسترات CanvasTexture عالية الدقة لكل سطح: أسفلت مع خطوط وشقوق، رصيف بحافة، طوب متآكل، زجاج ناطحات سحاب عاكس، معدن صدئ، خشب، رمل، وعشب.',
      'ضبط colorSpace = SRGBColorSpace للـ Albedo و NoColorSpace للـ Roughness/Bump مع anisotropy عالٍ.',
      'تثبيت قاعدة كل مبنى بدقة على groundHeightAt(x, z) مع عمق أساس يمنع الطفو على المنحدرات.',
    ],
    targetFile: 'src/world/architectureBuilder.js',
    codeSnippet: `// Procedural PBR Brick/Window Facade Generator
export function createFacadeTexture(seed, style = 'glass') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = style === 'glass' ? '#141f2f' : '#5e4b40';
  ctx.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 10; r++) {
    for (let col = 0; col < 6; col++) {
      const lit = ((r * 31 + col * 17 + seed) % 10) > 5;
      ctx.fillStyle = lit ? '#ffdfa0' : '#0b121c';
      ctx.fillRect(16 + col * 82, 16 + r * 49, 58, 34);
    }
  }
  return c;
}`,
  },
  {
    id: 'story_mission_director',
    titleAr: 'مخرج القصة والمهمات والمشاهد السينمائية',
    titleEn: 'Open-World Story Director, Dialogue & Cutscenes',
    category: 'story',
    summaryAr:
      'نظام قصة عملاق يربط فصول متعددة بمشاهد كاميرا سينمائية، حوارات صوتية/نصية، أهداف 3D داخل العالم، نقاط رادار، مكافآت مال واحترام، ونظام حفظ تلقائي.',
    principles: [
      'بنية فصول مرنة (Act 1..N) تدعم أي نوع قصة (جريمة، خيال، رعب، بقاء، سباق).',
      'كاميرا سينمائية ناعمة تنتقل بين زوايا الحوار ثم تعود بسلاسة لكاميرا اللعب.',
      'حوارات مع مؤثر كتابة تدريجي (typewriter)، تعبيرات وجه/إيماءات يد للشخصيات، وترجمة عربية/إنجليزية.',
      'أهداف ديناميكية: الوصول لموقع، قيادة مركبة، تفاعل/حوار، قتال، تسلل، هروب من مطاردة، ومعركة زعيم.',
    ],
    targetFile: 'src/story/storyDirector.js',
    codeSnippet: `export const STORY_CHAPTER_SCHEMA = {
  id: 'ch_01',
  title: 'العودة إلى الساحل',
  cutsceneBeats: [{ speaker: 'البطل', line: 'المدينة تغيرت كثيراً...', camOffset: [4, 2.2, 6], duration: 4.5 }],
  objectives: [{ type: 'reach', label: 'اذهب إلى الميناء', target: [24, 0, -18], radius: 4.5, rewardCash: 500 }],
};`,
  },
  {
    id: 'aaa_streaming_200gb',
    titleAr: 'معمارية العالم المفتوح الضخم (حتى 200GB+)',
    titleEn: 'Chunked World Partitioning, HLOD & Streaming Pipeline',
    category: 'streaming',
    summaryAr:
      'بدل حصر الألعاب في خرائط صغيرة، يصمم المحرك خريطة مقسمة إلى خلايا Streaming Chunks ومستويات تفصيل HLOD (LOD0–LOD4) ومخطط asset_manifest.json جاهز لمشاريع AAA بحجم 200GB.',
    principles: [
      'تقسيم الخريطة إلى خلايا Chunks (256m × 256m أو 1km × 1km) تُحمَّل وتُفرَّغ تلقائياً حسب موقع الكاميرا.',
      'هرمية LOD0 (قريب عالي التفاصيل) → LOD1 → LOD2 → HLOD Impostor (أفق بعيد بضربة رسم واحدة).',
      'فهرسة كل الموارد في world_manifest.json + asset_budget_200gb.json لتقدير مساحة 4K/8K textures, cinematic audio, motion capture, and physics caches.',
      'في المعاينة المباشرة على المتصفح يتم تشغيل نسخة خفيفة قابلة للعب فوراً مع الحفاظ على نفس المعمارية الكاملة للتصدير والتوسيع.',
    ],
    targetFile: 'data/world_manifest.json',
    codeSnippet: `{
  "partitionGrid": { "cellSizeMeters": 512, "worldSizeKm": 16, "totalChunks": 1024 },
  "lodTiers": ["LOD0_Hero", "LOD1_Mid", "LOD2_Far", "HLOD_CityBlock", "Impostor_Horizon"],
  "targetStorageBudgetGB": 200,
  "streamingPools": { "textures4K8K_GB": 98, "worldGeometry_GB": 36, "audioVoiceRadio_GB": 24, "motionCaptureAnims_GB": 18, "cinematicsCutscenes_GB": 24 }
}`,
  },
];

export function detectUniversalEngineStyle(
  prompt: string,
  preferredExtension?: string,
  explicitStyle?: string
): UniversalEngineStyle {
  if (explicitStyle) {
    const valid: UniversalEngineStyle[] = [
      'threejs_modular_openworld',
      'threejs_modular_fps',
      'threejs_action_rpg',
      'threejs_survival_ocean',
      'threejs_racing_3d',
      'threejs_horror_stealth',
      'threejs_modular_3d',
      'strategy_rts_builder',
      'tiro_native_exe',
      'pygame_project',
      'godot_project',
      'unity_csharp',
      'cpp_raylib',
      'unreal_cpp',
      'canvas_modular_2d',
    ];
    if (valid.includes(explicitStyle as UniversalEngineStyle)) {
      return explicitStyle as UniversalEngineStyle;
    }
  }

  const p = `${prompt || ''} ${preferredExtension || ''}`.toLowerCase();
  const ext = (preferredExtension || '').trim().toLowerCase();

  if (/(?:unreal|أنريل|انريل|ue5|ue4|hlsl)/i.test(p)) return 'unreal_cpp';
  if (/(?:pygame|python|بايثون|\.py)/i.test(p)) return 'pygame_project';
  if (/(?:godot|غودوت|جودوت|\.gd\b|gdscript|\.tscn)/i.test(p)) return 'godot_project';
  if (/(?:unity|يونيتي|c#|csharp|\.cs\b)/i.test(p)) return 'unity_csharp';
  if (/(?:c\+\+|cpp|raylib|sdl2|\.cpp\b)/i.test(p)) return 'cpp_raylib';

  const wantsWebExplicitly =
    ext === 'html' ||
    ext === 'htm' ||
    /(?:في\s*المتصفح|عبر\s*المتصفح|ملف\s*html|ويب|browser|web\s*game|three\.?js|webgl)/i.test(p);

  if (
    !wantsWebExplicitly &&
    (ext === 'exe' || /(?:\.exe|\bexe\b|ملف\s*تشغيل\s*ويندوز|بدون\s*localhost)/i.test(p))
  ) {
    return 'tiro_native_exe';
  }

  if (/(?:رعب|horror|تسلل|stealth|مرعب|أشباح|زومبي\s*رعب|مصنع\s*مهجور)/i.test(p)) {
    return 'threejs_horror_stealth';
  }
  if (/(?:بقاء|survival|جزيرة|جزر|بحر|محيط|قارب|سفينة|غوص|crafting|raft|ocean)/i.test(p)) {
    return 'threejs_survival_ocean';
  }
  if (/(?:سباق|درفت|racing|drift|رالي|مضمار|فورمولا)/i.test(p)) {
    return 'threejs_racing_3d';
  }
  if (/(?:rpg|آر بي جي|سيف|قلعة|تنين|فارس|مغامرات\s*خيالية|souls|سحر|زعيم)/i.test(p)) {
    return 'threejs_action_rpg';
  }
  if (/(?:استراتيجية|بناء\s*مدن|city[\s-]*builder|rts|إدارة\s*مدينة|جيش|تكتيك\s*من\s*فوق)/i.test(p)) {
    return 'strategy_rts_builder';
  }
  if (
    /(?:عالم\s*مفتوح|open[\s-]*world|gta|san\s*andreas|جراند|قراند|سيارات|قيادة|تضاريس|شوارع|مدينة|مدن|قصة|مباني|200\s*جيجا|200gb)/i.test(
      p
    )
  ) {
    return 'threejs_modular_openworld';
  }
  if (
    /(?:cs\s*1\.?6|counter[\s-]*strike|كاونتر|fps|first[\s-]*person|تصويب\s*منظور\s*أول|شوتر)/i.test(p)
  ) {
    return 'threejs_modular_fps';
  }
  if (/(?:3d|ثلاثي\s*الأبعاد|ثلاثية\s*الأبعاد|three\.?js|منظور\s*ثالث)/i.test(p)) {
    return 'threejs_modular_3d';
  }
  return 'threejs_modular_openworld';
}

export function buildWorldScaleDirective(scale: WorldScaleTier = 'gta_sa'): string {
  switch (scale) {
    case 'aaa_200gb_streaming':
      return `WORLD SCALE TIER: AAA Streaming Open-World Blueprint (200GB+ Target Architecture).
- Architect the game with genuine chunked World Partitioning (data/world_manifest.json + LOD0–LOD4 streaming rules + asset budget registry totaling up to 200GB for 4K/8K PBR maps, MoCap animation clips, voice/radio audio, and cinematic cutscenes), while making sure the runnable WebGL/Three.js build runs smoothly at 60fps right now with crisp procedural assets and zero external broken downloads.`;
    case 'mega_open_world':
      return `WORLD SCALE TIER: Mega Open-World (Multi-District City + Mountains + Coastline + Ocean + 5+ Story Chapters).
- Build expansive connected biomes (urban downtown, residential suburbs, highway, mountain ridges, sandy beach, and animated ocean), multiple vehicles/mounts, and deep AI life.`;
    case 'gta_sa':
      return `WORLD SCALE TIER: GTA San Andreas Minimum Baseline.
- Never produce a tiny empty arena or boxy prototype! Even the smallest game MUST have a full textured world with terrain/streets, detailed multi-part buildings, animated skeletal/articulated characters, living NPCs/AI, Web Audio sound effects, and a multi-stage objective or story mission system.`;
    default:
      return `WORLD SCALE TIER: Full Polished Production Game (GTA SA Craftsmanship Bar).`;
  }
}

export function buildUniversalGameEngineTrainingBlock(): string {
  return `=== TIRO UNIVERSAL AAA GAME ENGINE TRAINING & STANDARDS ===
You are NOT limited to one genre (not just GTA or CS). You can architect and build ANY game genre — Open-World Story, Action RPG, Survival & Ocean, Tactical FPS, Racing/Drift, Horror/Stealth, City-Builder/RTS, Fighting, Platformer, Detective, Space Sim, or Custom Engine Pipelines.

1. REALISTIC HUMAN & CREATURE ANIMATION (MANDATORY — NO STIFF BOXES!):
   - Every character MUST be an articulated hierarchical THREE.Group / Skeleton rig:
     Root -> Pelvis -> Spine/Torso -> Chest -> Neck -> Head (helmet/hair/eyes/visor)
     Left/Right Shoulder -> UpperArm -> Forearm -> Hand (fingers/grip socket)
     Left/Right Hip -> Thigh -> Shin/Knee -> Foot/Sneaker
   - Implement real procedural animation state blending using exponential damping (1 - Math.exp(-k * dt)):
     * Idle: gentle breathing chest expansion, subtle weight shift, blinking/head look-around.
     * Walk / Jog / Sprint: opposite arm-leg swing, realistic knee bend (Math.max(0, cos(phase))), pelvis vertical double-bob, shoulder/hip counter-rotation, forward torso lean when sprinting.
     * Swim (in water): horizontal body pitch, alternating arm crawl strokes, flutter kick, bobbing with ocean wave height.
     * Drive: seated pose, forearms angled to steering wheel, subtle steering turn twist.
     * Combat / Aim / Reload / Melee: raised weapon shoulder alignment, recoil spring kick, windup/swing/follow-through arc.
   - Always pivot characters at bottom-center grounded on groundHeightAt(x, z) so feet never float or sink!

2. REALISTIC TERRAIN, OCEAN, SKY & WEATHER:
   - Terrain: Procedural multi-octave fBM heightmap with vertex normals & biome color/material splatting (beach sand -> grass plains -> rocky cliffs -> peaks), flat pads carved naturally for roads/buildings, extended horizon + matching exponential fog (NEVER box an outdoor world inside floating walls!).
   - Ocean / Water: Animated waves using GLSL / onBeforeCompile vertex displacement (multi-directional Gerstner waves), Fresnel specular sky/sun reflections, shallow turquoise to deep navy gradient, animated shoreline foam, and matching waterHeightAt(x, z, time) for swimming & boat buoyancy.
   - Sky & Weather: Dynamic Time-of-Day presets (Dawn / Noon / Golden Hour Sunset / Night with lit building windows & streetlamps) + optional rain particle system with wet specular asphalt.

3. REALISTIC MULTI-PART BUILDINGS & PROCEDURAL PBR TEXTURES:
   - Every building MUST be a multi-part THREE.Group (foundation plinth, textured facade shaft, recessed lit/unlit window grid, floor cornices, balconies/awnings, roof parapet, rooftop HVAC/water tower/antenna) grounded on terrain.
   - Generate crisp, zero-404 CanvasTextures (SRGBColorSpace for albedo, linear for roughness/bump, max anisotropy) for EVERY surface: asphalt with lane markings & cracks, concrete sidewalks & curbs, brick tenements, glass skyscrapers, wood planks, sand, grass, cliffs, vehicle metallic paint, rubber tires/alloy rims, palm bark/fronds, clothing fabric, skin, metal/wood weapons.
   - Use RoomEnvironment + PMREMGenerator (when Three.js) so metals, glass, and cars reflect light realistically!

4. STORY, MISSIONS, LIVING AI & AUDIO:
   - Include a Story Director / Mission System with multi-step objectives, 3D glowing world beacons, minimap radar blips, cinematic camera beats, dialogue subtitles with typewriter effect, cash/XP rewards, and save/load via localStorage.
   - Ambient living world: pedestrian/NPC routines, enemy patrol/alert/combat/flee state machines, traffic lanes or wildlife.
   - Procedural Web Audio API sound synthesizer: footsteps by surface, ocean ambience, wind/rain, engine pitch-scaled RPM, tire screech, gunshots/sword impacts, UI clicks, mission complete fanfare, and optional retro radio/music synthesizer.

5. UNIVERSAL FORMATS & PERFORMANCE DISCIPLINE:
   - Always generate clean, modular, zero-placeholder code where every import path and exported symbol matches exactly.
   - Detect software WebGL gracefully where appropriate and never use CSS backdrop-blur over an active WebGL canvas.
   - Pre-allocate math helpers outside requestAnimationFrame loops, clamp dt <= 0.05, use InstancedMesh for repeated trees/rocks/props (>20 items).
   - Provide BOTH full PC controls (WASD/Arrows + Mouse/PointerLock + E/F/Space/Shift/R/M) AND responsive mobile touch controls.`;
}
