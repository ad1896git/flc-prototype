window.FLC = window.FLC || {};
(function (FLC) {
  'use strict';
  // 全部课程文字、来源片段与聚合数值均为虚构，不取自真实大纲。
  const DAY = 24 * 60 * 60 * 1000;
  const iso = ms => new Date(ms).toISOString();
  const clone = value => JSON.parse(JSON.stringify(value));
  const leaf = (v, src) => ({ v, s: 'e', src });
  const schemaId = 'ifmos/course-design@0.2-draft';
  const courses = [
    { id: 'course-demo', code: 'COURSE-DEMO', name: '示例课程' },
    { id: 'course-sync', code: 'COURSE-SYNC', name: '示例同步课程' },
    { id: 'course-free', code: 'COURSE-FREE', name: '示例待授权课程' }
  ];

  // 供负责人列表解析显示名；不加入 FLC.ACCOUNTS，不能登录。
  const users = [{ id: 'staff-demo-sync', name: '演示同步课程负责人乙' }];

  function terms() {
    const now = FLC.time.now();
    return [
      { id: 'term-demo', name: '演示本学期', starts_at: iso(now - 60 * DAY), ends_at: iso(now + 60 * DAY) },
      { id: 'term-demo-old', name: '演示上学期', starts_at: iso(now - 240 * DAY), ends_at: iso(now - 120 * DAY) }
    ];
  }

  function offerings() {
    const [current, previous] = terms();
    return [
      { id: 'off-demo', code: 'OFF-DEMO', course_id: 'course-demo', name: '示例课程',
        term_id: current.id, term: current, teacher_id: 'tch-01', teacher_name: '演示教师甲' },
      { id: 'off-demo-b', code: 'OFF-DEMO-B', course_id: 'course-demo', name: '示例课程乙班',
        term_id: current.id, term: current, teacher_id: 'tch-demo-b', teacher_name: '演示教师乙' },
      { id: 'off-demo-old', code: 'OFF-DEMO-OLD', course_id: 'course-demo', name: '示例课程历史班',
        term_id: previous.id, term: previous, teacher_id: 'tch-01', teacher_name: '演示教师甲' }
    ];
  }

  function objective(code, category, shortName, text, src) {
    return { code: leaf(code, src), category: leaf(category, src),
      short_name: leaf(shortName, src), text: leaf(text, src) };
  }
  function activity(strategy, hours, content, src) {
    return { strategy: leaf(strategy, src), hours: leaf(hours, src), content: leaf(content, src) };
  }
  function probe(type, score, objectives, evidence, src) {
    return { type: leaf(type, src), score: leaf(score, src), objectives: leaf(objectives, src),
      evidence: leaf(evidence, src) };
  }

  const documentV1 = {
    _meta: { schema: schemaId, title: '虚构示例：小型环境监测装置设计',
      text: '虚构演示大纲：以桌面环境监测装置为项目，完成需求界定、采样试验、装置联调与证据说明。' },
    I: {
      course_profile: {
        name: leaf('示例课程', '课程名称：示例课程'),
        hours_total: leaf(24, '总学时为24学时'),
        hours_project: leaf(24, '项目活动共24学时')
      },
      context: leaf('为共享桌面设计一台仅记录温湿度的小型装置，不采集个人信息。', '项目情境：共享桌面的环境记录')
    },
    F: {
      objectives: [
        objective('O1', 'cognitive', '需求界定', '能把桌面环境观察转化为可测量的装置需求。', '把观察整理为量程、频率与误差要求'),
        objective('O2', 'cognitive', '试验解释', '能用对照采样解释传感器读数的偏差。', '通过对照记录解释读数偏差'),
        objective('O3', 'values', '数据责任', '能说明环境记录的用途边界并主动排除个人信息。', '只记录环境量，说明用途边界'),
        objective('O4', 'values', '资源责任', '能比较装置能耗与材料用量并说明取舍。', '记录能耗和用料，说明节约方案'),
        objective('O5', 'generic', '协作记录', '能以可追溯的分工记录支持组内交接。', '分工、交接与修订均留存记录'),
        objective('O6', 'generic', '证据表达', '能依据试验记录回应对装置可靠性的质疑。', '用试验记录回应可靠性质疑')
      ],
      core_tasks: [{ code: leaf('T1', '核心任务编号T1'),
        title: leaf('完成一台可复测的小型环境监测装置', '交付装置、采样记录与取舍说明'),
        description: leaf('交付可运行原型、复测步骤和团队设计说明。', '原型须能按步骤复测') }],
      assessment_scheme: [
        { type: leaf('过程记录', '过程记录占40%'), weight: leaf(40, '过程记录占40%') },
        { type: leaf('原型与说明', '原型与说明占60%'), weight: leaf(60, '原型与说明占60%') }
      ]
    },
    M: { modules: [
      {
        seq: leaf(1, '模块1：观察与约束'), name: leaf('观察与约束', '模块1：观察与约束'),
        tasks: leaf(['T1'], '本模块服务于核心任务T1'),
        activities: [
          activity('示证新知', 2, '比较两份虚构采样记录，提取可测量需求。', '示范读数与需求的对应，2学时'),
          activity('小组研讨', 6, '讨论记录边界，形成需求清单与分工表。', '围绕用途边界展开小组讨论，6学时')
        ],
        probes: [
          probe('需求清单', 10, ['O1'], '量程、频率与验收条件完整。', '需求清单10分，评价目标O1'),
          probe('边界说明', 10, ['O3'], '能解释为什么无需记录个人信息。', '用途边界说明10分，评价目标O3'),
          probe('交接记录', 10, ['O5'], '分工与修订可追溯。', '交接记录10分，评价目标O5')
        ]
      },
      {
        seq: leaf(2, '模块2：采样与试验'), name: leaf('采样与试验', '模块2：采样与试验'),
        tasks: leaf(['T1'], '以对照采样推进任务T1'),
        activities: [
          activity('认知学徒制', 4, '教师示范一次对照试验，学生解释异常读数。', '示范后逐步交由学生试验，4学时'),
          activity('自主任务式学习', 4, '独立形成复测步骤并交换核查。', '自主完成复测步骤，4学时')
        ],
        probes: [
          probe('对照试验', 10, ['O2'], '对照条件与偏差解释一致。', '对照试验10分，评价目标O2'),
          probe('能耗比较', 10, ['O4'], '比较两种采样频率下的能耗。', '能耗比较10分，评价目标O4'),
          probe('复测说明', 10, ['O2', 'O6'], '他人可依步骤复测并理解偏差。', '复测说明10分，评价目标O2与O6')
        ]
      },
      {
        seq: leaf(3, '模块3：联调与展示'), name: leaf('联调与展示', '模块3：联调与展示'),
        tasks: leaf(['T1'], '以装置联调完成任务T1'),
        activities: [
          activity('工作室制', 8, '在工作台联调装置，展示记录并回应同伴提问。', '工作台迭代、展示与反馈，8学时')
        ],
        probes: [
          probe('装置演示', 15, ['O1', 'O2'], '演示结果满足需求且可复测。', '装置演示15分，评价目标O1与O2'),
          probe('取舍报告', 10, ['O3', 'O4'], '交代用途边界与材料能耗取舍。', '取舍报告10分，评价目标O3与O4'),
          probe('团队答辩', 15, ['O5', 'O6'], '团队共同依据证据回应质疑。', '团队答辩15分，评价目标O5与O6')
        ]
      }
    ] },
    P: { prototype: leaf('桌面装置、接线图、虚构温湿度记录及复测说明。', '原型交付包括装置与复测材料') },
    S: { review: leaf('用需求清单逐项检查装置，并记录一次有证据支持的修改。', '自评须引用一次复测记录') }
  };

  const sampleV2 = clone(documentV1);
  sampleV2.I.course_profile.name = leaf('示例课程：环境装置项目', '课程名称：示例课程：环境装置项目');
  sampleV2.I.course_profile.hours_project = leaf(28, '项目活动共28学时');
  sampleV2.F.objectives[1].text = leaf('能以重复采样及对照试验共同解释传感器读数的偏差。', '增加重复采样，核查偏差解释是否稳定');
  sampleV2.M.modules[1].probes[0] = probe('对照试验', 10, ['O2'], '重复采样与对照条件均可复核。', '对照试验10分，增加重复采样核查，评价目标O2');
  sampleV2.M.modules[2].probes[2] = probe('团队答辩', 10, ['O5', 'O6'], '交接记录与重复采样证据共同支撑答辩。', '团队答辩10分，评价目标O5与O6');
  sampleV2.M.modules.push({
    seq: leaf(4, '模块4：维护复盘'), name: leaf('维护复盘', '模块4：维护复盘'),
    tasks: leaf(['T1'], '复盘任务T1的维护方法'),
    activities: [activity('自主任务式学习', 4, '补写维护步骤并由同伴复核。', '自主复盘维护步骤，4学时')],
    probes: [probe('维护核查', 5, ['O2', 'O6'], '同伴能依维护步骤复测并说明结果。', '维护核查5分，评价目标O2与O6')]
  });
  // 总学时仍为24，教学日历变为28；项目学时28与权重100保持一致。
  const sampleBad = clone(documentV1);
  sampleBad.M.modules[2].probes[2].score = leaf(10, '团队答辩10分（故意构造错误样例）');
  sampleBad.M.modules.forEach(module => module.probes.forEach(item => {
    item.objectives.v = item.objectives.v.filter(code => code !== 'O6');
  }));
  sampleBad.F.objectives[0].text.s = 'i';

  function course_designs() {
    const now = FLC.time.now();
    return [{ id: 'cd-demo-v1', course_id: 'course-demo', version: 1, status: 'published',
      schema_id: schemaId, document: clone(documentV1), validation: { warnings: [] },
      imported_by: 'crs-01', imported_at: iso(now - 250 * DAY),
      published_by: 'crs-01', published_at: iso(now - 245 * DAY), acked_warnings: [],
      canonical_digest: 'demo-' + FLC.pseudo(JSON.stringify(documentV1), 'course-design').split(':')[1],
      retired_at: null }];
  }
  function offering_design_bindings() {
    const now = FLC.time.now();
    return [
      { id: 'binding-demo-v1', offering_id: 'off-demo', design_id: 'cd-demo-v1',
        valid_from: iso(now - 60 * DAY), valid_to: null, reason: '演示本学期自动绑定', actor_id: null },
      { id: 'binding-demo-old-v1', offering_id: 'off-demo-old', design_id: 'cd-demo-v1',
        valid_from: iso(now - 240 * DAY), valid_to: iso(now - 120 * DAY),
        reason: '演示历史绑定已关闭', actor_id: null }
    ];
  }
  function course_design_counters() {
    // collection.get/upsert 使用 id；course_id 保留为设计原文字段。
    return [{ id: 'course-demo', course_id: 'course-demo', last_version: 1, autobind_design_id: 'cd-demo-v1' }];
  }
  function course_lead_grants() {
    return [
      { id: 'grant-demo-crs-01', user_id: 'crs-01', course_id: 'course-demo', source: 'manual', valid_to: null },
      { id: 'grant-sync-staff-demo-sync', user_id: 'staff-demo-sync', course_id: 'course-sync', source: 'sync', valid_to: null }
    ];
  }

  const syncStates = [{ course_id: 'course-sync', source: 'demo-academic', last_seq: 3 }];
  const syncResults = [
    { id: 'sync-demo-partial', course_id: 'course-sync', result: 'partial', quarantined_count: 1,
      message: '虚构工号未匹配，本课程只增不撤，不缩短有效期。' },
    { id: 'sync-demo-conflict', course_id: 'course-sync', result: 'source_conflict', source: 'demo-other',
      message: '本课程已有另一同步来源，跳过并告警。' },
    { id: 'sync-demo-unattributed', course_id: null, result: 'unattributed', quarantined_count: 1,
      message: '虚构课程编码无法归属，本快照对所有课程只增不撤。' }
  ];
  // 设计 §6.10.1 原文；建议值，可配置，映射带版本号。
  const strategyMapping = { version: 1, suggested: true, rows: [
    { strategy: '示证新知', scene: 'self_study', icap_target: 'active' },
    { strategy: '认知学徒制', scene: 'guidance', icap_target: 'constructive' },
    { strategy: '小组研讨', scene: 'collab', icap_target: 'interactive' },
    { strategy: '自主任务式学习', scene: 'self_study', icap_target: 'constructive' },
    { strategy: '工作室制', scene: 'practice', icap_target: 'interactive' }
  ] };
  // 虚构期末聚合快照，不从当前四个任务实时推算；分子、分母供课程加权汇总。
  const metricValues = [
    ['off-demo', 'term-demo', 'design.task_probe_coverage', 3, 4],
    ['off-demo', 'term-demo', 'design.objective_evidence_coverage', 5, 6],
    ['off-demo-old', 'term-demo-old', 'design.task_probe_coverage', 2, 4],
    ['off-demo-old', 'term-demo-old', 'design.objective_evidence_coverage', 4, 6]
  ].map(([offering_id, term_id, metric_code, numerator, denominator]) => ({
    course_id: 'course-demo', offering_id, term_id, design_id: 'cd-demo-v1', metric_code,
    numerator, denominator, value: numerator / denominator, quality: 'A', demo: true
  }));

  FLC.data = FLC.data || {};
  FLC.data.courseDesign = {
    schemaId, courses, users, get terms() { return terms(); }, get offerings() { return offerings(); },
    documentV1, samples: { 'sample-v2': sampleV2, 'sample-bad': sampleBad },
    course_designs, offering_design_bindings, course_design_counters, course_lead_grants,
    syncStates, syncResults, strategyMapping, metricValues,
    // 关联与新增草稿的完整默认值，由21b逐字段补缺，避免覆盖03种子及已有编辑。
    get taskLinks() {
      const now = FLC.time.now();
      return [
      { task_id: 'task-encouraged', design_binding_id: 'binding-demo-v1', design_id: 'cd-demo-v1',
        module_seq: 1, probe_seq: 1 },
      { task_id: 'task-design-draft', offering_id: 'off-demo', title: '（演示）关联了 v1 探针的草稿',
        task_kind: 'project', scene: 'collab', icap_target: 'interactive',
        description: '依据装置试验记录准备团队答辩，先形成自己的解释，再与学伴核查论证。',
        observable_output: '团队答辩提纲、试验依据与修订记录',
        ai_boundary: 'encouraged', companion_mode: 'socratic', attempt_first: true,
        evidence_required: ['start', 'process', 'product', 'reflection', 'ai_use'],
        resource_formats: [], alt_submission_formats: ['report', 'oral'], difficulty_tiers: 1,
        created_by: 'tch-01', created_at: iso(now), updated_at: iso(now),
        open_at: iso(now - 7 * DAY), due_at: iso(now + 7 * DAY), policy_version: 1,
        problems: [{ id: 'task-design-draft-p1', seq: 1, problem_type: 'design',
          stem: '为桌面环境监测装置准备团队答辩方案，说明如何以试验记录解释可靠性，并记录一次方案修订。' }],
        status: 'draft', design_binding_id: 'binding-demo-v1', design_id: 'cd-demo-v1', module_seq: 3, probe_seq: 3 }
      ];
    }
  };
  FLC.store.registerSeed('course_designs', course_designs);
  FLC.store.registerSeed('offering_design_bindings', offering_design_bindings);
  FLC.store.registerSeed('course_design_counters', course_design_counters);
  FLC.store.registerSeed('course_lead_grants', course_lead_grants);
})(window.FLC);
