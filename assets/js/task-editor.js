window.FLC = window.FLC || {};
(function (FLC) {
  'use strict';
  const openTypes = ['essay', 'design', 'open_ended'];
  const forbiddenKinds = ['exam', 'no_tool_assessment', 'thesis_raw_data'];

  function allowedModes(level) {
    const rule = FLC.boundary.RULES[level];
    return rule ? rule.companion_modes.slice() : [];
  }

  function defaultMode(level) {
    const rule = FLC.boundary.RULES[level];
    return rule && rule.default_mode;
  }

  function matches(rule, task, offering) {
    if (rule.enabled === false || !rule.match) return false;
    const entries = Object.entries(rule.match);
    return entries.length > 0 && entries.every(([field, values]) => {
      if (!['task_kind', 'discipline', 'college_id'].includes(field)) return false;
      const value = field === 'task_kind' ? task.task_kind : offering && offering[field];
      return value != null && Array.isArray(values) && values.includes(value);
    });
  }

  function validate(task, floorRules = [], offering) {
    const violations = [];
    const add = (rule_id, field, reason) => violations.push({ rule_id, field, reason });
    if (!allowedModes(task.ai_boundary).includes(task.companion_mode)) {
      add('TASK_MODE_ALLOWED', 'companion_mode', '所选等级与学伴模式组合不合法。');
    }
    if (['restricted', 'encouraged'].includes(task.ai_boundary)) {
      (task.problems || []).forEach((problem, index) => {
        if (!openTypes.includes(problem.problem_type) && problem.answer_key_provided !== true) {
          add('TASK_ANSWER_KEY_REQUIRED', 'problems.' + index + '.answer_key_provided',
            '此题须确认已提供参考答案和答案模式。');
        }
      });
    }
    const rank = level => FLC.boundary.LEVELS.indexOf(level);
    const matched = floorRules.filter(rule => matches(rule, task, offering));
    const ceiling = Math.min(...matched.map(rule => rank(rule.max_level)));
    if (rank(task.ai_boundary) > ceiling) {
      matched.filter(rule => rank(task.ai_boundary) > rank(rule.max_level)).forEach(rule => {
        add(rule.id, 'ai_boundary', '超过禁止清单“' + rule.name + '”的等级上限：' + rule.max_level + '。');
      });
    }
    if (forbiddenKinds.includes(task.task_kind)) {
      if (task.ai_boundary !== 'forbidden') {
        add('TASK_KIND_FORBIDDEN', 'ai_boundary', '考试、无工具测验和论文原始数据必须为禁止级。');
      }
      if (task.companion_mode !== 'off') {
        add('TASK_KIND_FORBIDDEN', 'companion_mode', '此任务类型必须关闭学伴。');
      }
    }
    return violations.length ? { ok: false, code: 'TASK_BOUNDARY_INVALID', violations } :
      { ok: true, violations };
  }

  function designFields(prev, next, context, now) {
    const fail = (code, message) => ({ ok: false, code, message });
    const keys = ['design_binding_id', 'design_id', 'course_probe_id', 'first_published_at'];
    const frozen = prev && (prev.first_published_at || prev.status !== 'draft');
    if (frozen) {
      if (next.status === 'draft') return fail('TASK_STATUS_REGRESSION', '发布过的任务不能回到草稿');
      if (keys.some(key => (prev[key] ?? null) !== (next[key] ?? null))) {
        return fail('TASK_DESIGN_FROZEN', '发布后冻结');
      }
      return { ok: true, task: next };
    }
    const task = { ...next };
    if (context) {
      const { state, binding } = context;
      const changed = ['design_binding_id', 'design_id', 'course_probe_id'].some(key => (prev?.[key] ?? null) !== (task[key] ?? null));
      if (state.needs_reselect && (task.status !== 'draft' || changed)) {
        return fail('COURSE_DESIGN_BINDING_CONFLICT', '课程设计已更新，请重新选择探针');
      }
      if (task.course_probe_id) {
        if (!state.binding || state.binding.offering_id !== task.offering_id || state.binding.design_id !== task.design_id || !state.probe) {
          return fail('TASK_PROBE_NOT_IN_BINDING', '任务选择的探针不属于该任务的绑定版本');
        }
      } else {
        task.design_binding_id = task.status === 'draft' ? null : (binding?.id || null);
        task.design_id = task.status === 'draft' ? null : (binding?.design_id || null);
        task.course_probe_id = null;
      }
    }
    if (now !== undefined) {
      task.first_published_at = task.status !== 'draft' ? new Date(now).toISOString() : null;
    }
    return { ok: true, task };
  }

  function save(prev, next, { reason, floorRules = [], offering, now, design } = {}) {
    const designResult = designFields(prev, next, design, now);
    if (!designResult.ok) return designResult;
    next = designResult.task;
    const result = validate(next, floorRules, offering);
    if (!result.ok) return result;
    const boundaryChanged = !!prev && prev.ai_boundary !== next.ai_boundary;
    const notifyStudents = !!prev && prev.status === 'published' && boundaryChanged;
    if (notifyStudents && (typeof reason !== 'string' || !reason.trim())) {
      return { ok: false, code: 'TASK_REASON_REQUIRED' };
    }
    const versions = floorRules.filter(rule => rule.enabled !== false)
      .map(rule => [rule.id, rule.version]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const changed = !!prev && (['ai_boundary', 'companion_mode', 'attempt_first', 'problems']
      .some(field => JSON.stringify(prev[field]) !== JSON.stringify(next[field])) ||
      (prev.boundary_floor_versions !== undefined &&
        JSON.stringify(prev.boundary_floor_versions) !== JSON.stringify(versions)));
    const task = JSON.parse(JSON.stringify(next));
    task.policy_version = prev ? (prev.policy_version || 1) + (changed ? 1 : 0) : 1;
    task.boundary_floor_versions = versions;
    if (now !== undefined) task.updated_at = new Date(now).toISOString();
    return { ok: true, task, notifyStudents };
  }

  function publish(prev, next, opts) {
    return save(prev, { ...next, status: 'published' }, opts);
  }

  function close(task, opts) {
    const result = designFields(task, { ...task, status: 'closed' }, opts?.design, opts?.now);
    return result.ok ? { ok: true, task: JSON.parse(JSON.stringify(result.task)), notifyStudents: false } : result;
  }

  function newTaskId(now) {
    return 'task-' + now.toString(36);
  }

  function nextProblemId(task) {
    const seq = Math.max(0, ...(task.problems || []).map(problem => problem.seq));
    return task.id + '-p' + (seq + 1);
  }

  function canBindAgent(agent, task) {
    if (task.ai_boundary === 'forbidden') {
      return { ok: false, code: 'GUARD_AGENT_NOT_ALLOWED', reason: '禁止级任务关闭学伴，不能绑定智能体。' };
    }
    if (!(agent.supported_boundaries || []).includes(task.ai_boundary)) {
      return { ok: false, code: 'GUARD_AGENT_NOT_ALLOWED', reason: '此智能体不支持任务等级：' + task.ai_boundary + '。' };
    }
    return { ok: true };
  }

  function validateUpload({ title, license, rights_confirmed }) {
    if (rights_confirmed !== true) {
      return { ok: false, code: 'KB_RIGHTS_UNCONFIRMED', reason: '请确认拥有上传和使用此文档的权利。' };
    }
    if (typeof title !== 'string' || !title.trim() || typeof license !== 'string' || !license.trim()) {
      return { ok: false, code: 'KB_METADATA_REQUIRED', reason: '请填写文档标题与版权许可。' };
    }
    return { ok: true };
  }

  function suggestionStrategies(activities, moduleSeq) {
    const hours = new Map();
    activities.filter(item => String(item.module_seq) === String(moduleSeq) && item.strategy).forEach(item => {
      hours.set(item.strategy, (hours.get(item.strategy) || 0) + (Number(item.hours) || 0));
    });
    return Array.from(hours, ([strategy, hours]) => ({ strategy, hours })).sort((a, b) => b.hours - a.hours);
  }

  // Deterministic demonstration only: evidence text is mapped to the five existing evidence kinds.
  function suggestTaskCard({ binding, design, module, probes = [], objectives = [], strategy, mapping,
    goal = '', sceneText = '', course_probe_id = null, usable = true }) {
    const row = mapping.rows.find(item => item.strategy === strategy);
    const fromDesign = !!(usable && binding && design && design.status !== 'retired' && module && row && objectives.length);
    if (!fromDesign && (!goal.trim() || !sceneText.trim())) {
      return { ok: false, message: '请填写课程目标和场景后重新生成。' };
    }
    const text = fromDesign ? probes.map(item => item.evidence).join('；') : goal + '；' + sceneText;
    const evidence = [
      ['start', /起点|已有|前测|需求|量程|频率|验收条件/],
      ['process', /过程|记录|步骤|分工|修订|追溯|对照|采样|复测/],
      ['product', /成果|作品|演示|结果|完整|报告|装置/],
      ['reflection', /反思|解释|比较|取舍|回应|理解|质疑/],
      ['ai_use', /AI|人工智能|工具使用/i]
    ].filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
    const fallbackScene = /协作|研讨|小组/.test(sceneText) ? 'collab' : /实践|实验|工作台/.test(sceneText) ? 'practice' :
      /指导|辅导/.test(sceneText) ? 'guidance' : /成长/.test(sceneText) ? 'growth' : 'self_study';
    return { ok: true, source: fromDesign ? 'course_design' : 'manual',
      scene: fromDesign ? row.scene : fallbackScene,
      icap_target: fromDesign ? row.icap_target : fallbackScene === 'collab' ? 'interactive' : 'constructive',
      evidence_required: evidence.length ? evidence : ['product'],
      snapshot: { design_binding_id: binding?.id || null, design_id: binding?.design_id || null,
        module_seq: module?.seq ?? null, course_probe_id, strategy: strategy || null, mapping_version: mapping.version },
      basis: fromDesign ? { module: module.name, strategy, probes: probes.map(item => ({ id: item.id,
        probe_type: item.probe_type, evidence: item.evidence })), objectives: objectives.map(item => item.text) } :
        { goal, sceneText } };
  }

  function suggestionIsCurrent(draft, context) {
    const snapshot = draft.snapshot;
    return snapshot.design_binding_id === (context.binding?.id || null) &&
      snapshot.design_id === (context.binding?.design_id || null) &&
      (draft.source !== 'course_design' || (context.design?.status !== 'retired' && context.usable !== false)) &&
      snapshot.module_seq === (context.module?.seq ?? null) &&
      snapshot.course_probe_id === (context.course_probe_id || null) &&
      snapshot.strategy === (context.strategy || null) && snapshot.mapping_version === context.mapping.version;
  }

  // Reuse validation so the suggestion panel cannot introduce a separate boundary policy.
  function boundaryCeiling(task, floorRules, offering) {
    return FLC.boundary.LEVELS.slice().reverse().find(level => !validate({ ...task,
      ai_boundary: level, companion_mode: defaultMode(level) }, floorRules, offering).violations
      .some(item => item.field === 'ai_boundary'));
  }

  FLC.taskEditor = { allowedModes, defaultMode, validate, save, publish, close,
    newTaskId, nextProblemId, canBindAgent, validateUpload, suggestionStrategies, suggestTaskCard,
    suggestionIsCurrent, boundaryCeiling };
})(window.FLC);
